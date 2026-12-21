import { MAX_WECHAT_THREADS, normalizePrepared } from './store.js';

// All identities and messages belong to one story's chat metadata.
export function activeAccount(data) {
    return data.wechatAccounts.find(item => item.name === data.activeWechatName && item.identity) || null;
}

function validPrepared(sms, name, identity) {
    const prepared = normalizePrepared(sms?.prepared, { name, identity });
    return prepared && sms.name === name && sms.identity === identity ? prepared : null;
}

function clearPrepared(sms) {
    if (sms && Object.hasOwn(sms, 'prepared')) delete sms.prepared;
}

export function ensureAccount(data, name) {
    let account = data.wechatAccounts.find(item => item.name === name);
    if (!account) {
        account = {
            name, identity: '', unread: {}, deletedWechatPeers: [], lifeGenerated: false,
            wechatProfile: {}, wechatContacts: [], wechatThreads: {}, phoneMessages: [], moments: [],
            pendingEvents: [], syncBatch: null,
        };
        data.wechatAccounts.push(account);
    }
    if (!Array.isArray(account.deletedWechatPeers)) account.deletedWechatPeers = [];
    if (!Array.isArray(account.pendingEvents)) account.pendingEvents = [];
    if (!Object.hasOwn(account, 'syncBatch')) account.syncBatch = null;
    return account;
}

export function issueSms(data, name, identity, now = Date.now(), prepared = null) {
    const hasPrepared = prepared !== null && prepared !== undefined;
    const normalizedPrepared = hasPrepared ? normalizePrepared(prepared, { name, identity }) : null;
    if (hasPrepared && !normalizedPrepared) throw new Error('微信资料与登录信息不匹配，请重新生成');
    const existing = data.wechatAccounts.find(item => item.name === name);
    if (!normalizedPrepared && existing?.identity && existing.identity !== identity) {
        throw new Error('该姓名已有微信账号，请从切换账号中选择原身份');
    }
    const previous = data.smsInbox[0];
    let code;
    do {
        code = String(Math.floor(Math.random() * 1000000)).padStart(6, '0');
    } while (code === previous?.code);
    if (previous) previous.used = true;
    for (const sms of data.smsInbox) clearPrepared(sms);
    const sms = { id: `sms-${now}-${code}`, name, identity, code, createdAt: now, read: false, used: false };
    if (normalizedPrepared) sms.prepared = normalizedPrepared;
    data.smsInbox.unshift(sms);
    return sms;
}

export function validSms(data, sms, now = Date.now()) {
    return !!sms && sms === data.smsInbox[0] && !sms.used && now >= sms.createdAt && now - sms.createdAt < 300000;
}

export function loginWechat(data, context, name, identity, code, now = Date.now()) {
    const sms = data.smsInbox[0];
    if (!validSms(data, sms, now)) {
        clearPrepared(sms);
        throw new Error('请重新获取验证码');
    }
    if (sms.name !== name || sms.identity !== identity) throw new Error('身份信息已变更，请重新获取验证码');
    if (sms.code !== code) throw new Error('验证码错误，请查看最新短信');
    const prepared = validPrepared(sms, name, identity);
    if (!prepared) clearPrepared(sms);
    if (!data.wechatAccounts.length) migrateLegacy(data, context);
    const current = ensureAccount(data, name);
    if (!prepared && current.identity && current.identity !== identity) throw new Error('请使用该账号原有的社会身份');
    current.identity = identity;
    data.activeWechatName = name;
    sms.used = true;
    sms.read = true;
    for (const item of data.smsInbox) clearPrepared(item);
    return current;
}

export function threadKey(context, name) {
    return name === context.name2?.trim() ? '__main__' : `peer:${name}`;
}

function thread(account, key) {
    if (key === '__main__') return account.phoneMessages;
    if (!account.wechatThreads[key] && Object.keys(account.wechatThreads).length >= MAX_WECHAT_THREADS) {
        throw new Error(account.name + '的微信会话已满，请先清理旧会话');
    }
    return account.wechatThreads[key] ??= [];
}

function reverseMessage(message) {
    return { ...message, role: message.role === 'user' ? 'assistant' : 'user' };
}

function migrateLegacy(data, context) {
    const player = ensureAccount(data, context.name1?.trim() || '旅人');
    for (const field of ['wechatProfile', 'wechatContacts', 'phoneMessages', 'wechatThreads', 'moments']) {
        player[field] = data[field];
        data[field] = Array.isArray(data[field]) ? [] : {};
    }
    const reverseKey = threadKey(context, player.name);
    for (const [key, messages] of Object.entries({ ...player.wechatThreads, __main__: player.phoneMessages })) {
        const name = key === '__main__' ? context.name2?.trim() : key.replace(/^peer:/, '');
        if (!name || name === player.name || !messages.length) continue;
        const peer = ensureAccount(data, name);
        thread(peer, reverseKey).push(...messages.map(reverseMessage));
    }
}

// Keep independent views. Only new messages are mirrored, never a previously deleted history.
export function appendWechatMessage(data, context, peerName, message) {
    const current = activeAccount(data);
    const peer = ensureAccount(data, peerName);
    const key = threadKey(context, current.name);
    thread(current, threadKey(context, peerName)).push(message);
    thread(peer, key).push(reverseMessage(message));
    if (message.role === 'user' && !peer.deletedWechatPeers.includes(current.name)) {
        peer.unread[key] = (peer.unread[key] || 0) + 1;
    }
}

export function removeWechatFriend(account, context, name) {
    const friendName = typeof name === 'string' ? name.trim() : '';
    if (!friendName) return;
    if (!Array.isArray(account.wechatContacts)) account.wechatContacts = [];
    account.wechatContacts = account.wechatContacts.filter(item => item?.name !== friendName);
    if (account.unread && typeof account.unread === 'object') {
        delete account.unread[threadKey(context, friendName)];
    }
    if (!Array.isArray(account.deletedWechatPeers)) account.deletedWechatPeers = [];
    if (!account.deletedWechatPeers.includes(friendName)) account.deletedWechatPeers.push(friendName);
}
