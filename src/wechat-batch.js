import { activeAccount, appendWechatMessage, loginWechat, threadKey } from './accounts.js';
import { makeId } from './store.js';
import { makeWechatBatchRecord, serializeWechatMessage, syncPhoneBatch } from './phone-chat.js';
import { claimMessage, openWallet, payMessage, toCents, yuan } from './wallet.js';
import { applyGroupReplies } from './wechat-groups.js';
import { claimAiGroupPacket, sendAiGroupPacket } from './wechat-packets.js';

export function queueEvent(account, text, peer = '', id = makeId()) {
    (account.pendingEvents ??= []).push({ id, peer, text });
}

export function sendLocal(data, context, peer, message, borrow = false) {
    const current = activeAccount(data);
    appendWechatMessage(data, context, peer, message);
    const previousDebt = current.debtCents;
    if (message.meta?.payable) payMessage(data, context, peer, message, borrow);
    queueEvent(current, `${current.name} → ${peer}：${serializeWechatMessage(message)}`, peer, message.id);
    if (current.debtCents > previousDebt) {
        queueEvent(current, `${current.name} 使用贷呗支付差额 ¥${yuan(current.debtCents - previousDebt)}`, current.name);
    }
}

function findMessage(current, context, peer, id) {
    const key = threadKey(context, peer);
    const thread = key === '__main__' ? current.phoneMessages : current.wechatThreads[key];
    return thread?.find(message => message.id === id);
}

export function receive(data, context, peer, id, byPeer = false) {
    const current = activeAccount(data);
    const message = findMessage(current, context, peer, id);
    if (!message?.meta?.payable || message.meta.claimed) throw new Error('这笔款项已领取或不可领取');
    claimMessage(data, context, peer, id, byPeer);
    const [from, to] = byPeer ? [current.name, peer] : [peer, current.name];
    queueEvent(current, `${to} 领取了${from}的${message.kind === 'redpacket' ? '红包' : '转账'} ¥${message.meta.amount}`, peer);
}

export function makeDebtPost(current) {
    if (!current.debtCents) return null;
    return {
        id: makeId(), author: current.name,
        text: `本人尚欠贷呗 ¥${yuan(current.debtCents)}，请各位好友监督还款。`,
        mood: '贷呗自动发布', createdAt: Date.now(), comments: [], likers: [],
    };
}

function addFriendMessages(data, context, current, friend, global, deleted) {
    const peer = friend.name;
    if (peer === current.name) return;
    if (deleted.has(String(peer).trim())) return;
    const existing = current.wechatContacts.find(contact => contact.name === peer);
    if (!existing) {
        current.wechatContacts.push({ name: peer, persona: friend.persona, createdAt: Date.now() });
        if (global && peer !== context.name2 && peer !== context.name1) {
            queueEvent(current, `${current.name} 添加了好友 ${peer}`, peer);
        }
    }
    const key = threadKey(context, peer);
    for (const item of friend.messages) {
        const message = {
            id: makeId(), role: item.from === 'owner' ? 'user' : 'assistant',
            text: item.text, createdAt: Date.now(),
        };
        if (item.kind === 'voice' || item.kind === 'pat') {
            message.kind = item.kind;
            message.meta = item.meta;
        }
        if (global && ['redpacket', 'transfer'].includes(item.kind)) {
            const amount = toCents(item.amount);
            const payer = data.wechatAccounts.find(account => account.name === peer);
            // An AI reply cannot consent to new borrowing for a registered account.
            if (payer?.identity && payer.balanceCents < amount) continue;
            message.kind = item.kind;
            message.meta = { payable: true, amount: yuan(amount), claimed: false, note: item.text };
        }
        appendWechatMessage(data, context, peer, message);
        if (message.meta?.payable) payMessage(data, context, peer, message);
        if (global) queueEvent(current, `${peer} → ${current.name}：${serializeWechatMessage(message)}`, peer, message.id);
        if (message.role === 'assistant' && (global || friend.unread)) {
            current.unread[key] = (current.unread[key] || 0) + 1;
        }
    }
}

function applyLife(data, context, life, global, debtPost) {
    const current = activeAccount(data);
    const deleted = new Set(current.deletedWechatPeers);
    for (const key of ['nickname', 'avatar', 'wechatId', 'signature']) {
        const value = life.profile?.[key];
        if (value && value !== current.wechatProfile[key]) {
            current.wechatProfile[key] = value;
            if (global) queueEvent(current, `${current.name} 更新了微信${({ nickname: '昵称', avatar: '头像', wechatId: '号', signature: '签名' })[key]}：${value}`);
        }
    }
    for (const friend of life.friends) addFriendMessages(data, context, current, friend, global, deleted);
    for (const post of life.moments) {
        if (deleted.has(String(post.author ?? '').trim())) continue;
        const comments = (post.comments || []).filter(comment => !deleted.has(String(comment?.author ?? '').trim()));
        const moment = { ...post, id: makeId(), createdAt: Date.now(), comments };
        current.moments.unshift(moment);
        if (global) {
            queueEvent(current, `${post.author} 发布朋友圈：${post.text}`);
            for (const comment of moment.comments) queueEvent(current, `${comment.author} 评论：${comment.text}`);
        }
    }
    if (debtPost) {
        current.moments.unshift(debtPost);
        queueEvent(current, `${current.name} 的朋友圈（贷呗自动发布）：${debtPost.text}`);
    }
    for (const action of life.reactions || []) {
        if (deleted.has(String(action.author ?? '').trim())) continue;
        const post = current.moments.find(item => item.id === action.id);
        if (!post) continue;
        const subject = `${post.author}的朋友圈「${post.text.slice(0, 48)}」`;
        if (action.like && !post.likers?.includes(action.author)) {
            (post.likers ??= []).push(action.author);
            if (global) queueEvent(current, `${action.author} 赞了${subject}`);
        }
        if (action.comment) {
            post.comments.push({ id: makeId(), author: action.author, text: action.comment, createdAt: Date.now() });
            if (global) queueEvent(current, `${action.author} 评论${subject}：${action.comment}`);
        }
    }
    current.lifeGenerated = true;
}

export function finishLogin(data, context, draft) {
    const prepared = data.smsInbox[0]?.prepared;
    if (!prepared) throw new Error('请重新获取验证码');
    const initial = draft.quick ? null : toCents(draft.balance, true);
    if (initial !== prepared.initialCents) throw new Error('余额已变更，请重新获取验证码');
    const current = loginWechat(data, context, draft.name.trim(), draft.identity.trim(), draft.code.trim());
    openWallet(current, initial);
    applyLife(data, context, prepared.life, false, null);
}

// Commit the entire generation together. Retries after this point only copy the saved batch.
export function commitUpdate(data, context, life, debtPost) {
    const current = activeAccount(data);
    if (current.syncBatch) throw new Error('请先补同步');
    for (const { peer, id } of life.claims || []) {
        const item = findMessage(current, context, peer, id);
        if (item?.role === 'user' && item.meta?.payable && !item.meta.claimed) receive(data, context, peer, id, true);
    }
    applyLife(data, context, life, true, debtPost);
    const groupUpdates = Array.isArray(life.groups) ? life.groups : [];
    applyGroupReplies(data, groupUpdates);
    for (const group of groupUpdates) {
        if (!group?.id) continue;
        const batchId = makeId();
        for (const packet of Array.isArray(group.packets) ? group.packets : []) {
            sendAiGroupPacket(data, group.id, packet, { batchId });
        }
        for (const claim of Array.isArray(group.packetClaims) ? group.packetClaims : []) {
            claimAiGroupPacket(data, group.id, claim.messageId, claim.author, { batchId });
        }
    }
    current.pendingEvents = current.pendingEvents.filter(event => !event.regenerate);
    if (current.pendingEvents.length) {
        current.syncBatch = { id: makeId(), text: makeWechatBatchRecord(current, current.pendingEvents, data.wechatGroups) };
        current.pendingEvents = [];
    }
}

export function syncWechatBatch(context, batch) {
    return syncPhoneBatch(context, batch, 'tideWechatBatch');
}
