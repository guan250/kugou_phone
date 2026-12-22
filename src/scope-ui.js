import { getChatPresetNames, getWorldbookCatalog } from './phone-chat.js';

export const supplements = [
    ['chatIncludeCharacterCard', '角色卡资料'], ['chatIncludeVariables', '当前变量'],
    ['chatIncludeWorldEngine', '世界引擎状态'], ['chatIncludeBaiBai', '柏宝书摘要'],
    ['chatIncludeLittleWhiteBox', '小白盒总结'],
];

export function createScopeFields({ getContext, getDraft, escapeHtml, bookPrefix = 'ms' }) {
    function select(name, value, items) {
        return `<select name="${name}">${items.map(([id, text]) =>
            `<option value="${escapeHtml(id)}" ${id === value ? 'selected' : ''}>${escapeHtml(text)}</option>`).join('')}</select>`;
    }

    function toggle(key, label) {
        return `<label class="ms-toggle">${label}<input type="checkbox" name="${key}" ${getDraft()[key] ? 'checked' : ''}></label>`;
    }

    function range(name, label, count) {
        const value = getDraft()[name];
        const history = name === 'history';
        const min = history ? 1 : 0;
        const unit = history ? '轮' : '楼';
        const number = (key, title, low) => `<label>${title}<input type="number" name="${name}.${key}" required
            value="${value[key]}" min="${low}" max="1000000"></label>`;
        return `<section>
            <label class="tp-field"><strong>${label} <small>${count ? min + '–' + (count - 1 + min) + ' ' + unit : '暂无记录'}</small></strong>
                ${select(name + '.mode', value.mode, [['none', '不读取'], ['recent', '最近几' + unit], ['all', '全部'], ['range', '指定范围']])}
            </label>
            <fieldset data-when="${name}.mode" data-value="recent">${number('recent', '最近' + unit + '数', 1)}</fieldset>
            <fieldset data-when="${name}.mode" data-value="range">${number('start', '起始' + unit, min)}${number('end', '结束' + unit, min)}</fieldset>
            ${history ? '' : toggle('chatIncludeHidden', '读取隐藏楼层')}
        </section>`;
    }

    function render({ rounds } = {}) {
        const scope = getDraft();
        const presets = getChatPresetNames(getContext());
        const named = [['', '请选择预设'], ...presets.map(name => [name, name])];
        if (scope.chatPresetName && !presets.includes(scope.chatPresetName)) named.push([scope.chatPresetName, scope.chatPresetName + '（不可用）']);
        return `${rounds === undefined ? '' : range('history', '本次 AI 对话', rounds)}
            ${range('story', '主聊天', getContext()?.chat?.length || 0)}
            <section>
                <label class="tp-field"><strong>世界书</strong>${select('chatWorldbookMode', scope.chatWorldbookMode, [
                    ['none', '不读取'], ['manual', '逐书、逐条选择'], ['active', '按酒馆规则激活'],
                    ['character', '角色绑定书 · 按关键词'], ['all', '全部条目（含禁用）'],
                ])}</label>
                <fieldset data-when="chatWorldbookMode" data-value="manual" class="ms-books"></fieldset>
            </section>
            <section>
                <label class="tp-field"><strong>预设</strong>${select('chatPresetMode', scope.chatPresetMode, [
                    ['none', '不使用'], ['live', '跟随酒馆当前预设'], ['preset', '指定酒馆预设'], ['picked', '本应用保存的预设快照'],
                ])}</label>
                <fieldset data-when="chatPresetMode" data-value="preset">${select('chatPresetName', scope.chatPresetName, named)}</fieldset>
            </section>
            <section>${supplements.map(([key, label]) => toggle(key, label)).join('')}</section>`;
    }

    async function loadBooks(container) {
        container.textContent = '正在读取目录…';
        const draft = getDraft();
        try {
            const books = await getWorldbookCatalog(getContext());
            if (!container.isConnected || draft !== getDraft()) return;
            container.innerHTML = books.map(book => {
                if (book.loadFailed) return `<p>${escapeHtml(book.name)} 读取失败，请返回后重试</p>`;
                const picked = draft.worldbookSelection.find(item => item.name === book.name)?.entries || [];
                return `<details data-book="${escapeHtml(book.name)}" ${picked.length ? 'open' : ''}>
                    <summary>${escapeHtml(book.name)}</summary>
                    <button type="button" data-action="${bookPrefix}-enabled">勾选启用项</button>
                    <button type="button" data-action="${bookPrefix}-clear">清空</button>
                    ${book.entries.map(entry => `<label><input type="checkbox" value="${escapeHtml(entry.uid)}"
                        ${picked.includes(entry.uid) ? 'checked' : ''} ${entry.enabled ? '' : 'data-off'}>
                        ${escapeHtml(entry.title)}${entry.enabled ? '' : '（已禁用）'}</label>`).join('')}
                </details>`;
            }).join('') || '没有可用的世界书';
            const selectedCount = draft.worldbookSelection.reduce((sum, book) => sum + book.entries.length, 0);
            const missing = selectedCount - container.querySelectorAll('input:checked').length;
            if (missing > 0 && !books.some(book => book.loadFailed)) {
                container.insertAdjacentHTML('afterbegin',
                    `<button type="button" data-action="${bookPrefix}-drop-missing">移除 ${missing} 条失效的选择</button>`);
            }
        } catch {
            container.textContent = '目录加载失败，请返回后重试';
        }
    }

    function syncOptions(form) {
        for (const group of form.querySelectorAll('[data-when]')) {
            group.hidden = group.disabled = form.elements.namedItem(group.dataset.when).value !== group.dataset.value;
        }
        const books = form.querySelector('.ms-books');
        if (!books.hidden && !books.hasChildNodes()) void loadBooks(books);
    }

    function input(target) {
        const form = target.form;
        const scopeDraft = getDraft();
        if (!scopeDraft) return;
        const preview = form.querySelector('.ms-preview');
        if (preview) preview.hidden = true;
        const book = target.closest('[data-book]');
        if (book) {
            const name = book.dataset.book;
            const entries = [...book.querySelectorAll('input:checked')].map(box => box.value);
            scopeDraft.worldbookSelection = scopeDraft.worldbookSelection.filter(item => item.name !== name);
            if (entries.length) scopeDraft.worldbookSelection.push({ name, entries });
        } else {
            const [key, field] = target.name.split('.');
            if (field) scopeDraft[key][field] = target.type === 'number' ? target.valueAsNumber : target.value;
            else scopeDraft[key] = target.type === 'checkbox' ? target.checked : target.value;
            if (target.tagName === 'SELECT') syncOptions(form);
        }
    }

    function click(target) {
        const action = target.dataset.action.slice(bookPrefix.length + 1);
        if (action === 'drop-missing') {
            getDraft().worldbookSelection = [];
            for (const book of target.closest('.ms-books').querySelectorAll('[data-book]')) {
                const checked = book.querySelector('input:checked');
                if (checked) input(checked);
            }
            const preview = target.form.querySelector('.ms-preview');
            if (preview) preview.hidden = true;
            target.remove();
            return;
        }
        if (action === 'enabled' || action === 'clear') {
            const boxes = target.closest('[data-book]').querySelectorAll('input');
            for (const box of boxes) box.checked = action === 'enabled' && !box.hasAttribute('data-off');
            if (boxes.length) input(boxes[0]);
            return;
        }
    }

    function problem(scope, settings) {
        if (scope.story.mode === 'range' && scope.story.start > scope.story.end) return '起始位置不能大于结束位置。';
        if (scope.story.mode === 'range' && scope.story.end >= (getContext()?.chat?.length || 0)) return '所选楼层超出主聊天，请重新选择。';
        if (scope.chatWorldbookMode === 'manual' && !scope.worldbookSelection.length) return '请至少勾选一条世界书内容。';
        if (scope.chatPresetMode === 'preset' && !scope.chatPresetName) return '请选择酒馆预设。';
        if (scope.chatPresetMode === 'picked' && !settings.chatPresetSnapshot?.length) return '请先在 mcseas AI 的「设置 → 预设」保存快照。';
        return '';
    }

    return { render, syncOptions, input, click, problem };
}
