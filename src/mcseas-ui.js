import { defaultMcseasScope, prepareMcseas } from './mcseas.js';
import { makeId, normalizeMcseasScope } from './store.js';
import { requestPhoneReply } from './phone-chat.js';
import { createScopeFields, supplements } from './scope-ui.js';

const starters = ['帮我构思一个悬疑故事的开头', '给我一份周末旅行计划', '陪我练习日常英语对话'];

export function createMcseasUI({ store, getContext, connection, connectionProblem, appHeader, settingsButton, icon, escapeHtml, announce, redraw }) {
    let root;
    let activeId = null;
    let page = 'chat';
    let scopeDraft = null;
    const fields = createScopeFields({ getContext, escapeHtml, getDraft: () => scopeDraft });
    let pending = null;
    let error = '';
    let confirmDelete = '';
    let editDraft = null;
    const drafts = new Map();

    function reset() {
        root = null;
        pending?.controller.abort();
        pending = null;
        activeId = null;
        page = 'chat';
        scopeDraft = null;
        error = confirmDelete = '';
        editDraft = null;
        drafts.clear();
    }

    function current() {
        const sessions = store.getData().mcseasSessions;
        if (activeId === null) activeId = sessions[0]?.id || '';
        const session = sessions.find(session => session.id === activeId)
            || { id: '', title: '', messages: [], scope: defaultMcseasScope() };
        const scope = store.getAppSettings('mcseas').scope;
        return scope ? { ...session, scope } : session;
    }

    function save(session) {
        if (!session.id) {
            session.id = makeId();
            if (drafts.has('')) drafts.set(session.id, drafts.get(''));
            drafts.delete('');
        }
        store.updateData(data => {
            const previous = data.mcseasSessions.find(item => item.id === session.id);
            const saved = { ...session, scope: previous?.scope || defaultMcseasScope() };
            data.mcseasSessions = [saved, ...data.mcseasSessions.filter(item => item.id !== session.id)];
        });
        activeId = session.id;
    }

    function show(next) {
        page = next;
        confirmDelete = error = '';
        scopeDraft = next === 'options' ? normalizeMcseasScope(current().scope) : null;
        if (scopeDraft) {
            // Named presets can share identifiers with a previously frozen selection.
            const useSaved = scopeDraft.chatPresetMode === 'picked' || !scopeDraft.chatPresetName;
            scopeDraft.chatPresetSnapshot = useSaved ? connection().chatPresetSnapshot || [] : [];
        }
        redraw('top');
    }

    function button(action, glyph, label, extra = '') {
        return `<button type="button" data-action="ms-${action}" aria-label="${label}" title="${label}" ${extra}>${icon(glyph)}</button>`;
    }

    function removeButton(key, label) {
        if (confirmDelete === key) {
            return `<button type="button" class="ms-danger" data-action="ms-delete" data-id="${key}">确认删除</button>`;
        }
        return button('delete', 'trash', label, `data-id="${key}"`);
    }

    function sessionsView() {
        const rows = store.getData().mcseasSessions.map((item, index) => `
            <div class="ms-session" data-current="${activeId === item.id}">
                <button type="button" data-action="ms-resume" data-id="${index}">
                    <strong>${escapeHtml(item.title || '新对话')}</strong><small>${item.messages.length / 2} 轮</small>
                </button>${removeButton('session-' + index, '删除对话')}
            </div>`).join('');
        return `${appHeader('历史对话', getContext()?.name2, button('new', 'plus', '新对话'), 'ms-back')}
            <div class="tp-scroll tp-app-body">${rows || '<p class="ms-hint">这里会保存当前主聊天里的 AI 对话。</p>'}</div>`;
    }

    function welcome() {
        return `<div class="ms-welcome">
            <div class="ms-mark">${icon('mcseas')}</div>
            <h3>今天想聊点什么？</h3>
            <div class="ms-starters">${starters.map((text, index) => `
                <button type="button" data-action="ms-example" data-id="${index}">
                    ${icon(['edit', 'compass', 'messages'][index])}${text}${icon('arrow')}
                </button>`).join('')}
            </div>
        </div>`;
    }

    function answerHtml(content) {
        // Keep user-supplied HTML inert, including inside fenced code.
        return escapeHtml(content).split(/^```[^\n]*$/gm).map((part, index) => {
            if (index % 2) return '<pre><code>' + part.replace(/^\r?\n/, '').trimEnd() + '</code></pre>';
            return part.replace(/^(?:#{1,6})[ \t]+(.+)$|\*\*([^*\n]+)\*\*|`([^`\n]+)`/gm,
                (_, heading, bold, code) => code ? '<code>' + code + '</code>' : '<strong>' + (heading || bold) + '</strong>');
        }).join('');
    }

    function chatView(session) {
        const { messages, scope } = session;
        const settings = connection();
        const problem = connectionProblem(false, settings);
        const demo = getContext()?.tidePreviewIdentities && (settings.chatConnectionMode === 'direct'
            ? settings.chatViaBackend : settings.chatProfileId === 'preview-chat');
        const subtitle = [demo && '离线演示', session.title || '新对话'].filter(Boolean).join(' · ');
        const disabled = pending ? 'disabled' : '';
        const actions = button('sessions', 'clock', '历史对话', disabled) + button('new', 'plus', '新对话', disabled);
        const visible = pending?.replace ? messages.slice(0, -2) : messages;
        const transcript = visible.map((message, index) => {
            if (message.role === 'user') return `<p class="ms-user">${escapeHtml(message.content)}</p>`;
            const last = index === messages.length - 1 && !pending && editDraft === null;
            return `<article><div class="ms-reply">${answerHtml(message.content)}</div>
                <footer><small>第 ${(index + 1) / 2} 轮</small>
                    ${button('copy', 'copy', '复制回答', `data-id="${index}"`)}
                    ${last ? button('edit', 'edit', '编辑上一问') + button('retry', 'refresh', '重新生成') : ''}
                    ${pending || editDraft !== null ? '' : removeButton('turn-' + index, '删除这轮问答')}
                </footer></article>`;
        }).join('');
        const reply = pending ? `<p class="ms-user">${escapeHtml(pending.question)}</p>
            <div class="ms-reply" data-ms-stream>${escapeHtml(pending.partial || '正在回答…')}</div>` : '';
        const extra = [scope.story.mode !== 'none', scope.chatWorldbookMode !== 'none', scope.chatPresetMode !== 'none',
            ...supplements.map(([key]) => scope[key])].filter(Boolean).length;
        const draft = pending ? '' : editDraft ?? drafts.get(session.id) ?? '';
        return `${appHeader('mcseas AI', subtitle, actions + settingsButton(!!pending))}
            <div class="tp-scroll ms-thread" role="log" aria-label="对话记录">
                ${transcript || reply ? transcript + reply : welcome()}
                ${error ? `<p class="ms-error" role="alert">${escapeHtml(error)}</p>` : ''}
            </div>
            ${problem ? `<button class="ms-connect" data-action="mcseas-connect">${escapeHtml(problem)}${icon('arrow')}</button>` : ''}
            <form class="ms-compose" data-form="mcseas">
                ${editDraft !== null && !pending ? '<button type="button" data-action="ms-cancel">正在编辑上一问 · 取消</button>' : ''}
                <textarea name="question" rows="2" maxlength="12000" aria-label="给 mcseas AI 发消息" placeholder="${pending ? '等待回复…' : '给 mcseas AI 发消息'}" ${disabled} required>${escapeHtml(draft)}</textarea>
                <div class="ms-tools">
                    <button type="button" data-action="ms-scope" ${disabled}>${icon('sliders')}读取范围${extra ? ' · +' + extra : ''}</button>
                    ${pending ? button('stop', 'stop', '停止生成', 'class="ms-send"')
                        : `<button class="ms-send" type="submit" aria-label="发送" ${problem || !draft.trim() ? 'disabled' : ''}>${icon('rise')}</button>`}
                </div>
            </form>`;
    }

    function optionsView(session) {
        const scope = scopeDraft;
        return `${appHeader('读取范围', '保存后跨角色卡共用', '', 'ms-back')}
            <form data-form="mcseas-options" class="ms-options">
                <div class="tp-scroll tp-app-body">
                    ${fields.render({ rounds: session.messages.length / 2 })}
                    <label class="tp-field"><strong>自定义指令</strong><textarea name="instructions" maxlength="4000" rows="3" placeholder="例如：回答简洁，引用剧情时标出楼层。">${escapeHtml(scope.instructions)}</textarea></label>
                    <div class="ms-preview" role="status" hidden></div>
                </div>
                <footer><button type="submit" value="preview" class="tp-secondary-button">预览发送内容</button>
                    <button type="submit" value="save" class="tp-primary-button">保存并返回</button></footer>
            </form>`;
    }

    function render() {
        const session = current();
        let body;
        if (page === 'sessions') body = sessionsView();
        else if (page === 'options') body = optionsView(session);
        else body = chatView(session);
        return `<section class="tp-app tp-mcseas">${body}</section>`;
    }

    function input(target) {
        const form = target.form;
        if (!form) return;
        if (form.dataset.form === 'mcseas') {
            if (editDraft !== null) editDraft = target.value;
            else drafts.set(current().id, target.value);
            form.querySelector('.ms-send').disabled = !target.value.trim() || !!connectionProblem(false, connection());
            return;
        }
        fields.input(target);
    }

    function prepared(session, scope, question, replace, settings, signal) {
        const history = replace ? session.messages.slice(0, -2) : session.messages;
        // A retry replaces the last turn, even when that turn was in the selected range.
        if (replace && scope.history.mode === 'range' && scope.history.end === session.messages.length / 2) {
            const end = scope.history.end - 1;
            scope = { ...scope, history: end < scope.history.start ? { mode: 'none' } : { ...scope.history, end } };
        }
        return prepareMcseas({
            context: getContext(), settings, scope, question, history, signal,
        });
    }

    async function submit(form, submitter) {
        if (pending) return;
        if (form.dataset.form === 'mcseas') return ask(form.elements.question.value.trim(), editDraft !== null);
        const session = current();
        const scope = normalizeMcseasScope(scopeDraft);
        const preview = form.querySelector('.ms-preview');
        const report = text => {
            preview.textContent = text;
            preview.hidden = false;
            preview.scrollIntoView({ block: 'start' });
        };
        if (scope.history.mode === 'range' && scope.history.start > scope.history.end) return report('起始位置不能大于结束位置。');
        if (scope.history.mode === 'range' && scope.history.end > session.messages.length / 2) return report('所选轮次超出本次 AI 对话，请重新选择。');
        const problem = fields.problem(scope);
        if (problem) return report(problem);
        const patch = { scope };
        if (scope.chatPresetMode === 'picked') patch.chatPresetSnapshot = scopeDraft.chatPresetSnapshot;
        if (submitter?.value !== 'preview') {
            store.updateAppSettings('mcseas', patch);
            show('chat');
            return;
        }
        const question = editDraft ?? drafts.get(session.id) ?? '';
        submitter.disabled = true;
        report('正在整理预览…');
        try {
            const messages = await prepared(session, scope, question.trim(), editDraft !== null, { ...connection(), ...patch });
            if (!form.isConnected || preview.hidden) return;
            const names = { system: '系统', user: '用户', assistant: '助手' };
            report(messages.map(item => `【${names[item.role]}】\n${item.content || '（尚未输入）'}`).join('\n\n'));
        } catch (err) {
            if (form.isConnected && !preview.hidden) report(err.message);
        } finally {
            submitter.disabled = false;
        }
    }

    function mounted(element) {
        root = element;
        if (page === 'options') fields.syncOptions(root.querySelector('form'));
    }

    async function ask(question, replace) {
        if (!question || pending) return;
        const settings = connection();
        const problem = connectionProblem(false, settings);
        if (problem) return announce(problem);
        const session = current();
        const chatKey = store.getChatKey();
        const controller = new AbortController();
        const { signal } = controller;
        const isCurrent = () => !signal.aborted && store.getChatKey() === chatKey;
        pending = { controller, question, replace, partial: '' };
        confirmDelete = error = '';
        redraw('chat-bottom');
        try {
            const messages = await prepared(session, session.scope, question, replace, settings, signal);
            if (!isCurrent()) return;
            const answer = await requestPhoneReply({
                context: getContext(), settings, messages, signal, maxReplyChars: 32000,
                onDelta(text) {
                    if (!isCurrent()) return;
                    pending.partial = text;
                    const stream = root?.querySelector('[data-ms-stream]');
                    if (!stream) return;
                    const thread = stream.parentElement;
                    const atEnd = thread.scrollHeight - thread.clientHeight - thread.scrollTop < 60;
                    stream.textContent = text;
                    if (atEnd) thread.scrollTop = thread.scrollHeight;
                },
            });
            if (!isCurrent()) return;
            const history = replace ? session.messages.slice(0, -2) : [...session.messages];
            const title = history.length ? session.title : question.replace(/\s+/g, ' ').slice(0, 80);
            history.push({ role: 'user', content: question }, { role: 'assistant', content: answer });
            save({ ...session, title, messages: history });
            if (!replace) drafts.delete(activeId);
            editDraft = null;
        } catch (err) {
            if (isCurrent()) error = err.message;
        } finally {
            if (pending?.controller === controller) {
                pending = null;
                redraw('chat-bottom');
            }
        }
    }

    function click(target) {
        const { action, id } = target.dataset;
        const session = current();
        if (action === 'ms-copy') {
            const text = session.messages[Number(id)]?.content;
            if (!navigator.clipboard?.writeText) return announce('请长按或选中文字复制');
            return navigator.clipboard.writeText(text).then(() => announce('回答已复制'), () => announce('请长按或选中文字复制'));
        }
        if (action === 'ms-stop') {
            pending?.controller.abort();
            pending = null;
            redraw('chat-bottom');
            return;
        }
        if (pending) return;
        if (action === 'ms-scope') return show('options');
        if (action === 'ms-back') return show('chat');
        if (action === 'ms-sessions') return show('sessions');
        if (action === 'ms-new' || action === 'ms-resume') {
            activeId = action === 'ms-new' ? '' : store.getData().mcseasSessions[Number(id)].id;
            if (!activeId) drafts.delete('');
            editDraft = null;
            return show('chat');
        }
        if (action === 'ms-retry') return ask(session.messages.at(-2).content, true);
        if (action === 'ms-example' || action === 'ms-edit' || action === 'ms-cancel') {
            editDraft = action === 'ms-edit' ? session.messages.at(-2).content : null;
            if (action === 'ms-example') drafts.set(session.id, starters[Number(id)]);
            redraw('chat-bottom');
            root.querySelector('textarea').focus();
            return;
        }
        if (target.closest('.ms-books')) return fields.click(target);
        if (action === 'ms-delete') {
            if (confirmDelete !== id) {
                confirmDelete = id;
                redraw();
                return;
            }
            const [type, index] = id.split('-');
            if (type === 'session') {
                const removed = store.updateData(data => data.mcseasSessions.splice(Number(index), 1)[0]);
                drafts.delete(removed.id);
                if (activeId === removed.id) activeId = null;
            } else {
                const messages = [...session.messages];
                messages.splice(Number(index) - 1, 2);
                save({ ...session, messages, title: messages[0]?.content.slice(0, 80) || '' });
            }
            editDraft = null;
            confirmDelete = '';
            redraw();
        }
    }

    return { render, mounted, click, input, submit, reset, current };
}
