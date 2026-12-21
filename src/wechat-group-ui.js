import { groupRole } from './wechat-groups.js';
import { yuan } from './wallet.js';

export function createGroupViews({ escapeHtml, icon, avatar, avatars, groupAvatar }) {
    function info(group, me) {
        const canEdit = group.owner === me || group.admins.includes(me);
        const members = group.members.map(name => `<button type="button" data-action="wx-member" data-name="${escapeHtml(name)}">
            ${avatar(name)}<span>${escapeHtml(name)}</span><small>${groupRole(group, name)}</small>
        </button>`).join('');
        return `<section class="tp-app tp-wx-shell wx-group-settings">
            <header class="tp-wx-topbar">
                <button class="tp-wx-back" data-action="wx-group-back">${icon('back')}群聊</button>
                <div class="tp-wx-title"><strong>聊天信息（${group.members.length}）</strong></div>
            </header>
            <div class="tp-scroll tp-wx-list-body">
                <div class="wx-member-grid">${members}
                    <button type="button" data-action="wx-invite"><i>${icon('plus')}</i><span>邀请</span></button>
                </div>
                <div class="tp-wx-cell">群头像${avatars.edit('wechat-group', group.id, groupAvatar(group), group.name, true)}</div>
                <button class="tp-wx-cell" data-action="wx-group-edit" data-kind="rename" ${canEdit ? '' : 'disabled'}>
                    群聊名称<small>${escapeHtml(group.name)}${canEdit ? icon('arrow') : ''}</small>
                </button>
                <button class="tp-wx-cell" data-action="wx-group-edit" data-kind="announce" ${canEdit ? '' : 'disabled'}>
                    群公告<small>${escapeHtml(group.announcement || '未设置')}${canEdit ? icon('arrow') : ''}</small>
                </button>
                <div class="tp-wx-cell">我的群身份<small>${groupRole(group, me)}</small></div>
                <button class="tp-wx-cell wx-danger" data-action="wx-group-edit" data-kind="leave">退出群聊</button>
            </div>
        </section>`;
    }

    function dialog(title, body) {
        return `<div class="wx-overlay wx-group-dialog" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
            <section class="tp-wx-modal-card"><header><strong>${escapeHtml(title)}</strong>
                <button class="tp-wx-icon-btn" type="button" data-action="wx-dialog-close" aria-label="关闭">${icon('close')}</button>
            </header>${body}</section>
        </div>`;
    }

    function member(group, me, name) {
        const target = escapeHtml(name);
        const owner = group.owner === me;
        const canTransferAdmin = group.admins.includes(me) && groupRole(group, name) === '群成员';
        const action = (kind, label) => `<button class="tp-wx-cell" data-action="wx-group-edit" data-kind="${kind}" data-name="${target}">${label}${icon('arrow')}</button>`;
        return dialog(groupRole(group, name), `<div class="wx-member-profile">${avatars.edit('wechat', name, avatar(name, '', 'large'), name, true)}<strong>${target}</strong></div>
            ${me === name ? '' : `<div>
                <button class="tp-wx-cell" data-action="wx-mention" data-name="${target}">@ 提醒对方${icon('arrow')}</button>
                <button class="tp-wx-cell" data-action="send-wx-pat" data-name="${target}">拍一拍${icon('hand')}</button>
                ${owner ? action('admin', group.admins.includes(name) ? '取消管理员' : '设为管理员') + action('transfer', '转让群主') : ''}
                ${canTransferAdmin ? action('transferAdmin', '转让管理员身份') : ''}
                ${owner || canTransferAdmin ? action('kick', '移出群聊') : ''}
            </div>`}`);
    }

    function edit(group, me, kind, name) {
        const titles = { rename: '修改群聊名称', announce: '群公告', leave: '退出群聊', kick: '移出群聊', transfer: '转让群主',
            transferAdmin: '转让管理员身份', admin: group.admins.includes(name) ? '取消管理员' : '设为管理员' };
        let body;
        if (kind === 'rename') {
            body = `<input name="value" maxlength="80" required aria-label="群聊名称" value="${escapeHtml(group.name)}">`;
        } else if (kind === 'announce') {
            body = `<textarea name="value" maxlength="500" rows="5" placeholder="输入群公告，清空后保存可撤下公告">${escapeHtml(group.announcement)}</textarea>`;
        } else if (kind === 'transferAdmin') {
            body = `<p>将管理员身份转给 ${escapeHtml(name)}？确认后你将成为普通群成员。</p>
                <input type="hidden" name="value" value="${escapeHtml(name)}">`;
        } else if (kind === 'leave') {
            const successor = group.admins[0] || group.members.find(item => item !== me);
            const effect = group.owner !== me ? '' : successor ? `群主将转给 ${escapeHtml(successor)}。` : '这是最后一位成员，群聊将解散。';
            body = `<p>确定退出「${escapeHtml(group.name)}」吗？${effect}</p>`;
        } else {
            body = `<p>${escapeHtml(name)} · ${titles[kind]}</p><input type="hidden" name="value" value="${escapeHtml(name)}">`;
        }
        return dialog(titles[kind], `<form class="wx-group-form" data-form="wx-manage" data-kind="${kind}">
            ${body}<button type="submit" class="tp-wx-send-btn">${kind === 'rename' || kind === 'announce' ? '保存' : '确认'}</button>
        </form>`);
    }

    function packetForm(group, balance) {
        const max = group.members.length - 1;
        return dialog('发群红包', `<form class="wx-group-form" data-form="wx-packet">
            <label>红包类型<select name="mode"><option value="random">拼手气红包</option><option value="equal">普通红包 · 均分</option></select></label>
            <label>总金额<input name="amount" inputmode="decimal" placeholder="¥ 0.00" maxlength="16" required></label>
            <label>红包个数<input name="count" type="number" min="1" max="${max}" value="${max}" required></label>
            <input name="note" aria-label="祝福语" maxlength="60" placeholder="恭喜发财，大吉大利">
            <small>微信余额 ¥${yuan(balance)} · 群内另有 ${max} 人</small>
            <button class="tp-wx-send-btn" type="submit">塞钱进红包</button>
        </form>`);
    }

    function packetCard(message, me) {
        const { packet, id, author } = message;
        const claim = packet.claims.find(item => item.name === me);
        const done = packet.claims.length >= packet.count || packet.refundedCents > 0;
        let status = author === me ? '查看领取详情' : '点击拆开';
        if (done) status = packet.refundedCents > 0 ? '余款已退回' : '已领完';
        if (claim) status = `已领取 ¥${yuan(claim.cents)}`;
        return `<button class="tp-wx-card tp-wx-redpacket ${claim || done ? 'is-claimed' : ''}" data-action="wx-packet-detail" data-id="${escapeHtml(id)}">
            <span class="tp-wx-card-top"><span class="tp-wx-card-icon">${icon('redpacket')}</span>
            <span class="tp-wx-card-copy"><strong>${escapeHtml(packet.note)}</strong><small>${status}</small></span></span>
            <span class="tp-wx-card-foot">${packet.mode === 'random' ? '拼手气红包' : '普通红包'} · 已领 ${packet.claims.length}/${packet.count}</span>
        </button>`;
    }

    function packetDetail(message, me) {
        const { packet, author, id } = message;
        const canClaim = author !== me && !packet.refundedCents && packet.claims.length < packet.count
            && packet.audience.includes(me) && !packet.claims.some(item => item.name === me);
        return dialog('群红包', `<div class="wx-packet-head">${avatar(author)}<b>${escapeHtml(author)} 的红包</b>
            <span>${escapeHtml(packet.note)}</span>
            ${canClaim ? `<button data-action="wx-packet-claim" data-id="${escapeHtml(id)}">拆</button>` : ''}
            </div><small>共 ¥${yuan(packet.totalCents)} · 已领 ${packet.claims.length}/${packet.count} 个</small>
            ${packet.refundedCents > 0 ? `<small>已退回 ¥${yuan(packet.refundedCents)}</small>` : ''}
            <div>${packet.claims.map(item => `<div class="tp-wx-cell"><span>${escapeHtml(item.name)}</span><b>¥${yuan(item.cents)}</b></div>`).join('')}</div>`);
    }
    return { info, member, edit, packetForm, packetCard, packetDetail, dialog };
}
