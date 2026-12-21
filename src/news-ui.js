import { NEWS_SECTIONS } from './store.js';
import { localNewsDate, requestNewsBody, requestNewsIssue } from './news.js';

export function createNewsUI({ store, getContext, connection, connectionProblem, escapeHtml, icon, redraw }) {
    let section = NEWS_SECTIONS[0];
    let articleIndex = null;
    let listScroll = 0;
    let pending = null;
    let error = '';

    function cancel() {
        pending?.abort();
        pending = null;
        error = '';
    }

    function reset() {
        cancel();
        section = NEWS_SECTIONS[0];
        articleIndex = null;
        listScroll = 0;
    }

    function masthead(issue, demo) {
        const reading = articleIndex !== null;
        const label = reading ? '返回新闻列表' : '返回桌面';
        const action = reading ? 'news-back' : 'home';
        const refresh = pending
            ? `<button data-action="news-stop">${icon('stop')}停止</button>`
            : `<button data-action="news-refresh" title="刷新本期">${icon('refresh')}刷新</button>`;
        const count = issue && NEWS_SECTIONS.reduce((total, name) => total + issue.sections[name].length, 0);
        return `<header class="news-masthead">
            <button data-action="${action}" aria-label="${label}">${icon('back')}</button>
            <h2>大份新闻</h2>
            <div class="news-tools">
                ${issue && !reading ? refresh : ''}
                <button data-action="app-settings" aria-label="大份新闻设置">${icon('settings')}</button>
            </div>
        </header>
        <div class="news-imprint">
            <span>${demo ? '离线演示' : '剧情新闻'}</span>
            <span>${issue ? '第 ' + issue.number + ' 期' : '创刊号'}</span>
            <span>${reading ? section : issue ? '共 ' + count + ' 则' : '全六版'}</span>
        </div>`;
    }

    function actionButton(problem, reading, hasBody = false) {
        if (pending) return `<button class="news-button" data-action="news-stop">${icon('stop')}停止生成</button>`;
        if (problem) return `<button class="news-button" data-action="news-connect">设置连接${icon('arrow')}</button>`;
        if (reading) {
            const label = hasBody ? '补齐署名、日期和热评' : '重新获取正文';
            return `<button class="news-button" data-action="news-retry">${label}</button>`;
        }
        return `<button class="news-button" data-action="news-refresh">${icon('refresh')}刷新本期</button>`;
    }

    function frontPage(problem) {
        return `<div class="tp-scroll news-front">
            <div class="news-illustration" aria-hidden="true"><span></span></div>
            <strong>${pending ? '正在编排本期…' : '本期尚未出版'}</strong>
            <p>${NEWS_SECTIONS.join(' · ')}</p>
            ${problem || error ? `<p role="alert">${escapeHtml(problem || error)}</p>` : ''}
            ${actionButton(problem, false)}
        </div>`;
    }

    function headlines(issue, problem) {
        const available = NEWS_SECTIONS.filter(name => issue.sections[name].length);
        if (!available.includes(section)) section = available[0];
        const tabs = available.map(name => `<button data-action="news-section" data-section="${name}"
            aria-pressed="${name === section}">${name}</button>`).join('');
        const items = issue.sections[section].map((item, index) => `
            <li><button data-action="news-read" data-id="${index}" ${pending ? 'disabled' : ''}>
                <strong>${escapeHtml(item.title)}</strong>
                <span>${escapeHtml(item.summary)}</span>
            </button></li>`).join('');
        const notice = pending ? '正在刷新本期…' : error;
        return `<nav aria-label="新闻版面">${tabs}</nav>
            ${notice ? `<div class="news-notice" role="status">${escapeHtml(notice)}
                ${problem ? '<button data-action="news-connect">设置连接</button>' : ''}</div>` : ''}
            <div class="tp-scroll news-list"><ul>${items}</ul></div>`;
    }

    function likeCount(item) {
        return (item.likes + (item.liked ? 1 : 0)).toLocaleString('zh-CN');
    }

    function likes(item, id = 'article') {
        const label = id === 'article' ? '给正文点赞' : `给${escapeHtml(item.author)}的评论点赞`;
        return `<button type="button" class="news-likes" data-action="news-like" data-id="${id}"
            aria-pressed="${!!item.liked}" aria-label="${label}">
            ${icon('thumb')}<span>${likeCount(item)}</span>
        </button>`;
    }

    function byline(item, publishedOn) {
        const role = { 时政版: '评论员', 娱乐版: '娱记' }[section] || '记者';
        return `<div class="news-byline">
            <div class="news-credits">
                <strong>${role} ${escapeHtml(item.reporter)}</strong>
                <span>来源 ${escapeHtml(item.source)}</span>
            </div>
            <div class="news-stats">
                <span>${escapeHtml(publishedOn)} ${escapeHtml(item.time)}</span>
                <div class="news-counts">
                    ${likes(item)}
                    <span aria-label="${item.comments.length} 条评论">${icon('comment')}${item.comments.length}</span>
                </div>
            </div>
        </div>`;
    }

    function discussion(comments) {
        const rows = comments.map((comment, index) => {
            const reply = comment.replyTo ? `<span class="news-reply">回复 @${escapeHtml(comment.replyTo)} </span>` : '';
            const initial = [...comment.author][0];
            return `<li>
                <span class="news-avatar" aria-hidden="true">${escapeHtml(initial)}</span>
                <div>
                    <div class="news-reader"><strong>${escapeHtml(comment.author)}</strong>${likes(comment, index)}</div>
                    <div class="news-opinion">${reply}${escapeHtml(comment.content)}</div>
                </div>
            </li>`;
        }).join('');
        return `<section class="news-comments" aria-label="读者热评">
            <h4>读者热评 <span>${comments.length} 条</span></h4>
            <ol>${rows}</ol>
        </section>`;
    }

    function article(item, publishedOn, problem) {
        const text = item.body || item.summary;
        const paragraphs = text.split(/\n+/).filter(Boolean).map(line => `<p>${escapeHtml(line)}</p>`).join('');
        const status = pending ? (item.body ? '正在补齐报道资料和热评…' : '正在撰写报道与热评…') : problem || error;
        return `<article class="tp-scroll news-article">
            <h3>${escapeHtml(item.title)}</h3>
            ${item.comments ? byline(item, publishedOn) : `
                ${status ? `<div class="news-notice" role="status">${escapeHtml(status)}</div>` : ''}
                ${actionButton(problem, true, !!item.body)}`}
            <div class="news-copy">${paragraphs}</div>
            ${item.comments ? discussion(item.comments) : ''}
        </article>`;
    }

    function render() {
        const issue = store.getData().newsIssue;
        const settings = connection();
        const problem = connectionProblem(false, settings);
        const demo = getContext()?.tidePreviewIdentities && (settings.chatConnectionMode === 'direct'
            ? settings.chatViaBackend : settings.chatProfileId === 'preview-chat');
        const item = issue?.sections[section][articleIndex];
        let page;
        if (!issue) page = frontPage(problem);
        else if (item) page = article(item, issue.publishedOn, problem);
        else page = headlines(issue, problem);
        return `<section class="tp-app tp-news">${masthead(issue, demo)}${page}</section>`;
    }

    async function generate() {
        const settings = connection();
        error = connectionProblem(false, settings);
        if (error) return redraw(0);
        const controller = new AbortController();
        pending = controller;
        const chatKey = store.getChatKey();
        const previous = store.getData().newsIssue;
        const index = articleIndex;
        const page = section;
        const args = { context: getContext(), settings, signal: controller.signal };
        redraw(0);
        try {
            if (index === null) {
                const issue = await requestNewsIssue({ ...args, previous });
                if (pending !== controller || chatKey !== store.getChatKey()) return;
                store.updateData(data => { data.newsIssue = issue; });
            } else {
                const item = previous.sections[page][index];
                const publishedOn = previous.publishedOn || localNewsDate();
                const report = await requestNewsBody({ ...args, section: page, item, publishedOn });
                if (pending !== controller || chatKey !== store.getChatKey()) return;
                store.updateData(data => {
                    const issue = data.newsIssue;
                    if (issue?.number !== previous.number || issue.sections[page][index]?.title !== item.title) return;
                    issue.publishedOn = publishedOn;
                    Object.assign(issue.sections[page][index], report);
                });
            }
        } catch (err) {
            if (pending === controller) error = err.message || '生成失败，请重试';
        } finally {
            if (pending === controller) {
                pending = null;
                redraw(0);
            }
        }
    }

    function click(target) {
        const { action, id } = target.dataset;
        if (action === 'news-back') {
            cancel();
            articleIndex = null;
            return redraw(listScroll);
        }
        if (action === 'news-stop') {
            cancel();
            return redraw(0);
        }
        if (action === 'news-section') {
            if (section === target.dataset.section) return;
            section = target.dataset.section;
            return redraw(0);
        }
        if (pending) return;
        if (action === 'news-like') {
            const updated = store.updateData(data => {
                const article = data.newsIssue?.sections[section][articleIndex];
                const item = id === 'article' ? article : article?.comments?.[Number(id)];
                if (!item) return;
                item.liked = !item.liked;
                return item;
            });
            if (updated) {
                target.setAttribute('aria-pressed', String(updated.liked));
                target.querySelector('span').textContent = likeCount(updated);
            }
            return;
        }
        if (action === 'news-read') {
            listScroll = target.closest('.tp-scroll').scrollTop;
            articleIndex = Number(id);
            error = '';
            if (store.getData().newsIssue.sections[section][articleIndex].body) return redraw(0);
        }
        if (['news-refresh', 'news-read', 'news-retry'].includes(action)) return generate();
    }

    return { render, click, reset };
}
