const MAX_LEDGER = 100;

let fallbackSequence = 0;

function isObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function makeWalletId() {
    try {
        const id = globalThis.crypto?.randomUUID?.();
        if (id) return id;
    } catch {
        // Fall back when crypto is unavailable.
    }
    fallbackSequence += 1;
    return `wallet-${Date.now().toString(36)}-${fallbackSequence.toString(36)}`;
}

function cleanText(value, maxLength) {
    if (value === null || value === undefined) return '';
    return String(value).trim().slice(0, maxLength);
}

function safeInteger(value) {
    const number = typeof value === 'string' && value.trim() ? Number(value) : value;
    return typeof number === 'number' && Number.isSafeInteger(number) ? number : null;
}

function timestamp(value) {
    const number = safeInteger(value);
    return number !== null && number > 0 ? number : 0;
}

export function addLedger(account, kind, peer, cents, createdAt) {
    if (!Array.isArray(account.ledger)) account.ledger = [];
    account.ledger.unshift({
        id: makeWalletId(),
        kind,
        peer: cleanText(peer, 80),
        cents,
        createdAt: timestamp(createdAt) || Date.now(),
    });
    if (account.ledger.length > MAX_LEDGER) account.ledger.length = MAX_LEDGER;
}

function ensureWallet(account) {
    if (!isObject(account)) throw new Error('找不到微信账号');
    const wallet = normalizeWallet(account);
    account.balanceCents = wallet.balanceCents;
    account.debtCents = wallet.debtCents;
    account.deferredCents = wallet.deferredCents;
    account.ledger = wallet.ledger;
    return account;
}

function activeAccount(data) {
    if (!data || !Array.isArray(data.wechatAccounts)) return null;
    return data.wechatAccounts.find(account => (
        account?.name === data.activeWechatName && Boolean(account?.identity)
    )) || null;
}

function threadKey(context, name) {
    return name === String(context?.name2 ?? '').trim() ? '__main__' : `peer:${name}`;
}

function threadFor(account, context, peerName) {
    const key = threadKey(context, peerName);
    if (key === '__main__') return Array.isArray(account?.phoneMessages) ? account.phoneMessages : null;
    const messages = account?.wechatThreads?.[key];
    return Array.isArray(messages) ? messages : null;
}

function findMessage(data, current, context, peerName, messageId) {
    if (typeof messageId !== 'string' || !messageId) return null;
    const list = threadFor(current, context, peerName);
    return list?.find(message => message?.id === messageId) || null;
}

function peerAccount(data, peerName) {
    return data.wechatAccounts.find(account => account?.name === peerName) || null;
}

export function normalizeWallet(raw) {
    const source = isObject(raw) ? raw : {};
    const rawBalance = safeInteger(source.balanceCents);
    const rawDebt = safeInteger(source.debtCents);
    const rawDeferred = safeInteger(source.deferredCents);
    const balanceCents = rawBalance !== null && rawBalance >= 0 ? rawBalance : 0;
    const debtCents = rawDebt !== null && rawDebt >= 0 ? rawDebt : 0;
    const deferredCents = rawDeferred !== null ? rawDeferred : 0;
    const ledger = [];
    if (Array.isArray(source.ledger)) {
        for (const item of source.ledger) {
            if (ledger.length >= MAX_LEDGER) break;
            if (!isObject(item)) continue;
            const kind = cleanText(item.kind, 24);
            const cents = safeInteger(item.cents);
            if (!kind || cents === null || cents <= 0) continue;
            ledger.push({
                id: cleanText(item.id, 100) || makeWalletId(),
                kind,
                peer: cleanText(item.peer, 80),
                cents,
                createdAt: timestamp(item.createdAt),
            });
        }
    }
    return { balanceCents, debtCents, deferredCents, ledger };
}

export function toCents(value, allowZero = false) {
    if (typeof value !== 'string' || !/^\d+(?:\.\d{1,2})?$/.test(value)) {
        throw new Error('金额格式不正确，请填写以元为单位且最多两位小数的数字');
    }
    const [whole, fraction = ''] = value.split('.');
    const cents = BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2));
    if (cents > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('金额过大，超出可处理范围');
    if (!allowZero && cents === 0n) throw new Error('金额必须大于 0');
    return Number(cents);
}

export function yuan(cents) {
    if (!Number.isSafeInteger(cents)) throw new Error('金额必须是整数分');
    const sign = cents < 0 ? '-' : '';
    const absolute = Math.abs(cents);
    return `${sign}${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, '0')}`;
}

export function openWallet(account, initialCents) {
    const wallet = ensureWallet(account);
    if (initialCents !== null && (!Number.isSafeInteger(initialCents) || initialCents < 0)) {
        throw new Error('初始余额必须是整数分或 null');
    }
    const opening = initialCents === null ? wallet.balanceCents : initialCents;
    const adjusted = opening - wallet.deferredCents;
    if (!Number.isSafeInteger(adjusted)) throw new Error('余额过大，超出可处理范围');
    const borrowed = adjusted < 0 ? -adjusted : 0;
    if (!Number.isSafeInteger(wallet.debtCents + borrowed)) throw new Error('欠款过大，超出可处理范围');
    wallet.balanceCents = adjusted < 0 ? 0 : adjusted;
    wallet.deferredCents = 0;
    if (borrowed > 0) {
        wallet.debtCents += borrowed;
        addLedger(wallet, '贷呗借款', '贷呗', borrowed, Date.now());
    }
    return wallet;
}

export function repay(account, cents) {
    const wallet = ensureWallet(account);
    if (!Number.isSafeInteger(cents) || cents <= 0) throw new Error('还款金额必须是大于 0 的整数分');
    if (wallet.debtCents <= 0) throw new Error('当前没有需要偿还的贷呗欠款');
    if (wallet.balanceCents < cents) throw new Error('微信余额不足，无法还款');
    const paid = Math.min(cents, wallet.debtCents);
    wallet.balanceCents -= paid;
    wallet.debtCents -= paid;
    addLedger(wallet, '贷呗还款', '贷呗', paid, Date.now());
    return paid;
}

export function spendBalance(account, cents, borrow = false, createdAt = Date.now()) {
    if (!isObject(account)) throw new Error('找不到微信账号');
    if (!Number.isSafeInteger(cents) || cents <= 0) {
        throw new Error('支出金额必须是大于 0 的整数分');
    }
    const wallet = normalizeWallet(account);
    const paidFromBalance = Math.min(wallet.balanceCents, cents);
    const borrowed = cents - paidFromBalance;
    if (borrowed > 0 && borrow !== true) {
        throw new Error(`微信余额不足，还差 ¥${yuan(borrowed)}`);
    }
    if (!Number.isSafeInteger(wallet.debtCents + borrowed)) {
        throw new Error('欠款过大，超出可处理范围');
    }

    account.balanceCents = wallet.balanceCents - paidFromBalance;
    account.debtCents = wallet.debtCents + borrowed;
    account.deferredCents = wallet.deferredCents;
    account.ledger = wallet.ledger;
    if (borrowed > 0) {
        addLedger(account, '贷呗借款', '贷呗', borrowed, createdAt);
    }
    return borrowed;
}

export function payMessage(data, context, peerName, message, borrow = false) {
    const name = cleanText(peerName, 80);
    const current = activeAccount(data);
    if (!current) throw new Error('请先登录微信');
    if (!name) throw new Error('找不到好友的微信账号');
    if (name === current.name) throw new Error('不能给自己发红包或转账');
    if (!isObject(message) || !['redpacket', 'transfer'].includes(message.kind)) {
        throw new Error('仅支持红包和转账结算');
    }
    if (message.meta?.payable !== true) throw new Error('这条消息不是新版可结算款项');
    if (message.meta?.claimed === true) throw new Error('这笔款项已经领取');
    const cents = toCents(message.meta?.amount);
    const peer = peerAccount(data, name);
    const createdAt = timestamp(message.createdAt) || Date.now();

    if (message.role === 'user') {
        spendBalance(current, cents, borrow, createdAt);
        addLedger(current, '支出', name, cents, createdAt);
        return;
    }

    if (message.role !== 'assistant') throw new Error('无法识别付款方');
    if (!peer) throw new Error('找不到好友的微信账号');
    const wallet = ensureWallet(peer);
    if (!peer.identity) {
        if (!Number.isSafeInteger(wallet.deferredCents + cents)) {
            throw new Error('待结算金额过大，超出可处理范围');
        }
        wallet.deferredCents += cents;
    } else {
        if (wallet.balanceCents < cents) throw new Error('好友微信余额不足，无法完成付款');
        wallet.balanceCents -= cents;
    }
    addLedger(wallet, '支出', current.name, cents, createdAt);
}

export function claimMessage(data, context, peerName, messageId, byPeer = false) {
    const name = cleanText(peerName, 80);
    const current = activeAccount(data);
    if (!current) throw new Error('请先登录微信');
    if (!name) throw new Error('找不到好友的微信账号');
    if (name === current.name) throw new Error('不能领取自己发送的款项');

    const message = findMessage(data, current, context, name, messageId);
    if (!message) throw new Error('消息不存在或已删除');
    if (!['redpacket', 'transfer'].includes(message.kind)) throw new Error('这条消息不能结算');
    if (message.meta?.payable !== true) throw new Error('旧版微信消息不能结算');
    if (message.meta?.claimed === true) throw new Error('这笔款项已经领取');
    if (message.role !== 'user' && message.role !== 'assistant') throw new Error('无法识别付款方');

    const currentPays = message.role === 'user';
    if (Boolean(byPeer) !== currentPays) throw new Error('不能自己领取自己发送的款项');

    const peer = peerAccount(data, name);
    const peerCopy = peer ? findMessage(data, peer, context, current.name, messageId) : null;
    if (peerCopy?.meta?.claimed === true) throw new Error('这笔款项已经领取');

    const cents = toCents(message.meta?.amount);
    const recipient = byPeer ? peer : current;
    if (!recipient) throw new Error('找不到好友的微信账号');
    const wallet = ensureWallet(recipient);
    const fromName = byPeer ? current.name : name;
    if (recipient.identity) {
        if (!Number.isSafeInteger(wallet.balanceCents + cents)) {
            throw new Error('余额过大，超出可处理范围');
        }
        wallet.balanceCents += cents;
    } else {
        if (!Number.isSafeInteger(wallet.deferredCents - cents)) {
            throw new Error('待结算金额过大，超出可处理范围');
        }
        wallet.deferredCents -= cents;
    }
    addLedger(wallet, '收入', fromName, cents, Date.now());

    message.meta = { ...message.meta, claimed: true };
    if (peerCopy && peerCopy !== message) peerCopy.meta = { ...peerCopy.meta, claimed: true };
}
