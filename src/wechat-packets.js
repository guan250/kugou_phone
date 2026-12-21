import {
    addLedger,
    normalizeWallet,
    spendBalance,
    toCents,
    yuan,
} from './wallet.js';

export const MAX_GROUP_PACKET_COUNT = 49;
export const MAX_GROUP_PACKET_NOTE_CHARS = 80;
export const MAX_GROUP_PACKETS_PER_UPDATE = 4;
export const MAX_GROUP_PACKET_CLAIMS_PER_UPDATE = 20;

const MAX_GROUP_MEMBERS = 50;
const MAX_MEMBER_NAME_CHARS = 60;
const PACKET_MODES = new Set(['random', 'equal']);

let appendGroupMessageImpl = null;

function isObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function cleanText(value, maxLength) {
    if (value === null || value === undefined) return '';
    return String(value).trim().slice(0, maxLength);
}

function safeInteger(value) {
    return Number.isSafeInteger(value) ? value : null;
}

function uniqueMembers(members) {
    if (!Array.isArray(members)) return [];
    const out = [];
    const seen = new Set();
    for (const raw of members) {
        if (typeof raw !== 'string') continue;
        const name = cleanText(raw, MAX_MEMBER_NAME_CHARS);
        if (!name || seen.has(name)) continue;
        seen.add(name);
        out.push(name);
        if (out.length >= MAX_GROUP_MEMBERS) break;
    }
    return out;
}

function activeAccount(data) {
    if (!data || !Array.isArray(data.wechatAccounts)) return null;
    return data.wechatAccounts.find(account => (
        account?.name === data.activeWechatName && Boolean(account?.identity)
    )) || null;
}

function findVisibleGroup(data, account, id) {
    const groupId = cleanText(id, 100);
    if (!groupId || !Array.isArray(data?.wechatGroups)) return null;
    const group = data.wechatGroups.find(item => item?.id === groupId) || null;
    if (!group || !Array.isArray(group.members) || !group.members.includes(account.name)) return null;
    return group;
}

function ensureWalletAccount(data, name) {
    if (!Array.isArray(data.wechatAccounts)) data.wechatAccounts = [];
    let account = data.wechatAccounts.find(item => item?.name === name) || null;
    if (!account) {
        account = {
            name,
            identity: '',
            unread: {},
            deletedWechatPeers: [],
            lifeGenerated: false,
            wechatProfile: {},
            wechatContacts: [],
            wechatThreads: {},
            phoneMessages: [],
            moments: [],
            pendingEvents: [],
            syncBatch: null,
        };
        data.wechatAccounts.push(account);
    }
    return account;
}

function writeWallet(account, wallet) {
    account.balanceCents = wallet.balanceCents;
    account.debtCents = wallet.debtCents;
    account.deferredCents = wallet.deferredCents;
    account.ledger = wallet.ledger;
}

function snapshotWalletState(data) {
    const accounts = Array.isArray(data.wechatAccounts) ? data.wechatAccounts : [];
    return {
        length: accounts.length,
        entries: accounts.map(account => ({
            account,
            fields: ['balanceCents', 'debtCents', 'deferredCents', 'ledger'].map(field => ({
                field,
                exists: Object.hasOwn(account, field),
                value: field === 'ledger' && Array.isArray(account[field])
                    ? account[field].slice()
                    : account[field],
            })),
        })),
    };
}

function restoreWalletState(data, snapshot) {
    if (!Array.isArray(data.wechatAccounts) || snapshot.length === null) return;
    data.wechatAccounts.length = snapshot.length;
    for (const entry of snapshot.entries) {
        for (const item of entry.fields) {
            if (item.exists) entry.account[item.field] = Array.isArray(item.value) ? item.value.slice() : item.value;
            else delete entry.account[item.field];
        }
    }
}

function snapshotAppendState(account, group) {
    return {
        messages: Array.isArray(group.messages) ? group.messages.slice() : null,
        unread: isObject(group.unread) ? Object.entries(group.unread) : null,
        hadUnread: Object.hasOwn(group, 'unread'),
        pending: Array.isArray(account.pendingEvents) ? account.pendingEvents.slice() : null,
        hadPending: Object.hasOwn(account, 'pendingEvents'),
    };
}

function restoreAppendState(account, group, snapshot) {
    if (snapshot.messages) group.messages = snapshot.messages.slice();
    if (snapshot.hadUnread) {
        const unread = {};
        for (const [name, count] of snapshot.unread || []) {
            Object.defineProperty(unread, name, {
                value: count,
                enumerable: true,
                configurable: true,
                writable: true,
            });
        }
        group.unread = unread;
    } else {
        delete group.unread;
    }
    if (snapshot.hadPending) account.pendingEvents = (snapshot.pending || []).slice();
    else delete account.pendingEvents;
}

function ledgerPeer(group) {
    return cleanText(`群红包·${cleanText(group?.name, 60)}`, 80);
}

function packetModeLabel(mode) {
    return mode === 'random' ? '拼手气' : '普通';
}

function packetMessageText(packet, borrowedCents = 0) {
    let text = `[${packetModeLabel(packet.mode)}红包] ¥${yuan(packet.totalCents)}，共${packet.count}份`;
    if (packet.note) text += `｜${packet.note}`;
    if (borrowedCents > 0) {
        text += `｜余额支付 ¥${yuan(packet.totalCents - borrowedCents)}，贷呗补差 ¥${yuan(borrowedCents)}`;
    }
    return text;
}

function requireAppender() {
    if (typeof appendGroupMessageImpl !== 'function') {
        throw new Error('群聊模块尚未就绪，无法写入群红包');
    }
}

function appendPacketMessage(account, group, author, text, extra) {
    requireAppender();
    return appendGroupMessageImpl(account, group, author, text, extra);
}

function normalizeClaims(rawClaims, audience, totalCents, count) {
    if (rawClaims === undefined) return [];
    if (!Array.isArray(rawClaims) || rawClaims.length > count) return null;
    const allowed = new Set(audience);
    const seen = new Set();
    const claims = [];
    let sum = 0;
    for (const raw of rawClaims) {
        if (!isObject(raw)) return null;
        const name = cleanText(raw.name, MAX_MEMBER_NAME_CHARS);
        const cents = safeInteger(raw.cents);
        if (!name || !allowed.has(name) || seen.has(name) || cents === null || cents <= 0) return null;
        if (!Number.isSafeInteger(sum + cents) || sum + cents > totalCents) return null;
        seen.add(name);
        sum += cents;
        claims.push({ name, cents });
    }
    return { claims, sum };
}

export function normalizeGroupPacket(raw) {
    if (!isObject(raw)) return null;
    let totalCents = safeInteger(raw.totalCents);
    if (totalCents === null && typeof raw.amount === 'string') {
        try {
            totalCents = toCents(raw.amount);
        } catch {
            return null;
        }
    }
    if (totalCents === null || totalCents <= 0) return null;

    const count = safeInteger(raw.count);
    if (count === null || count < 1 || count > MAX_GROUP_PACKET_COUNT || count > totalCents) return null;
    if (!PACKET_MODES.has(raw.mode)) return null;
    if (raw.note !== undefined && raw.note !== null && typeof raw.note !== 'string') return null;
    const note = cleanText(raw.note, MAX_GROUP_PACKET_NOTE_CHARS);

    const audience = uniqueMembers(raw.audience);
    if (audience.length < 2 || audience.length !== raw.audience?.length || count > audience.length - 1) return null;
    const normalizedClaims = normalizeClaims(raw.claims, audience, totalCents, count);
    if (!normalizedClaims) return null;

    const rawRefunded = raw.refundedCents === undefined ? 0 : safeInteger(raw.refundedCents);
    if (rawRefunded === null || rawRefunded < 0) return null;
    const { claims, sum } = normalizedClaims;
    const distributed = sum + rawRefunded;
    if (!Number.isSafeInteger(distributed) || distributed > totalCents) return null;
    if (rawRefunded > 0) {
        if (claims.length >= count || distributed !== totalCents) return null;
    } else {
        const remainingShares = count - claims.length;
        if (remainingShares === 0 && sum !== totalCents) return null;
        if (remainingShares > 0 && totalCents - sum < remainingShares) return null;
    }

    return {
        totalCents,
        count,
        mode: raw.mode,
        note,
        audience: [...audience],
        claims,
        refundedCents: rawRefunded,
    };
}

export function setGroupPacketAppender(appender) {
    if (appender !== null && typeof appender !== 'function') {
        throw new Error('群聊消息写入器无效');
    }
    appendGroupMessageImpl = appender;
}

function validatePacketOptions(raw, availableRecipients) {
    if (!isObject(raw)) throw new Error('群红包参数不完整');
    const totalCents = toCents(raw.amount);
    const count = safeInteger(raw.count);
    const maxCount = Math.min(MAX_GROUP_PACKET_COUNT, availableRecipients, totalCents);
    if (count === null || count < 1) throw new Error('红包份数必须是正整数');
    if (count > availableRecipients || count > MAX_GROUP_PACKET_COUNT) {
        throw new Error('红包份数不能超过群内其他成员人数');
    }
    if (count > totalCents) throw new Error('红包金额不足以保证每份至少0.01元');
    if (!PACKET_MODES.has(raw.mode)) throw new Error('红包分配方式无效');
    if (raw.note !== undefined && raw.note !== null && typeof raw.note !== 'string') {
        throw new Error('红包祝福语格式不正确');
    }
    const note = cleanText(raw.note, MAX_GROUP_PACKET_NOTE_CHARS);
    if (count > maxCount) throw new Error('红包份数或金额超出范围');
    return { totalCents, count, mode: raw.mode, note };
}

function makePacket(group, options) {
    const audience = uniqueMembers(group.members);
    const packet = normalizeGroupPacket({
        ...options,
        audience,
        claims: [],
        refundedCents: 0,
    });
    if (!packet) throw new Error('群红包数据无效');
    return packet;
}

export function sendGroupPacket(data, id, options, borrow = false) {
    const current = activeAccount(data);
    if (!current) throw new Error('请先登录微信');
    const group = findVisibleGroup(data, current, id);
    if (!group) throw new Error('群聊不存在或当前账号不在群内');
    requireAppender();

    const audience = uniqueMembers(group.members);
    if (audience.length < 2 || audience.length > MAX_GROUP_MEMBERS) throw new Error('群成员数据无效');
    const others = audience.filter(name => name !== current.name);
    const optionsChecked = validatePacketOptions(options, others.length);
    const packet = makePacket(group, optionsChecked);
    const now = Date.now();
    const previousDebt = normalizeWallet(current).debtCents;
    const walletState = snapshotWalletState(data);
    const appendState = snapshotAppendState(current, group);
    try {
        spendBalance(current, packet.totalCents, borrow === true, now);
        const borrowedCents = current.debtCents - previousDebt;
        addLedger(current, '支出', ledgerPeer(group), packet.totalCents, now);
        const text = packetMessageText(packet, borrowedCents);
        return appendPacketMessage(current, group, current.name, text, { packet });
    } catch (error) {
        restoreWalletState(data, walletState);
        restoreAppendState(current, group, appendState);
        throw error;
    }
}

function computeClaimCents(group, message, packet) {
    const remainingShares = packet.count - packet.claims.length;
    const claimedSum = packet.claims.reduce((total, item) => total + item.cents, 0);
    const remainingCents = packet.totalCents - claimedSum;
    if (remainingShares <= 0 || remainingCents <= 0) throw new Error('群红包已领完或已退回');
    const maxCents = remainingCents - (remainingShares - 1);
    if (maxCents < 1) throw new Error('群红包剩余金额数据无效');
    if (remainingShares === 1) return remainingCents;

    if (packet.mode === 'equal') {
        const base = Math.floor(packet.totalCents / packet.count);
        const remainder = packet.totalCents % packet.count;
        const planned = base + (packet.claims.length < remainder ? 1 : 0);
        return Math.min(Math.max(planned, 1), maxCents);
    }

    let hash = 2166136261;
    const seed = `${group.id}:${message.id}:${packet.claims.length}:${message.author}`;
    for (let index = 0; index < seed.length; index += 1) {
        hash ^= seed.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    hash >>>= 0;
    const fraction = hash / 0x100000000;
    return 1 + Math.floor(fraction * maxCents);
}

function creditGroupMember(data, name, cents, peer, kind, now) {
    const account = ensureWalletAccount(data, name);
    const wallet = normalizeWallet(account);
    if (account.identity) {
        const next = wallet.balanceCents + cents;
        if (!Number.isSafeInteger(next)) throw new Error('余额过大，超出可处理范围');
        wallet.balanceCents = next;
    } else {
        const next = wallet.deferredCents - cents;
        if (!Number.isSafeInteger(next)) throw new Error('待结算金额过大，超出可处理范围');
        wallet.deferredCents = next;
    }
    writeWallet(account, wallet);
    addLedger(account, kind, peer, cents, now);
    return account;
}

function appendClaimNotice(current, group, claimant, sender, packet, claims, refundedCents, batchId) {
    const justClaimed = claims.at(-1)?.cents || 0;
    const remaining = packet.count - claims.length;
    let text = `领取了${sender}的${packetModeLabel(packet.mode)}红包 ¥${yuan(justClaimed)}；已领 ${claims.length}/${packet.count} 份`;
    if (refundedCents > 0) {
        text += `；剩余 ${remaining} 份已无人可领，¥${yuan(refundedCents)} 已退回${sender}`;
    } else if (remaining === 0) {
        text += '；红包已领完';
    } else {
        text += `；剩余 ${remaining} 份`;
    }
    const extra = { system: true, audience: group.members.filter(name => packet.audience.includes(name)) };
    if (batchId) extra.batchId = batchId;
    return appendPacketMessage(current, group, claimant, text, extra);
}

function claimPacket(data, group, message, claimant, { batchId = '', ai = false } = {}) {
    const current = activeAccount(data);
    if (!current) throw new Error('请先登录微信');
    requireAppender();
    if (!message || typeof message !== 'object') throw new Error('群红包消息不存在');

    const packet = normalizeGroupPacket(message.packet);
    if (!packet || !packet.audience.includes(message.author)) throw new Error('群红包数据无效');
    const sender = message.author;
    const members = uniqueMembers(group.members);
    const memberSet = new Set(members);
    const claimedNames = new Set(packet.claims.map(item => item.name));
    const eligible = packet.audience.filter(name => (
        memberSet.has(name) && name !== sender && !claimedNames.has(name)
    ));
    const open = packet.refundedCents === 0 && packet.claims.length < packet.count;

    if (claimant === sender) {
        throw new Error('不能领取自己发送的群红包');
    }
    if (!open) throw new Error('群红包已领完或已退回');
    if (ai && claimant === current.name) throw new Error('不能替当前登录人领取群红包');
    if (!memberSet.has(claimant)) throw new Error('领取人不在当前群聊中');
    if (!packet.audience.includes(claimant)) throw new Error('领取人不在红包发送时的群成员范围内');
    if (claimedNames.has(claimant)) throw new Error('每位群成员只能领取一份');
    if (!eligible.includes(claimant)) throw new Error('当前没有可领取的份额');

    const cents = computeClaimCents(group, message, packet);
    const claims = [...packet.claims, { name: claimant, cents }];
    const claimedSum = claims.reduce((total, item) => total + item.cents, 0);
    const remainingCents = packet.totalCents - claimedSum;
    const remainingShares = packet.count - claims.length;
    const eligibleAfter = packet.audience.filter(name => (
        memberSet.has(name) && name !== message.author && !claims.some(item => item.name === name)
    ));
    const refundedCents = remainingShares > 0 && eligibleAfter.length === 0 ? remainingCents : 0;
    if (remainingShares === 0 && remainingCents !== 0) throw new Error('群红包金额分配异常');
    if (refundedCents > 0 && (remainingCents <= 0 || remainingShares <= 0)) throw new Error('群红包退款金额异常');

    const nextPacket = normalizeGroupPacket({
        ...packet,
        claims,
        refundedCents: packet.refundedCents + refundedCents,
    });
    if (!nextPacket) throw new Error('群红包领取结果无效');

    const now = Date.now();
    const walletState = snapshotWalletState(data);
    const appendState = snapshotAppendState(current, group);
    const previousPacket = message.packet;
    try {
        creditGroupMember(data, claimant, cents, ledgerPeer(group), '收入', now);
        if (refundedCents > 0) {
            creditGroupMember(data, sender, refundedCents, ledgerPeer(group), '退款', now);
        }
        message.packet = nextPacket;
        appendClaimNotice(current, group, claimant, sender, packet, claims, refundedCents, batchId);
        return cents;
    } catch (error) {
        restoreWalletState(data, walletState);
        restoreAppendState(current, group, appendState);
        message.packet = previousPacket;
        throw error;
    }
}

export function claimGroupPacket(data, id, messageId) {
    const current = activeAccount(data);
    if (!current) throw new Error('请先登录微信');
    const group = findVisibleGroup(data, current, id);
    if (!group) throw new Error('群聊不存在或当前账号不在群内');
    const message = Array.isArray(group.messages)
        ? group.messages.find(item => item?.id === messageId)
        : null;
    if (!message) throw new Error('群红包消息不存在');
    return claimPacket(data, group, message, current.name);
}

export function sendAiGroupPacket(data, groupId, rawPacket, { batchId = '' } = {}) {
    const current = activeAccount(data);
    if (!current) throw new Error('请先登录微信');
    const group = findVisibleGroup(data, current, groupId);
    if (!group) throw new Error('群聊不存在或当前账号不在群内');
    requireAppender();
    if (!isObject(rawPacket)) throw new Error('AI 群红包参数不完整');
    const author = cleanText(rawPacket.author, MAX_MEMBER_NAME_CHARS);
    const members = uniqueMembers(group.members);
    if (!author || !members.includes(author)) throw new Error('发红包的成员不在当前群聊中');
    if (author === current.name) throw new Error('AI 不能替当前登录人发群红包');
    const others = members.filter(name => name !== author);
    const options = validatePacketOptions(rawPacket, others.length);
    const packet = makePacket(group, options);
    const now = Date.now();
    const walletState = snapshotWalletState(data);
    const appendState = snapshotAppendState(current, group);
    const sender = ensureWalletAccount(data, author);
    try {
        const logged = Boolean(sender.identity);
        const wallet = normalizeWallet(sender);
        if (logged) {
            if (wallet.balanceCents < packet.totalCents) {
                throw new Error(`群成员${author}微信余额不足，无法发送群红包`);
            }
            wallet.balanceCents -= packet.totalCents;
        } else {
            const next = wallet.deferredCents + packet.totalCents;
            if (!Number.isSafeInteger(next)) throw new Error('待结算金额过大，超出可处理范围');
            wallet.deferredCents = next;
        }
        writeWallet(sender, wallet);
        addLedger(sender, '支出', ledgerPeer(group), packet.totalCents, now);
        const text = packetMessageText(packet);
        const extra = { packet };
        if (batchId) extra.batchId = batchId;
        return appendPacketMessage(current, group, author, text, extra);
    } catch (error) {
        restoreWalletState(data, walletState);
        restoreAppendState(current, group, appendState);
        throw error;
    }
}

export function claimAiGroupPacket(data, groupId, messageId, author, { batchId = '' } = {}) {
    const current = activeAccount(data);
    if (!current) throw new Error('请先登录微信');
    const group = findVisibleGroup(data, current, groupId);
    if (!group) throw new Error('群聊不存在或当前账号不在群内');
    const claimant = cleanText(author, MAX_MEMBER_NAME_CHARS);
    if (!claimant || claimant === current.name) throw new Error('AI 不能替当前登录人领取群红包');
    const message = Array.isArray(group.messages)
        ? group.messages.find(item => item?.id === messageId)
        : null;
    if (!message) throw new Error('群红包消息不存在');
    return claimPacket(data, group, message, claimant, { batchId, ai: true });
}

export function settleUnclaimableGroupPackets(data, groupId = '') {
    const current = activeAccount(data);
    if (!current || !Array.isArray(data.wechatGroups)) return 0;
    const requestedId = cleanText(groupId, 100);
    const groups = requestedId
        ? data.wechatGroups.filter(group => group?.id === requestedId)
        : data.wechatGroups.filter(group => (
            group && Array.isArray(group.members) && group.members.includes(current.name)
        ));
    if (!groups.length) return 0;
    requireAppender();

    const walletState = snapshotWalletState(data);
    const appendStates = new Map(groups.map(group => [group, snapshotAppendState(current, group)]));
    const packetStates = new Map();
    for (const group of groups) {
        for (const message of Array.isArray(group.messages) ? group.messages : []) {
            if (message && typeof message === 'object') packetStates.set(message, message.packet);
        }
    }
    let refundedTotal = 0;
    try {
        for (const group of groups) {
            const members = uniqueMembers(group.members);
            const memberSet = new Set(members);
            for (const message of Array.isArray(group.messages) ? group.messages : []) {
                if (!message || typeof message !== 'object') continue;
                const packet = normalizeGroupPacket(message.packet);
                if (!packet || !packet.audience.includes(message.author)) continue;
                if (packet.refundedCents > 0 || packet.claims.length >= packet.count) continue;
                const claimedNames = new Set(packet.claims.map(item => item.name));
                const eligible = packet.audience.filter(name => (
                    memberSet.has(name) && name !== message.author && !claimedNames.has(name)
                ));
                if (eligible.length) continue;
                const claimedSum = packet.claims.reduce((total, item) => total + item.cents, 0);
                const refund = packet.totalCents - claimedSum;
                if (refund <= 0) continue;
                const nextPacket = normalizeGroupPacket({ ...packet, refundedCents: refund });
                if (!nextPacket) continue;
                const now = Date.now();
                creditGroupMember(data, message.author, refund, ledgerPeer(group), '退款', now);
                message.packet = nextPacket;
                const remaining = packet.count - packet.claims.length;
                const text = `发出的${packetModeLabel(packet.mode)}红包剩余 ${remaining} 份已无人可领，¥${yuan(refund)} 已退回发送者`;
                const audience = members.filter(name => packet.audience.includes(name));
                appendPacketMessage(current, group, message.author, text, { system: true, audience });
                refundedTotal += refund;
            }
        }
        return refundedTotal;
    } catch (error) {
        restoreWalletState(data, walletState);
        for (const group of groups) restoreAppendState(current, group, appendStates.get(group));
        for (const [message, packet] of packetStates) message.packet = packet;
        throw error;
    }
}
