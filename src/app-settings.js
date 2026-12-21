import { normalizeMcseasScope } from './store.js';
import { APP_PROMPTS as chat, APP_RULES as chatRules } from './wechat-life.js';
import { APP_PROMPTS as zhihu, APP_RULES as zhihuRules } from './zhihu.js';
import { APP_PROMPTS as lore, APP_RULES as loreRules } from './lore.js';
import { APP_PROMPTS as mcseas, APP_RULES as mcseasRules } from './mcseas.js';
import { APP_PROMPTS as news, APP_RULES as newsRules } from './news.js';
import { APP_PROMPTS as catalog, APP_RULES as catalogRules } from './shop-ai.js';
import { APP_PROMPTS as shopUpdate, APP_RULES as shopUpdateRules } from './shop-update.js';
import { APP_PROMPTS as ylg, APP_RULES as ylgRules } from './ylg-ai.js';
import { APP_RULES as shopScopeRules } from './shop-scope.js';

export const appPrompts = {
    chat: { ...chat, ...chatRules },
    zhihu: { ...zhihu, ...zhihuRules },
    lore: { ...lore, ...loreRules },
    mcseas: { ...mcseas, ...mcseasRules },
    news: { ...news, ...newsRules },
    shop: { ...catalog, ...shopUpdate, ...catalogRules, ...shopUpdateRules, ...shopScopeRules },
    ylg: { ...ylg, ...ylgRules },
};

const presetFlags = { zhihu: 'chatPresetZhihu', lore: 'chatPresetLore', news: 'chatPresetNews' };

// The existing range editors and generation paths share these same saved scopes.
export function createAppSettings(store, assistant, loreScope) {
    function scopeFor(app, settings) {
        if (settings.scope) return app === 'lore' ? { story: settings.scope } : settings.scope;
        if (app === 'mcseas') return assistant.current().scope;
        if (app === 'shop') return store.getData().shopScope;
        if (app === 'ylg') return normalizeMcseasScope(store.getData().ylgScope);
        if (app === 'lore') return { story: loreScope() };
        return null;
    }

    function read(app) {
        const settings = store.getAppSettings(app);
        const scope = scopeFor(app, settings);
        if (scope?.chatPresetMode === 'inherit') {
            return {
                ...settings, ...scope,
                chatPresetName: settings.chatPresetName,
                chatPresetMode: settings.chatPresetShop ? settings.chatPresetMode : 'none',
            };
        }
        const flag = presetFlags[app];
        if (flag && !settings[flag]) settings.chatPresetMode = 'none';
        return { ...settings, ...scope };
    }

    // Adopt legacy per-chat and per-session selections the first time this app is saved.
    function saveAll(app, patch = {}) {
        const settings = store.getAppSettings(app);
        const scope = scopeFor(app, settings);
        if (scope && !patch.scope) patch.scope = app === 'lore' ? scope.story : scope;
        if (!scope && !patch.worldbookSelection) patch.worldbookSelection = settings.worldbookSelection;
        return store.updateAppSettings(app, patch);
    }

    function save(app, key, value) {
        const settings = store.getAppSettings(app);
        const scope = scopeFor(app, settings);
        if (scope && Object.hasOwn(scope, key)) {
            const next = { ...scope };
            if (scope.chatPresetMode === 'inherit' && key.startsWith('chatPreset')) {
                const previous = read(app);
                next.chatPresetName = previous.chatPresetName;
                next.chatPresetMode = previous.chatPresetMode;
            }
            next[key] = value;
            store.updateAppSettings(app, { scope: app === 'lore' ? next.story : next });
            return read(app);
        }
        const patch = { [key]: value };
        if (key === 'chatPresetMode' && value !== 'none') {
            if (presetFlags[app]) patch[presetFlags[app]] = true;
            if (app === 'chat' && settings.chatPresetMode === 'none') {
                patch.chatPresetLife = true;
                patch.chatPresetWechat = true;
            }
        }
        return saveAll(app, patch);
    }

    function resetPrompts(app) {
        const patch = { appPrompts: {} };
        if (app === 'chat') {
            patch.chatPersona = '';
            patch.chatCustomSystemPrompt = '';
        }
        if (app === 'lore') patch.lorePrompt = '';
        if (app === 'mcseas' || app === 'ylg') {
            patch.scope = { ...scopeFor(app, store.getAppSettings(app)), instructions: '' };
        }
        saveAll(app, patch);
    }

    return { read, save, saveAll, resetPrompts };
}

export function rangeFields(key, range, count) {
    const history = key === 'history';
    const unit = history ? '轮' : '楼';
    const min = history ? 1 : 0;
    const max = history ? Math.max(1, count) : Math.max(0, count - 1);
    const modes = [['none', '不读取'], ['recent', '最近几' + unit], ['range', '指定范围'], ['all', '全部']];
    const number = (name, label, low, high) => `<label class="tp-field"><span>${label}</span>
        <input type="number" min="${low}" max="${high}" data-range="${key}" data-part="${name}" value="${range[name]}"></label>`;
    return `<label class="tp-field"><span>${history ? '本组 AI 对话' : '主聊天'} · 共 ${count} ${unit}</span>
        <select data-range="${key}" data-part="mode">${modes.map(([id, label]) =>
            `<option value="${id}" ${!count && id === 'range' ? 'disabled' : ''} ${range.mode === id ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
        ${range.mode === 'recent' ? number('recent', '最近' + unit + '数', 1, 1000000) : ''}
        ${range.mode === 'range' ? `<div class="tp-form-grid">${number('start', '起始' + unit, min, max)}
            ${number('end', '结束' + unit, min, max)}</div>` : ''}`;
}
