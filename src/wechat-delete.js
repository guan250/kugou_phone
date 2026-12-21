import { activeAccount, threadKey } from './accounts.js';
import { makeId } from './store.js';

const REGENERATE_TEXT = '根据当前保留的对话自然接话';
const MONEY_KINDS = new Set(['redpacket', 'transfer']);

export function canDeleteWechatMessage(message) {
    if (!message?.id || message.system || message.packet) return false;
    if (!MONEY_KINDS.has(message.kind)) return true;
    // An old payment without a payable flag may still be waiting for collection.
    return message.meta?.payable === false || (!message.meta?.payable && message.meta?.claimed !== false);
}

function thread(account, key) {
    return key === '__main__' ? account.phoneMessages : account.wechatThreads[key] || [];
}

function reduceUnread(unread, key, count) {
    if (!unread || !Object.hasOwn(unread, key)) return;
    if (unread[key] > count) unread[key] -= count;
    else delete unread[key];
}

function removePrivateMessages(account, context, peer, ids) {
    const key = threadKey(context, peer);
    const messages = thread(account, key);
    const removedIncoming = messages.filter(item => item.role === 'assistant' && ids.has(item.id));
    reduceUnread(account.unread, key, removedIncoming.length);
    const kept = messages.filter(item => !ids.has(item.id));
    if (key === '__main__') account.phoneMessages = kept;
    else if (kept.length) account.wechatThreads[key] = kept;
    else delete account.wechatThreads[key];
    account.pendingEvents = (account.pendingEvents || []).filter(event =>
        event.groupId || event.peer !== peer || (!ids.has(event.id) && !event.regenerate));
    return kept;
}

export function deleteWechatConversation(data, context, { groupId = '', peer = '', id } = {}) {
    const current = activeAccount(data);
    if (!current) throw new Error('请先登录微信');
    if (current.syncBatch) throw new Error('请先补同步');
    if (typeof groupId !== 'string' || typeof peer !== 'string' || Boolean(groupId) === Boolean(peer)) {
        throw new Error('群聊和好友会话必须二选一');
    }
    const group = groupId ? data.wechatGroups.find(item => item.id === groupId) : null;
    if (groupId && !group?.members.includes(current.name)) throw new Error('群聊不存在或当前账号不在群内');
    if (peer === current.name) throw new Error('不能删除与自己的会话');

    // Start from the same visible history as the confirmation dialog. Match mirrors by ID,
    // because old single-sided deletions can leave the two accounts at different offsets.
    const messages = group ? group.messages : thread(current, threadKey(context, peer));
    const visible = item => !group || !item.audience || item.audience.includes(current.name);
    const start = messages.findIndex(item => item.id === id && visible(item));
    if (start < 0) throw new Error('要删除的消息不存在或不可见');
    if (!canDeleteWechatMessage(messages[start])) throw new Error('该消息受保护，不能删除');
    const removed = messages.slice(start).filter(item => visible(item) && canDeleteWechatMessage(item));
    const ids = new Set(removed.map(item => item.id));
    const request = { id: makeId(), peer, text: REGENERATE_TEXT, regenerate: true };
    let remaining;
    if (group) {
        for (const member of group.members) {
            const incoming = removed.filter(item => item.author !== member && (!item.audience || item.audience.includes(member)));
            reduceUnread(group.unread, member, incoming.length);
        }
        for (const account of data.wechatAccounts) {
            account.pendingEvents = (account.pendingEvents || []).filter(event =>
                event.groupId !== group.id || (!ids.has(event.id) && !event.regenerate));
        }
        group.messages = messages.filter(item => !ids.has(item.id));
        remaining = group.messages;
        request.groupId = group.id;
        request.groupName = group.name;
        request.audience = group.members.slice();
    } else {
        remaining = removePrivateMessages(current, context, peer, ids);
        const other = data.wechatAccounts.find(account => account.name === peer);
        if (other) removePrivateMessages(other, context, current.name, ids);
    }
    current.pendingEvents.push(request);
    return { removedIds: [...ids], remaining };
}
