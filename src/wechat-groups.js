import { activeAccount } from './accounts.js';
import { estimateVoiceSeconds, serializeWechatMessage } from './phone-chat.js';
import {
    MAX_WECHAT_GROUPS,
    MAX_WECHAT_GROUP_ANNOUNCEMENT_CHARS,
    MAX_WECHAT_GROUP_MEMBERS,
    MAX_WECHAT_GROUP_MESSAGES,
    MAX_WECHAT_GROUP_MESSAGE_CHARS,
    MAX_WECHAT_GROUP_NAME_CHARS,
    makeId,
} from './store.js';
import {
    normalizeGroupPacket,
    setGroupPacketAppender,
    settleUnclaimableGroupPackets,
} from './wechat-packets.js';

const MAX_MEMBER_NAME_CHARS = 60;
const MAX_GROUP_ID_CHARS = 100;

function cleanText(value, maxLength) {
    if (value === null || value === undefined) return '';
    return String(value).trim().slice(0, maxLength);
}

function isRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function uniqueNames(value, maxItems = Number.MAX_SAFE_INTEGER) {
    if (!Array.isArray(value)) return [];
    const out = [];
    const seen = new Set();
    for (const raw of value) {
        if (typeof raw !== 'string') continue;
        const name = cleanText(raw, MAX_MEMBER_NAME_CHARS);
        if (!name || seen.has(name)) continue;
        seen.add(name);
        out.push(name);
        if (out.length >= maxItems) break;
    }
    return out;
}

function requireAccount(data) {
    const account = data && Array.isArray(data.wechatAccounts) ? activeAccount(data) : null;
    if (!account) throw new Error('请先登录微信');
    return account;
}

function ensureGroups(data) {
    if (!Array.isArray(data.wechatGroups)) data.wechatGroups = [];
    return data.wechatGroups;
}

function setOwnEntry(target, key, value) {
    Object.defineProperty(target, key, {
        value,
        enumerable: true,
        configurable: true,
        writable: true,
    });
}

function deleteOwnEntry(target, key) {
    if (Object.hasOwn(target, key)) Reflect.deleteProperty(target, key);
}

function isOpenPacketMessage(message) {
    const packet = message?.packet;
    return Boolean(packet
        && packet.refundedCents === 0
        && Array.isArray(packet.claims)
        && packet.claims.length < packet.count);
}

function trimGroupMessages(group) {
    const cutoff = Math.max(0, group.messages.length - MAX_WECHAT_GROUP_MESSAGES);
    group.messages = group.messages.filter((message, index) => (
        index >= cutoff || isOpenPacketMessage(message)
    ));
}

function ensureGroupState(group) {
    if (!isRecord(group)) return null;
    group.members = uniqueNames(group.members, MAX_WECHAT_GROUP_MEMBERS);
    const owner = cleanText(group.owner, MAX_MEMBER_NAME_CHARS);
    group.owner = group.members.includes(owner) ? owner : (group.members[0] || '');
    group.admins = uniqueNames(group.admins, MAX_WECHAT_GROUP_MEMBERS)
        .filter(name => name !== group.owner && group.members.includes(name));
    group.announcement = typeof group.announcement === 'string'
        ? cleanText(group.announcement, MAX_WECHAT_GROUP_ANNOUNCEMENT_CHARS)
        : '';
    if (!Array.isArray(group.messages)) group.messages = [];
    if (!isRecord(group.unread)) group.unread = {};
    for (const message of group.messages) {
        if (!isRecord(message)) continue;
        if (!Array.isArray(message.audience)) {
            message.audience = Array.isArray(message.packet?.audience)
                ? uniqueNames(message.packet.audience, MAX_WECHAT_GROUP_MEMBERS)
                : group.members.slice();
        }
        if (!Object.hasOwn(message, 'generated')) {
            if (message.system === true) {
                message.generated = false;
            } else {
                message.generated = true;
                if (!message.batchId && message.id) message.batchId = message.id;
            }
        }
    }
    return group;
}

function adjustUnread(group, author, delta, audience = null) {
    if (!isRecord(group.unread)) group.unread = {};
    const audienceSet = Array.isArray(audience) ? new Set(audience) : null;
    for (const member of group.members) {
        if (!member || member === author) continue;
        if (audienceSet && !audienceSet.has(member)) continue;
        const current = Object.hasOwn(group.unread, member) && Number.isInteger(group.unread[member])
            ? Math.max(0, group.unread[member])
            : 0;
        const next = Math.max(0, Math.min(MAX_WECHAT_GROUP_MESSAGES, current + delta));
        if (next > 0) setOwnEntry(group.unread, member, next);
        else deleteOwnEntry(group.unread, member);
    }
}

function queueGroupEvent(account, group, author, content, id, audience = group.members.slice()) {
    if (!isRecord(account)) throw new Error('群聊事件账号无效');
    if (!Array.isArray(account.pendingEvents)) account.pendingEvents = [];
    const groupName = cleanText(group.name, MAX_WECHAT_GROUP_NAME_CHARS)
        || cleanText(group.members.join('、'), MAX_WECHAT_GROUP_NAME_CHARS);
    account.pendingEvents.push({
        id,
        peer: '',
        groupId: group.id,
        groupName,
        text: `${author}：${content}`,
        audience: uniqueNames(audience, MAX_WECHAT_GROUP_MEMBERS),
    });
}

function snapshotPendingGroupEvents(account, group) {
    if (!Array.isArray(account?.pendingEvents)) return;
    for (const event of account.pendingEvents) {
        if (!isRecord(event) || event.groupId !== group.id) continue;
        if (!event.groupName) event.groupName = group.name;
        if (!Array.isArray(event.audience)) event.audience = group.members.slice();
    }
}

function findVisibleGroup(data, account, id) {
    const groups = ensureGroups(data);
    const raw = groups.find(item => item?.id === id) ?? null;
    const group = ensureGroupState(raw);
    if (group && group.members.includes(account.name)) return group;
    return null;
}

export function appendGroupMessage(account, group, author, text, extra = {}) {
    if (!isRecord(account)) throw new Error('群聊消息账号无效');
    if (!ensureGroupState(group)) throw new Error('群聊不存在');
    const speaker = cleanText(author, MAX_MEMBER_NAME_CHARS);
    const body = cleanText(text, MAX_WECHAT_GROUP_MESSAGE_CHARS);
    if (!speaker) throw new Error('群消息缺少发言人');
    if (!body) throw new Error('群消息不能为空');

    const options = isRecord(extra) ? extra : {};
    const system = options.system === true;
    const generated = options.generated === true;
    if (!system && !group.members.includes(speaker)) throw new Error('群消息只能由群内成员发出');

    let packet = null;
    if (options.packet !== undefined && options.packet !== null) {
        packet = normalizeGroupPacket(options.packet);
        if (!packet || !group.members.includes(speaker) || !packet.audience.includes(speaker)) {
            throw new Error('群红包数据无效');
        }
        if (packet.audience.some(name => !group.members.includes(name))) {
            throw new Error('群红包可见成员无效');
        }
    }

    let audience = Array.isArray(options.audience)
        ? uniqueNames(options.audience, MAX_WECHAT_GROUP_MEMBERS)
        : group.members.slice();
    if (packet) audience = packet.audience.slice();

    const message = {
        id: makeId(),
        author: speaker,
        text: body,
        createdAt: Date.now(),
        audience,
        generated,
    };
    if (system) message.system = true;
    if (!system && !packet && options.kind === 'voice') {
        message.kind = 'voice';
        message.meta = { seconds: options.meta?.seconds || estimateVoiceSeconds(body) };
    }
    if (!system && !packet && options.kind === 'pat') {
        const target = options.meta?.target;
        if (!group.members.includes(target)) throw new Error('拍一拍的对象已经离群');
        message.kind = 'pat';
        message.meta = { target };
        message.text = `${speaker}拍了拍“${target}”`;
    }
    const batchId = cleanText(options.batchId, MAX_GROUP_ID_CHARS);
    if (batchId) message.batchId = batchId;
    if (packet) message.packet = packet;

    group.messages.push(message);
    trimGroupMessages(group);
    adjustUnread(group, speaker, 1, message.audience);
    if (options.queue !== false) {
        const content = message.kind ? serializeWechatMessage(message) : body;
        queueGroupEvent(account, group, speaker, content, message.id, message.audience);
    }
    return message;
}

export function groupRole(group, name) {
    const member = cleanText(name, MAX_MEMBER_NAME_CHARS);
    if (!member || !isRecord(group)) return '群成员';
    const members = Array.isArray(group.members) ? group.members : [];
    const owner = cleanText(group.owner, MAX_MEMBER_NAME_CHARS) || cleanText(members[0], MAX_MEMBER_NAME_CHARS);
    if (owner && owner === member) return '群主';
    return Array.isArray(group.admins) && group.admins.includes(member) ? '管理员' : '群成员';
}

function roleRank(role) {
    if (role === '群主') return 3;
    if (role === '管理员') return 2;
    return 1;
}

function requireManager(group, account, ownerOnly = false) {
    const role = groupRole(group, account.name);
    if (ownerOnly ? role !== '群主' : !['群主', '管理员'].includes(role)) {
        throw new Error(ownerOnly ? '只有群主可以执行此操作' : '只有群主或管理员可以执行此操作');
    }
}

function cleanInviteNames(value, existing) {
    if (!Array.isArray(value)) throw new Error('邀请成员格式无效');
    const present = new Set(existing);
    const names = uniqueNames(value, MAX_WECHAT_GROUP_MEMBERS);
    return names.filter(name => !present.has(name));
}

export function createWechatGroup(data, name, memberNames) {
    const current = requireAccount(data);
    if (!Array.isArray(memberNames)) throw new Error('群成员格式无效');
    const groups = ensureGroups(data);
    if (groups.length >= MAX_WECHAT_GROUPS) throw new Error(`每段主聊天最多可建 ${MAX_WECHAT_GROUPS} 个微信群`);

    const members = [current.name];
    const seen = new Set(members);
    for (const rawName of memberNames) {
        if (typeof rawName !== 'string') continue;
        const memberName = cleanText(rawName, MAX_MEMBER_NAME_CHARS);
        if (!memberName || seen.has(memberName)) continue;
        seen.add(memberName);
        members.push(memberName);
    }
    if (members.length > MAX_WECHAT_GROUP_MEMBERS) {
        throw new Error(`微信群聊成员不能超过${MAX_WECHAT_GROUP_MEMBERS}人`);
    }
    if (members.length < 3) throw new Error('微信群聊除发起者外至少需要两位成员');

    const groupName = cleanText(name, MAX_WECHAT_GROUP_NAME_CHARS)
        || cleanText(members.join('、'), MAX_WECHAT_GROUP_NAME_CHARS);
    const group = {
        id: makeId(),
        name: groupName,
        members,
        owner: current.name,
        admins: [],
        announcement: '',
        createdAt: Date.now(),
        messages: [],
        unread: {},
    };
    groups.push(group);
    queueGroupEvent(current, group, current.name, '创建了群聊', group.id, group.members);
    return group;
}

export function sendGroupMessage(data, id, text, { kind, meta } = {}) {
    const current = requireAccount(data);
    const group = findVisibleGroup(data, current, cleanText(id, MAX_GROUP_ID_CHARS));
    if (!group) throw new Error('群聊不存在或当前账号不在群内');
    const body = cleanText(text, MAX_WECHAT_GROUP_MESSAGE_CHARS);
    if (!body) throw new Error('群消息不能为空');
    return appendGroupMessage(current, group, current.name, body, { kind, meta });
}

export function applyGroupReplies(data, groups) {
    const current = data && Array.isArray(data.wechatAccounts) ? activeAccount(data) : null;
    if (!current || !Array.isArray(data.wechatGroups) || !Array.isArray(groups)) return 0;

    let applied = 0;
    const batchIds = new Map();
    for (const entry of groups) {
        if (!isRecord(entry) || !Array.isArray(entry.messages)) continue;
        const group = findVisibleGroup(data, current, cleanText(entry.id, MAX_GROUP_ID_CHARS));
        if (!group) continue;
        const members = new Set(group.members);
        for (const raw of entry.messages) {
            if (!isRecord(raw) || typeof raw.author !== 'string' || typeof raw.text !== 'string') continue;
            const author = cleanText(raw.author, MAX_MEMBER_NAME_CHARS);
            const body = cleanText(raw.text, MAX_WECHAT_GROUP_MESSAGE_CHARS);
            if (!author || !body || author === current.name || !members.has(author)) continue;
            let batchId = batchIds.get(group.id);
            if (!batchId) {
                batchId = makeId();
                batchIds.set(group.id, batchId);
            }
            appendGroupMessage(current, group, author, body, { generated: true, batchId, kind: raw.kind, meta: raw.meta });
            applied += 1;
        }
    }
    return applied;
}

export function manageGroup(data, id, action, value) {
    const current = requireAccount(data);
    const group = findVisibleGroup(data, current, cleanText(id, MAX_GROUP_ID_CHARS));
    if (!group) throw new Error('群聊不存在或当前账号不在群内');
    const operation = cleanText(action, 24);

    if (operation === 'rename') {
        requireManager(group, current);
        const name = cleanText(value, MAX_WECHAT_GROUP_NAME_CHARS);
        if (!name) throw new Error('群名不能为空');
        snapshotPendingGroupEvents(current, group);
        group.name = name;
        appendGroupMessage(current, group, current.name, `将群名修改为「${name}」`, { system: true });
        return group;
    }

    if (operation === 'announce') {
        requireManager(group, current);
        const announcement = cleanText(value, MAX_WECHAT_GROUP_ANNOUNCEMENT_CHARS);
        snapshotPendingGroupEvents(current, group);
        group.announcement = announcement;
        const text = announcement ? `发布群公告：${announcement}` : '清空了群公告';
        appendGroupMessage(current, group, current.name, text, { system: true });
        return group;
    }

    if (operation === 'invite') {
        const added = cleanInviteNames(value, group.members);
        if (!added.length) throw new Error('请选择尚未入群的成员');
        if (group.members.length + added.length > MAX_WECHAT_GROUP_MEMBERS) {
            throw new Error(`微信群聊成员不能超过${MAX_WECHAT_GROUP_MEMBERS}人`);
        }
        snapshotPendingGroupEvents(current, group);
        group.members.push(...added);
        settleUnclaimableGroupPackets(data, group.id);
        appendGroupMessage(
            current,
            group,
            current.name,
            `邀请 ${added.join('、')} 加入群聊`,
            { system: true, audience: group.members },
        );
        return group;
    }

    if (operation === 'kick') {
        requireManager(group, current);
        const target = cleanText(value, MAX_MEMBER_NAME_CHARS);
        if (!target || !group.members.includes(target)) throw new Error('要移出的成员不在群内');
        if (roleRank(groupRole(group, current.name)) <= roleRank(groupRole(group, target))) {
            throw new Error('只能移出级别更低的群成员');
        }
        snapshotPendingGroupEvents(current, group);
        group.members = group.members.filter(name => name !== target);
        group.admins = group.admins.filter(name => name !== target);
        deleteOwnEntry(group.unread, target);
        settleUnclaimableGroupPackets(data, group.id);
        appendGroupMessage(
            current,
            group,
            current.name,
            `将 ${target} 移出了群聊`,
            { system: true, audience: group.members },
        );
        return group;
    }

    if (operation === 'admin') {
        requireManager(group, current, true);
        const target = cleanText(value, MAX_MEMBER_NAME_CHARS);
        if (!target || !group.members.includes(target) || target === group.owner) {
            throw new Error('只能设置其他群成员为管理员');
        }
        snapshotPendingGroupEvents(current, group);
        const isAdmin = group.admins.includes(target);
        if (isAdmin) group.admins = group.admins.filter(name => name !== target);
        else group.admins = [...group.admins, target];
        appendGroupMessage(
            current,
            group,
            current.name,
            isAdmin ? `取消 ${target} 的管理员身份` : `将 ${target} 设为管理员`,
            { system: true },
        );
        return group;
    }

    if (operation === 'transferAdmin') {
        const index = group.admins.indexOf(current.name);
        if (index < 0) throw new Error('只有管理员能转让自己的管理权限');
        const target = cleanText(value, MAX_MEMBER_NAME_CHARS);
        if (!group.members.includes(target) || groupRole(group, target) !== '群成员') {
            throw new Error('只能转让给本群普通成员');
        }
        snapshotPendingGroupEvents(current, group);
        group.admins[index] = target;
        appendGroupMessage(current, group, current.name, `将管理员身份转让给 ${target}`, { system: true });
        return group;
    }

    if (operation === 'transfer') {
        requireManager(group, current, true);
        const target = cleanText(value, MAX_MEMBER_NAME_CHARS);
        if (!target || !group.members.includes(target) || target === current.name) {
            throw new Error('只能将群主转让给其他群成员');
        }
        snapshotPendingGroupEvents(current, group);
        group.owner = target;
        group.admins = group.admins.filter(name => name !== target);
        appendGroupMessage(
            current,
            group,
            current.name,
            `将群主转让给 ${target}`,
            { system: true },
        );
        return group;
    }

    if (operation === 'leave') {
        snapshotPendingGroupEvents(current, group);
        const previousOwner = group.owner;
        group.members = group.members.filter(name => name !== current.name);
        group.admins = group.admins.filter(name => name !== current.name);
        deleteOwnEntry(group.unread, current.name);
        let nextOwner = '';
        if (previousOwner === current.name && group.members.length) {
            nextOwner = group.admins[0] || group.members[0];
            group.owner = nextOwner;
            group.admins = group.admins.filter(name => name !== nextOwner);
        }
        settleUnclaimableGroupPackets(data, group.id);
        const text = nextOwner
            ? `退出了群聊，群主自动转给 ${nextOwner}`
            : '退出了群聊';
        appendGroupMessage(
            current,
            group,
            current.name,
            text,
            { system: true, audience: group.members },
        );
        if (!group.members.length) {
            data.wechatGroups = ensureGroups(data).filter(item => item.id !== group.id);
            return null;
        }
        return group;
    }

    throw new Error('不支持的群管理操作');
}

setGroupPacketAppender(appendGroupMessage);
