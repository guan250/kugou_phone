// Keep the image local, with the same chat identity as the phone and sticker album.
export function createAvatars({ store, getContext, escapeHtml, icon, announce, render }) {
    function key(kind, name) {
        return 'tide_phone:avatar:' + JSON.stringify([store.getChatKey(), kind, name]);
    }

    // 0.25.0 had no chat ID. Only the player can identify the original chat.
    function legacyKey(kind, name) {
        const context = getContext() || {};
        const card = context.characters?.[context.characterId];
        const avatar = card?.avatar && card.avatar !== 'none' ? card.avatar : '';
        const owner = context.groupId != null && context.groupId !== ''
            ? ['group', context.groupId]
            : avatar ? ['card', avatar] : ['character', context.characterId, card?.name || context.name2];
        return 'tide_phone:avatar:' + JSON.stringify([...owner, kind, name]);
    }

    function read(storageKey) {
        try {
            const src = localStorage.getItem(storageKey);
            return /^data:image\/(webp|png);base64,[a-zA-Z0-9+/=]+$/.test(src) ? src : '';
        } catch { return ''; }
    }

    function source(kind, name) {
        return read(key(kind, name));
    }

    function edit(kind, name, avatar, label = name, badge = false) {
        return `<button type="button" class="tp-edit-avatar" data-action="avatar-edit" data-kind="${kind}"
            data-name="${escapeHtml(name)}" data-label="${escapeHtml(label)}" title="更换头像" aria-label="更换${escapeHtml(label)}的头像">
            ${avatar}${badge ? `<i>${icon('camera')}</i>` : ''}</button>`;
    }

    function open(button) {
        const { kind, name, label } = button.dataset;
        const app = button.closest('.tp-app');
        const preview = button.firstElementChild.outerHTML;
        app.insertAdjacentHTML('beforeend', `<div class="wx-overlay tp-avatar-sheet" role="dialog" aria-label="更换头像"
            data-name="${escapeHtml(name)}" data-kind="${kind}"><section>
            <div>${preview}</div><strong>${escapeHtml(label)}</strong>
            <small>本机保存，仅用于当前角色卡的这段主聊天</small>
            <label>${icon('camera')}从本地选择图片<input type="file" class="tp-sr" data-avatar-file accept="image/png,image/jpeg,image/webp,image/gif"></label>
            ${source(kind, name) ? '<button type="button" data-action="avatar-remove">恢复默认头像</button>'
                : read(legacyKey(kind, name)) ? '<button type="button" data-action="avatar-import">将旧版头像转入本聊天</button>' : ''}
            <button type="button" data-action="avatar-close">取消</button>
            </section></div>`);
    }

    async function upload(input) {
        const file = input.files?.[0];
        if (!file) return;
        input.value = '';
        const sheet = input.closest('.tp-avatar-sheet');
        const { kind, name } = sheet.dataset;
        const original = key(kind, name);
        if (!/^image\/(jpeg|png|gif|webp)$/.test(file.type)) return announce('请选择 JPG、PNG、GIF 或 WebP 图片');
        input.disabled = true;
        let bitmap;
        try {
            bitmap = await createImageBitmap(file);
            if (!sheet.isConnected || key(kind, name) !== original) return;
            const side = Math.min(bitmap.width, bitmap.height);
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = Math.min(side, 192);
            canvas.getContext('2d').drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2,
                side, side, 0, 0, canvas.width, canvas.height);
            save(original, canvas.toDataURL('image/webp', 0.9));
        } catch {
            if (sheet.isConnected) announce('图片无法读取，请换一张');
        } finally {
            bitmap?.close();
            input.disabled = false;
        }
    }

    function save(storageKey, src, previousKey) {
        try {
            if (src) localStorage.setItem(storageKey, src);
            else localStorage.removeItem(storageKey);
            if (previousKey) localStorage.removeItem(previousKey);
        } catch { return announce('浏览器存储空间不足或不可用，头像未修改'); }
        render();
        announce(src ? '头像已保存' : '已恢复默认头像');
    }

    function importLegacy(button) {
        const { kind, name } = button.closest('.tp-avatar-sheet').dataset;
        const previousKey = legacyKey(kind, name);
        const src = read(previousKey);
        if (!src) return announce('未找到旧版头像');
        save(key(kind, name), src, previousKey);
    }

    function remove(button) {
        const { kind, name } = button.closest('.tp-avatar-sheet').dataset;
        save(key(kind, name), '');
    }

    return { source, edit, open, upload, remove, importLegacy };
}
