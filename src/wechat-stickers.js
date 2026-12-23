const beans = new Map([
    '呵呵', '哈哈', '吐舌', '啊', '酷', '怒', '开心', '汗', '泪', '黑线', '鄙视',
    '不高兴', '怒拳', '钱', '疑问', '阴险', '吐', '咦', '委屈脸', '花心', '呼~', '笑眼',
    '冷', '太开心', '滑稽', '勉强', '狂汗', '乖', '睡觉', '惊哭', '抓狂', '惊讶', '喷',
].map((name, index) => [name, index + 1]));

const faces = new Map([
    ['好耶', ['^ ▽ ^', '✨']], ['收到', ['• ᴗ •', '👌']], ['爱心', ['♥ ω ♥', '💕']], ['笑哭', ['≧ ▽ ≦', '💦']],
    ['贴贴', ['˶ ˘ ³˘', '💗']], ['谢谢', ['◕ ᴗ ◕', '🌷']], ['吃瓜', ['◉ ᴥ ◉', '🍉']], ['委屈', ['ಥ ﹏ ಥ', '💧']],
    ['震惊', ['⊙ 口 ⊙', '❗']], ['疑惑', ['• ︿ •', '❓']], ['生气', ['> 皿 <', '💢']], ['无语', ['一 _ 一', '💬']],
    ['加油', ['•̀ ᴗ •́', '🔥']], ['摸鱼', ['~ ω ~', '🐟']], ['晚安', ['ᴗ ᴗ', '💤']], ['抱抱', ['ˊ ᵕ ˋ', '🫶']],
]);
export const STICKER_NAMES = [...beans.keys(), ...faces.keys()];
export const STICKER_PROMPT = `可以按语气在文字中使用 [表情包：名称]，例如 [表情包：滑稽]。只用以下名称：${STICKER_NAMES.join('、')}。少量使用，避免每句重复。`;
const tabs = [['beans', '经典黄豆'], ['cats', '猫猫'], ['custom', '自定义']];
const imageType = /^image\/(png|jpeg|gif|webp)$/;

// Images stay on this device. Chat history and model requests carry only the sticker name.
export function createStickerBook({ store, escapeHtml, icon, announce }) {
    let key;
    let pictures;
    function album() {
        const next = `tide_phone:stickers:${store.getChatKey()}`;
        if (key === next) return pictures;
        key = next;
        pictures = new Map();
        try {
            const saved = JSON.parse(localStorage.getItem(key) || '[]');
            for (const [name, src] of saved) {
                if (typeof name === 'string' && /^data:image\/(?:png|jpeg|gif|webp);base64,[a-zA-Z0-9+/=]+$/.test(src)) {
                    pictures.set(name, src);
                }
            }
        } catch { /* Built-in stickers are always available. */ }
        return pictures;
    }

    function sticker(name) {
        const label = escapeHtml(name);
        if (beans.has(name)) {
            const src = new URL(`../assets/beans/${beans.get(name)}.png`, import.meta.url);
            return `<img class="wx-bean" src="${src.href}" alt="${label}" title="${label}" draggable="false">`;
        }
        const face = faces.get(name);
        if (face) return `<span class="wx-sticker wx-sticker-${STICKER_NAMES.indexOf(name) % 4}" role="img" aria-label="${label}">
            <span aria-hidden="true"><i>${face[1]}</i>${escapeHtml(face[0])}</span><b>${label}</b>
        </span>`;
        const src = album().get(name);
        return src ? `<img class="wx-sticker-img" alt="${label}" title="${label}" loading="lazy" src="${escapeHtml(src)}">` : '';
    }

    function render(text) {
        let count = 0;
        return String(text ?? '').split(/(\[表情包[：:][^\[\]\n]{1,24}\])/g).map((part, index) => {
            if (index % 2 && count++ < 24) return sticker(part.slice(5, -1).trim()) || escapeHtml(part);
            return escapeHtml(part);
        }).join('');
    }

    function bubble(text) {
        const name = /^\[表情包[：:]([^\[\]\n]{1,24})\]$/.exec(text)?.[1].trim();
        const large = faces.has(name) || (name && !beans.has(name) && album().has(name));
        return `<div class="tp-wx-bubble${large ? ' wx-only-sticker' : ''}">${render(text)}</div>`;
    }

    function button() {
        return `<button class="tp-wx-icon-btn wx-emoji-btn" type="button" data-action="wx-stickers" aria-label="表情包" title="表情包">${icon('smile')}</button>`;
    }

    function panel(tab = 'beans', managing = false) {
        const custom = tab === 'custom';
        const items = [...(custom ? album() : tab === 'cats' ? faces : beans).keys()];
        return `<div class="wx-overlay wx-sticker-sheet" role="dialog" aria-label="表情包">
            <section><header><nav aria-label="表情分类">${tabs.map(([kind, label]) =>
                `<button type="button" data-action="wx-sticker-tab" data-kind="${kind}" aria-pressed="${kind === tab}">${label}</button>`).join('')}</nav>
                ${custom && items.length ? `<button type="button" data-action="wx-sticker-manage" data-managing="${managing}">${managing ? '完成' : '管理'}</button>` : ''}
                <button type="button" data-action="wx-sticker-close" aria-label="收起表情包">${icon('close')}</button></header>
                <div class="wx-stickers${tab === 'beans' ? ' wx-beans' : ''}">
                    ${custom && !managing ? `<label>${icon('plus')}<span>添加</span><input class="tp-sr" type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-wx-image></label>` : ''}
                    ${items.map(name => `<button type="button" data-action="${managing ? 'wx-sticker-remove' : 'wx-sticker-add'}" data-name="${escapeHtml(name)}" aria-label="${escapeHtml(name)}">
                        ${sticker(name)}${custom ? `<span>${managing ? '移除 · ' : ''}${escapeHtml(name)}</span>` : ''}
                    </button>`).join('')}
                </div>
            </section>
        </div>`;
    }

    function save(next) {
        try {
            localStorage.setItem(key, JSON.stringify([...next]));
            pictures = next;
            return true;
        } catch {
            announce('本机空间不足，表情未保存');
            return false;
        }
    }

    function upload(input) {
        const file = input.files?.[0];
        if (!file) return;
        input.value = '';
        if (!imageType.test(file.type) || file.size > 512 * 1024) return announce('请选择 512 KB 以内的 PNG、JPG、WebP 或 GIF');
        const name = file.name.replace(/\.[^.]+$/, '').replace(/[\[\]\r\n]/g, '').trim().slice(0, 24);
        if (!name || STICKER_NAMES.includes(name) || album().has(name)) return announce('表情名称重复或无效，请修改文件名');
        const original = key;
        const reader = new FileReader();
        reader.onload = async () => {
            const image = new Image();
            image.src = reader.result;
            try { await image.decode(); } catch { return announce('图片无法读取'); }
            if (!input.isConnected) return;
            const next = new Map(album()).set(name, reader.result);
            if (key !== original) return;
            if (save(next)) input.closest('.wx-sticker-sheet').outerHTML = panel('custom');
        };
        reader.onerror = () => announce('图片无法读取');
        reader.readAsDataURL(file);
    }

    function remove(target) {
        const next = new Map(album());
        next.delete(target.dataset.name);
        if (save(next)) target.closest('.wx-sticker-sheet').outerHTML = panel('custom', next.size > 0);
    }
    return { render, bubble, button, panel, upload, remove };
}
