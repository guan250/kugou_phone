import { normalizeMcseasScope } from './store.js';
import { requestYlg } from './ylg-ai.js';
import { applyYlg, canClearYlgPost, clearYlgCache, isYlgMuted, queueYlg, toggleYlgFavorite, toggleYlgLike } from './ylg-state.js';

const tabs = [['home', '首页', 'ylgHome'], ['messages', '消息', 'chatBubble'], ['me', '我', 'me']];
const headings = { messages: '消息', me: '我', edit: '编辑资料', publish: '发帖', advanced: '高级搜索',
    search: '搜索结果', bar: '看帖', cache: '帖子缓存', favorites: '我的收藏', post: '帖子详情', reply: '回复消息' };
const progress = { home: '刷新推荐', search: '搜索贴吧和帖子', bar: '加载吧内帖子', post: '加载讨论', update: '获取回应' };

function barName(value) {
    const name = value.trim();
    return name && !name.endsWith('吧') ? name + '吧' : name;
}

export function createYlgUI({ store, getContext, icon, escapeHtml: esc, avatars, stickers, connection, connectionProblem, announce, redraw }) {
    let stack = [{ page: 'home' }];
    let controller = null;
    let retry = null;
    let error = '';
    let root;
    const current = () => stack.at(-1);
    const forum = () => store.getData().ylg;
    const postById = id => forum().posts.find(post => post.id === id);
    const scroll = () => root?.querySelector('.tp-scroll')?.scrollTop || 0;

    function reset() {
        controller?.abort();
        controller = retry = root = null;
        error = '';
        stack = [{ page: 'home' }];
    }

    function show(view, replace = false) {
        current().scroll = scroll();
        if (replace) stack.pop();
        stack.push(view);
        retry = null;
        error = '';
        redraw('top');
    }

    function back() {
        if (stack.length > 1) stack.pop();
        retry = null;
        error = '';
        redraw(current().scroll || 0);
    }

    function tab(page) {
        if (page === 'messages') {
            store.updateData(data => {
                for (const message of data.ylg.messages) message.read = true;
            });
        }
        stack = [{ page }];
        retry = null;
        error = '';
        redraw('top');
    }

    async function generate(request) {
        if (controller) return;
        const key = store.getChatKey();
        const settings = connection();
        retry = request;
        error = connectionProblem(false, settings);
        if (error) return redraw();
        const task = new AbortController();
        controller = task;
        redraw();
        try {
            const result = await requestYlg({ request, context: getContext(), settings, signal: task.signal,
                forum: forum(), scope: settings.scope || normalizeMcseasScope(store.getData().ylgScope) });
            if (controller !== task || store.getChatKey() !== key) return;
            const ids = store.updateData(data => {
                const state = data.ylg;
                const home = state.feed;
                applyYlg(state, request, result);
                const feed = state.feed;
                if (request.mode === 'search' || request.mode === 'bar') state.feed = home;
                if (current().page === 'messages') state.messages.forEach(message => { message.read = true; });
                return feed;
            });
            controller = retry = null;
            if (request.mode === 'update') {
                const view = current();
                const inThread = view.page === 'post' && request.actions.some(action =>
                    action.postId === view.id && (action.kind === 'comment' || action.kind === 'publish'));
                redraw(inThread ? 'chat-bottom' : null);
                if (inThread) return;
                const remaining = forum().pending.length;
                return announce(remaining ? `还有 ${remaining} 条互动待回应` : '互动已处理，请查看消息');
            }
            if (request.mode === 'home') return tab('home');
            if (request.mode === 'post') return show({ page: 'post', id: request.postId });
            const refreshBar = request.mode === 'bar' && current().page === 'bar';
            show({ page: request.mode, request, ids, bars: result.bars }, current().page === 'advanced' || refreshBar);
        } catch (err) {
            if (controller !== task || store.getChatKey() !== key) return;
            controller = null;
            error = err.message || '论坛加载失败，请重试';
            redraw();
        }
    }

    function queue(action) {
        const saved = store.updateData(data => queueYlg(data.ylg, action));
        if (!saved) return announce('发言未保存，请检查内容或该吧禁言状态');
        retry = null;
        error = '';
        if (action.kind === 'publish' || action.kind === 'reply') {
            const parent = stack.at(-2);
            if (action.kind === 'publish' && parent.page === 'bar' && parent.request.bar === saved.bar) {
                parent.ids.unshift(saved.postId);
            }
            back();
        } else {
            if (action.kind === 'comment') {
                current().body = '';
                delete current().replyTo;
            }
            redraw(action.kind === 'comment' ? 'chat-bottom' : null);
        }
        announce(action.kind === 'unmute' ? '已解除禁言，吧务确认已加入待办' : '已保存，点「获取回应」一起发送');
    }

    function top(view) {
        const home = view.page === 'home';
        const count = forum().pending.length;
        const editing = ['edit', 'publish', 'reply', 'advanced', 'cache'].includes(view.page);
        return `<header class="yl-head">
            <button data-action="${stack.length > 1 ? 'yl-back' : 'home'}" aria-label="返回">${icon('back')}</button>
            ${home ? '<strong class="yl-brand"><i>ylg</i> 论坛</strong>' : `<strong>${esc(headings[view.page])}</strong>`}
            ${home ? `<button data-action="app-settings">${icon('settings')}设置</button>` : ''}
            ${editing ? '' : `<button class="yl-primary" data-action="yl-update" title="一次处理发帖、评论、回复和解禁">${icon('spark')}获取回应${count ? ' ' + count : ''}</button>`}
        </header>`;
    }

    function bottom(page) {
        const unread = forum().messages.filter(item => !item.read && !item.mine).length;
        return `<nav class="yl-nav">${tabs.map(([id, text, glyph]) => `<button data-action="yl-tab" data-id="${id}" aria-pressed="${page === id}">
            ${icon(glyph)}${text}${id === 'messages' && unread ? `<b>${unread}</b>` : ''}</button>`).join('')}</nav>`;
    }

    function avatar(name, { bar = false, editable = !bar, mine = false, badge = false } = {}) {
        const seed = Array.from(name).reduce((sum, letter) => sum + letter.codePointAt(0), 0);
        const kind = bar ? 'ylg-bar' : mine ? 'ylg-me' : 'ylg';
        const key = mine ? 'me' : name;
        const src = avatars.source(kind, key);
        const portrait = `<span aria-hidden="true" class="yl-avatar yl-c${seed % 7} ${bar ? 'yl-square' : ''}">
            ${src ? `<img src="${src}" alt="">` : esc(Array.from(name)[0])}</span>`;
        return editable ? avatars.edit(kind, key, portrait, name, badge) : portrait;
    }

    function barLink(bar, postId = '') {
        return `<button data-action="yl-bar" class="yl-barlink" data-id="${esc(bar)}" data-origin="${esc(postId)}">${esc(bar)}${icon('back')}</button>`;
    }

    function likeButton(post, index = -1) {
        const item = index < 0 ? post : post.replies[index];
        const count = (item.likes ?? 0) + Number(!!item.liked);
        const label = item.liked ? '取消点赞' : '点赞';
        return `<button class="yl-like" aria-label="${label}，${count} 赞" title="${label}" data-action="yl-like" data-id="${esc(post.id)}" data-index="${index}" aria-pressed="${!!item.liked}">
            ${icon('thumb')}${count}</button>`;
    }

    function favoriteButton(post) {
        return `<button class="yl-favorite" data-action="yl-favorite" data-id="${esc(post.id)}" aria-pressed="${!!post.favorite}">
            ${icon('star')}${post.favorite ? '已收藏' : '收藏'}</button>`;
    }

    function card(post) {
        const pending = forum().pending.some(action => action.kind === 'publish' && action.postId === post.id);
        return `<article class="yl-card">
            <div class="yl-by">${avatar(post.author, { mine: post.mine })}<span>${esc(post.author)}</span>${barLink(post.bar, post.id)}</div>
            <button class="yl-open" data-action="yl-post" data-id="${esc(post.id)}">
                <strong>${esc(post.title)}</strong><span>${stickers.render(post.body)}</span>
            </button>
            <div class="yl-actions">
                <button data-action="yl-post" data-id="${esc(post.id)}">${icon('chatBubble')}${pending ? '预览待发布的帖子' : post.replies.length ? post.replies.length + ' 条回复' : '查看讨论'}</button>
                ${favoriteButton(post)}${likeButton(post)}
            </div>
        </article>`;
    }

    function listing(ids) {
        return ids.map(postById).filter(Boolean).map(card).join('') || '<p class="yl-empty">暂无帖子</p>';
    }

    function publishButton() {
        return `<button class="yl-link" data-action="yl-publish">${icon('edit')}发帖</button>`;
    }

    function homePage(view) {
        const ids = forum().feed;
        const bars = [...new Set(ids.map(id => postById(id)?.bar).filter(Boolean))];
        return `<div class="yl-search">
            <form data-form="yl-search">${icon('search')}<input name="query" type="search" placeholder="搜吧名、帖子" aria-label="搜索" maxlength="80" value="${esc(view.query)}">
                <button>搜索</button></form><button data-action="yl-advanced">${icon('filter')}高级搜索</button>
        </div>
        <div class="yl-bars">${bars.map(bar => `<button data-action="yl-bar" data-id="${esc(bar)}">${avatar(bar, { bar: true })}<span>${esc(bar)}</span></button>`).join('')}</div>
        <div class="yl-line"><strong>推荐</strong>
            <button class="yl-refresh" data-action="yl-refresh">${icon('refresh')}换一批</button>${publishButton()}</div>${listing(ids)}`;
    }

    function restriction(bar) {
        return `<div class="yl-muted">${esc(bar)}已禁言<button class="yl-link" data-action="yl-unmute" data-id="${esc(bar)}">手动解禁</button></div>`;
    }

    function searchResults(view) {
        const { query, topic } = view.request;
        const bars = new Set();
        if (query && query !== '吧' && barName(query).length <= 60) bars.add(barName(query));
        for (const bar of view.bars || []) bars.add(bar);
        const entries = [...bars].map(bar => `<button data-action="yl-bar" data-id="${esc(bar)}">
            ${avatar(bar, { bar: true })}<strong>${esc(bar)}</strong><span>进吧 ${icon('arrow')}</span></button>`);
        return `<div class="yl-line"><strong>相关贴吧</strong><button data-action="yl-advanced" class="yl-link">高级搜索</button></div>
            <div class="yl-results">${entries.slice(0, 3).join('')}
                ${entries.length > 3 ? `<details><summary>更多相关贴吧 · ${entries.length - 3}</summary>${entries.slice(3).join('')}</details>` : ''}</div>
            <div class="yl-line"><strong>关于「${esc(query || topic)}」的帖子</strong></div>${listing(view.ids)}`;
    }

    function barPage(view) {
        const { bar, topic } = view.request;
        const muted = isYlgMuted(forum(), bar);
        const ids = new Set(view.ids);
        if (!topic) {
            for (const post of forum().posts) {
                if (post.mine && post.bar === bar) ids.add(post.id);
            }
        }
        if (view.request.origin) ids.add(view.request.origin);
        return `<div class="yl-board">${avatar(bar, { bar: true, editable: true, badge: true })}<strong>${esc(bar)}</strong>${muted ? '' : publishButton()}</div>
            ${muted ? restriction(bar) : ''}
            <div class="yl-line"><strong>${topic ? esc(topic) : '吧内帖子'}</strong>
                <button data-action="yl-refresh" class="yl-refresh">${icon('refresh')}刷新本吧</button></div>
            ${listing([...ids])}`;
    }

    function floorQuote(reply) {
        if (!reply.replyTo) return '';
        return `<button class="yl-quoted" data-action="yl-jump" data-id="${reply.replyTo}">
            <strong>回复 ${reply.replyTo} 楼 · ${esc(reply.to)}</strong><span>${stickers.render(reply.quote)}</span></button>`;
    }

    function thread(post) {
        const muted = isYlgMuted(forum(), post.bar);
        const pending = forum().pending.some(item => item.kind === 'publish' && item.postId === post.id);
        return `<article class="yl-thread" data-floor="1">
            ${barLink(post.bar, post.id)}<h2>${esc(post.title)}</h2>
            <div class="yl-by">${avatar(post.author, { mine: post.mine })}<span>${esc(post.author)}</span><b>楼主</b><small>1 楼</small></div>
            <p>${stickers.render(post.body)}</p>${pending ? '<small>待发布 · 点「获取回应」后吧友才能看到这条帖子</small>' : ''}
            <div class="yl-actions">${favoriteButton(post)}${likeButton(post)}</div>
        </article>
        <div class="yl-line"><strong>全部回复 ${post.replies.length}</strong></div>
        ${post.replies.map((reply, index) => `<article class="yl-floor" data-floor="${index + 2}">
            ${avatar(reply.author, { mine: reply.mine })}<div><div class="yl-by"><span>${esc(reply.author)}</span>
                ${reply.mine ? '<b>我</b>' : reply.author === post.author ? '<b>楼主</b>' : ''}<small>${index + 2} 楼</small></div>
            ${floorQuote(reply)}<p>${stickers.render(reply.body)}</p>
            <div class="yl-actions">
                ${muted || reply.mine ? '' : `<button data-action="yl-respond" data-id="${index + 2}">${icon('comment')}回复</button>`}
                ${likeButton(post, index)}
            </div></div></article>`).join('') || '<p class="yl-empty">还没有回复</p>'}`;
    }

    function commentBox(view) {
        const post = postById(view.id);
        if (isYlgMuted(forum(), post.bar)) return restriction(post.bar);
        const target = post.replies[view.replyTo - 2];
        const label = target ? `回复 ${view.replyTo} 楼 · ${esc(target.author)}` : '回复帖子';
        return `${target ? `<div class="yl-target"><div><strong>${label}</strong><span>${stickers.render(target.body)}</span></div>
            <button data-action="yl-cancel-response" aria-label="取消回复">${icon('close')}</button></div>` : ''}
            <form data-form="yl-comment" class="yl-comment"><textarea name="body" rows="1" maxlength="4000" required placeholder="说说你的看法…" aria-label="${label}">${esc(view.body)}</textarea>
            ${stickers.button()}<button class="yl-primary">${target ? '回复' : '评论'}</button></form>`;
    }

    function inbox() {
        const { messages } = forum();
        if (!messages.length) return `<div class="yl-empty">${icon('chatBubble')}还没有消息<p>吧友回复和吧务通知会显示在这里</p></div>`;
        return [...messages].reverse().map(item => {
            const post = postById(item.postId);
            const isMuted = isYlgMuted(forum(), item.bar);
            const mute = item.kind === 'mute';
            return `<article class="yl-mail">
                <div class="yl-by">${avatar(item.author, { mine: item.mine })}<span>${esc(item.author)}${item.to ? ' 回复 ' + esc(item.to) : ''}</span>${item.mine ? '<b>我</b>' : ''}${barLink(item.bar, item.postId)}</div>
                ${mute ? `<strong class="yl-warn">禁言通知 · ${isMuted ? '禁言中' : '已解除'}</strong>` : ''}
                <p>${stickers.render(item.body)}</p>
                ${post ? `<button class="yl-ref" data-action="yl-post" data-id="${esc(post.id)}">${esc(post.title)}</button>` : ''}
                ${mute && isMuted ? `<button class="yl-link" data-action="yl-unmute" data-id="${esc(item.bar)}">手动解禁</button>` : ''}
                ${!item.mine && !mute && !isMuted ? `<button class="yl-link" data-action="yl-reply" data-id="${esc(item.id)}">${icon('comment')}回复</button>` : ''}
            </article>`;
        }).join('');
    }

    function profile() {
        const { name, bio, posts, muted, pending } = forum();
        const mine = posts.filter(post => post.mine).reverse();
        const commented = posts.filter(post => !post.mine && post.replies.some(reply => reply.mine)).reverse();
        return `<div class="yl-profile"><div class="yl-board">${avatar(name, { mine: true, badge: true })}<strong>${esc(name)}</strong>
            <button data-action="yl-edit" class="yl-link">编辑资料</button></div>
            ${bio ? `<p>${esc(bio)}</p>` : ''}</div>
            <button class="yl-manage" data-action="yl-favorites">${icon('star')}我的收藏<span>${posts.filter(post => post.favorite).length} 篇 ${icon('arrow')}</span></button>
            <button class="yl-manage" data-action="yl-cache">${icon('trash')}管理帖子缓存<span>${posts.length - mine.length} 篇 ${icon('arrow')}</span></button>
            ${muted.map(restriction).join('')}
            ${pending.length ? `<details class="yl-pending"><summary>待回应 · ${pending.length}</summary>${pending.map(item =>
                `<p>${esc(item.bar)} · ${esc(item.body || '解除禁言')}</p>`).join('')}</details>` : ''}
            <div class="yl-line"><strong>我的帖子 · ${mine.length}</strong>${publishButton()}</div>
            ${mine.map(card).join('') || '<p class="yl-empty">还没发过帖子</p>'}
            ${commented.length ? `<div class="yl-line"><strong>我参与的讨论 · ${commented.length}</strong></div>${commented.map(card).join('')}` : ''}`;
    }

    function cachePage(view) {
        const data = forum();
        const posts = data.posts.filter(post => canClearYlgPost(data, post)).reverse();
        const commented = post => post.replies.some(reply => reply.mine);
        const saved = post => post.favorite || commented(post);
        posts.sort((a, b) => Number(saved(b)) - Number(saved(a)));
        const count = view.selected.size;
        const favorites = posts.filter(post => post.favorite && view.selected.has(post.id)).length;
        const pendingIds = new Set(data.pending.map(action => action.postId));
        const pending = data.pending.filter(action => view.selected.has(action.postId)).length;
        const rows = posts.map(post => {
            return `<button data-action="yl-select" class="yl-cache-row" data-id="${esc(post.id)}"
                aria-pressed="${view.selected.has(post.id)}" ${view.confirm ? 'disabled' : ''}>
                <i></i><span><strong>${esc(post.title)}</strong><small>${esc(post.bar)} · ${post.replies.length} 条回复
                ${post.favorite ? '<b>已收藏</b>' : ''}${commented(post) ? '<b>已评论</b>' : ''}${pendingIds.has(post.id) ? '<b>待回应</b>' : ''}</small></span></button>`;
        });
        return `<section class="yl-cache"><div class="tp-scroll yl-feed">
            ${rows.length ? rows.join('') : '<p class="yl-empty">暂无帖子缓存</p>'}
            </div>${rows.length ? `<footer>${view.confirm ? `
                <p>清除选中的 ${count} 篇帖子及楼内评论？${favorites ? `同时移除 ${favorites} 篇收藏。` : ''}${pending ? `取消 ${pending} 条待回应互动。` : ''}清除后无法恢复。</p>
                <button data-action="yl-cancel-clear">取消</button><button class="yl-primary" data-action="yl-clear">确认清除</button>` : `
                <button data-action="yl-select-all">${count ? '取消选择' : '全选'}</button>
                <button data-action="yl-confirm-clear" class="yl-primary" ${count ? '' : 'disabled'}>清除所选${count ? ' · ' + count : ''}</button>`}</footer>` : ''}</section>`;
    }

    function editor(view) {
        const field = (name, label, limit, hint = '', multiline = false) => {
            const attrs = `name="${name}" maxlength="${limit}" placeholder="${hint}"`;
            return `<label class="tp-field"><strong>${label}</strong>${multiline
                ? `<textarea ${attrs} rows="5">${esc(view[name])}</textarea>`
                : `<input ${attrs} value="${esc(view[name])}">`}</label>`;
        };
        let title = '保存';
        let body = '';
        switch (view.page) {
            case 'advanced':
                body = field('bar', '吧名', 60, '例如：摄影吧') + field('topic', '讨论内容', 120, '例如：新手怎么选二手相机', true);
                title = view.bar?.trim() ? '进入贴吧' : '搜索讨论';
                break;
            case 'edit':
                body = field('name', '论坛 ID（昵称）', 60) + field('bio', '个人简介', 600, '向吧友介绍一下自己', true);
                break;
            case 'publish':
                body = field('bar', '发布到', 60, '输入吧名') + field('title', '标题', 180, '一句话概括话题') + field('body', '正文', 4000, '聊聊你的想法', true);
                title = '发帖';
                break;
            case 'reply':
                body = `<div class="yl-quote">${esc(view.message.author)} · ${stickers.render(view.message.body)}</div>` + field('body', '回复', 4000, '回复这条消息', true);
                title = '发送回复';
                break;
        }
        return `<form class="ms-options yl-options" data-form="yl-${view.page}">
            <div class="tp-scroll tp-app-body">${body}</div>
            <footer>${view.page === 'publish' || view.page === 'reply' ? stickers.button() : ''}<button class="yl-primary">${title}</button></footer></form>`;
    }

    function render() {
        const view = current();
        let body;
        switch (view.page) {
            case 'home': body = homePage(view); break;
            case 'bar': body = barPage(view); break;
            case 'search': body = searchResults(view); break;
            case 'cache': return `<section class="tp-app tp-ylg">${top(view)}${cachePage(view)}</section>`;
            case 'post': body = thread(postById(view.id)); break;
            case 'messages': body = inbox(); break;
            case 'me': body = profile(); break;
            case 'favorites': {
                const saved = forum().posts.filter(post => post.favorite).reverse();
                body = saved.map(card).join('') || '<p class="yl-empty">还没有收藏的帖子</p>';
                break;
            }
        }
        const cached = retry?.mode === 'post' && postById(retry.postId);
        const status = error ? `<div class="yl-error" role="alert"><span>${esc(error)}</span>
            ${cached && (cached.favorite || cached.mine || cached.replies.some(reply => reply.mine)) ? '<button data-action="yl-read-cache">看缓存</button>' : ''}
            <button data-action="yl-retry">重试</button><button data-action="forum-connect">连接设置</button></div>` : '';
        const loading = controller ? `<div class="yl-mask"><div role="status"><i></i>${progress[retry.mode]}中…<button data-action="yl-stop">停止</button></div></div>` : '';
        const content = body === undefined ? editor(view) : `<div class="tp-scroll yl-feed">${body}</div>`;
        return `<section class="tp-app tp-ylg">${top(view)}${status}${content}
            ${view.page === 'post' ? commentBox(view) : ''}
            ${tabs.some(([id]) => view.page === id) ? bottom(view.page) : ''}${loading}</section>`;
    }

    function mounted(element) {
        root = element;
        if (controller) {
            for (const child of root.children) child.inert = !child.classList.contains('yl-mask');
        }
    }

    function input(target) {
        if (target.name) current()[target.name] = target.value;
        if (current().page === 'advanced' && target.name === 'bar') {
            target.form.querySelector('footer button').textContent = target.value.trim() ? '进入贴吧' : '搜索讨论';
        }
    }

    function submit(form) {
        if (controller) return;
        const view = current();
        const value = name => form.elements.namedItem(name)?.value.trim() || '';
        const bar = barName(value('bar'));
        if (bar === '吧' || bar.length > 60) return announce('请输入有效吧名，含“吧”最多 60 个字');
        const body = value('body');
        switch (form.dataset.form) {
            case 'yl-search':
                if (!value('query')) return announce('请输入搜索内容');
                return generate({ mode: 'search', query: value('query') });
            case 'yl-advanced':
                if (!bar && !value('topic')) return announce('请填写吧名或讨论内容');
                return generate({ mode: bar ? 'bar' : 'search', bar, topic: value('topic') });
            case 'yl-edit':
                if (!value('name')) return announce('请输入论坛昵称');
                store.updateData(data => {
                    data.ylg.name = value('name');
                    data.ylg.bio = value('bio');
                });
                return back();
            case 'yl-publish':
                if (!bar || !value('title') || !body) return announce('请填写吧名、标题和正文');
                if (isYlgMuted(forum(), bar)) return announce('该吧禁言中，可在消息中手动解禁');
                return queue({ kind: 'publish', bar, title: value('title'), body });
            case 'yl-comment':
                if (!body) return announce('请输入评论');
                return queue({ kind: 'comment', postId: view.id, body, replyTo: view.replyTo });
            case 'yl-reply':
                if (!body) return announce('请输入回复');
                return queue({ kind: 'reply', messageId: view.message.id, body });
        }
    }

    function click(target) {
        const { action, id } = target.dataset;
        if (controller && action !== 'yl-stop') return;
        const view = current();
        const data = forum();
        switch (action) {
            case 'yl-back': return back();
            case 'yl-tab': return tab(id);
            case 'yl-refresh': return generate(view.page === 'bar' ? view.request : { mode: 'home' });
            case 'yl-advanced': return show({ page: 'advanced', bar: view.request?.bar, topic: view.request?.topic || view.request?.query || view.query });
            case 'yl-bar': return generate({ mode: 'bar', bar: id, origin: target.dataset.origin });
            case 'yl-read-cache': return show({ page: 'post', id: retry.postId });
            case 'yl-favorites': return show({ page: 'favorites' });
            case 'yl-favorite':
                store.updateData(data => toggleYlgFavorite(data.ylg, id));
                return redraw();
            case 'yl-respond': case 'yl-cancel-response':
                if (action === 'yl-respond') view.replyTo = Number(id);
                else delete view.replyTo;
                redraw();
                return root.querySelector('.yl-comment textarea')?.focus({ preventScroll: true });
            case 'yl-jump': {
                const floor = root.querySelector(`[data-floor="${Number(id)}"]`);
                if (floor) floor.scrollIntoView({ block: 'center' });
                return;
            }
            case 'yl-like':
                store.updateData(data => toggleYlgLike(data.ylg, id, Number(target.dataset.index)));
                return redraw();
            case 'yl-cache': return show({ page: 'cache', selected: new Set() });
            case 'yl-select':
                if (view.selected.has(id)) view.selected.delete(id);
                else view.selected.add(id);
                return redraw();
            case 'yl-select-all':
                if (view.selected.size) view.selected.clear();
                else {
                    for (const post of data.posts) {
                        if (canClearYlgPost(data, post)) view.selected.add(post.id);
                    }
                }
                return redraw();
            case 'yl-confirm-clear': case 'yl-cancel-clear':
                view.confirm = action === 'yl-confirm-clear';
                return redraw();
            case 'yl-clear': {
                if (!view.confirm) return;
                const count = store.updateData(data => clearYlgCache(data.ylg, [...view.selected]));
                view.selected.clear();
                view.confirm = false;
                redraw();
                return announce(`已清除 ${count} 篇帖子缓存`);
            }
            case 'yl-post':
                if (data.pending.some(item => item.kind === 'publish' && item.postId === id)) return show({ page: 'post', id });
                return generate({ mode: 'post', postId: id });
            case 'yl-publish': return show({ page: 'publish', bar: view.request?.bar });
            case 'yl-reply': return show({ page: 'reply', message: data.messages.find(item => item.id === id) });
            case 'yl-unmute': return queue({ kind: 'unmute', bar: id });
            case 'yl-edit': return show({ page: 'edit', name: data.name, bio: data.bio });
            case 'yl-update':
                if (!data.pending.length) return announce('先发帖、评论、回复消息或解禁，再获取回应');
                return generate({ mode: 'update', actions: data.pending });
            case 'yl-retry': return generate(retry);
            case 'yl-stop':
                controller.abort();
                controller = retry = null;
                return redraw();
        }
    }

    return { render, mounted, reset, input, submit, click };
}
