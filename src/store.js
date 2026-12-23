import { normalizeWallet } from './wallet.js';
import { normalizeYlg } from './ylg-state.js';
import { DEFAULT_SHOP_STATE, normalizeShopState } from './shop-state.js';
import { normalizeGroupPacket } from './wechat-packets.js';

export const NS = 'tide_phone';

const STORAGE_PREFIX = 'tide_phone:storage:';
const MAX_ID = 100;
const MAX_IDENTITY_CHARS = 1000;
const MAX_PENDING_EVENT_CHARS = 8000;
const MAX_MOMENTS = 80;
const MAX_LORE_ROUNDS = 20;
export const MAX_LORE_CONTENT_CHARS = 32000;
const MAX_LORE_PROMPT_CHARS = 4000;
const DEFAULT_LORE_BUDGET = 32000;
const MIN_LORE_BUDGET = 2000;
const MAX_LORE_BUDGET = 500000;
const MIN_LORE_RECENT = 1;
const MAX_LORE_RECENT = 1000000;
const MAX_PHONE_MESSAGES = 160;
export const MAX_WECHAT_REPLY_CHARS = 30000;
const MAX_WECHAT_CONTACTS = 50;
export const MAX_WECHAT_THREADS = 60;
export const MAX_WECHAT_GROUPS = 60;
export const MAX_WECHAT_GROUP_NAME_CHARS = 80;
export const MAX_WECHAT_GROUP_MEMBERS = 50;
export const MAX_WECHAT_GROUP_MESSAGES = 160;
export const MAX_WECHAT_GROUP_MESSAGE_CHARS = MAX_WECHAT_REPLY_CHARS;
export const MAX_WECHAT_GROUP_ANNOUNCEMENT_CHARS = 1000;
const MAX_ZHIHU_QUESTIONS = 50;
export const MAX_ZHIHU_LIKES = 99999999;
export const MAX_ZHIHU_COMMENT_CHARS = 500;
const MAX_ZHIHU_TITLE_CHARS = 120;
export const MAX_ZHIHU_AUTHOR_CHARS = 40;
export const MAX_ZHIHU_CONTENT_CHARS = 96000;
const MAX_MCSEAS_SESSIONS = 50;
const MAX_MCSEAS_ROUNDS = 100;
const MAX_MCSEAS_TITLE_CHARS = 80;
const MAX_MCSEAS_USER_CHARS = 12000;
const MAX_MCSEAS_ASSISTANT_CHARS = 32000;
const MAX_PRESET_SNAPSHOT_CHARS = 30000;
const MAX_APP_PROMPT_CHARS = 32000;
export const MAX_NEWS_TITLE_CHARS = 100;
export const MAX_NEWS_SUMMARY_CHARS = 240;
export const MAX_NEWS_BODY_CHARS = 26000;
export const MAX_NEWS_PUBLISHED_ON_CHARS = 32;
const MAX_NEWS_NAME_CHARS = 32;
const MAX_NEWS_SOURCE_CHARS = 64;
export const MIN_LAUNCHER_SIZE = 44;
export const MAX_LAUNCHER_SIZE = 88;
const PHONE_MESSAGE_KINDS = new Set(['text', 'voice', 'redpacket', 'transfer', 'pat']);
const LORE_SCOPE_MODES = new Set(['recent', 'range', 'all', 'none']);
const PRESET_SNAPSHOT_ROLES = new Set(['system', 'user', 'assistant']);
const APP_NAMES = Object.freeze(['chat', 'shop', 'ylg', 'lore', 'mcseas', 'news', 'zhihu']);
const APP_SETTING_KEYS = Object.freeze([
    'chatMaxTokens',
    'chatTemperature',
    'chatSendTemperature',
    'chatStream',
    'chatReadRecent',
    'chatIncludeCharacterCard',
    'chatIncludeHidden',
    'chatIncludeVariables',
    'chatIncludeWorldEngine',
    'chatIncludeBaiBai',
    'chatIncludeLittleWhiteBox',
    'chatWorldbookMode',
    'chatWorldbookMixed',
    'worldbookSelection',
    'chatPresetMode',
    'chatPresetName',
    'chatPresetSnapshot',
    'chatPresetWechat',
    'chatPresetLife',
    'chatPresetLore',
    'chatPresetZhihu',
    'chatPresetNews',
    'chatPresetShop',
    'lorePrompt',
    'loreBudget',
    'chatPersona',
    'chatCustomSystemPrompt',
    'appPrompts',
    'appReplyLimitSet',
]);
const APP_PROMPT_KEY_PATTERN = /^[A-Za-z0-9_-]+$/;
export const NEWS_SECTIONS = Object.freeze(['国际版', '国内版', '时政版', '民生版', '娱乐版', '趣闻']);
const NEWS_TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export const DEFAULT_SETTINGS = Object.freeze({
    appSettings: Object.freeze({}),
    version: 1,
    theme: 'abyss',
    accent: 'coral',
    motion: true,
    liveWallpaper: true,
    openOnStart: false,
    launcherSize: 58,
    chatConnectionMode: 'profile',
    chatProfileId: '',
    chatApiUrl: '',
    chatApiKey: '',
    chatModel: '',
    chatViaBackend: false,
    chatRawUrl: false,
    chatMaxTokens: 30000,
    chatTemperature: 0.8,
    chatSendTemperature: true,
    chatStream: false,
    chatReadRecent: 24,
    lorePrompt: '',
    loreBudget: DEFAULT_LORE_BUDGET,
    chatIncludeCharacterCard: false,
    chatIncludeHidden: false,
    chatIncludeVariables: false,
    chatIncludeWorldEngine: false,
    chatIncludeBaiBai: false,
    chatIncludeLittleWhiteBox: false,
    chatWorldbookMode: 'none',
    chatWorldbookMixed: false,
    chatPresetMode: 'none',
    chatPresetName: '',
    chatPresetSnapshot: Object.freeze([]),
    chatPresetWechat: true,
    chatPresetLife: false,
    chatPresetLore: false,
    chatPresetZhihu: false,
    chatPresetNews: false,
    chatPresetShop: false,
    chatPersona: '',
    chatCustomSystemPrompt: '',
    chatPostProcessing: 'none',
    chatIncludeBody: '',
    chatExcludeBody: '',
    chatIncludeHeaders: '',
    chatArchives: Object.freeze([]),
    position: Object.freeze({ x: null, y: null }),
    launcherPosition: Object.freeze({ x: null, y: null }),
});

const DEFAULT_STORY_RANGE = Object.freeze({ mode: 'none', recent: 24, start: 0, end: 0 });
const DEFAULT_SHOP_SCOPE = Object.freeze({
    story: DEFAULT_STORY_RANGE,
    chatIncludeHidden: false,
    chatWorldbookMode: 'none',
    worldbookSelection: Object.freeze([]),
    chatIncludeCharacterCard: false,
    chatIncludeVariables: false,
    chatIncludeWorldEngine: false,
    chatIncludeBaiBai: false,
    chatIncludeLittleWhiteBox: false,
    chatPresetMode: 'inherit',
    chatPresetName: '',
});

export const DEFAULT_DATA = Object.freeze({
    version: 1,
    appSettings: Object.freeze({}),
    shop: DEFAULT_SHOP_STATE,
    shopScope: DEFAULT_SHOP_SCOPE,
    ylg: normalizeYlg(),
    ylgScope: null,
    moments: Object.freeze([]),
    loreMessages: Object.freeze([]),
    loreArchives: Object.freeze([]),
    loreScope: null,
    zhihuQuestions: Object.freeze([]),
    mcseasSessions: Object.freeze([]),
    newsIssue: null,
    phoneMessages: Object.freeze([]),
    wechatContacts: Object.freeze([]),
    wechatThreads: Object.freeze({}),
    wechatGroups: Object.freeze([]),
    wechatProfile: Object.freeze({ signature: '', wechatId: '' }),
    activeWechatName: '',
    wechatAccounts: Object.freeze([]),
    smsInbox: Object.freeze([]),
    worldbookSelection: Object.freeze([]),
});

const THEMES = new Set(['abyss', 'dawn', 'moss']);
const ACCENTS = new Set(['coral', 'mint', 'gold']);
const CONNECTION_MODES = new Set(['profile', 'direct']);
const PRESET_MODES = new Set(['none', 'preset', 'live', 'picked']);
const SHOP_PRESET_MODES = new Set(['inherit', ...PRESET_MODES]);
const WORLDBOOK_MODES = new Set(['none', 'active', 'character', 'all', 'manual']);
const POST_PROCESSING_MODES = new Set(['none', 'merge', 'semi', 'strict']);
let fallbackSequence = 0;

function isObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function clone(value) {
    if (typeof globalThis.structuredClone === 'function') {
        try {
            return globalThis.structuredClone(value);
        } catch {
            // Fall through for environments that expose an incomplete implementation.
        }
    }
    return JSON.parse(JSON.stringify(value));
}

export function makeId() {
    try {
        const id = globalThis.crypto?.randomUUID?.();
        if (id) return id;
    } catch {
        // Use the deterministic-shape fallback below.
    }
    fallbackSequence += 1;
    return `tp-${Date.now().toString(36)}-${fallbackSequence.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function text(value, maxLength, fallback = '') {
    if (value === null || value === undefined) return fallback;
    return String(value).trim().slice(0, maxLength);
}

function timestamp(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? Math.round(number) : Date.now();
}

function boolean(value, fallback) {
    return typeof value === 'boolean' ? value : fallback;
}

function coordinate(value) {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? Math.round(number) : null;
}

function numberInRange(value, fallback, min, max) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(Math.max(number, min), max);
}

function normalizeLauncherSize(value) {
    if (typeof value !== 'number' && typeof value !== 'string') return DEFAULT_SETTINGS.launcherSize;
    if (typeof value === 'string' && !value.trim()) return DEFAULT_SETTINGS.launcherSize;
    const size = Number(value);
    if (!Number.isFinite(size)) return DEFAULT_SETTINGS.launcherSize;
    return Math.round(Math.min(Math.max(size, MIN_LAUNCHER_SIZE), MAX_LAUNCHER_SIZE));
}

function stableId(value, seen) {
    let id = text(value, MAX_ID);
    if (!id || seen.has(id)) id = makeId();
    if (seen.has(id)) {
        do {
            id = makeId();
        } while (seen.has(id));
    }
    seen.add(id);
    return id;
}

function normalizePosition(raw) {
    return {
        x: coordinate(raw?.x),
        y: coordinate(raw?.y),
    };
}

function stringList(value, maxItems, maxLength) {
    if (!Array.isArray(value)) return [];
    const out = [];
    const seen = new Set();
    for (const item of value) {
        if (out.length >= maxItems) break;
        const normalized = text(item, maxLength);
        if (!normalized || seen.has(normalized)) continue;
        seen.add(normalized);
        out.push(normalized);
    }
    return out;
}

function normalizePresetSnapshot(value) {
    if (!Array.isArray(value)) return [];
    const out = [];
    for (const item of value) {
        if (!isObject(item)) continue;
        const content = text(item.content, MAX_PRESET_SNAPSHOT_CHARS);
        if (!content) continue;
        out.push({
            identifier: text(item.identifier, 100),
            name: text(item.name, 120) || '未命名条目',
            content,
            role: PRESET_SNAPSHOT_ROLES.has(item.role) ? item.role : 'system',
            afterHistory: boolean(item.afterHistory, false),
        });
    }
    return out;
}

function normalizeArchives(value) {
    if (!Array.isArray(value)) return [];
    const out = [];
    const seen = new Set();
    for (const item of value) {
        if (out.length >= 30) break;
        if (!isObject(item)) continue;
        const name = text(item.name, 80);
        if (!name || seen.has(name)) continue;
        seen.add(name);
        out.push({
            name,
            apiUrl: text(item.apiUrl, 2000),
            apiKey: text(item.apiKey, 4000),
            model: text(item.model, 200),
            viaBackend: boolean(item.viaBackend, false),
            rawUrl: boolean(item.rawUrl, false),
        });
    }
    return out;
}

export const MAX_SELECTED_BOOKS = 120;
export const MAX_SELECTED_ENTRIES = 2000;

function normalizeWorldbookSelection(value) {
    if (!Array.isArray(value)) return [];
    const out = [];
    const seenBooks = new Set();
    for (const item of value) {
        if (out.length >= MAX_SELECTED_BOOKS) break;
        if (!isObject(item)) continue;
        const name = text(item.name, 240);
        if (!name || seenBooks.has(name)) continue;
        seenBooks.add(name);
        out.push({
            name,
            entries: stringList(item.entries, MAX_SELECTED_ENTRIES, 100),
        });
    }
    return out;
}

function normalizeScopeRange(value, defaults, minStart) {
    const range = isObject(value) ? value : {};
    const integerAtLeast = (input, fallback, minimum) => {
        const number = Number(input);
        return Number.isFinite(number) ? Math.max(minimum, Math.round(number)) : fallback;
    };
    return {
        mode: LORE_SCOPE_MODES.has(range.mode) ? range.mode : defaults.mode,
        recent: Math.round(numberInRange(range.recent, defaults.recent, MIN_LORE_RECENT, MAX_LORE_RECENT)),
        start: integerAtLeast(range.start, defaults.start, minStart),
        end: integerAtLeast(range.end, defaults.end, minStart),
    };
}

function normalizeReferenceScope(source) {
    return {
        story: normalizeScopeRange(source.story, DEFAULT_STORY_RANGE, 0),
        chatIncludeHidden: boolean(source.chatIncludeHidden, false),
        chatWorldbookMode: WORLDBOOK_MODES.has(source.chatWorldbookMode) ? source.chatWorldbookMode : 'none',
        worldbookSelection: normalizeWorldbookSelection(source.worldbookSelection),
        chatPresetName: text(source.chatPresetName, 160),
        chatIncludeCharacterCard: boolean(source.chatIncludeCharacterCard, false),
        chatIncludeVariables: boolean(source.chatIncludeVariables, false),
        chatIncludeWorldEngine: boolean(source.chatIncludeWorldEngine, false),
        chatIncludeBaiBai: boolean(source.chatIncludeBaiBai, false),
        chatIncludeLittleWhiteBox: boolean(source.chatIncludeLittleWhiteBox, false),
    };
}

export function normalizeMcseasScope(raw) {
    const source = isObject(raw) ? raw : {};
    return {
        ...normalizeReferenceScope(source),
        history: normalizeScopeRange(source.history, { mode: 'recent', recent: 10, start: 1, end: 1 }, 1),
        chatPresetMode: PRESET_MODES.has(source.chatPresetMode) ? source.chatPresetMode : 'none',
        instructions: text(source.instructions, MAX_LORE_PROMPT_CHARS),
    };
}

export function normalizeShopScope(raw) {
    const source = isObject(raw) ? raw : {};
    return {
        ...normalizeReferenceScope(source),
        chatPresetMode: SHOP_PRESET_MODES.has(source.chatPresetMode) ? source.chatPresetMode : 'inherit',
    };
}

function normalizeSettings(raw) {
    return { ...normalizeSharedSettings(raw), appSettings: normalizeAppSettings(raw?.appSettings) };
}

function normalizeSharedSettings(raw) {
    const source = isObject(raw) ? raw : {};
    const position = isObject(source.position) ? source.position : {};
    const launcherPosition = isObject(source.launcherPosition) ? source.launcherPosition : {};
    const hasLauncherSize = Object.hasOwn(source, 'launcherSize');
    return {
        version: 1,
        theme: THEMES.has(source.theme) ? source.theme : DEFAULT_SETTINGS.theme,
        accent: ACCENTS.has(source.accent) ? source.accent : DEFAULT_SETTINGS.accent,
        motion: boolean(source.motion, DEFAULT_SETTINGS.motion),
        liveWallpaper: boolean(source.liveWallpaper, DEFAULT_SETTINGS.liveWallpaper),
        // 旧版会把默认 true 随任意设置一起保存；缺少 launcherSize 时只迁移这一次，之后尊重明确选择。
        openOnStart: hasLauncherSize ? boolean(source.openOnStart, DEFAULT_SETTINGS.openOnStart) : false,
        launcherSize: normalizeLauncherSize(source.launcherSize),
        chatConnectionMode: CONNECTION_MODES.has(source.chatConnectionMode)
            ? source.chatConnectionMode
            : DEFAULT_SETTINGS.chatConnectionMode,
        chatProfileId: text(source.chatProfileId, 160),
        chatApiUrl: text(source.chatApiUrl, 2000),
        chatApiKey: text(source.chatApiKey, 4000),
        chatModel: text(source.chatModel, 200),
        chatViaBackend: boolean(source.chatViaBackend, DEFAULT_SETTINGS.chatViaBackend),
        chatRawUrl: boolean(source.chatRawUrl, DEFAULT_SETTINGS.chatRawUrl),
        chatMaxTokens: Math.round(numberInRange(source.chatMaxTokens, DEFAULT_SETTINGS.chatMaxTokens, 32, 32768)),
        chatTemperature: numberInRange(source.chatTemperature, DEFAULT_SETTINGS.chatTemperature, 0, 2),
        chatSendTemperature: boolean(source.chatSendTemperature, DEFAULT_SETTINGS.chatSendTemperature),
        chatStream: boolean(source.chatStream, DEFAULT_SETTINGS.chatStream),
        chatReadRecent: Math.round(numberInRange(source.chatReadRecent, DEFAULT_SETTINGS.chatReadRecent, -1, 200)),
        lorePrompt: text(source.lorePrompt, MAX_LORE_PROMPT_CHARS),
        loreBudget: Math.round(numberInRange(source.loreBudget, DEFAULT_LORE_BUDGET, MIN_LORE_BUDGET, MAX_LORE_BUDGET)),
        chatIncludeCharacterCard: boolean(source.chatIncludeCharacterCard, DEFAULT_SETTINGS.chatIncludeCharacterCard),
        chatIncludeHidden: boolean(source.chatIncludeHidden, DEFAULT_SETTINGS.chatIncludeHidden),
        chatIncludeVariables: boolean(source.chatIncludeVariables, DEFAULT_SETTINGS.chatIncludeVariables),
        chatIncludeWorldEngine: boolean(source.chatIncludeWorldEngine, DEFAULT_SETTINGS.chatIncludeWorldEngine),
        chatIncludeBaiBai: boolean(source.chatIncludeBaiBai, DEFAULT_SETTINGS.chatIncludeBaiBai),
        chatIncludeLittleWhiteBox: boolean(source.chatIncludeLittleWhiteBox, DEFAULT_SETTINGS.chatIncludeLittleWhiteBox),
        chatWorldbookMode: WORLDBOOK_MODES.has(source.chatWorldbookMode)
            ? source.chatWorldbookMode
            : DEFAULT_SETTINGS.chatWorldbookMode,
        chatWorldbookMixed: boolean(source.chatWorldbookMixed, DEFAULT_SETTINGS.chatWorldbookMixed),
        chatPresetMode: PRESET_MODES.has(source.chatPresetMode)
            ? source.chatPresetMode
            : DEFAULT_SETTINGS.chatPresetMode,
        chatPresetName: text(source.chatPresetName, 160),
        chatPresetSnapshot: normalizePresetSnapshot(source.chatPresetSnapshot),
        chatPresetWechat: boolean(source.chatPresetWechat, DEFAULT_SETTINGS.chatPresetWechat),
        chatPresetLife: boolean(source.chatPresetLife, DEFAULT_SETTINGS.chatPresetLife),
        chatPresetLore: boolean(source.chatPresetLore, DEFAULT_SETTINGS.chatPresetLore),
        chatPresetZhihu: boolean(source.chatPresetZhihu, DEFAULT_SETTINGS.chatPresetZhihu),
        chatPresetNews: boolean(source.chatPresetNews, DEFAULT_SETTINGS.chatPresetNews),
        chatPresetShop: boolean(source.chatPresetShop, DEFAULT_SETTINGS.chatPresetShop),
        chatPersona: text(source.chatPersona, 3000),
        chatCustomSystemPrompt: text(source.chatCustomSystemPrompt, 12000),
        chatPostProcessing: POST_PROCESSING_MODES.has(source.chatPostProcessing)
            ? source.chatPostProcessing
            : DEFAULT_SETTINGS.chatPostProcessing,
        chatIncludeBody: text(source.chatIncludeBody, 12000),
        chatExcludeBody: text(source.chatExcludeBody, 12000),
        chatIncludeHeaders: text(source.chatIncludeHeaders, 12000),
        chatArchives: normalizeArchives(source.chatArchives),
        position: normalizePosition(position),
        launcherPosition: normalizePosition(launcherPosition),
    };
}

function normalizeAppPrompts(value) {
    if (!isObject(value)) return {};
    const out = {};
    for (const [key, prompt] of Object.entries(value)) {
        if (!APP_PROMPT_KEY_PATTERN.test(key) || typeof prompt !== 'string') continue;
        setOwnEntry(out, key, text(prompt, MAX_APP_PROMPT_CHARS));
    }
    return out;
}

function normalizeAppSettingsEntry(raw) {
    if (!isObject(raw)) return {};
    const explicit = {};
    for (const key of APP_SETTING_KEYS) {
        if (Object.hasOwn(raw, key)) explicit[key] = raw[key];
    }
    const normalized = normalizeSharedSettings(explicit);
    const out = {};
    for (const key of APP_SETTING_KEYS) {
        if (!Object.hasOwn(explicit, key)) continue;
        if (key === 'worldbookSelection') out[key] = normalizeWorldbookSelection(explicit[key]);
        else if (key === 'appPrompts') out[key] = normalizeAppPrompts(explicit[key]);
        else if (key === 'appReplyLimitSet') out[key] = boolean(explicit[key], false);
        else out[key] = normalized[key];
    }
    return out;
}

function normalizeAppSettings(raw) {
    if (!isObject(raw)) return {};
    const out = {};
    for (const app of APP_NAMES) {
        if (!Object.hasOwn(raw, app)) continue;
        const entry = normalizeAppSettingsEntry(raw[app]);
        if (app === 'shop' && typeof raw[app]?.shopAutoReply === 'boolean') {
            entry.shopAutoReply = raw[app].shopAutoReply;
        }
        const scope = raw[app]?.scope;
        if (isObject(scope)) {
            if (app === 'shop') entry.scope = normalizeShopScope(scope);
            if (app === 'ylg' || app === 'mcseas') entry.scope = normalizeMcseasScope(scope);
            if (app === 'lore') entry.scope = normalizeLoreScope(scope);
        }
        if (Object.keys(entry).length) out[app] = entry;
    }
    return out;
}

function assertAppName(app) {
    if (!APP_NAMES.includes(app)) throw new TypeError(`Unsupported app: ${String(app)}`);
}

function normalizeMoments(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    const out = [];
    for (const item of value) {
        if (out.length >= MAX_MOMENTS) break;
        if (!isObject(item)) continue;
        const body = text(item.text, MAX_WECHAT_REPLY_CHARS);
        if (!body) continue;
        const seenComments = new Set();
        const comments = [];
        if (Array.isArray(item.comments)) {
            for (const comment of item.comments) {
                if (!isObject(comment)) continue;
                const commentText = text(comment.text, MAX_WECHAT_REPLY_CHARS);
                if (!commentText) continue;
                comments.push({
                    id: stableId(comment.id, seenComments),
                    author: text(comment.author, 80),
                    text: commentText,
                    createdAt: timestamp(comment.createdAt),
                });
            }
        }
        out.push({
            id: stableId(item.id, seen),
            author: text(item.author, 80),
            text: body,
            mood: text(item.mood, 20, '平静') || '平静',
            createdAt: timestamp(item.createdAt),
            liked: item.liked === true,
            likers: stringList(item.likers, Number.MAX_SAFE_INTEGER, 80),
            comments,
        });
    }
    return out;
}

function normalizeLoreContent(value, maxLength = MAX_LORE_CONTENT_CHARS) {
    if (typeof value !== 'string') return '';
    const content = value.slice(0, maxLength);
    return content.trim() ? content : '';
}

function normalizeLoreMessages(value) {
    if (!Array.isArray(value)) return [];
    const rounds = [];
    for (let index = 0; index < value.length;) {
        const item = value[index];
        if (isObject(item) && item.detached === true) {
            const role = item.role === 'user' || item.role === 'assistant' ? item.role : '';
            const content = normalizeLoreContent(item.content);
            if (role && content) rounds.push([{ role, content, detached: true }]);
            index += 1;
            continue;
        }
        const assistant = value[index + 1];
        if (!isObject(item) || !isObject(assistant)
            || assistant.detached === true
            || item.role !== 'user' || assistant.role !== 'assistant') {
            index += 1;
            continue;
        }
        const userContent = normalizeLoreContent(item.content);
        const assistantContent = normalizeLoreContent(assistant.content);
        if (!userContent || !assistantContent) {
            index += 1;
            continue;
        }
        rounds.push([
            { role: 'user', content: userContent },
            { role: 'assistant', content: assistantContent },
        ]);
        index += 2;
    }
    return rounds.slice(-MAX_LORE_ROUNDS).flat();
}

function normalizeLoreArchives(value) {
    if (!Array.isArray(value)) return [];
    const out = [];
    for (const group of value) {
        const messages = normalizeLoreMessages(group);
        if (messages.length) out.push(messages);
    }
    return out;
}

function normalizeLoreScope(value) {
    if (!isObject(value) || !LORE_SCOPE_MODES.has(value.mode)) return null;
    const nonNegativeInteger = (input, fallback) => {
        const number = Number(input);
        return Number.isFinite(number) ? Math.max(0, Math.round(number)) : fallback;
    };
    return {
        mode: value.mode,
        recent: Math.round(numberInRange(value.recent, 24, MIN_LORE_RECENT, MAX_LORE_RECENT)),
        start: nonNegativeInteger(value.start, 0),
        end: nonNegativeInteger(value.end, 0),
    };
}

function normalizeMcseasMessages(value) {
    if (!Array.isArray(value)) return [];
    const rounds = [];
    for (let index = 0; index < value.length;) {
        const user = value[index];
        const assistant = value[index + 1];
        if (!isObject(user) || !isObject(assistant) || user.role !== 'user' || assistant.role !== 'assistant') {
            index += 1;
            continue;
        }
        const userContent = normalizeLoreContent(user.content, MAX_MCSEAS_USER_CHARS);
        const assistantContent = normalizeLoreContent(assistant.content, MAX_MCSEAS_ASSISTANT_CHARS);
        if (!userContent || !assistantContent) {
            index += 1;
            continue;
        }
        rounds.push([
            { role: 'user', content: userContent },
            { role: 'assistant', content: assistantContent },
        ]);
        index += 2;
    }
    return rounds.slice(-MAX_MCSEAS_ROUNDS).flat();
}

function normalizeMcseasSessions(value) {
    if (!Array.isArray(value)) return [];
    const seenIds = new Set();
    const out = [];
    for (const item of value) {
        if (out.length >= MAX_MCSEAS_SESSIONS) break;
        if (!isObject(item)) continue;
        const id = text(item.id, MAX_ID);
        if (!id || seenIds.has(id)) continue;
        seenIds.add(id);
        out.push({
            id,
            title: text(item.title, MAX_MCSEAS_TITLE_CHARS),
            messages: normalizeMcseasMessages(item.messages),
            scope: normalizeMcseasScope(item.scope),
        });
    }
    return out;
}

export function normalizeNewsDetails(value, { keepLiked = false } = {}) {
    if (!isObject(value)) return null;
    const reporter = typeof value.reporter === 'string' ? text(value.reporter, MAX_NEWS_NAME_CHARS) : '';
    const source = typeof value.source === 'string' ? text(value.source, MAX_NEWS_SOURCE_CHARS) : '';
    const time = typeof value.time === 'string' ? text(value.time) : '';
    if (!reporter || !source || !NEWS_TIME_PATTERN.test(time)) return null;
    if (!Number.isSafeInteger(value.likes) || value.likes < 0) return null;
    if (!Array.isArray(value.comments)) return null;
    const authors = new Set();
    const comments = [];
    for (const item of value.comments) {
        if (!isObject(item)) continue;
        const author = typeof item.author === 'string' ? text(item.author, MAX_NEWS_NAME_CHARS) : '';
        const content = typeof item.content === 'string' ? text(item.content) : '';
        if (!author || !content || !Number.isSafeInteger(item.likes) || item.likes < 0) continue;
        const comment = { author, content, likes: item.likes };
        if (keepLiked && item.liked === true) comment.liked = true;
        if (typeof item.replyTo === 'string') {
            const replyTo = text(item.replyTo, MAX_NEWS_NAME_CHARS);
            if (replyTo && authors.has(replyTo)) comment.replyTo = replyTo;
        }
        comments.push(comment);
        authors.add(author);
    }
    if (value.comments.length && !comments.length) return null;
    const details = { reporter, source, time, likes: value.likes, comments };
    if (keepLiked && value.liked === true) details.liked = true;
    return details;
}

export function normalizeNewsIssue(value) {
    if (!isObject(value) || !Number.isInteger(value.number) || value.number <= 0) return null;
    if (!isObject(value.sections)) return null;
    const publishedOn = typeof value.publishedOn === 'string'
        ? text(value.publishedOn, MAX_NEWS_PUBLISHED_ON_CHARS)
        : '';
    const sections = {};
    for (const sectionName of NEWS_SECTIONS) {
        const source = value.sections[sectionName] ?? [];
        if (!Array.isArray(source)) return null;
        const articles = [];
        for (const item of source) {
            if (typeof item?.title !== 'string' || typeof item?.summary !== 'string') continue;
            const title = text(item.title, MAX_NEWS_TITLE_CHARS);
            const summary = text(item.summary, MAX_NEWS_SUMMARY_CHARS);
            if (!title || !summary) continue;
            const body = typeof item.body === 'string' ? text(item.body, MAX_NEWS_BODY_CHARS) : '';
            const article = {
                title,
                summary,
                body,
            };
            if (body) {
                const details = normalizeNewsDetails(item, { keepLiked: true });
                if (details) Object.assign(article, details);
            }
            articles.push(article);
        }
        sections[sectionName] = articles;
    }
    if (!NEWS_SECTIONS.some(name => sections[name].length)) return null;
    const issue = { number: value.number };
    if (publishedOn) issue.publishedOn = publishedOn;
    issue.sections = sections;
    return issue;
}

function normalizeZhihuAnswers(value) {
    if (!Array.isArray(value)) return [];
    const out = [];
    for (const item of value) {
        if (!isObject(item)) continue;
        const author = text(item.author, MAX_ZHIHU_AUTHOR_CHARS);
        const content = text(item.content, MAX_ZHIHU_CONTENT_CHARS);
        const preview = text(item.preview, MAX_ZHIHU_CONTENT_CHARS);
        if (!author || (!content && !preview)) continue;
        const likes = Math.round(numberInRange(item.likes, 0, 0, MAX_ZHIHU_LIKES));
        const comments = [];
        if (Array.isArray(item.comments)) {
            for (const comment of item.comments) {
                if (!isObject(comment)) continue;
                const commentAuthor = text(comment.author, MAX_ZHIHU_AUTHOR_CHARS);
                const commentContent = text(comment.content, MAX_ZHIHU_CONTENT_CHARS);
                if (!commentAuthor || !commentContent) continue;
                comments.push({ author: commentAuthor, content: commentContent });
            }
        }
        out.push({
            author,
            content,
            ...(preview ? { preview } : {}),
            upvoted: item.upvoted === true,
            likes,
            comments,
        });
    }
    return out;
}

function normalizeZhihuQuestions(value) {
    if (!Array.isArray(value)) return [];
    const seenIds = new Set();
    const out = [];
    for (const item of value) {
        if (out.length >= MAX_ZHIHU_QUESTIONS) break;
        if (!isObject(item)) continue;
        const id = typeof item.id === 'string' ? item.id.trim() : '';
        if (!id || id.length > MAX_ID || seenIds.has(id)) continue;
        const title = text(item.title, MAX_ZHIHU_TITLE_CHARS);
        const author = text(item.author, MAX_ZHIHU_AUTHOR_CHARS);
        if (!title || !author) continue;
        seenIds.add(id);
        out.push({ id, title, author, answers: normalizeZhihuAnswers(item.answers) });
    }
    return out;
}

function normalizePhoneMessages(value) {
    if (!Array.isArray(value)) return [];
    // Keep outstanding payments available to both parties until collection.
    const recent = value.filter((item, index) => index >= value.length - MAX_PHONE_MESSAGES
        || (item?.meta?.payable === true && !item.meta.claimed && ['redpacket', 'transfer'].includes(item.kind)));
    const seen = new Set();
    const out = [];
    for (const item of recent) {
        if (!isObject(item)) continue;
        const role = item.role === 'user' || item.role === 'assistant' ? item.role : '';
        const body = text(item.text, MAX_WECHAT_REPLY_CHARS);
        if (!role || !body) continue;
        const entry = {
            id: stableId(item.id, seen),
            role,
            text: body,
            createdAt: timestamp(item.createdAt),
        };
        if (PHONE_MESSAGE_KINDS.has(item.kind) && item.kind !== 'text') {
            entry.kind = item.kind;
        }
        if (isObject(item.meta)) {
            const meta = {};
            if (typeof item.meta.payable === 'boolean') {
                meta.payable = item.meta.payable;
            }
            if (item.meta.amount !== undefined) {
                const amount = text(item.meta.amount, 32);
                if (amount) meta.amount = amount;
            }
            if (item.meta.note !== undefined) {
                const note = text(item.meta.note, 120);
                if (note) meta.note = note;
            }
            if (item.meta.seconds !== undefined) {
                meta.seconds = Math.round(numberInRange(item.meta.seconds, 2, 1, 60));
            }
            if (entry.kind === 'pat' && item.meta.target) meta.target = text(item.meta.target, 60);
            if (typeof item.meta.claimed === 'boolean') {
                meta.claimed = item.meta.claimed;
            }
            if (Object.keys(meta).length) entry.meta = meta;
        }
        out.push(entry);
    }
    return out;
}

function normalizeWechatContacts(value) {
    if (!Array.isArray(value)) return [];
    const seenIds = new Set();
    const seenNames = new Set();
    const out = [];
    for (const item of value) {
        if (out.length >= MAX_WECHAT_CONTACTS) break;
        if (!isObject(item)) continue;
        const name = text(item.name, 60);
        if (!name || seenNames.has(name)) continue;
        seenNames.add(name);
        out.push({
            id: stableId(item.id, seenIds),
            name,
            persona: text(item.persona, 1200),
            signature: text(item.signature, 120),
            pinned: item.pinned === true,
            createdAt: timestamp(item.createdAt),
        });
    }
    return out;
}

function normalizeDeletedWechatPeers(value) {
    if (!Array.isArray(value)) return [];
    return stringList(value.filter(item => typeof item === 'string'), value.length, 60);
}

function normalizeWechatThreads(value) {
    if (!isObject(value)) return {};
    const out = {};
    let count = 0;
    for (const [rawKey, messages] of Object.entries(value)) {
        if (count >= MAX_WECHAT_THREADS) break;
        const key = text(rawKey, 80);
        if (!key) continue;
        const normalized = normalizePhoneMessages(messages);
        if (!normalized.length) continue;
        out[key] = normalized;
        count += 1;
    }
    return out;
}

function setOwnEntry(target, key, value) {
    Object.defineProperty(target, key, {
        value,
        enumerable: true,
        configurable: true,
        writable: true,
    });
}

function isOpenGroupPacket(message) {
    const packet = message?.packet;
    return Boolean(packet
        && packet.refundedCents === 0
        && Array.isArray(packet.claims)
        && packet.claims.length < packet.count);
}

function normalizeWechatGroupMessages(value, members) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    const out = [];
    const memberNames = new Set(members);
    for (const item of value) {
        if (!isObject(item)) continue;
        const id = stableId(item.id, seen);
        const author = text(item.author, 60);
        const body = text(item.text, MAX_WECHAT_GROUP_MESSAGE_CHARS);
        const hasPacket = item.packet !== undefined && item.packet !== null;
        const packet = hasPacket ? normalizeGroupPacket(item.packet) : null;
        if (hasPacket && (!packet || !packet.audience.includes(author))) continue;
        const storedAudience = Array.isArray(item.audience)
            ? stringList(item.audience, MAX_WECHAT_GROUP_MEMBERS, 60)
            : null;
        const audience = storedAudience
            ?? (packet?.audience?.length ? [...packet.audience] : members.slice());
        const audienceNames = new Set(audience);
        if (!author || (!body && !packet)) continue;
        if (!memberNames.has(author) && !audienceNames.has(author) && item.system !== true) continue;
        if (packet && packet.audience.some(name => !audienceNames.has(name))) continue;

        let generated = item.generated === true;
        let batchId = text(item.batchId, MAX_ID);
        if (!Object.hasOwn(item, 'generated')) {
            generated = item.system !== true;
            if (generated) batchId = id;
        } else if (typeof item.generated !== 'boolean') {
            generated = false;
            batchId = '';
        }
        const message = {
            id,
            author,
            text: body,
            createdAt: timestamp(item.createdAt),
            audience,
            generated,
        };
        if (item.system === true) message.system = true;
        if (!message.system && !packet && item.kind === 'voice') {
            message.kind = 'voice';
            message.meta = { seconds: Math.round(numberInRange(item.meta?.seconds, 2, 1, 60)) };
        }
        if (!message.system && !packet && item.kind === 'pat') {
            message.kind = 'pat';
            message.meta = { target: text(item.meta?.target, 60) };
        }
        if (batchId) message.batchId = batchId;
        if (packet) message.packet = packet;
        out.push(message);
    }
    const cutoff = Math.max(0, out.length - MAX_WECHAT_GROUP_MESSAGES);
    return out.filter((message, index) => index >= cutoff || isOpenGroupPacket(message));
}

function normalizeWechatGroups(value) {
    if (!Array.isArray(value)) return [];
    const seenIds = new Set();
    const out = [];
    for (const item of value) {
        if (out.length >= MAX_WECHAT_GROUPS) break;
        if (!isObject(item)) continue;
        const members = stringList(item.members, MAX_WECHAT_GROUP_MEMBERS, 60);
        if (!members.length) continue;
        const memberNames = new Set(members);
        const rawOwner = text(item.owner, 60);
        const owner = memberNames.has(rawOwner) ? rawOwner : members[0];
        const admins = stringList(item.admins, MAX_WECHAT_GROUP_MEMBERS, 60)
            .filter(name => name !== owner && memberNames.has(name));
        const announcement = typeof item.announcement === 'string'
            ? text(item.announcement, MAX_WECHAT_GROUP_ANNOUNCEMENT_CHARS)
            : '';
        const messages = normalizeWechatGroupMessages(item.messages, members);
        const name = text(item.name, MAX_WECHAT_GROUP_NAME_CHARS)
            || text(members.join('、'), MAX_WECHAT_GROUP_NAME_CHARS);
        const unread = {};
        if (isObject(item.unread) && messages.length) {
            for (const [rawName, rawCount] of Object.entries(item.unread)) {
                const memberName = text(rawName, 60);
                if (!memberNames.has(memberName) || !Number.isInteger(rawCount) || rawCount <= 0) continue;
                const count = Math.min(rawCount, messages.length, MAX_WECHAT_GROUP_MESSAGES);
                if (count > 0) setOwnEntry(unread, memberName, count);
            }
        }
        out.push({
            id: stableId(item.id, seenIds),
            name,
            members,
            owner,
            admins,
            announcement,
            createdAt: timestamp(item.createdAt),
            messages,
            unread,
        });
    }
    return out;
}

function normalizeWechatProfile(value) {
    const source = isObject(value) ? value : {};
    return {
        signature: text(source.signature, 120),
        wechatId: text(source.wechatId, 48).replace(/[^a-zA-Z0-9_-]/g, ''),
    };
}

function normalizeWechatData(source) {
    return {
        moments: normalizeMoments(source.moments),
        phoneMessages: normalizePhoneMessages(source.phoneMessages),
        wechatContacts: normalizeWechatContacts(source.wechatContacts),
        wechatThreads: normalizeWechatThreads(source.wechatThreads),
        wechatProfile: normalizeWechatProfile(source.wechatProfile),
    };
}

function normalizePendingEvents(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    const out = [];
    for (const item of value) {
        if (!isObject(item)) continue;
        const body = text(item.text, MAX_PENDING_EVENT_CHARS);
        if (!body) continue;
        const event = {
            id: stableId(item.id, seen),
            peer: text(item.peer, 80),
            text: body,
        };
        if (item.regenerate === true) event.regenerate = true;
        const groupId = text(item.groupId, MAX_ID);
        if (groupId) {
            event.groupId = groupId;
            const groupName = text(item.groupName, MAX_WECHAT_GROUP_NAME_CHARS);
            if (groupName) event.groupName = groupName;
            if (Array.isArray(item.audience)) {
                event.audience = stringList(item.audience, MAX_WECHAT_GROUP_MEMBERS, 60);
            }
        }
        out.push(event);
    }
    return out;
}

function normalizeSyncBatch(value) {
    if (!isObject(value)) return null;
    const id = text(value.id, MAX_ID);
    const body = typeof value.text === 'string' ? value.text : '';
    if (!id || !body.trim()) return null;
    return { id, text: body };
}

export function normalizePrepared(value, target) {
    if (!isObject(value) || !isObject(target)) return null;
    const expectedName = text(target.name, 60);
    const expectedIdentity = text(target.identity, MAX_IDENTITY_CHARS);
    const name = text(value.name, 60);
    const identity = text(value.identity, MAX_IDENTITY_CHARS);
    if (!name || !identity || !expectedName || !expectedIdentity
        || name !== expectedName || identity !== expectedIdentity) return null;
    const initialCents = value.initialCents;
    if (initialCents !== null && (!Number.isSafeInteger(initialCents) || initialCents < 0)) return null;
    if (!isObject(value.life)) return null;
    if (Object.hasOwn(value.life, 'profile') && !isObject(value.life.profile)) return null;
    for (const field of ['friends', 'moments', 'reactions', 'claims']) {
        if (Object.hasOwn(value.life, field) && !Array.isArray(value.life[field])) return null;
    }
    let life;
    try {
        life = JSON.parse(JSON.stringify(value.life));
    } catch {
        return null;
    }
    return { name, identity, initialCents, life };
}

function normalizeAccounts(value) {
    const accounts = new Map();
    for (const raw of Array.isArray(value) ? value : []) {
        const name = text(raw?.name, 60);
        if (!name || accounts.has(name)) continue;
        const account = normalizeWechatData(raw);
        account.wechatProfile.nickname = text(raw.wechatProfile?.nickname, 24);
        account.wechatProfile.avatar = Array.from(text(raw.wechatProfile?.avatar, 8)).slice(0, 2).join('');
        const unread = {};
        for (const [key, count] of Object.entries(raw.unread || {})) {
            const messages = key === '__main__' ? account.phoneMessages : account.wechatThreads[key];
            if (Array.isArray(messages) && messages.length && Number.isInteger(count) && count > 0) {
                unread[key] = Math.min(count, messages.length);
            }
        }
        accounts.set(name, {
            ...account,
            ...normalizeWallet(raw),
            name,
            identity: text(raw.identity, MAX_IDENTITY_CHARS),
            unread,
            deletedWechatPeers: normalizeDeletedWechatPeers(raw.deletedWechatPeers),
            lifeGenerated: raw.lifeGenerated === true,
            pendingEvents: normalizePendingEvents(raw.pendingEvents),
            syncBatch: normalizeSyncBatch(raw.syncBatch),
        });
    }
    return [...accounts.values()];
}

function normalizeSms(value) {
    const seen = new Set();
    const candidates = [];
    for (const item of Array.isArray(value) ? value : []) {
        if (candidates.length >= 50) break;
        if (!isObject(item) || !(Number(item.createdAt) > 0)
            || !text(item.name, 60) || !text(item.identity, MAX_IDENTITY_CHARS)
            || !/^[0-9]{6}$/.test(item.code)) continue;
        candidates.push({
            source: item,
            entry: {
                id: stableId(item.id, seen),
                name: text(item.name, 60),
                identity: text(item.identity, MAX_IDENTITY_CHARS),
                code: String(item.code),
                createdAt: timestamp(item.createdAt),
                read: item.read === true,
                used: item.used === true,
            },
        });
    }
    const latest = candidates[0];
    if (latest) {
        const now = Date.now();
        const valid = !latest.entry.used && now >= latest.entry.createdAt && now - latest.entry.createdAt < 300000;
        const prepared = valid ? normalizePrepared(latest.source.prepared, latest.entry) : null;
        if (prepared) latest.entry.prepared = prepared;
    }
    return candidates.map(item => item.entry);
}

function normalizeData(raw) {
    const source = isObject(raw) ? raw : {};
    const wechatAccounts = normalizeAccounts(source.wechatAccounts);
    const data = {
        version: 1,
        appSettings: normalizeAppSettings(source.appSettings),
        shop: normalizeShopState(source.shop, source.wechatAccounts, makeId),
        shopScope: normalizeShopScope(source.shopScope),
        ylg: normalizeYlg(source.ylg),
        ylgScope: source.ylgScope ? normalizeMcseasScope(source.ylgScope) : null,
        loreMessages: normalizeLoreMessages(source.loreMessages),
        loreArchives: normalizeLoreArchives(source.loreArchives),
        loreScope: normalizeLoreScope(source.loreScope),
        zhihuQuestions: normalizeZhihuQuestions(source.zhihuQuestions),
        mcseasSessions: normalizeMcseasSessions(source.mcseasSessions),
        newsIssue: normalizeNewsIssue(source.newsIssue),
        ...normalizeWechatData(source),
        wechatGroups: normalizeWechatGroups(source.wechatGroups),
        wechatAccounts,
        activeWechatName: wechatAccounts.find(item => item.identity && item.name === source.activeWechatName)?.name || '',
        smsInbox: normalizeSms(source.smsInbox),
        worldbookSelection: normalizeWorldbookSelection(source.worldbookSelection),
    };
    // Only carry retired apps' data forward when opening an older chat.
    for (const key of ['threads', 'notes', 'events', 'tracks']) {
        if (Object.hasOwn(source, key)) data[key] = source[key];
    }
    return data;
}

function browserStorage() {
    try {
        return globalThis.localStorage ?? null;
    } catch {
        return null;
    }
}

function readJson(storage, key) {
    if (!storage) return null;
    try {
        const raw = storage.getItem(key);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

function writeJson(storage, key, value) {
    if (!storage) return false;
    try {
        storage.setItem(key, JSON.stringify(value));
        return true;
    } catch {
        return false;
    }
}

function settingStorageKey() {
    return `${STORAGE_PREFIX}settings`;
}

function dataStorageKey(ctx, chatId) {
    const groupId = text(ctx.groupId);
    if (groupId) return `${STORAGE_PREFIX}group:${JSON.stringify([groupId, chatId])}`;
    const characterId = text(ctx.characterId);
    if (characterId) {
        const avatar = text(ctx.characters?.[characterId]?.avatar);
        if (avatar && avatar !== 'none') return `${STORAGE_PREFIX}avatar:${JSON.stringify([avatar, chatId])}`;
        return `${STORAGE_PREFIX}character:${JSON.stringify([characterId, chatId])}`;
    }
    // Old local records have no owner. Keep using them only without an identity.
    return `${STORAGE_PREFIX}data:${chatId}`;
}

function readStored(host, key) {
    const stored = host?.[NS];
    if (isObject(stored)) {
        const slot = Object.getOwnPropertyDescriptor(host, NS);
        if (!slot || slot.writable || slot.set) return stored;
    }
    const local = readJson(browserStorage(), key);
    return isObject(local) ? local : stored;
}

export function createStore({ getContext } = {}) {
    if (typeof getContext !== 'function') {
        throw new TypeError('createStore requires a getContext function');
    }

    let disposed = false;
    let activeChatId = null;
    let activeDataKey = null;
    let activeSettings = clone(DEFAULT_SETTINGS);
    let activeData = clone(DEFAULT_DATA);
    const unnamedChats = new WeakMap();

    function context() {
        try {
            const value = getContext();
            return isObject(value) ? value : {};
        } catch {
            return {};
        }
    }

    function resolveChatId(ctx) {
        let raw = '';
        try {
            raw = String(ctx.getCurrentChatId?.() ?? '');
        } catch {
            raw = '';
        }
        const id = raw.trim()
            || text(ctx.chatId)
            || text(ctx.chatMetadata?.chat_id)
            || text(ctx.chatMetadata?.name);
        if (id) return id;
        // Never use a character name as a shared cache for unnamed chats.
        const savedId = text(ctx.chatMetadata?.[NS]?.localChatId);
        if (savedId) return savedId;
        const host = isObject(ctx.chatMetadata) ? ctx.chatMetadata : Array.isArray(ctx.chat) ? ctx.chat : ctx;
        if (!unnamedChats.has(host)) unnamedChats.set(host, 'local:' + makeId());
        return unnamedChats.get(host);
    }

    function persistSettings() {
        if (disposed) return;
        const ctx = context();
        if (isObject(ctx.extensionSettings)) {
            let storedInHost = false;
            try {
                ctx.extensionSettings[NS] = activeSettings;
                storedInHost = true;
            } catch {
                // Fall back to local storage if the host object is read-only.
            }
            if (storedInHost) {
                try {
                    if (typeof ctx.saveSettingsDebounced === 'function') ctx.saveSettingsDebounced();
                    else if (typeof ctx.saveSettings === 'function') ctx.saveSettings();
                } catch {
                    // Persistence callbacks must not break the phone UI.
                }
                return;
            }
        }
        writeJson(browserStorage(), settingStorageKey(), activeSettings);
    }

    function persistData() {
        if (disposed) return;
        const ctx = context();
        if (isObject(ctx.chatMetadata)) {
            try {
                ctx.chatMetadata[NS] = activeData;
            } catch {
                writeJson(browserStorage(), activeDataKey, activeData);
                return;
            }
            try {
                if (typeof ctx.saveMetadataDebounced === 'function') ctx.saveMetadataDebounced();
                else if (typeof ctx.saveMetadata === 'function') ctx.saveMetadata();
            } catch {
                // Persistence callbacks must not break the phone UI.
            }
            return;
        }
        writeJson(browserStorage(), activeDataKey, activeData);
    }

    function syncChat(force = false) {
        const ctx = context();
        const nextId = resolveChatId(ctx);
        const nextKey = dataStorageKey(ctx, nextId);
        if (!force && nextKey === activeDataKey) return false;
        activeChatId = nextId.slice(0, 160);
        activeDataKey = nextKey;
        // A new branch may inherit a copy of the previous chat's metadata.
        const saved = readStored(ctx.chatMetadata, nextKey);
        activeData = normalizeData(saved?.chatKey && saved.chatKey !== nextKey ? null : saved);
        if (saved?.chatKey === nextKey) activeData.chatKey = nextKey;
        if (nextId.startsWith('local:')) activeData.localChatId = nextId;
        return true;
    }

    function updateData(mutator) {
        if (typeof mutator !== 'function') throw new TypeError('Data mutator must be a function');
        syncChat();
        const draft = clone(activeData);
        const result = mutator(draft);
        activeData = normalizeData(draft);
        activeData.chatKey = activeDataKey;
        if (activeChatId.startsWith('local:')) activeData.localChatId = activeChatId;
        persistData();
        return result;
    }

    function resolveAppSettings(app) {
        const { appSettings, ...shared } = activeSettings;
        const saved = appSettings[app] || activeData.appSettings[app] || {};
        const out = clone(shared);
        // Older versions never sent worldbooks to the notebook. Keep it opt-in on upgrade.
        if (app === 'lore') {
            out.chatWorldbookMode = 'none';
            out.chatWorldbookMixed = false;
            out.worldbookSelection = [];
        } else if (!Object.hasOwn(saved, 'worldbookSelection')) {
            out.worldbookSelection = clone(activeData.worldbookSelection);
        }
        if (saved.scope) out.scope = clone(saved.scope);
        if (app === 'shop') out.shopAutoReply = saved.shopAutoReply !== false;
        for (const key of APP_SETTING_KEYS) {
            if (Object.hasOwn(saved, key)) out[key] = clone(saved[key]);
        }
        if (!Object.hasOwn(saved, 'appPrompts')) out.appPrompts = {};
        if (!Object.hasOwn(saved, 'appReplyLimitSet')) out.appReplyLimitSet = false;
        // Older installs persisted 900 even when the player never changed the limit.
        if (saved.appReplyLimitSet === false || (!out.appReplyLimitSet && out.chatMaxTokens === 900)) {
            out.chatMaxTokens = DEFAULT_SETTINGS.chatMaxTokens;
        }
        return out;
    }

    activeSettings = normalizeSettings(readStored(context().extensionSettings, settingStorageKey()));
    syncChat();

    return {
        getChatId() {
            syncChat();
            return activeChatId;
        },

        getChatKey() {
            syncChat();
            return activeDataKey;
        },

        getSettings() {
            return activeSettings;
        },

        updateSettings(patch) {
            if (!isObject(patch)) throw new TypeError('Settings patch must be an object');
            const next = { ...activeSettings, ...patch };
            if (isObject(patch.position)) {
                next.position = { ...activeSettings.position, ...patch.position };
            }
            if (isObject(patch.launcherPosition)) {
                next.launcherPosition = { ...activeSettings.launcherPosition, ...patch.launcherPosition };
            }
            activeSettings = { ...normalizeSharedSettings(next), appSettings: activeSettings.appSettings };
            persistSettings();
            return activeSettings;
        },

        getAppSettings(app) {
            assertAppName(app);
            syncChat();
            return resolveAppSettings(app);
        },

        updateAppSettings(app, patch) {
            assertAppName(app);
            if (!isObject(patch)) throw new TypeError('App settings patch must be an object');
            const incoming = { ...patch };
            if (Object.hasOwn(patch, 'chatMaxTokens')) incoming.appReplyLimitSet = true;
            syncChat();
            const previous = activeSettings.appSettings[app] || activeData.appSettings[app] || {};
            const next = { ...previous, ...incoming };
            if (incoming.appReplyLimitSet === false) delete next.chatMaxTokens;
            const entries = normalizeAppSettings({ [app]: next });
            if (entries[app]) {
                activeSettings = { ...activeSettings, appSettings: { ...activeSettings.appSettings, ...entries } };
                persistSettings();
            }
            return resolveAppSettings(app);
        },

        getData() {
            syncChat();
            return activeData;
        },

        updateData,

        resetData() {
            syncChat();
            activeData = clone(DEFAULT_DATA);
            persistData();
            return activeData;
        },

        syncChat,

        dispose() {
            disposed = true;
        },
    };
}
