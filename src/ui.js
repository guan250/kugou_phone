import { appPrompts, createAppSettings, rangeFields } from './app-settings.js';
import { activeAccount, issueSms, removeWechatFriend, validSms } from './accounts.js';
import { requestWechatUpdate } from './wechat-life.js';
import { createWechatGroup, groupRole, manageGroup, sendGroupMessage } from './wechat-groups.js';
import { canDeleteWechatMessage, deleteWechatConversation } from './wechat-delete.js';
import { claimGroupPacket, sendGroupPacket } from './wechat-packets.js';
import { createStickerBook } from './wechat-stickers.js';
import { createAvatars } from './avatars.js';
import { createGroupViews } from './wechat-group-ui.js';
import { toCents, yuan, repay } from './wallet.js';
import {
    commitUpdate, finishLogin, makeDebtPost, queueEvent, receive, sendLocal, syncWechatBatch,
} from './wechat-batch.js';
import { formatStory, loreBody, prepareLore, selectStory } from './lore.js';
import { collectLoreWorldbooks } from './scope.js';
import { presetRows, presetSourceBlocks } from './scope-ui.js';
import { createMcseasUI } from './mcseas-ui.js';
import { createYlgUI } from './ylg-ui.js';
import { createShopUI } from './shop-ui.js';
import { createNewsUI } from './news-ui.js';
import { requestZhihuAnswers, requestZhihuDetail, zhihuExcerpt, zhihuTarget } from './zhihu.js';
import {
    DEFAULT_SETTINGS, MAX_LAUNCHER_SIZE, MAX_LORE_CONTENT_CHARS, MAX_ZHIHU_COMMENT_CHARS,
    MIN_LAUNCHER_SIZE,
    MAX_SELECTED_BOOKS,
    MAX_SELECTED_ENTRIES,
} from './store.js';
import {
    PHONE_RECORD_MARK,
    estimateVoiceSeconds,
    fetchProviderModels,
    getCurrentPresetName,
    getChatPresetNames,
    getConnectionProfiles,
    getPresetBlocks,
    getWorldbookCatalog,
    requestPhoneReply,
    splitWechatSegments,
} from './phone-chat.js';

const APPS = Object.freeze([
    { id: 'chat', label: '微信', icon: 'wechat', tone: 'wechat' },
    { id: 'sms', label: '短信', icon: 'sms', tone: 'sms' },
    { id: 'zhihu', label: '知乎', icon: 'zhihu', tone: 'zhihu' },
    { id: 'lore', label: '设定簿', icon: 'book', tone: 'coral' },
    { id: 'mcseas', label: 'mcseas AI', icon: 'mcseas', tone: 'mcseas' },
    { id: 'news', label: '大份新闻', icon: 'news', tone: 'news' },
    { id: 'shop', label: '爽购', icon: 'shop', tone: 'shop' },
    { id: 'ylg', label: 'ylg论坛', icon: 'ylg', tone: 'ylg' },
    { id: 'settings', label: '设置', icon: 'settings', tone: 'slate' },
]);

const MAIN_WECHAT_PEER_KEY = '__main__';

const MOODS = Object.freeze({
    calm: '平静',
    happy: '开心',
    missing: '想念',
    sleepy: '困倦',
    bright: '雀跃',
});

const THEMES = Object.freeze([
    { id: 'abyss', label: '深海', hint: '低光、清透' },
    { id: 'dawn', label: '晨雾', hint: '暖白、柔和' },
    { id: 'moss', label: '苔庭', hint: '深绿、安静' },
]);

const ACCENTS = Object.freeze([
    { id: 'coral', label: '珊瑚', color: '#ff806d' },
    { id: 'mint', label: '薄荷', color: '#58d7bd' },
    { id: 'gold', label: '琥珀', color: '#f1c36d' },
]);

const ICONS = Object.freeze({
    ylg: '<path d="M2 11a10 9 0 1 1 10 9H5l1-3a9 9 0 0 1-4-6Z" fill="currentColor" stroke="none"/><path d="M7 8.5v2.2m5-2.2v2.2m5-2.2v2.2M9 14q3 2 6 0" stroke="var(--ylg-face,#226aff)" stroke-width="2"/>',
    ylgHome: '<path d="M3 10 12 3l9 7v10h-6v-6H9v6H3Z"/>',
    filter: '<path d="M3 5h18l-7 8v6l-4 2v-8Z"/>',
    shop: '<path d="M4 7.5h16l1.2 12a2 2 0 0 1-2 2.1H4.8a2 2 0 0 1-2-2.1z" fill="currentColor" stroke="none"/><path d="M8 9V6a4 4 0 0 1 8 0v3" stroke-width="2.2"/><path d="M7.7 14a4.7 4.7 0 0 0 8.6 0" stroke="var(--sg-orange,#ff6100)" stroke-width="1.9"/>',
    shopHome: '<path d="M4 10v10h16V10M2.5 9l2.2-5.5h14.6L21.5 9a3.2 3.2 0 0 1-6.3 0 3.2 3.2 0 0 1-6.4 0 3.2 3.2 0 0 1-6.3 0ZM9.5 20v-5h5v5"/>',
    cart: '<path d="M2 3h2.8l2.5 12.2H19l2.4-9H6"/><circle cx="9" cy="19.5" r="1.2"/><circle cx="18" cy="19.5" r="1.2"/>',
    search: '<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
    orders: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8m-8 4h8m-8 4h4"/>',
    news: '<path d="M4 20.5h15A2.5 2.5 0 0 0 21.5 18V4H6v14.5a2 2 0 0 1-4 0V8h4"/><path d="M9 8h9.5M15 12h3.5M15 16h3.5"/><path fill="currentColor" stroke="none" d="M8.5 11h4v6h-4z"/>',
    mcseas: '<path stroke-width="2.5" d="M2 14c3.6 0 3.8-8 7.6-8 3.6 0 2.9 8 6.7 8 2.6 0 3.4-3.7 5.7-3.7M3 18.4c3.6 0 4.3-6.1 6.6-6.1s2.5 6 6.6 6c2 0 3.7-.9 5.1-2.2"/><path fill="currentColor" stroke="none" d="M17.8 1.3q.7 3.7 4.2 4.2-3.5.6-4.2 4.2-.5-3.6-4.1-4.2 3.6-.5 4.1-4.2Z"/>',
    rise: '<path d="M12 20V4m-7 7 7-7 7 7" stroke-width="2.4"/>',
    stop: '<rect x="5" y="5" width="14" height="14" rx="3" fill="currentColor" stroke="none"/>',
    minimize: '<path d="m5 8 7 6 7-6M9 17h6"/>',
    zhihu: '<text x="12" y="20" text-anchor="middle" fill="currentColor" stroke="none" font-size="22" font-weight="700">知</text>',
    upvote: '<path d="m12 5 9 14H3Z" fill="currentColor" stroke="none"/>',
    book: '<path d="M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14M16 4.6V12l2-1.6 2 1.6V4.6"/>',
    copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M5 16H4a1 1 0 0 1-1-1V5q0-2 2-2h10a1 1 0 0 1 1 1v1"/>',
    sms: '<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="m4 7 7 5a2 2 0 0 0 2 0l7-5"/>',
    smartphone: '<path d="M7 2h8l3.5 3.5V20l-2 2h-10l-1-1V3.5Z"/><path d="M10 19.3h4"/><path fill="var(--tp-gold)" stroke="none" d="m1 12 6.7-.8.9-3.6 1.3 7.6L12 4l1.5 8 1.6-3.4.8 2.6 7.1.8-7.6.8-.6 2.4-1.5-1.9L12 18l-1.7-6.2-1 2.5-1.3-1.5Z"/>',
    wechat: '<path d="M9.5 4.8C5.6 4.8 2.5 7.4 2.5 10.6c0 1.8 1 3.4 2.5 4.5l-.7 2.4 2.5-1.3c.9.3 1.8.4 2.7.4.3 0 .6 0 .9-.1-.2-.6-.3-1.2-.3-1.8 0-3 2.9-5.4 6.4-5.4.3 0 .6 0 .9.1C16.8 6.8 13.5 4.8 9.5 4.8Z"/><path d="M16.2 10.5c-3 0-5.3 2-5.3 4.5s2.3 4.5 5.3 4.5c.7 0 1.5-.1 2.1-.4l2 1-.5-1.9c1.1-.8 1.7-2 1.7-3.2 0-2.5-2.4-4.5-5.3-4.5Z"/><circle cx="7.3" cy="9.7" r=".8" fill="currentColor" stroke="none"/><circle cx="11.3" cy="9.7" r=".8" fill="currentColor" stroke="none"/><circle cx="14.5" cy="14.4" r=".7" fill="currentColor" stroke="none"/><circle cx="17.8" cy="14.4" r=".7" fill="currentColor" stroke="none"/>',
    compass: '<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2.2 5.2-5.2 2.2 2.2-5.2z"/>',
    me: '<circle cx="12" cy="8.2" r="3.4"/><path d="M5 19.5c.8-3.6 3.3-5.5 7-5.5s6.2 1.9 7 5.5"/>',
    voice: '<path d="M7.5 9.8a3.5 3.5 0 0 1 0 4.4"/><path d="M10.5 7.4a6.8 6.8 0 0 1 0 9.2"/><path d="M13.6 5a10 10 0 0 1 0 14"/>',
    redpacket: '<rect x="5.5" y="3.5" width="13" height="17" rx="2.4"/><path d="M5.5 9.2c2.1 1.6 4.3 2.4 6.5 2.4s4.4-.8 6.5-2.4"/><circle cx="12" cy="11.6" r="2.1"/>',
    transfer: '<path d="M6 8.5h12l-3.2-3.2"/><path d="M18 15.5H6l3.2 3.2"/>',
    hand: '<path d="M11 11V5.5a1.5 1.5 0 0 1 3 0V10"/><path d="M14 9.5v-3a1.5 1.5 0 0 1 3 0V11"/><path d="M8 11.5v-4a1.5 1.5 0 0 1 3 0V11"/><path d="M17 10.5a1.5 1.5 0 0 1 3 0v3.5c0 3.3-2.5 6-6 6h-1.5c-2.6 0-4.7-1.4-5.9-3.6l-1.9-3.4a1.4 1.4 0 0 1 2.3-1.5L8 13"/>',
    comment: '<path d="M5 6.5h14v9.5H9.2L5 19v-12.5Z"/>',
    star: '<path d="m12 2 3.1 6.4 7 1-5.1 5 .9 7-5.9-3.3-6.1 3.3 1.1-7-5.1-5 7-1Z"/>',
    thumb: '<path d="M7 10v11H3V10h4Zm0 0c3-2 4-4.5 4.5-8 1.8 0 3 1 3 3L14 9h5a2 2 0 0 1 2 2.5l-1.5 7.4A2.5 2.5 0 0 1 17 21H7"/>',
    camera: '<path d="M4.5 7.8h3l1.4-2h6.2l1.4 2h3v10.7h-15Z"/><circle cx="12" cy="13" r="3.2"/>',
    chatBubble: '<path d="M20.8 11.3c0 4.2-3.9 7.6-8.8 7.6-1.1 0-2.1-.2-3.1-.5l-4.1 2.1.9-3.8a7.1 7.1 0 0 1-2.5-5.4c0-4.2 3.9-7.6 8.8-7.6s8.8 3.4 8.8 7.6Z"/>',
    messages: '<path d="M5 6.5h14v9H9l-4 3v-12Z"/><path d="M8 10h8M8 13h5"/>',
    spark: '<path d="M12 3.5c.7 4.3 2.7 6.3 7 7-4.3.7-6.3 2.7-7 7-.7-4.3-2.7-6.3-7-7 4.3-.7 6.3-2.7 7-7Z"/><path d="M18.5 16.5c.2 1.4.9 2.1 2.3 2.3-1.4.2-2.1.9-2.3 2.3-.2-1.4-.9-2.1-2.3-2.3 1.4-.2 2.1-.9 2.3-2.3Z"/>',
    contacts: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19c.6-3.3 2.5-5 5.5-5s4.9 1.7 5.5 5"/><path d="M16 7.5c2 .2 3 1.4 3 3.2 0 1.2-.5 2.1-1.5 2.7M17 14.5c2 .7 3 2.2 3.4 4.5"/>',
    settings: '<path d="M10 2h4l.6 2.5 2 .9 2.2-1.3 2 3.4-2 1.8.2 2.2 2.5 1-.8 3.8-2.7.1-1.4 1.7.7 2.5-3.6 1.4-1.7-2-1.9.1-1.7 1.9-3.6-1.4.7-2.5-1.4-1.7-2.7-.1-.8-3.8 2.5-1 .2-2.2-2-1.8 2-3.4 2.2 1.3 2-.9Z"/><circle cx="11.1" cy="12" r="3.4"/>',
    sliders: '<path d="M5 7h14M5 12h14M5 17h14"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="17" r="2"/>',
    back: '<path d="m14.5 5-7 7 7 7"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14q4 5 8 0M9 9v1M15 9v1"/>',
    heart: '<path d="M20.5 8.7c0 4.6-8.5 10-8.5 10s-8.5-5.4-8.5-10A4.6 4.6 0 0 1 12 6.3a4.6 4.6 0 0 1 8.5 2.4Z"/>',
    trash: '<path d="M5 7h14M9 7V4.5h6V7M7 7l.8 12h8.4L17 7M10 10.5v5M14 10.5v5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    edit: '<path d="M4 20h4.5L19 9.5 14.5 5 4 15.5V20Z"/><path d="m13 6.5 4.5 4.5"/>',
    refresh: '<path d="M19.5 8A8 8 0 1 0 20 15"/><path d="M19.5 3.5V8H15"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
    arrow: '<path d="m9 5 7 7-7 7"/>',
    send: '<path d="m4 11.5 15-7-4.5 15-3.2-6.1z"/><path d="m11.3 13.4 4.2-4.2"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3.5 2"/>',
    pinTiny: '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3"/>',
});

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
    })[ch]);
}

function icon(name, className = '') {
    return `<svg class="tp-icon ${className}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
}

function launcherIcon() {
    return `
        <svg class="tp-dial" viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor">
            <circle cx="32" cy="32" r="30.5" opacity=".48"/>
            <path d="M6 24A27 27 0 0 1 26 5.7M38 5.7A27 27 0 0 1 58 24M6 40A27 27 0 0 0 26 58.3M38 58.3A27 27 0 0 0 58 40"/>
            <path fill="currentColor" stroke="none" d="m32 1 3 4-3 4-3-4ZM1 32l6-2v4Zm62 0-6 2v-4ZM28 59l4-4 4 4-4 4Z"/>
        </svg>
        ${icon('smartphone')}`;
}

function makeId(prefix) {
    try {
        return `${prefix}_${crypto.randomUUID()}`;
    } catch {
        return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    }
}

function pad2(value) {
    return String(value).padStart(2, '0');
}

function formatClock(date = new Date()) {
    return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function formatDate(date = new Date()) {
    try {
        return new Intl.DateTimeFormat('zh-CN', {
            month: 'long',
            day: 'numeric',
            weekday: 'long',
        }).format(date);
    } catch {
        return `${date.getMonth() + 1}月${date.getDate()}日`;
    }
}

function formatMessageTime(raw) {
    if (!raw) return '';
    let value = raw;
    if (typeof value === 'number' && value < 1e12) value *= 1000;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return formatClock(date);
}

function relativeTime(timestamp) {
    const diff = Math.max(0, Date.now() - Number(timestamp || 0));
    const minute = 60_000;
    const hour = 60 * minute;
    const day = 24 * hour;
    if (diff < minute) return '刚刚';
    if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`;
    if (diff < day) return `${Math.floor(diff / hour)} 小时前`;
    if (diff < 7 * day) return `${Math.floor(diff / day)} 天前`;
    const date = new Date(timestamp);
    return `${date.getMonth() + 1}月${date.getDate()}日`;
}

function plainExcerpt(value, max = 72) {
    const text = String(value || '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (text.length <= max) return text;
    return `${text.slice(0, max).trim()}…`;
}

function greetingForHour(hour) {
    if (hour < 5) return '夜深了';
    if (hour < 11) return '早上好';
    if (hour < 14) return '午间好';
    if (hour < 18) return '下午好';
    return '晚上好';
}

function normalizeApp(app) {
    if (app === 'contacts' || app === 'moments') return 'chat';
    return ['home', ...APPS.map(item => item.id)].includes(app) ? app : 'home';
}

export function createTidePhone({ store, getContext, version }) {
    const cleanup = [];
    const state = {
        app: 'home',
        open: false,
        position: null,
        confirmReset: false,
        scrollRequest: null,
        dragging: false,
        zhihuId: '',
        zhihuEditing: false,
        zhihuIndex: -1,
        zhihuListScroll: 0,
        zhihuCommentsOpen: false,
        zhihuDetailError: '',
        zhihuDraft: '',
        zhihuCommentDrafts: [],
        zhihuError: '',
        loreDraft: '',
        loreArchiveDrafts: [],
        loreBlankDraft: '',
        lorePartial: '',
        loreError: '',
        lorePage: '',
        loreConfirm: '',
        loreRetry: -1,
        chatShowAll: false,
        wechatTab: 'chats',
        accountPage: '',
        login: { name: '', identity: '', code: '' },
        accountError: '',
        verifying: false,
        smsId: '',
        updating: false,
        copying: false,
        payment: null,
        wechatDraft: '',
        loginScope: null,
        loginFailed: false,
        wechatPeerKey: '',
        wechatFriend: null,
        wechatPlusOpen: false,
        wechatComposerKind: '',
        wechatContactModal: false,
        editingWechatContactId: '',
        momentComposerOpen: false,
        momentCommentId: '',
        editingWechatProfile: false,
        settingsTab: 'connection',
        settingsApp: '',
        settingsScroll: 0,
        promptKey: '',
        settingsReturn: 'home',
        archiveName: '',
        confirmArchiveDelete: '',
        models: [],
        modelsLoading: false,
        modelError: '',
        worldbooks: [],
        worldbooksLoading: false,
        worldbooksLoaded: false,
        worldbooksError: '',
        worldbooksToken: 0,
        worldbookFilter: '',
        pickedBooksOnly: false,
        worldbookEditor: null,
        presetPicks: null,
        presetChanged: false,
        pendingPresetName: null,
    };

    let host = null;
    let shadow = null;
    let layer = null;
    let launcher = null;
    let phoneEl = null;
    let screenEl = null;
    let wallpaper = null;
    let contentEl = null;
    let toastEl = null;
    let statusTimeEl = null;
    let clockTimer = 0;
    let toastTimer = 0;
    let resetConfirmTimer = 0;
    let disposed = false;
    let mobileQuery = null;
    let drag = null;
    let avatarPress = null;
    let lastAvatarTap = null;
    let displayedChatKey = store.getChatKey();
    const stickers = createStickerBook({ store, escapeHtml, icon, announce });
    const avatars = createAvatars({ store, getContext, escapeHtml, icon, announce, render });
    const groupViews = createGroupViews({ escapeHtml, icon, avatar: renderWechatAvatar, avatars, groupAvatar });
    let suppressLauncherClick = false;
    let lifeController = null;
    let loreController = null;
    let lorePreviewRead = null;
    let zhihuController = null;
    let zhihuDetailController = null;
    let smsTimer = 0;

    let loginFromShop = false;
    const shop = createShopUI({
        store, getContext, icon, escapeHtml, stickers,
        connection: () => appConnection('shop'), connectionProblem: phoneGenerationProblem,
        announce(message) {
            if (state.open && state.app === 'shop' && !disposed) announce(message);
        },
        updating: () => state.updating,
        login() {
            loginFromShop = true;
            openApp('chat');
            announce('请先登录微信，再回爽购确认付款');
        },
        redraw(scroll) {
            if (!state.open || state.app !== 'shop' || disposed) return;
            state.scrollRequest = scroll;
            render();
        },
    });

    const ylg = createYlgUI({
        store, getContext, icon, escapeHtml, avatars, stickers, connection: () => appConnection('ylg'), connectionProblem: phoneGenerationProblem,
        announce(message) {
            if (state.open && state.app === 'ylg' && !disposed) announce(message);
        },
        redraw(scroll) {
            if (!state.open || state.app !== 'ylg' || disposed) return;
            state.scrollRequest = scroll;
            render();
        },
    });

    const news = createNewsUI({
        store, getContext, icon, escapeHtml,
        connection: () => appConnection('news'), connectionProblem: phoneGenerationProblem,
        redraw(scroll) {
            if (!state.open || state.app !== 'news' || disposed) return;
            state.scrollRequest = scroll;
            render();
        },
    });

    const mcseas = createMcseasUI({
        store, getContext, appHeader, settingsButton, icon, escapeHtml, announce,
        connection: () => appConnection('mcseas'), connectionProblem: phoneGenerationProblem,
        redraw(scroll) {
            if (!state.open || state.app !== 'mcseas' || disposed) return;
            state.scrollRequest = scroll;
            render();
        },
    });

    const appSettings = createAppSettings(store, mcseas, loreScope);

    function track(target, type, listener, options) {
        target.addEventListener(type, listener, options);
        cleanup.push(() => target.removeEventListener(type, listener, options));
    }

    function isMobile() {
        return !!mobileQuery?.matches;
    }

    function getSettings() {
        return store.getSettings();
    }

    function getData() {
        return store.getData();
    }

    function account() {
        return activeAccount(getData());
    }

    function updateAccount(update) {
        store.updateData(data => update(activeAccount(data)));
    }

    function applyAppearance() {
        if (!screenEl) return;
        const settings = getSettings();
        layer.style.setProperty('--tp-launcher-size', `${settings.launcherSize}px`);
        screenEl.dataset.theme = settings.theme;
        screenEl.dataset.accent = settings.accent;
        layer.dataset.motion = String(settings.motion !== false);
        phoneEl.dataset.mobile = String(isMobile());
        phoneEl.setAttribute('aria-modal', String(isMobile()));
    }

    function announce(message) {
        if (!toastEl) return;
        clearTimeout(toastTimer);
        toastEl.textContent = String(message || '');
        toastEl.dataset.show = 'true';
        toastTimer = setTimeout(() => {
            if (toastEl) toastEl.dataset.show = 'false';
        }, 2600);
    }

    function updateClock() {
        const now = new Date();
        const clock = formatClock(now);
        if (statusTimeEl && state.app !== 'home') statusTimeEl.textContent = clock;
        for (const node of shadow?.querySelectorAll('[data-home-clock]') || []) {
            node.textContent = clock;
        }
        for (const node of shadow?.querySelectorAll('[data-home-greeting]') || []) {
            node.textContent = greetingForHour(now.getHours());
        }
    }

    function currentChatSummary() {
        const context = getContext() || {};
        const current = account();
        if (!current) return { label: '微信', title: '登录微信', excerpt: '填写姓名、个人简介与微信余额' };
        const userName = current.name;
        const title = userName;
        const sessions = listWechatSessions();
        const totalCount = sessions.reduce((sum, item) => sum + item.messages.length, 0);
        const latestSession = sessions.filter(item => item.lastMessage).sort((a, b) => b.updatedAt - a.updatedAt)[0];
        if (latestSession && latestSession.lastMessage) {
            const lastPhone = latestSession.lastMessage;
            return {
                userName,
                title: latestSession.peer.name || title,
                label: `微信 · ${userName}`,
                count: totalCount,
                excerpt: plainExcerpt(wechatMessagePreview(lastPhone), 78),
                lastSpeaker: lastPhone.role === 'user' ? userName : latestSession.peer.name,
            };
        }
        const chat = Array.isArray(context.chat) ? context.chat : [];
        const messages = chat.filter(message => (
            message
            && !message.is_system
            && message.extra?.[PHONE_RECORD_MARK] !== true
            && String(message.mes ?? message.message ?? '').trim()
        ));
        return {
            userName,
            title,
            label: '微信',
            count: 0,
            excerpt: messages.length
                ? `主线已有 ${messages.length} 条剧情，点这里开始独立的微信私聊`
                : '点这里在微信里发出第一条消息',
            lastSpeaker: '',
        };
    }

    function renderHome() {
        const summary = currentChatSummary();
        const badges = {
            ylg: getData().ylg.messages.filter(item => !item.mine && !item.read).length,
            sms: getData().smsInbox.filter(item => !item.read).length,
            chat: wechatUnreadCount() || '',
        };
        const now = new Date();
        const greeting = greetingForHour(now.getHours());
        const clock = formatClock(now);
        const date = formatDate(now);
        const tiles = APPS.map(app => `
            <button class="tp-app-tile" type="button" data-action="app" data-app="${app.id}">
                <span class="tp-app-icon tone-${app.tone}">
                    ${icon(app.icon)}
                    ${badges[app.id] ? `<span class="tp-app-badge tp-unread">${badges[app.id]}</span>` : ''}
                </span>
                <span class="tp-app-label">${escapeHtml(app.label)}</span>
            </button>
        `).join('');
        return `
            <div class="tp-scroll tp-home">
                <section class="tp-hero" aria-label="今日概览">
                    <div class="tp-hero-top">
                        <div>
                            <p class="tp-kicker" data-home-greeting>${greeting}</p>
                            <time class="tp-home-clock" data-home-clock>${clock}</time>
                        </div>
                        <span class="tp-home-date">${escapeHtml(date)}</span>
                    </div>
                    <button class="tp-story-card" type="button" data-action="app" data-app="chat">
                        <span class="tp-story-top">
                            <span class="tp-story-label">${icon('pinTiny')} ${escapeHtml(summary.label)}</span>
                            ${summary.count != null ? `<span class="tp-story-count">${summary.count} 条</span>` : ''}
                        </span>
                        <strong>${escapeHtml(summary.title)}</strong>
                        <span class="tp-story-line">${summary.lastSpeaker ? `${escapeHtml(summary.lastSpeaker)}：` : ''}${escapeHtml(summary.excerpt)}</span>
                        <span class="tp-story-go">${icon('arrow')}</span>
                    </button>
                </section>
                <section class="tp-app-grid" aria-label="应用">
                    ${tiles}
                </section>
            </div>
        `;
    }

    function settingsButton(disabled = false) {
        const style = state.app === 'chat' ? 'tp-wx-icon-btn' : 'tp-header-button';
        return `<button class="${style}" type="button" data-action="app-settings" ${disabled ? 'disabled' : ''} aria-label="应用设置" title="设置">${icon('settings')}</button>`;
    }

    function appHeader(title, subtitle, extra = '', backAction = 'home') {
        if (state.app === 'zhihu' || (state.app === 'lore' && backAction === 'home')) extra += settingsButton();
        return `
            <header class="tp-app-header">
                <button class="tp-header-button" type="button" data-action="${backAction}" aria-label="返回">
                    ${icon('back')}
                </button>
                <div class="tp-header-copy">
                    <h2>${escapeHtml(title)}</h2>
                    ${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}
                </div>
                <div class="tp-header-extra">${extra}</div>
            </header>
        `;
    }

    function emptyState(iconName, title, text) {
        return `
            <div class="tp-empty">
                <span class="tp-empty-icon">${icon(iconName)}</span>
                <strong>${escapeHtml(title)}</strong>
                <p>${escapeHtml(text)}</p>
            </div>
        `;
    }

    function wechatPeerKeyForName(name, mainName) {
        const clean = String(name || '').trim();
        if (!clean || clean === mainName) return MAIN_WECHAT_PEER_KEY;
        return `peer:${clean}`;
    }

    function collectWechatPeers() {
        const context = getContext() || {};
        const data = account();
        const { userName, items: autoItems } = collectContacts();
        const mainName = String(context.name2 || '').trim();
        const customByName = new Map();
        for (const custom of data.wechatContacts || []) {
            if (custom?.name) customByName.set(custom.name, custom);
        }
        const peers = new Map();
        const mainAuto = autoItems.find(item => item.name === mainName) || null;
        const mainCustom = customByName.get(mainName) || null;
        if (mainName && mainName !== userName) peers.set(MAIN_WECHAT_PEER_KEY, {
            key: MAIN_WECHAT_PEER_KEY,
            id: mainCustom?.id || '',
            name: mainName,
            isMainCharacter: true,
            isCustom: Boolean(mainCustom),
            pinned: mainCustom ? mainCustom.pinned !== false : true,
            source: '当前角色',
            avatar: mainAuto?.avatar || '',
            persona: mainCustom?.persona || '',
            signature: mainCustom?.signature || (mainAuto?.description ? plainExcerpt(mainAuto.description, 44) : '故事正在发生'),
            description: mainCustom?.persona || mainAuto?.description || '',
        });
        for (const item of autoItems) {
            if (!item.name || item.name === mainName || item.name === userName) continue;
            const key = wechatPeerKeyForName(item.name, mainName);
            const custom = customByName.get(item.name) || null;
            peers.set(key, {
                key,
                id: custom?.id || '',
                name: item.name,
                isMainCharacter: false,
                isCustom: Boolean(custom),
                pinned: custom?.pinned === true,
                source: custom ? '自定义 / 本段出场' : item.source,
                avatar: item.avatar || '',
                persona: custom?.persona || item.description || '',
                signature: custom?.signature || (item.description ? plainExcerpt(item.description, 44) : '本段故事出场人物'),
                description: custom?.persona || item.description || '',
            });
        }
        for (const custom of data.wechatContacts || []) {
            if (!custom?.name || custom.name === mainName || custom.name === userName) continue;
            const key = wechatPeerKeyForName(custom.name, mainName);
            if (peers.has(key)) continue;
            peers.set(key, {
                key,
                id: custom.id,
                name: custom.name,
                isMainCharacter: false,
                isCustom: true,
                pinned: custom.pinned === true,
                source: '添加好友',
                avatar: '',
                persona: custom.persona || '',
                signature: custom.signature || (custom.persona ? plainExcerpt(custom.persona, 44) : '故事好友'),
                description: custom.persona || '',
            });
        }
        for (const threadKey of Object.keys(data.wechatThreads || {})) {
            if (threadKey === MAIN_WECHAT_PEER_KEY || peers.has(threadKey)) continue;
            const name = threadKey.startsWith('peer:') ? threadKey.slice(5) : threadKey;
            if (!name || name === userName) continue;
            peers.set(threadKey, {
                key: threadKey,
                id: '',
                name,
                isMainCharacter: false,
                isCustom: false,
                pinned: false,
                source: '历史会话',
                avatar: '',
                persona: '',
                signature: '',
                description: '',
            });
        }
        for (const name of data.deletedWechatPeers || []) {
            peers.delete(wechatPeerKeyForName(name, mainName));
        }
        return {
            userName,
            mainName,
            peers: [...peers.values()],
            byKey: peers,
        };
    }

    function getWechatThreadMessages(peerKey, data = account()) {
        if (!peerKey || peerKey === MAIN_WECHAT_PEER_KEY) {
            return data.phoneMessages || [];
        }
        return Array.isArray(data.wechatThreads?.[peerKey]) ? data.wechatThreads[peerKey] : [];
    }

    function wechatMessagePreview(message) {
        if (!message) return '';
        const kind = message.kind || 'text';
        if (kind === 'voice') return `[语音] ${message.text || ''}`;
        if (kind === 'redpacket') return `[微信红包] ${message.meta?.note || message.text || '恭喜发财，大吉大利'}`;
        if (kind === 'transfer') return `[转账] ¥${message.meta?.amount || '52.00'} ${message.meta?.note || ''}`.trim();
        if (kind === 'pat') return message.text || '[拍一拍]';
        const segments = splitWechatSegments(message.text || '');
        if (!segments.length) return message.text || '';
        const last = segments[segments.length - 1];
        if (last.kind === 'text') return last.text;
        return wechatMessagePreview(last);
    }

    function visibleGroups(data = getData()) {
        const current = activeAccount(data);
        if (!current) return [];
        return data.wechatGroups.filter(group => group.members.includes(current.name)).map(group => ({
            ...group,
            messages: group.messages.filter(item => !item.audience || item.audience.includes(current.name)),
        }));
    }

    function wechatUnreadCount() {
        const current = account();
        if (!current) return 0;
        const count = Object.values(current.unread).reduce((total, n) => total + n, 0);
        return visibleGroups().reduce((total, group) => total + groupUnread(group, current.name), count);
    }

    function groupUnread(group, name) {
        return Object.hasOwn(group.unread, name) ? group.unread[name] : 0;
    }

    function groupPeer(group) {
        return { key: `group:${group.id}`, name: group.name, group, pinned: false, isMainCharacter: false };
    }

    function openGroup(data = getData()) {
        return visibleGroups(data).find(group => `group:${group.id}` === state.wechatPeerKey);
    }

    function conversationUnread() {
        const group = openGroup();
        return group ? groupUnread(group, account().name) : account()?.unread[state.wechatPeerKey];
    }

    function clearConversationUnread(data) {
        const group = openGroup(data);
        const current = activeAccount(data);
        if (group) delete group.unread[current.name];
        else delete current.unread[state.wechatPeerKey];
    }

    function listWechatSessions() {
        const data = account();
        const { peers } = collectWechatPeers();
        return peers.concat(visibleGroups().map(groupPeer))
            .map(peer => {
                const messages = peer.group?.messages ?? getWechatThreadMessages(peer.key, data);
                const lastMessage = messages[messages.length - 1] || null;
                return {
                    peer,
                    messages,
                    lastMessage,
                    updatedAt: lastMessage?.createdAt || peer.group?.createdAt || 0,
                };
            })
            .filter(({ peer, messages }) => peer.group || peer.isMainCharacter || peer.isCustom || messages.length || peer.source === '本段故事出场')
            .sort((left, right) => (
                Number(right.peer.pinned) - Number(left.peer.pinned)
                || Number(right.updatedAt) - Number(left.updatedAt)
                || Number(right.peer.isMainCharacter) - Number(left.peer.isMainCharacter)
            ));
    }

    function renderWechatAvatar(name, avatar = '', extraClass = '') {
        const custom = getData().wechatAccounts.find(item => item.name === name)?.wechatProfile.avatar;
        const avatarUrl = avatars.source('wechat', name) || (custom ? '' : contactAvatarUrl(avatar));
        const initial = custom || Array.from(String(name || '·'))[0] || '·';
        return `
            <span class="tp-wx-avatar ${extraClass}">
                <span>${escapeHtml(initial)}</span>
                ${avatarUrl ? `<img src="${escapeHtml(avatarUrl)}" alt="" loading="lazy">` : ''}
            </span>
        `;
    }

    function messageAvatar(name, avatar, group = false) {
        const canMention = group && name !== account().name;
        const hint = canMention ? '长按 @，双击拍一拍' : '双击拍一拍';
        return `<button type="button" class="wx-tap-avatar${canMention ? ' wx-hold-avatar' : ''}" data-name="${escapeHtml(name)}"
            title="${hint}" aria-label="${escapeHtml(name)}，${hint}">${renderWechatAvatar(name, avatar, 'tp-wx-msg-avatar')}</button>`;
    }

    function messageDeleteButton(message) {
        if (!canDeleteWechatMessage(message)) return '';
        return `<button class="tp-chat-delete" type="button" data-action="delete-phone-message" data-id="${escapeHtml(message.id)}"
            title="删除此条及后续对话" ${state.updating ? 'disabled' : ''}>${icon('trash')}删除</button>`;
    }

    function confirmMessageDelete(id) {
        if (account().syncBatch) return announce('请先补同步上一批微信记录');
        const group = openGroup();
        const messages = group?.messages || getWechatThreadMessages(state.wechatPeerKey);
        const start = messages.findIndex(item => item.id === id);
        if (start < 0 || !canDeleteWechatMessage(messages[start])) return;
        const count = messages.slice(start).filter(canDeleteWechatMessage).length;
        const scope = group ? '所有群成员' : '私聊双方';
        const keep = group ? '群管理和收支记录保留。' : '收支记录保留。';
        showGroupDialog(groupViews.dialog(`删除 ${count} 条对话？`, `<p>将从${scope}的手机中删除这条和之后的对话。${keep}</p>
            <p>下次点「更新」时，AI 会根据留下的记录继续聊。已同步的主聊天副本仍保留。</p>
            <div class="wx-delete-actions"><button data-action="wx-dialog-close">取消</button>
            <button data-action="wx-delete-confirm" data-id="${escapeHtml(id)}">确认删除</button></div>`));
    }

    function renderWechatSegmentContent(segment, messageId, claimed, incoming) {
        const kind = segment.kind || 'text';
        if (kind === 'voice') {
            const seconds = segment.meta?.seconds || estimateVoiceSeconds(segment.text);
            const width = Math.min(200, Math.max(76, 64 + seconds * 5));
            return `
                <div class="tp-wx-voice-wrap">
                    <div class="tp-wx-bubble tp-wx-voice" style="min-width:${width}px">
                        ${icon('voice', 'tp-wx-voice-icon')}
                        <span>${escapeHtml(String(seconds))}"</span>
                    </div>
                    <div class="tp-wx-voice-text">${escapeHtml(segment.text)}</div>
                </div>
            `;
        }
        if (kind === 'redpacket') {
            const note = segment.meta?.note || segment.text || '恭喜发财，大吉大利';
            const amount = segment.meta?.amount ? `¥${segment.meta.amount}` : '';
            return `
                <button class="tp-wx-card tp-wx-redpacket ${claimed ? 'is-claimed' : ''}" type="button" ${incoming && !claimed && segment.meta?.payable ? 'data-action="toggle-wx-claim"' : 'disabled'} data-id="${escapeHtml(messageId)}">
                    <span class="tp-wx-card-top">
                        <span class="tp-wx-card-icon">${icon('redpacket')}</span>
                        <span class="tp-wx-card-copy">
                            <strong>${escapeHtml(note)}</strong>
                            <small>${claimed ? `已领取${amount ? ` · ${escapeHtml(amount)}` : ''}` : `红包 ${escapeHtml(amount)} · ${!segment.meta?.payable ? '聊天记录' : incoming ? '点击拆开' : '待领取'}`}</small>
                        </span>
                    </span>
                    <span class="tp-wx-card-foot">微信红包</span>
                </button>
            `;
        }
        if (kind === 'transfer') {
            const amount = segment.meta?.amount || '52.00';
            const note = segment.meta?.note || (segment.text && segment.text !== '微信转账' ? segment.text : '转账给对方');
            return `
                <button class="tp-wx-card tp-wx-transfer ${claimed ? 'is-claimed' : ''}" type="button" ${incoming && !claimed && segment.meta?.payable ? 'data-action="toggle-wx-claim"' : 'disabled'} data-id="${escapeHtml(messageId)}">
                    <span class="tp-wx-card-top">
                        <span class="tp-wx-card-icon">${icon('transfer')}</span>
                        <span class="tp-wx-card-copy">
                            <strong>¥${escapeHtml(amount)}</strong>
                            <small>${escapeHtml(claimed ? `已收款 · ${note}` : note)}</small>
                        </span>
                    </span>
                    <span class="tp-wx-card-foot">微信转账${!segment.meta?.payable ? ' · 聊天记录' : claimed ? '' : incoming ? ' · 确认收款' : ' · 待收款'}</span>
                </button>
            `;
        }
        return stickers.bubble(segment.text);
    }

    function renderWechatMessageRow(message, { userName, peer }) {
        const isUser = message.role === 'user';
        const name = isUser ? userName : peer.name;
        const avatar = isUser ? '' : peer.avatar;
        const time = formatMessageTime(message.createdAt);
        const claimed = message.meta?.claimed === true;
        const segments = message.kind && message.kind !== 'text'
            ? [{ kind: message.kind, text: message.text, meta: message.meta || {} }]
            : splitWechatSegments(message.text);
        const normalizedSegments = segments.length ? segments : [{ kind: 'text', text: message.text, meta: {} }];
        if (normalizedSegments.length === 1 && normalizedSegments[0].kind === 'pat') {
            return `
                <div class="tp-wx-pat-row">
                    <span>${escapeHtml(normalizedSegments[0].text)}</span>
                    ${messageDeleteButton(message)}
                </div>
            `;
        }
        const actionBar = `
            <div class="tp-wx-msg-tools">
                ${time ? `<time>${escapeHtml(time)}</time>` : ''}
                ${messageDeleteButton(message)}
            </div>
        `;
        const bubbles = normalizedSegments.map(segment => (
            segment.kind === 'pat'
                ? `<div class="tp-wx-pat-inline">${escapeHtml(segment.text)}</div>`
                : renderWechatSegmentContent(segment, message.id, claimed, !isUser)
        )).join('');
        return `
            <article class="tp-wx-msg ${isUser ? 'is-user' : 'is-peer'}">
                ${messageAvatar(name, avatar)}
                <div class="tp-wx-msg-body">
                    ${actionBar}
                    <div class="tp-wx-msg-stack">${bubbles}</div>
                </div>
            </article>
        `;
    }

    function groupAvatar(group) {
        const src = avatars.source('wechat-group', group.id);
        if (src) return `<span class="tp-wx-avatar"><img src="${src}" alt=""></span>`;
        return `<span class="wx-mosaic" aria-hidden="true">${group.members.slice(0, 4)
            .map(name => renderWechatAvatar(name)).join('')}</span>`;
    }

    function renderGroupPicker(group = null) {
        const peers = collectWechatPeers().peers.filter(peer => !group?.members.includes(peer.name));
        const minimum = group ? 1 : 2;
        return `<form class="tp-app tp-wx-shell wx-group-picker" data-form="wx-create-group">
            <header class="tp-wx-topbar">
                <button class="tp-wx-back" type="button" data-action="wx-cancel-group">取消</button>
                <div class="tp-wx-title"><strong>${group ? '邀请好友' : '发起群聊'}</strong></div>
                <button class="tp-wx-send-btn" type="submit" disabled>完成</button>
            </header>
            <div class="tp-scroll tp-wx-list-body">
                ${group ? '' : '<label class="wx-group-name">群聊名称<input name="groupName" maxlength="80" placeholder="选填，默认使用成员姓名"></label>'}
                <p>${peers.length >= minimum ? `选择至少 ${minimum} 位好友` : '可选好友不足，请先在通讯录添加好友'}</p>
                <div class="tp-wx-contact-group">
                    ${peers.map(peer => `<label class="tp-wx-contact-main">
                        <input type="checkbox" name="member" value="${escapeHtml(peer.name)}">
                        ${renderWechatAvatar(peer.name, peer.avatar)}
                        <span class="tp-wx-contact-copy"><strong>${escapeHtml(peer.name)}</strong>
                        <small>${escapeHtml(peer.signature || peer.source)}</small></span>
                    </label>`).join('')}
                </div>
            </div>
        </form>`;
    }

    function renderGroupChat(group, userName) {
        const members = group.members.map(name => `<button type="button" data-action="wx-mention" data-name="${escapeHtml(name)}" ${name === userName ? 'disabled' : ''}>
            ${renderWechatAvatar(name)}<span>${escapeHtml(name)}</span>
        </button>`).join('');
        const messages = group.messages.map(message => {
            if (message.system) {
                const by = message.text.startsWith(message.author) ? '' : message.author + ' ';
                return `<div class="wx-group-intro">${escapeHtml(by + message.text)}</div>`;
            }
            const mine = message.author === userName;
            const role = group.members.includes(message.author) ? groupRole(group, message.author) : '';
            if (message.kind === 'pat') return `<div class="tp-wx-pat-row">
                <span>${escapeHtml(message.text)}</span>${messageDeleteButton(message)}
            </div>`;
            return `<article class="tp-wx-msg ${mine ? 'is-user' : 'is-peer'}">
                ${role ? messageAvatar(message.author, '', true) : renderWechatAvatar(message.author, '', 'tp-wx-msg-avatar')}
                <div class="tp-wx-msg-body">
                    <div class="tp-wx-msg-tools">
                        ${role && role !== '群成员' ? `<small>${role}</small>` : ''}
                        ${mine ? '' : `<span>${escapeHtml(message.author)}</span>`}
                        <time>${escapeHtml(formatMessageTime(message.createdAt))}</time>
                        ${messageDeleteButton(message)}
                    </div>
                    ${message.packet ? groupViews.packetCard(message, userName) : renderWechatSegmentContent(message)}
                </div>
            </article>`;
        }).join('');
        return `<section class="tp-app tp-wx-shell tp-wx-conversation wx-group-chat">
            <header class="tp-wx-topbar">
                <button class="tp-wx-back" type="button" data-action="wx-close-peer">${icon('back')}微信</button>
                <button type="button" class="tp-wx-title" data-action="wx-group-info" aria-label="聊天信息"><strong>${escapeHtml(group.name)}</strong><small>${group.members.length} 人群聊</small></button>
                <div class="tp-wx-top-actions">${updateButton()}
                    <details class="wx-popover">
                        <summary class="tp-wx-icon-btn" aria-label="群成员" title="群成员">${icon('contacts')}</summary>
                        <div class="wx-members"><button type="button" data-action="wx-group-info">群聊设置${icon('arrow')}</button><p>群成员（${group.members.length}） · 点击头像 @ 对方</p>${members}</div>
                    </details>
                </div>
            </header>
            ${group.announcement ? `<button class="wx-announcement" data-action="wx-group-info"><b>群公告</b><span>${escapeHtml(group.announcement)}</span>${icon('arrow')}</button>` : ''}
            <div class="tp-scroll tp-wx-chat-body">
                <div class="tp-wx-chat-stream">
                    ${group.messages.length ? '' : `<div class="wx-group-intro">${escapeHtml(group.members.join('、'))} 已加入群聊</div>`}
                    ${messages}
                </div>
            </div>
            <footer class="tp-wx-inputbar-wrap">
                ${state.wechatComposerKind === 'voice' ? voiceForm() : ''}
                <form class="tp-wx-inputbar" data-form="wx-group-chat" data-id="${escapeHtml(group.id)}">
                    <button type="button" class="tp-wx-icon-btn" data-action="open-wx-special" data-kind="voice" aria-label="语音条" title="语音条">${icon('voice')}</button>
                    <button type="button" class="tp-wx-icon-btn wx-packet-btn" data-action="wx-packet-open" aria-label="发群红包" title="发群红包">${icon('redpacket')}</button>
                    <textarea name="text" maxlength="4000" rows="1" placeholder="发消息到群聊…" ${state.updating ? 'disabled' : ''} required>${escapeHtml(state.wechatDraft)}</textarea>
                    ${stickers.button()}
                    <button class="tp-wx-send-btn" type="submit" ${state.updating ? 'disabled' : ''}>发送</button>
                </form>
            </footer>
        </section>`;
    }

    function renderWechatContactModal() {
        if (!state.wechatContactModal) return '';
        const data = account();
        const editing = state.editingWechatContactId
            ? (data.wechatContacts || []).find(item => item.id === state.editingWechatContactId)
            : null;
        return `
            <div class="tp-wx-modal" role="dialog" aria-modal="true" aria-label="${editing ? '编辑微信好友' : '添加微信好友'}">
                <form class="tp-wx-modal-card" data-form="wechat-contact">
                    <header>
                        <strong>${editing ? '编辑好友设定' : '添加故事好友'}</strong>
                        <button class="tp-quiet-button" type="button" data-action="close-wx-contact-modal" aria-label="关闭">${icon('close')}</button>
                    </header>
                    <input type="hidden" name="contactId" value="${escapeHtml(editing?.id || '')}">
                    <label class="tp-field">
                        <span>好友姓名</span>
                        <input name="name" maxlength="60" value="${escapeHtml(editing?.name || '')}" placeholder="例如：沈掌柜 / 陆医生" required>
                    </label>
                    <label class="tp-field">
                        <span>个性签名（选填）</span>
                        <input name="signature" maxlength="120" value="${escapeHtml(editing?.signature || '')}" placeholder="显示在通讯录和资料页">
                    </label>
                    <label class="tp-field">
                        <span>人设与关系（私聊时发给模型）</span>
                        <textarea name="persona" maxlength="1200" rows="3" placeholder="例如：街角花店老板，说话温吞，和我是多年邻居……">${escapeHtml(editing?.persona || '')}</textarea>
                    </label>
                    <label class="tp-check-row">
                        <input type="checkbox" name="pinned" ${editing?.pinned ? 'checked' : ''}>
                        <span><strong>置顶会话</strong><small>排在微信列表上方</small></span>
                    </label>
                    <div class="tp-form-row">
                        <button class="tp-secondary-button" type="button" data-action="close-wx-contact-modal">取消</button>
                        <button class="tp-primary-button tp-wx-green-btn" type="submit">${icon('check')} ${editing ? '保存好友' : '添加到通讯录'}</button>
                    </div>
                </form>
            </div>
        `;
    }

    function renderWechatConversation(peer, userName) {
        const context = getContext() || {};
        const allMessages = getWechatThreadMessages(peer.key);
        const hiddenCount = state.chatShowAll ? 0 : Math.max(0, allMessages.length - 60);
        const visibleRaw = hiddenCount > 0 ? allMessages.slice(-60) : allMessages;
        const profiles = getConnectionProfiles(context);
        const settings = appConnection();
        const hasProfile = profiles.some(profile => profile.id === settings.chatProfileId);
        const hasConnection = settings.chatConnectionMode === 'direct'
            ? !!String(settings.chatApiUrl || '').trim() && !!String(settings.chatModel || '').trim()
            : hasProfile;
        const profileNotice = !hasConnection
            ? `
                <div class="tp-chat-notice">
                    <span>先在设置里配置连接，微信好友才能回复你。</span>
                    <button type="button" data-action="app" data-app="settings">去设置</button>
                </div>
            `
            : '';
        const stream = visibleRaw.length
            ? `
                <div class="tp-chat-meta">
                    <span>与 ${escapeHtml(peer.name)} 共 ${allMessages.length} 条记录</span>
                    ${hiddenCount > 0
                        ? `<button class="tp-chat-more" type="button" data-action="toggle-chat-history">显示更早 ${hiddenCount} 条</button>`
                        : allMessages.length > 60
                            ? `<button class="tp-chat-more" type="button" data-action="toggle-chat-history">只看最近 60 条</button>`
                            : `<span>${peer.isMainCharacter ? '主线主角' : '独立好友会话'}</span>`}
                </div>
                <div class="tp-wx-chat-stream">
                    ${visibleRaw.map(message => renderWechatMessageRow(message, { userName, peer })).join('')}
                </div>
            `
            : `
                <div class="tp-wx-chat-empty">
                    ${avatars.edit('wechat', peer.name, renderWechatAvatar(peer.name, peer.avatar, 'large'))}
                    <strong>${escapeHtml(peer.name)}</strong>
                    <p>${escapeHtml(peer.signature || '你们已经是微信好友了，发条消息打个招呼吧。')}</p>
                </div>
            `;

        const specialForm = state.wechatComposerKind === 'voice'
            ? voiceForm()
            : state.wechatComposerKind === 'redpacket'
                ? `
                    <form class="tp-wx-special-sheet" data-form="wechat-special">
                        <input type="hidden" name="kind" value="redpacket">
                        <div class="tp-wx-sheet-head"><strong>发微信红包</strong><button type="button" data-action="close-wx-special">取消</button></div>
                        <div class="tp-form-grid">
                            <input name="amount" maxlength="16" inputmode="decimal" placeholder="红包金额" required>
                            <input name="note" maxlength="60" value="恭喜发财，大吉大利" placeholder="祝福语">
                        </div>
                        <button class="tp-primary-button tp-wx-red-btn" type="submit">塞钱进红包</button>
                    </form>
                `
                : state.wechatComposerKind === 'transfer'
                    ? `
                        <form class="tp-wx-special-sheet" data-form="wechat-special">
                            <input type="hidden" name="kind" value="transfer">
                            <div class="tp-wx-sheet-head"><strong>向 ${escapeHtml(peer.name)} 转账</strong><button type="button" data-action="close-wx-special">取消</button></div>
                            <div class="tp-form-grid">
                                <input name="amount" maxlength="16" inputmode="decimal" placeholder="转账金额" required>
                                <input name="note" maxlength="60" placeholder="转账说明（选填）">
                            </div>
                            <button class="tp-primary-button tp-wx-green-btn" type="submit">确认转账</button>
                        </form>
                    `
                    : '';

        const plusPanel = state.wechatPlusOpen
            ? `
                <div class="tp-wx-plus-grid" aria-label="微信互动功能">
                    <button type="button" data-action="open-wx-special" data-kind="voice">
                        <span>${icon('voice')}</span><small>语音条</small>
                    </button>
                    <button type="button" data-action="open-wx-special" data-kind="redpacket">
                        <span>${icon('redpacket')}</span><small>红包</small>
                    </button>
                    <button type="button" data-action="open-wx-special" data-kind="transfer">
                        <span>${icon('transfer')}</span><small>转账</small>
                    </button>
                    <button type="button" data-action="send-wx-pat">
                        <span>${icon('hand')}</span><small>拍一拍</small>
                    </button>
                </div>
            `
            : '';

        const headerExtra = peer.isCustom
            ? `<button class="tp-wx-icon-btn" type="button" data-action="edit-wx-contact" data-id="${escapeHtml(peer.id)}" aria-label="编辑好友设定" title="编辑好友设定">${icon('edit')}</button>`
            : '';

        return `
            <section class="tp-app tp-wx-shell tp-wx-conversation">
                <header class="tp-wx-topbar">
                    <button class="tp-wx-back" type="button" data-action="wx-close-peer">
                        ${icon('back')}<span>${state.wechatFriend ? '资料' : '微信'}</span>
                    </button>
                    <div class="tp-wx-title">
                        <strong>${escapeHtml(peer.name)}</strong>
                        ${peer.isMainCharacter ? '' : `<small>${escapeHtml(peer.source)}</small>`}
                    </div>
                    <div class="tp-wx-top-actions">${updateButton()}${headerExtra}</div>
                </header>
                <div class="tp-scroll tp-wx-chat-body">
                    ${profileNotice}
                    ${stream}
                </div>
                <footer class="tp-wx-inputbar-wrap">
                    ${specialForm}
                    <form class="tp-wx-inputbar" data-form="phone-chat">
                        <button class="tp-wx-plus-btn ${state.wechatPlusOpen ? 'is-open' : ''}" type="button" data-action="toggle-wx-plus" aria-label="展开更多功能">${icon('plus')}</button>
                        <textarea name="text" maxlength="4000" rows="1" placeholder="发消息给 ${escapeHtml(peer.name)}…" ${state.updating ? 'disabled' : ''} required>${escapeHtml(state.wechatDraft)}</textarea>
                        ${stickers.button()}
                        <button class="tp-wx-send-btn" type="submit" ${state.updating ? 'disabled' : ''}>发送</button>
                    </form>
                    ${plusPanel}
                </footer>
                ${paymentDialog()}
                ${renderWechatContactModal()}
            </section>
        `;
    }

    function renderWechatNav(activeTab) {
        const tabs = [
            ['chats', '微信', 'wechat'],
            ['contacts', '通讯录', 'contacts'],
            ['moments', '朋友圈', 'compass'],
            ['me', '我', 'me'],
        ];
        return `
            <nav class="tp-wx-tabbar" aria-label="微信导航">
                ${tabs.map(([id, label, iconName]) => `
                    <button type="button" class="tp-wx-tab ${activeTab === id ? 'is-active' : ''}" data-action="wx-tab" data-tab="${id}" aria-pressed="${activeTab === id}">
                        ${icon(iconName)}
                        <span>${label}</span>
                    </button>
                `).join('')}
            </nav>
        `;
    }

    function renderWechatSessionList() {
        const sessions = listWechatSessions();
        const current = account();
        const rows = sessions.length
            ? sessions.map(session => {
                const { peer, lastMessage } = session;
                const { group } = peer;
                const unread = group ? groupUnread(group, current.name) : current.unread[peer.key];
                let preview;
                if (group) preview = lastMessage ? `${lastMessage.author}：${wechatMessagePreview(lastMessage)}` : group.members.join('、');
                else preview = lastMessage ? wechatMessagePreview(lastMessage) : (peer.signature || '点这里开始微信私聊');
                const time = lastMessage ? formatMessageTime(lastMessage.createdAt) : '';
                return `
                    <button class="tp-wx-session ${peer.pinned ? 'is-pinned' : ''}" type="button" data-action="wx-open-peer" data-peer="${escapeHtml(peer.key)}">
                        ${group ? groupAvatar(group) : renderWechatAvatar(peer.name, peer.avatar)}
                        <span class="tp-wx-session-main">
                            <span class="tp-wx-session-top">
                                <strong>${escapeHtml(peer.name)}</strong>
                                ${group ? `<em class="wx-group-count">${group.members.length} 人</em>` : ''}
                                ${peer.pinned ? '<em class="tp-wx-pin-tag">置顶</em>' : ''}
                                <time>${escapeHtml(time)}</time>
                            </span>
                            <span class="tp-wx-session-sub">
                                <span>${escapeHtml(plainExcerpt(preview, 42))}</span>
                                ${unread ? `<small class="tp-unread">${unread}</small>` : ''}
                            </span>
                        </span>
                    </button>
                `;
            }).join('')
            : emptyState('wechat', '还没有微信会话', '点右上角加号添加一位故事好友，或者和当前主角开聊。');
        return `
            <header class="tp-wx-topbar">
                <button class="tp-wx-back" type="button" data-action="home" aria-label="返回手机桌面">
                    ${icon('back')}<span>桌面</span>
                </button>
                <div class="tp-wx-title"><strong>微信 · ${escapeHtml(current.name)}</strong></div>
                <div class="tp-wx-top-actions">${updateButton()}
                    ${settingsButton()}
                    <details class="wx-popover">
                        <summary class="tp-wx-icon-btn" aria-label="发起群聊或添加好友">${icon('plus')}</summary>
                        <div class="wx-add-menu">
                            <button type="button" data-action="wx-new-group">${icon('wechat')}发起群聊</button>
                            <button type="button" data-action="open-wx-contact-modal">${icon('contacts')}添加好友</button>
                        </div>
                    </details>
                </div>
            </header>
            <div class="tp-scroll tp-wx-list-body">
                <div class="tp-wx-session-list">${rows}</div>
            </div>
        `;
    }

    function renderWechatFriend(peer) {
        const profile = getData().wechatAccounts.find(item => item.name === peer.name)?.wechatProfile;
        const contact = account().wechatContacts.find(item => item.name === peer.name);
        const friend = state.wechatFriend;
        const name = escapeHtml(peer.name);
        const source = peer.source === '添加好友' ? '微信好友' : peer.source;
        const fields = [
            ['昵称', profile?.nickname !== peer.name && profile?.nickname],
            ['个性签名', profile?.signature || contact?.signature],
            ['人物介绍', peer.description],
            ['来源', source],
        ].filter(([, value]) => value);
        return `
            <section class="tp-app tp-wx-shell wx-friend">
                <header class="tp-wx-topbar" ${friend.confirmDelete ? 'inert' : ''}>
                    <button class="tp-wx-back" data-action="wx-friend-back" aria-label="返回通讯录">${icon('back')}</button>
                    ${peer.isCustom ? `<button class="tp-wx-icon-btn" data-action="edit-wx-contact" data-id="${escapeHtml(peer.id)}" aria-label="编辑好友" title="编辑好友">${icon('edit')}</button>` : ''}
                </header>
                <div class="tp-scroll tp-wx-list-body" ${friend.confirmDelete ? 'inert' : ''}>
                    <div class="wx-friend-head">
                        ${avatars.edit('wechat', peer.name, renderWechatAvatar(peer.name, peer.avatar, 'xlarge'), peer.name, true)}
                        <div><strong>${name}</strong><span>微信号：${escapeHtml(profile?.wechatId || '未设置')}</span></div>
                    </div>
                    <button class="wx-friend-info" data-action="wx-friend-info" aria-expanded="${friend.expanded}">
                        查看好友信息 ${icon('arrow')}
                    </button>
                    ${friend.expanded ? `<dl>${fields.map(([label, value]) => `
                        <div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>` : ''}
                    <button class="wx-friend-action" data-action="wx-open-peer" data-peer="${escapeHtml(peer.key)}">${icon('chatBubble')}发消息</button>
                    <button class="wx-friend-action wx-remove" data-action="delete-wx-contact">删除好友</button>
                </div>
                ${friend.confirmDelete ? `<div class="wx-overlay"><div class="wx-dialog" role="alertdialog" aria-modal="true" aria-label="删除好友">
                    <strong>删除好友「${name}」？</strong>
                    <p>从我的通讯录和会话列表中移除。<br>账单保留，重新添加后可查看聊天记录。</p>
                    <div><button data-action="wx-cancel-delete">取消</button><button class="wx-remove" data-action="wx-confirm-delete">删除</button></div>
                </div></div>` : ''}
                ${renderWechatContactModal()}
            </section>`;
    }

    function renderWechatContactsTab() {
        const { peers } = collectWechatPeers();
        const rows = peers.length
            ? peers.map(peer => `
                <button class="tp-wx-contact-main" type="button" data-action="wx-friend" data-peer="${escapeHtml(peer.key)}">
                    ${renderWechatAvatar(peer.name, peer.avatar)}
                    <span class="tp-wx-contact-copy">
                        <strong>${escapeHtml(peer.name)}</strong>
                        <small>${escapeHtml(plainExcerpt(peer.signature || peer.description || peer.source, 54))}</small>
                    </span>
                    ${icon('arrow')}
                </button>
            `).join('')
            : emptyState('contacts', '通讯录还是空的', '可自动识别当前主角与出场人物，也可手动添加故事 NPC。');
        return `
            <header class="tp-wx-topbar">
                <button class="tp-wx-back" type="button" data-action="home" aria-label="返回手机桌面">
                    ${icon('back')}<span>桌面</span>
                </button>
                <div class="tp-wx-title"><strong>通讯录</strong></div>
                <div class="tp-wx-top-actions">${updateButton()}
                    <button class="tp-wx-icon-btn" type="button" data-action="open-wx-contact-modal" aria-label="添加好友" title="添加好友">${icon('plus')}</button>
                </div>
            </header>
            <div class="tp-scroll tp-wx-list-body">
                <button class="tp-wx-add-banner" type="button" data-action="open-wx-contact-modal">
                    <span class="tp-wx-add-icon">${icon('plus')}</span>
                    <span>
                        <strong>添加故事好友 / NPC</strong>
                        <small>自填姓名与人设简介，拥有各自独立的微信聊天记录</small>
                    </span>
                </button>
                <button class="tp-wx-add-banner" type="button" data-action="wx-new-group">
                    <span class="tp-wx-add-icon">${icon('wechat')}</span><strong>发起群聊</strong>
                </button>
                <div class="tp-wx-contact-group">${rows}</div>
            </div>
        `;
    }

    function renderWechatMomentsTab() {
        const data = account();
        const { userName, peers } = collectWechatPeers();
        const profile = data.wechatProfile || { signature: '', wechatId: '' };
        const moments = data.moments || [];
        const moodOptions = Object.entries(MOODS).map(([id, label]) => `<option value="${id}">${escapeHtml(label)}</option>`).join('');
        const authorOptions = [
            `<option value="${escapeHtml(userName)}">${escapeHtml(userName)}（我）</option>`,
            ...peers.map(peer => `<option value="${escapeHtml(peer.name)}">${escapeHtml(peer.name)}</option>`),
        ].join('');
        const composer = state.momentComposerOpen
            ? `
                <form class="tp-composer tp-wx-moment-form" data-form="moment">
                    <div class="tp-form-grid">
                        <label class="tp-field">
                            <span>谁发的动态</span>
                            <select name="author">${authorOptions}</select>
                        </label>
                        <label class="tp-field">
                            <span>状态</span>
                            <select name="mood">${moodOptions}</select>
                        </label>
                    </div>
                    <label class="tp-field">
                        <span>这一刻的想法</span>
                        <textarea name="text" maxlength="280" rows="3" placeholder="记录此刻朋友圈……" required></textarea>
                    </label>
                    <div class="tp-form-row">
                        ${stickers.button()}
                        <button class="tp-secondary-button" type="button" data-action="toggle-moment-composer">收起</button>
                        <button class="tp-primary-button tp-wx-green-btn" type="submit">发表</button>
                    </div>
                </form>
            `
            : '';
        const feed = moments.length
            ? moments.map(moment => {
                const author = moment.author || userName;
                const peerMatch = peers.find(item => item.name === author);
                const comments = Array.isArray(moment.comments) ? moment.comments : [];
                const commentBox = state.momentCommentId === moment.id
                    ? `
                        <form class="tp-wx-comment-form" data-form="moment-comment">
                            <input type="hidden" name="momentId" value="${escapeHtml(moment.id)}">
                            <input name="text" maxlength="200" placeholder="评论一句…" required>
                            ${stickers.button()}
                            <button type="submit">发送</button>
                        </form>
                    `
                    : '';
                return `
                    <article class="tp-wx-moment-item">
                        ${avatars.edit('wechat', author, renderWechatAvatar(author, peerMatch?.avatar || ''))}
                        <div class="tp-wx-moment-main">
                            <div class="tp-wx-moment-head">
                                <strong>${escapeHtml(author)}</strong>
                                <span class="tp-wx-mood-pill">${escapeHtml(MOODS[moment.mood] || moment.mood || '平静')}</span>
                            </div>
                            <p>${stickers.render(moment.text)}</p>
                            <div class="tp-wx-moment-bar">
                                <time>${escapeHtml(relativeTime(moment.createdAt))}</time>
                                <div class="tp-wx-moment-actions">
                                    <button class="tp-wx-moment-btn ${moment.liked ? 'is-liked' : ''}" type="button" data-action="like-moment" data-id="${escapeHtml(moment.id)}" aria-pressed="${moment.liked ? 'true' : 'false'}">
                                        ${icon('heart')}<span>${moment.liked ? '已赞' : '赞'}</span>
                                    </button>
                                    <button class="tp-wx-moment-btn" type="button" data-action="toggle-moment-comment" data-id="${escapeHtml(moment.id)}">
                                        ${icon('comment')}<span>评论</span>
                                    </button>
                                    <button class="tp-wx-moment-btn danger" type="button" data-action="delete-moment" data-id="${escapeHtml(moment.id)}" aria-label="删除动态">${icon('trash')}</button>
                                </div>
                            </div>
                            ${(moment.liked || moment.likers?.length || comments.length) ? `
                                <div class="tp-wx-moment-likes">
                                    ${moment.liked || moment.likers?.length ? `<div class="tp-wx-like-line">${icon('heart')} ${escapeHtml([...(moment.likers || []), ...(moment.liked ? [userName] : [])].join('、'))}</div>` : ''}
                                    ${comments.map(comment => `
                                        <div class="tp-wx-comment-line">
                                            <strong>${escapeHtml(comment.author || userName)}：</strong><span>${stickers.render(comment.text)}</span>
                                        </div>
                                    `).join('')}
                                </div>
                            ` : ''}
                            ${commentBox}
                        </div>
                    </article>
                `;
            }).join('')
            : emptyState('compass', '朋友圈还很安静', '点右上角相机图标，发第一条故事朋友圈吧。');
        return `
            <header class="tp-wx-topbar">
                <button class="tp-wx-back" type="button" data-action="home" aria-label="返回手机桌面">
                    ${icon('back')}<span>桌面</span>
                </button>
                <div class="tp-wx-title"><strong>朋友圈</strong></div>
                <div class="tp-wx-top-actions">${updateButton()}
                    <button class="tp-wx-icon-btn" type="button" data-action="toggle-moment-composer" aria-label="发朋友圈" title="发朋友圈">${icon('camera')}</button>
                </div>
            </header>
            <div class="tp-scroll tp-wx-list-body">
                <div class="tp-wx-moments-cover">
                    <div class="tp-wx-cover-art"></div>
                    <div class="tp-wx-cover-user">
                        <div>
                            <strong>${escapeHtml(userName)}</strong>
                            <small>${escapeHtml(profile.signature || '把这段故事留在朋友圈')}</small>
                        </div>
                        ${avatars.edit('wechat', userName, renderWechatAvatar(userName, '', 'large'))}
                    </div>
                </div>
                ${composer}
                <div class="tp-wx-moments-feed">${feed}</div>
            </div>
        `;
    }

    function renderWechatMeTab() {
        const data = account();
        const { userName, peers } = collectWechatPeers();
        const profile = data.wechatProfile || { signature: '', wechatId: '' };
        const sessions = listWechatSessions();
        const totalMessages = sessions.reduce((sum, item) => sum + item.messages.length, 0);
        const wechatId = profile.wechatId;
        return `
            <header class="tp-wx-topbar">
                <button class="tp-wx-back" type="button" data-action="home" aria-label="返回手机桌面">
                    ${icon('back')}<span>桌面</span>
                </button>
                <div class="tp-wx-title"><strong>我</strong></div>
                <div class="tp-wx-top-actions">${updateButton()}${settingsButton()}</div>
            </header>
            <div class="tp-scroll tp-wx-list-body">
                <section class="tp-wx-me-card">
                    ${avatars.edit('wechat', userName, renderWechatAvatar(userName, '', 'xlarge'), userName, true)}
                    <div class="tp-wx-me-copy">
                        <strong>${escapeHtml(profile.nickname || userName)}</strong>
                        <span>${escapeHtml(profile.nickname ? userName + ' · ' : '')}${escapeHtml(data.identity)}</span>
                        <span>微信号：${escapeHtml(wechatId || '未设置')}</span>
                        <p>${escapeHtml(profile.signature || '还没有填写个性签名')}</p>
                    </div>
                    <button class="tp-quiet-button" type="button" data-action="toggle-wx-profile-edit" aria-label="编辑个人资料">${icon('edit')}</button>
                </section>
                ${state.editingWechatProfile ? `
                    <form class="tp-composer tp-wx-profile-form" data-form="wechat-profile">
                        <div class="tp-form-grid">
                            <label class="tp-field"><span>昵称</span><input name="nickname" maxlength="24" value="${escapeHtml(profile.nickname)}" placeholder="${escapeHtml(userName)}"></label>
                            <label class="tp-field"><span>文字头像</span><input name="avatar" maxlength="2" value="${escapeHtml(profile.avatar)}" placeholder="${escapeHtml(Array.from(userName)[0])}"></label>
                        </div>
                        <label class="tp-field">
                            <span>微信号（字母、数字、下划线）</span>
                            <input name="wechatId" maxlength="40" value="${escapeHtml(wechatId)}" placeholder="tide_traveler">
                        </label>
                        <label class="tp-field">
                            <span>个性签名</span>
                            <input name="signature" maxlength="120" value="${escapeHtml(profile.signature || '')}" placeholder="写一句此刻的心情签名">
                        </label>
                        <div class="tp-form-row">
                            <button class="tp-secondary-button" type="button" data-action="toggle-wx-profile-edit">取消</button>
                            <button class="tp-primary-button tp-wx-green-btn" type="submit">保存</button>
                        </div>
                    </form>
                ` : ''}
                <section class="tp-wx-me-cells">
                    <button class="tp-wx-cell" data-action="wx-wallet"><span>服务</span>
                        <small>余额 ¥${yuan(data.balanceCents)} · 贷呗 ¥${yuan(data.debtCents)} ${icon('arrow')}</small>
                    </button>
                    <button class="tp-wx-cell" type="button" data-action="wx-tab" data-tab="moments">
                        <span>朋友圈动态</span>
                        <small>${(data.moments || []).length} 条 ${icon('arrow')}</small>
                    </button>
                    <button class="tp-wx-cell" type="button" data-action="wx-tab" data-tab="contacts">
                        <span>通讯录好友</span>
                        <small>${peers.length} 位 · 共 ${totalMessages} 条消息 ${icon('arrow')}</small>
                    </button>
                    <button class="tp-wx-cell" type="button" data-action="app" data-app="settings">
                        <span>手机连接与外观</span>
                        <small>去设置 ${icon('arrow')}</small>
                    </button>
                </section>
                <section class="tp-wx-me-cells tp-account-links">
                    <button class="tp-wx-cell" data-action="wx-accounts">切换账号</button>
                    <button class="tp-wx-cell" data-action="wx-logout">退出登录</button>
                </section>
            </div>
        `;
    }

    function updateButton() {
        const { name, pendingEvents, syncBatch } = account();
        const count = new Set(pendingEvents.filter(event => event.groupId || (event.peer && event.peer !== name))
            .map(event => event.groupId ? `group:${event.groupId}` : `peer:${event.peer}`)).size;
        const title = state.copying ? '同步中' : state.updating ? '停止' : syncBatch ? '补同步' : '更新';
        const badge = !state.updating && pendingEvents.length
            ? `<small>${count || '•'}</small>` : '';
        return `<button type="button" class="wx-update" data-action="wx-update" ${state.updating ? 'data-busy' : ''} ${state.copying ? 'disabled' : ''}
            aria-label="${title}整个微信" title="${title}整个微信">${icon(state.updating ? 'stop' : 'refresh')}${title}${badge}</button>`;
    }

    function renderLogin() {
        const { name, identity, balance, quick, code } = state.login;
        const examples = getContext()?.tidePreviewIdentities || [];
        const known = getData().wechatAccounts.some(item => item.identity);
        const latest = getData().smsInbox[0];
        const sent = validSms(getData(), latest) && latest.prepared && latest.name === name.trim()
            && latest.identity === identity.trim() && (latest.prepared.initialCents === null) === !!quick;
        const disabled = state.verifying ? 'disabled' : '';
        return `<section class="tp-app tp-wx-shell">
            <header class="tp-wx-topbar">
                <button class="tp-wx-back" data-action="${account() ? 'wx-accounts' : 'home'}">${icon('back')}${account() ? '账号' : '桌面'}</button>
                <div class="tp-wx-top-actions">${settingsButton()}</div>
            </header>
            <div class="tp-scroll tp-login">
                <div class="tp-login-logo tone-wechat">${icon('wechat')}</div>
                <h2>${quick ? escapeHtml(name) : '登录微信'}</h2>
                <p>${quick ? '验证后进入已有账号' : '填写登录人的资料，获取短信验证码'}</p>
                <form data-form="wx-login" autocomplete="off">
                    ${quick ? '' : `
                    <label><span>姓名</span><input name="name" value="${escapeHtml(name)}" placeholder="人物姓名" required maxlength="60" ${disabled}></label>
                    <label><span>个人简介</span><textarea name="identity" rows="2" placeholder="职业、性格、经历或人际关系" required maxlength="1000" ${disabled}>${escapeHtml(identity)}</textarea></label>
                    <label><span>微信余额</span><input name="balance" value="${escapeHtml(balance || '')}" inputmode="decimal" maxlength="16" placeholder="¥ 0.00" required ${disabled}></label>`}
                    <button class="wx-scope-row" type="button" data-action="wx-scope" ${disabled}>读取范围<span>${state.loginScope ? '本次自选' : '跟随设置'} ${icon('arrow')}</span></button>
                    <div class="tp-login-code">
                        <label><span>验证码</span><input name="code" inputmode="numeric" maxlength="6" value="${escapeHtml(code)}" placeholder="6 位数字" required ${disabled}></label>
                        <button type="button" data-action="wx-request" ${disabled}>${sent ? '重新获取' : '获取验证码'}</button>
                    </div>
                    <div class="tp-login-feedback" aria-live="polite">
                        ${state.accountError ? `<span>${escapeHtml(state.accountError)}</span>` : ''}
                        ${sent ? `<button type="button" data-action="sms-open" data-id="${escapeHtml(latest.id)}">${icon('sms')} 查看验证短信 ${icon('arrow')}</button>` : ''}
                    </div>
                    <button type="submit" class="tp-login-submit" ${disabled}>登录</button>
                </form>
                ${known ? '<button class="tp-login-alt" data-action="wx-accounts">切换账号</button>' : ''}
                ${quick ? '<button class="tp-login-alt" data-action="wx-refill">重新填写资料</button>' : ''}
                ${!quick && examples.length ? `<div class="tp-login-examples"><span>演示身份</span>
                    ${examples.map((item, index) => `<button data-action="wx-example" data-id="${index}" ${disabled}>${escapeHtml(item.name)}</button>`).join('')}
                </div>` : ''}
            </div>
            ${state.loginFailed ? `<div class="wx-overlay"><div class="wx-dialog wx-error" role="alertdialog" aria-modal="true">
                <strong>登录失败，请检查网络</strong><button data-action="wx-dismiss">知道了</button>
            </div></div>` : ''}
        </section>`;
    }

    function renderAccounts() {
        const rows = getData().wechatAccounts.filter(item => item.identity).map(item => `
            <button class="tp-wx-cell tp-account-row" data-action="wx-select" data-id="${escapeHtml(item.name)}">
                ${renderWechatAvatar(item.name)}
                <span>${escapeHtml(item.name)}<small>${escapeHtml(item.identity)}</small></span>
                ${item.name === account()?.name ? '<small>当前登录</small>' : icon('arrow')}
            </button>
        `).join('');
        return `
            <section class="tp-app tp-wx-shell">
                <header class="tp-wx-topbar">
                    <button class="tp-wx-back" data-action="wx-back">${icon('back')}返回</button>
                    <div class="tp-wx-title"><strong>切换账号</strong></div>
                </header>
                <div class="tp-scroll tp-wx-list-body">
                    ${rows}
                    <button class="tp-wx-cell tp-account-row" data-action="wx-select">${icon('plus')}重新填写资料登录</button>
                </div>
            </section>
        `;
    }

    function renderLoginScope() {
        if (state.worldbookEditor) return renderWorldbookEditor();
        const scope = state.loginScope;
        const max = Math.max(0, (getContext()?.chat?.length || 0) - 1);
        return `<section class="tp-app tp-wx-shell">
            <header class="tp-wx-topbar"><button data-action="wx-scope-done" class="tp-wx-back">${icon('back')}完成</button>
                <div class="tp-wx-title"><strong>读取范围</strong></div></header>
            <div class="tp-scroll wx-scope">
                <section class="tp-settings-card"><label class="tp-field"><span>本次登录 · 主聊天</span>
                    <select data-wx-scope="mode">${[['recent','最近几楼'],['range','指定楼层'],['all','全部'],['none','不读取']].map(([key,label])=>
                        `<option value="${key}" ${key === scope.mode ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
                    ${scope.mode === 'range' ? `<div class="tp-form-grid">${['start','end'].map((key,i) => `<label class="tp-field"><span>${i ? '结束' : '起始'}楼（0～${max}）</span>
                        <input type="number" min="0" max="${max}" data-wx-scope="${key}" value="${scope[key]}"></label>`).join('')}</div>` : ''}
                    ${scope.mode === 'recent' ? `<label class="tp-field"><span>最近楼数</span><input type="number" min="1" max="200" data-wx-scope="chatReadRecent" value="${scope.chatReadRecent}"></label>` : ''}
                    ${toggleRow('读取当前角色卡', '', 'chatIncludeCharacterCard', scope.chatIncludeCharacterCard)}
                    ${toggleRow('读取隐藏楼层', '', 'chatIncludeHidden', scope.chatIncludeHidden)}
                    ${toggleRow('读取变量中的身份', '', 'chatIncludeVariables', scope.chatIncludeVariables)}
                </section>
                ${renderReadSettings(scope, true)}
            </div>
        </section>`;
    }

    function renderWallet() {
        const current = account();
        return `<section class="tp-app tp-wx-shell">
            <header class="tp-wx-topbar"><button class="tp-wx-back" data-action="wallet-back">${icon('back')}我</button>
                <div class="tp-wx-title"><strong>服务</strong></div></header>
            <div class="tp-scroll wx-wallet">
                <div class="wx-cash"><span>微信余额</span><strong>¥ ${yuan(current.balanceCents)}</strong></div>
                <section><h3>贷呗 <small>免息</small></h3>
                    <div class="wx-debt">待还款 <b>¥ ${yuan(current.debtCents)}</b></div>
                    ${current.debtCents ? `<p>欠款期间，每次更新微信都会自动发布一条催款朋友圈。</p>
                    <form data-form="wx-repay"><input name="amount" inputmode="decimal" placeholder="还款金额" aria-label="还款金额" maxlength="16">
                        <button type="submit">还款</button><button type="submit" value="all">全部还款</button></form>` : ''}
                </section>
                <section><h3>收支记录</h3>
                    ${current.ledger.map(row => `<div class="wx-ledger"><div>${escapeHtml(row.kind)} ${escapeHtml(row.peer)}<small>${escapeHtml(new Date(row.createdAt).toLocaleString('zh-CN'))}</small></div>
                        <b>¥ ${yuan(row.cents)}</b></div>`).join('') || '<p>暂无收支记录</p>'}
                </section>
            </div></section>`;
    }

    function paymentDialog() {
        const payment = state.payment;
        if (!payment) return '';
        return `<div class="wx-overlay"><div class="wx-dialog" role="alertdialog" aria-modal="true">
            <strong>微信余额不足</strong><p>向 ${escapeHtml(payment.peer)} 支付 ¥${yuan(payment.amount)}</p>
            <p>当前余额 ¥${yuan(payment.balance)}</p>
            <p>是否使用贷呗支付差额 <b>¥${yuan(payment.amount - payment.balance)}</b>？</p>
            <div><button data-action="wx-cancel-pay">取消支付</button><button data-action="wx-borrow">使用贷呗</button></div>
        </div></div>`;
    }

    function zhihuAuthor() {
        return getContext()?.name1?.trim() || '我';
    }

    function appConnection(app = state.app) {
        const settings = store.getAppSettings(app);
        // A fresh offline preview can use its local responder without changing the phone's saved connection.
        if (getContext()?.tidePreviewIdentities && settings.chatConnectionMode === 'profile' && !settings.chatProfileId) {
            return { ...settings, chatProfileId: 'preview-chat' };
        }
        return settings;
    }

    function zhihuByline(answer) {
        return `<strong class="tp-zhihu-author"><span aria-hidden="true">${escapeHtml([...answer.author][0])}</span>${escapeHtml(answer.author)}</strong>`;
    }

    function renderZhihuPreview(answer, index) {
        return `<button type="button" class="tp-zhihu-preview" data-action="zhihu-open" data-id="${index}">
            ${zhihuByline(answer)}
            <span class="tp-zhihu-excerpt">${escapeHtml(zhihuExcerpt(answer))}</span>
            <span class="tp-zhihu-stats">
                <span>${icon('upvote')}${answer.likes + Number(answer.upvoted)} 赞同</span>
                ${answer.content ? `<span>${icon('comment')}${answer.comments.length} 评论</span>` : ''}
                <span class="tp-zhihu-read">${answer.content ? '查看全文' : '加载全文'}${icon('arrow')}</span>
            </span>
        </button>`;
    }

    function renderZhihuAnswer(answer, index) {
        if (!answer.content) {
            const problem = phoneGenerationProblem(false, appConnection('zhihu'));
            const status = zhihuDetailController
                ? '<small role="status">正在生成完整回答和评论…</small>'
                : `<p role="alert">${escapeHtml(problem || state.zhihuDetailError)}</p>
                    <button type="button" class="tp-zhihu-primary" data-action="${problem ? 'zhihu-connect' : 'zhihu-load'}">${problem ? '设置连接' : '加载完整回答'}</button>`;
            return `<article>${zhihuByline(answer)}<p>${escapeHtml(answer.preview)}</p>${status}</article>`;
        }
        const paragraphs = answer.content.split(/\n+/).map(line => `<p>${escapeHtml(line)}</p>`).join('');
        const comments = answer.comments.map(comment => `
            <li><strong>${escapeHtml(comment.author)}</strong>${escapeHtml(comment.content)}</li>`).join('');
        const voteCount = answer.likes + Number(answer.upvoted);
        return `<article>
            ${zhihuByline(answer)}
            ${paragraphs}
            <div class="tp-zhihu-stats">
                <button class="tp-zhihu-vote" type="button" data-action="zhihu-vote" data-id="${index}" aria-pressed="${answer.upvoted}">
                    ${icon('upvote')}${answer.upvoted ? '已赞同' : '赞同'} ${voteCount}
                </button>
                <button type="button" data-action="zhihu-comments" aria-expanded="${state.zhihuCommentsOpen}" aria-controls="tp-zhihu-thread">
                    ${icon('comment')}${state.zhihuCommentsOpen ? '收起评论' : `展开 ${answer.comments.length} 条评论`}
                </button>
            </div>
            <section class="tp-zhihu-comments" id="tp-zhihu-thread" ${state.zhihuCommentsOpen ? '' : 'hidden'} aria-label="${escapeHtml(answer.author)} 的回答下的评论">
                <form data-form="zhihu-comment" data-id="${index}">
                    <input name="body" aria-label="评论第 ${index + 1} 条回答" placeholder="写下你的评论…" maxlength="${MAX_ZHIHU_COMMENT_CHARS}" required value="${escapeHtml(state.zhihuCommentDrafts[index] || '')}">
                    <button class="tp-zhihu-primary" type="submit">发送</button>
                </form>
                ${comments ? `<ul>${comments}</ul>` : ''}
            </section>
        </article>`;
    }

    function zhihuClearControl(all) {
        const label = all ? '清空问题缓存' : '删除本题';
        const scope = all ? '当前聊天的全部知乎问题' : '此问题';
        return `<details class="tp-zhihu-clear">
            <summary>${icon('trash')}${label}</summary>
            <p>将删除${scope}及对应的回答、赞同和评论。</p>
            <div class="tp-zhihu-actions">
                <button type="button" data-action="zhihu-cancel-clear">取消</button>
                <button type="button" data-action="zhihu-clear" data-id="${all ? 'all' : 'one'}">确认删除</button>
            </div>
        </details>`;
    }

    function zhihuHeaderAction(count) {
        if (zhihuController) {
            return `<button type="button" class="tp-zhihu-primary" data-action="zhihu-stop">停止生成 · <span data-zhihu-count>${count}</span> 条</button>`;
        }
        return '<button type="button" class="tp-zhihu-primary" data-action="zhihu-edit">提问</button>';
    }

    function zhihuQuestionInfo(question) {
        const count = question.answers.length;
        const target = zhihuTarget(appConnection('zhihu'));
        const remaining = target ? target - count : null;
        let action = '';
        if (!zhihuController && (remaining === null || remaining > 0)) {
            action = phoneGenerationProblem(false, appConnection())
                ? '<button type="button" data-action="zhihu-connect">设置连接</button>'
                : `<button type="button" data-action="zhihu-retry">${count ? '继续获取' : '获取'}${remaining ? ' ' + remaining + ' 条' : ''}回答</button>`;
        }
        return `<div class="tp-zhihu-info"><small role="status">${escapeHtml(question.author)} 提问 · ${count} 个回答</small>
            ${zhihuController ? '' : zhihuClearControl(false)}</div>
            ${state.zhihuError ? `<p role="alert">${escapeHtml(state.zhihuError)}</p>` : ''}
            ${action ? `<div class="tp-zhihu-actions">${action}</div>` : ''}`;
    }

    function renderZhihu() {
        const questions = getData().zhihuQuestions;
        const current = questions.find(item => item.id === state.zhihuId) || questions[0];
        state.zhihuId = current?.id || '';
        const editing = state.zhihuEditing || !current;
        const settings = appConnection();
        const offline = getContext()?.tidePreviewIdentities && (settings.chatConnectionMode === 'direct'
            ? settings.chatViaBackend : settings.chatProfileId === 'preview-chat');
        const subtitle = [getContext()?.name2, offline && '离线示例'].filter(Boolean).join(' · ');
        const selected = current?.answers[state.zhihuIndex];
        if (selected) {
            const stop = zhihuDetailController ? '<button class="tp-zhihu-primary" data-action="zhihu-stop-detail">停止生成</button>' : '';
            return `<section class="tp-app tp-zhihu">
                ${appHeader('知乎', '回答详情', stop, 'zhihu-list')}
                <div class="tp-scroll tp-app-body">
                    <h3 class="tp-zhihu-question">${escapeHtml(current.title)}</h3>
                    ${renderZhihuAnswer(selected, state.zhihuIndex)}
                </div>
            </section>`;
        }
        const header = appHeader('知乎', subtitle, editing ? '' : zhihuHeaderAction(current.answers.length),
            editing && current ? 'zhihu-back' : 'home');
        let body;
        if (editing) {
            const problem = phoneGenerationProblem(false, settings);
            const target = zhihuTarget(settings);
            body = `<form data-form="zhihu">
                <h3>你想问什么？</h3>
                <label class="tp-field">
                    <span>以 ${escapeHtml(zhihuAuthor())} 的身份提问</span>
                    <textarea name="body" rows="5" required maxlength="120" placeholder="写下你的问题…">${escapeHtml(state.zhihuDraft)}</textarea>
                </label>
                ${problem ? `<small>${escapeHtml(problem)}</small>
                <button type="button" class="tp-zhihu-primary" data-action="zhihu-connect">设置连接</button>` : `
                <small>先生成回答摘要，点开后加载全文和评论。</small>
                <button class="tp-zhihu-primary" type="submit">发布并获取${target ? ' ' + target + ' 条' : ''}回答</button>`}
            </form>
            ${questions.length ? `<label class="tp-field tp-zhihu-history">
                <span>我的提问</span>
                <select data-zhihu-question>
                    <option value="">选择之前的问题</option>
                    ${questions.map(q => `<option value="${escapeHtml(q.id)}">${escapeHtml(q.title)}</option>`).join('')}
                </select>
            </label>${zhihuClearControl(true)}` : ''}`;
        } else {
            body = `<div class="tp-zhihu-question">
                <h3>${escapeHtml(current.title)}</h3>
                <div data-zhihu-info>${zhihuQuestionInfo(current)}</div>
            </div>${current.answers.map(renderZhihuPreview).join('')}`;
        }
        return `<section class="tp-app tp-zhihu">${header}<div class="tp-scroll tp-app-body">${body}</div></section>`;
    }

    function resetZhihu() {
        closeZhihuDetail();
        zhihuController?.abort();
        zhihuController = null;
        state.zhihuId = '';
        state.zhihuEditing = false;
        state.zhihuDraft = '';
        state.zhihuCommentDrafts = [];
        state.zhihuError = '';
    }

    function showZhihu(id, editing = false) {
        resetZhihu();
        state.zhihuId = id;
        state.zhihuEditing = editing;
        state.scrollRequest = 'top';
        render();
        if (editing) contentEl.querySelector('textarea')?.focus();
    }

    function closeZhihuDetail() {
        zhihuDetailController?.abort();
        zhihuDetailController = null;
        state.zhihuDetailError = '';
        state.zhihuIndex = -1;
        state.zhihuCommentsOpen = false;
    }

    async function openZhihuDetail(index) {
        const question = getData().zhihuQuestions.find(item => item.id === state.zhihuId);
        const answer = question?.answers[index];
        if (!answer || zhihuDetailController) return;
        if (state.zhihuIndex < 0) state.zhihuListScroll = contentEl.querySelector('.tp-scroll').scrollTop;
        state.zhihuIndex = index;
        state.zhihuDetailError = '';
        state.scrollRequest = 'top';
        const settings = appConnection('zhihu');
        if (answer.content || phoneGenerationProblem(false, settings)) return render();
        const chatKey = store.getChatKey();
        const controller = new AbortController();
        zhihuDetailController = controller;
        render();
        try {
            const full = await requestZhihuDetail({ context: getContext(), settings, question, index, signal: controller.signal });
            if (controller.signal.aborted || store.getChatKey() !== chatKey) return;
            store.updateData(data => {
                const current = data.zhihuQuestions.find(item => item.id === question.id)?.answers[index];
                if (!current || current.content || current.author !== answer.author || current.preview !== answer.preview) return;
                current.content = full.content;
                current.comments = full.comments;
            });
        } catch (error) {
            if (!controller.signal.aborted && store.getChatKey() === chatKey) state.zhihuDetailError = error.message;
        } finally {
            if (zhihuDetailController === controller) {
                zhihuDetailController = null;
                if (state.open && state.app === 'zhihu' && store.getChatKey() === chatKey) render();
            }
        }
    }

    function updateZhihuProgress(question, appendedAnswer) {
        if (!state.open || state.app !== 'zhihu' || state.zhihuId !== question.id || state.zhihuIndex >= 0) return;
        const count = question.answers.length;
        if (appendedAnswer) {
            contentEl.querySelector('.tp-app-body').insertAdjacentHTML('beforeend', renderZhihuPreview(appendedAnswer, count - 1));
            contentEl.querySelector('[data-zhihu-count]').textContent = count;
        } else {
            contentEl.querySelector('.tp-header-extra').innerHTML = zhihuHeaderAction(count) + settingsButton();
        }
        contentEl.querySelector('[data-zhihu-info]').innerHTML = zhihuQuestionInfo(question);
    }

    async function requestZhihuDiscussion() {
        let question = getData().zhihuQuestions.find(item => item.id === state.zhihuId);
        if (!question || zhihuController) return;
        const settings = appConnection();
        const problem = phoneGenerationProblem(false, settings);
        if (problem) return announce(problem);
        const chatKey = store.getChatKey();
        const controller = new AbortController();
        zhihuController = controller;
        state.zhihuError = '';
        render();
        try {
            await requestZhihuAnswers({
                context: getContext(), settings, question, signal: controller.signal,
                onAnswer(answer) {
                    if (controller.signal.aborted || store.getChatKey() !== chatKey) return;
                    // Append to the latest copy so a vote or comment during generation survives.
                    question = store.updateData(data => {
                        const current = data.zhihuQuestions.find(item => item.id === question.id);
                        if (!current || current.answers.length !== question.answers.length) {
                            throw new Error('问题已更新，请重新打开知乎');
                        }
                        current.answers.push(answer);
                        return current;
                    });
                    updateZhihuProgress(question, answer);
                },
            });
        } catch (error) {
            if (!controller.signal.aborted && store.getChatKey() === chatKey) state.zhihuError = error.message;
        } finally {
            if (zhihuController === controller) {
                zhihuController = null;
                if (store.getChatKey() === chatKey) updateZhihuProgress(question);
            }
        }
    }

    function loreScope() {
        const settings = store.getAppSettings('lore');
        const count = settings.chatReadRecent;
        const mode = count < 0 ? 'all' : count ? 'recent' : 'none';
        return settings.scope || getData().loreScope || {
            mode, recent: count > 0 ? count : 24, start: 0,
            end: Math.max(0, (getContext()?.chat?.length || 0) - 1),
        };
    }

    function loreRequest({ question, retry = -1, scope, settings, worldbooks }) {
        const messages = getData().loreMessages;
        const previous = retry < 0 ? messages : messages.slice(0, retry - 1);
        return prepareLore({
            context: getContext(), settings, question, scope,
            history: previous, worldbooks,
        });
    }

    function renderLorePreview(request, worldbookMode) {
        const { used, skipped, chars, limit, error, messages, story, includedHistory, worldbooks } = request;
        const summary = `主线 ${used} 楼 · 输入 ${chars} / ${limit} 字符`;
        const bookText = worldbooks.join('\n\n') || (worldbookMode === 'none'
            ? '已关闭，可在设定簿设置的「读什么」中开启。' : '当前范围没有读到世界书内容。');
        const history = includedHistory.map(message =>
            `${message.role === 'user' ? '我' : '设定簿'}：${message.content}`).join('\n\n');
        return `<strong>${summary}</strong>
            ${error ? `<p role="alert">${escapeHtml(error)}</p>` : ''}
            ${skipped ? `<p>为控制输入长度，跳过最早 ${skipped} 轮问答。</p>` : ''}
            <details open><summary>主线原文</summary><div>${escapeHtml(story || '未读入主线')}</div></details>
            <details><summary>世界书资料 · ${worldbooks.length} 段</summary>
                <div>${escapeHtml(bookText)}</div></details>
            <details><summary>随附问答 · ${includedHistory.length / 2} 轮</summary>
                <div>${escapeHtml(history || '没有随附问答')}</div></details>
            <details><summary>完整请求预览</summary><div>${escapeHtml(messages.map(m => `[${m.role}]\n${m.content}`).join('\n\n'))}</div></details>`;
    }

    function renderLoreSettings() {
        const settings = appConnection('lore');
        const scope = loreScope();
        const total = getContext()?.chat?.length || 0;
        const modes = [['recent', '最近楼层'], ['range', '指定范围'], ['all', '全部历史'], ['none', '不读主线']];
        const number = (name, label, min, max) => `<label class="tp-field"><span>${label}</span>
            <input type="number" name="${name}" min="${min}" max="${max}" required value="${scope[name]}"></label>`;
        return `<section class="tp-app tp-lore">
            ${appHeader('读取与写作', '发送时重新读取所选资料', '', 'lore-back')}
            <form class="tp-lore-options" data-form="lore-options">
                <div class="tp-scroll tp-app-body">
                    <section class="tp-settings-card">
                        <label class="tp-field"><span>主线范围 · <span data-floor-count>${total ? `#0 至 #${total - 1}` : '暂无主线'}</span></span>
                            <select name="mode">${modes.map(([key, label]) => `<option value="${key}" ${scope.mode === key ? 'selected' : ''}>${label}</option>`).join('')}</select>
                        </label>
                        <fieldset data-mode="recent" ${scope.mode === 'recent' ? '' : 'hidden disabled'}>
                            ${number('recent', '最近可读楼数', 1, 1000000)}
                        </fieldset>
                        <fieldset data-mode="range" ${scope.mode === 'range' ? '' : 'hidden disabled'}>
                            ${number('start', '起始楼（含）', 0, Math.max(0, total - 1))}
                            ${number('end', '结束楼（含）', 0, Math.max(0, total - 1))}
                        </fieldset>
                        <p class="tp-settings-copy">按酒馆原楼号选取，跳过手机副本。隐藏楼层${settings.chatIncludeHidden ? '已纳入' : '已排除'}，可在设定簿设置中调整。</p>
                    </section>
                    <section class="tp-settings-card">
                        <label class="tp-field"><span>设定簿专属写作要求</span>
                            <textarea name="prompt" maxlength="4000" rows="3" placeholder="例如：只写长期设定，正文控制在 150 字内。">${escapeHtml(settings.lorePrompt)}</textarea>
                        </label>
                        <label class="tp-field"><span>输入字符上限</span>
                            <input type="number" name="budget" min="2000" max="500000" required value="${settings.loreBudget}">
                        </label>
                        <p class="tp-settings-copy">主线、世界书和本次问题优先。预设会挤掉原本能带上的问答时，发送前会提示调整。</p>
                    </section>
                    <section class="tp-settings-card tp-lore-preview" data-lore-preview></section>
                </div>
                <button type="submit" class="tp-primary-button">保存并返回</button>
            </form>
        </section>`;
    }

    function readLoreOptions(form) {
        const field = name => form.elements.namedItem(name);
        const scope = { mode: field('mode').value };
        for (const name of ['start', 'end', 'recent']) scope[name] = field(name).valueAsNumber;
        const settings = { loreBudget: field('budget').valueAsNumber, lorePrompt: field('prompt').value.trim() };
        return { scope, settings };
    }

    function renderLoreSessions() {
        const { loreMessages, loreArchives } = getData();
        const title = thread => escapeHtml(plainExcerpt(thread[0]?.content || '空白对话', 46));
        return `<section class="tp-app tp-lore">
            ${appHeader('设定簿对话', getContext()?.name2, '', 'lore-back')}
            <div class="tp-scroll tp-app-body tp-lore-list">
                <button type="button" class="tp-primary-button" data-action="lore-new">${icon('plus')} 新建对话</button>
                <span>当前对话</span>
                <button type="button" data-action="lore-back">${title(loreMessages)}${icon('arrow')}</button>
                ${loreMessages.length ? `<button type="button" class="tp-danger-button" data-action="lore-clear">${state.loreConfirm === 'clear' ? '再次点击，确认清空当前对话' : '清空当前对话'}</button>` : ''}
                ${loreArchives.length ? '<span>历史对话</span>' : ''}
                ${loreArchives.map((thread, index) => `<button type="button" data-action="lore-resume" data-id="${index}">${title(thread)}${icon('arrow')}</button>`).join('')}
            </div>
        </section>`;
    }

    function renderLore() {
        if (state.lorePage === 'options') return renderLoreSettings();
        if (state.lorePage === 'sessions') return renderLoreSessions();
        const settings = appConnection('lore');
        const scope = loreScope();
        const labels = { recent: `最近 ${scope.recent} 楼`, range: `#${scope.start} 至 #${scope.end}`, all: '全部历史', none: '不读主线' };
        const demo = getContext()?.tidePreviewIdentities && (settings.chatConnectionMode === 'direct'
            ? settings.chatViaBackend : settings.chatProfileId === 'preview-chat');
        const subtitle = [getContext()?.name2, demo && '离线示例'].filter(Boolean).join(' · ');
        const history = getData().loreMessages;
        const busy = !!loreController;
        const disabled = busy ? 'disabled' : '';
        const problem = phoneGenerationProblem(false, settings);
        const thread = history.map((message, index) => {
            const remove = `<button type="button" data-action="lore-delete" data-id="${index}" aria-label="删除第 ${index + 1} 条消息" ${disabled}>${state.loreConfirm === String(index) ? '确认删除' : icon('trash')}</button>`;
            const body = escapeHtml(message.content);
            if (message.role === 'user') return `<div class="tp-lore-pair">${remove}<p class="tp-lore-question">${body}</p></div>`;
            const formatted = body.replace(/^\*\*([^*\r\n]+)\*\*/gm, '<strong>$1</strong>');
            return `<article class="tp-lore-answer">
                <div>${formatted}</div>
                <footer>
                    <button type="button" data-action="lore-copy" data-id="${index}">${icon('copy')} 复制正文</button>
                    ${loreBody(message.content) === message.content ? '' : `<button type="button" data-action="lore-copy-all" data-id="${index}">${icon('copy')} 复制完整条目</button>`}
                    ${message.detached ? '' : `<button type="button" data-action="lore-retry" data-id="${index}" ${disabled}>${icon('refresh')} 重新生成</button>`}
                    ${remove}
                </footer>
            </article>`;
        }).join('');
        const tools = `<button type="button" class="tp-header-button" data-action="lore-sessions" aria-label="管理对话" ${disabled}>${icon('clock')}</button>
            <button type="button" class="tp-header-button" data-action="lore-new" aria-label="新建对话" ${disabled}>${icon('plus')}</button>`;
        return `
            <section class="tp-app tp-lore">
                ${appHeader('设定簿', subtitle, tools)}
                <button type="button" class="tp-lore-scope" data-action="lore-settings" ${disabled}>
                    ${icon('book')} ${labels[scope.mode]}<span>读取预览与写作</span>${icon('arrow')}
                </button>
                <div class="tp-scroll tp-lore-thread" role="log" aria-label="设定簿问答">
                    ${thread}
                    ${!history.length && !busy ? `
                        <div class="tp-lore-intro">
                            <span class="tp-empty-icon">${icon('book')}</span>
                            <h3>请问您想要生成什么世界书条目？</h3>
                            <p>根据您的要求和所选资料，<br>生成条目正文及蓝绿灯、关键词和位置建议。</p>
                            <button type="button" data-action="lore-example">写一条世界书设定：每逢大雾，渡船只接持灯的乘客。${icon('edit')}</button>
                        </div>` : ''}
                    ${busy ? `<p class="tp-lore-question">${state.loreRetry < 0 ? escapeHtml(state.loreDraft) : '正在重新生成，成功后替换原回复'}</p>
                        <div class="tp-lore-answer" data-lore-partial>${escapeHtml(state.lorePartial || '正在编写条目…')}</div>` : ''}
                    ${state.loreError ? `<p role="alert">${escapeHtml(state.loreError)}</p>` : ''}
                </div>
                ${problem ? `<button class="tp-lore-connect" type="button" data-action="lore-connect">${escapeHtml(problem)} ${icon('arrow')}</button>` : ''}
                <form data-form="lore" class="tp-lore-form">
                    <textarea name="question" rows="2" maxlength="8000" required aria-label="提问或描述条目要求" placeholder="${busy ? '等待回复…' : '描述新设定，或说说想怎么修改…'}" ${busy ? 'disabled' : ''}>${busy ? '' : escapeHtml(state.loreDraft)}</textarea>
                    ${busy ? '<button class="tp-secondary-button" type="button" data-action="lore-stop">停止</button>'
                        : `<button type="submit" class="tp-primary-button" aria-label="发送" ${problem ? 'disabled' : ''}>${icon('send')}</button>`}
                </form>
            </section>`;
    }

    function renderSms() {
        const inbox = getData().smsInbox;
        const sms = inbox.find(item => item.id === state.smsId);
        if (sms) {
            const valid = sms.prepared && validSms(getData(), sms);
            return `
                <section class="tp-app tp-sms">
                    ${appHeader('微信安全中心', '', '', 'sms-list')}
                    <div class="tp-scroll tp-sms-detail">
                        <time>${escapeHtml(new Date(sms.createdAt).toLocaleString('zh-CN'))}</time>
                        <article>
                            <p>【微信】你正在登录${escapeHtml(sms.name)}的微信账号，验证码为</p>
                            <strong>${escapeHtml(sms.code)}</strong>
                            <small>${valid ? '验证码 5 分钟内有效' : '验证码已失效'}</small>
                            <button data-action="sms-copy">复制验证码</button>
                        </article>
                        <button class="tp-sms-return" data-action="sms-return">${valid ? '填入验证码并返回微信' : '返回微信'} ${icon('arrow')}</button>
                    </div>
                </section>
            `;
        }
        return `
            <section class="tp-app tp-sms">
                ${appHeader('短信')}
                <div class="tp-scroll tp-sms-list">
                    ${inbox.map(item => `
                        <button class="tp-sms-row" data-action="sms-open" data-id="${escapeHtml(item.id)}">
                            <span class="tp-sms-dot ${item.read ? '' : 'is-unread'}"></span>
                            <span class="tp-sms-avatar tone-wechat">${icon('wechat')}</span>
                            <span class="tp-sms-sender"><strong>微信安全中心</strong><span>【微信】${escapeHtml(item.name)}的登录验证码</span></span>
                            <time>${escapeHtml(relativeTime(item.createdAt))}</time>
                        </button>`).join('') || emptyState('sms', '暂无短信', '微信登录验证码会发送到这里。')}
                </div>
            </section>
        `;
    }

    function renderChat() {
        if (state.accountPage === 'accounts') return renderAccounts();
        if (state.accountPage === 'scope') return renderLoginScope();
        if (!account() || state.accountPage === 'login') return renderLogin();
        if (state.accountPage === 'wallet') return renderWallet();
        if (state.accountPage === 'group-create') return renderGroupPicker();
        const { userName, byKey } = collectWechatPeers();
        if (state.wechatPeerKey) {
            const group = openGroup();
            if (group) {
                if (state.accountPage === 'group-info') return groupViews.info(group, userName);
                if (state.accountPage === 'group-invite') return renderGroupPicker(group);
                return renderGroupChat(group, userName);
            }
            const activePeer = byKey.get(state.wechatPeerKey);
            if (activePeer) {
                return renderWechatConversation(activePeer, userName);
            }
            state.wechatPeerKey = '';
        }
        if (state.wechatFriend) {
            const peer = byKey.get(state.wechatFriend.key);
            if (peer) return renderWechatFriend(peer);
            state.wechatFriend = null;
        }
        const activeTab = ['chats', 'contacts', 'moments', 'me'].includes(state.wechatTab)
            ? state.wechatTab
            : 'chats';
        let body = '';
        if (activeTab === 'contacts') body = renderWechatContactsTab();
        else if (activeTab === 'moments') body = renderWechatMomentsTab();
        else if (activeTab === 'me') body = renderWechatMeTab();
        else body = renderWechatSessionList();
        return `
            <section class="tp-app tp-wx-shell">
                ${body}
                ${renderWechatNav(activeTab)}
                ${renderWechatContactModal()}
            </section>
        `;
    }

    function collectContacts() {
        const context = getContext() || {};
        const userName = account().name;
        const player = String(context.name1 || '旅人').trim() || '旅人';
        const currentName = String(context.name2 || '').trim();
        const includeCard = store.getAppSettings('chat').chatIncludeCharacterCard;
        const contacts = new Map();
        if (player !== userName) {
            const identity = getData().wechatAccounts.find(item => item.name === player)?.identity;
            contacts.set(player, { name: player, description: identity || '', source: '本段故事出场' });
        }
        const activeCharacter = context.characterId == null ? null : context.characters?.[context.characterId];
        if (activeCharacter) {
            const name = String(activeCharacter.name || currentName || '').trim();
            if (name && name !== userName) {
                contacts.set(name, {
                    name,
                    description: includeCard ? String(activeCharacter.description || activeCharacter.data?.description || activeCharacter.persona || '').replace(/\s+/g, ' ').trim() : '',
                    avatar: activeCharacter.avatar || '',
                    source: '当前角色',
                });
            }
        } else if (currentName && currentName !== userName) {
            contacts.set(currentName, {
                name: currentName,
                description: '',
                avatar: '',
                source: '当前角色',
            });
        }
        for (const message of Array.isArray(context.chat) ? context.chat : []) {
            if (
                !message
                || message.is_user
                || message.is_system
                || message.extra?.[PHONE_RECORD_MARK] === true
            ) continue;
            const name = String(message.name || '').trim();
            if (!name || name === userName || contacts.has(name)) continue;
            contacts.set(name, {
                name, description: '', avatar: '',
                source: '本段故事出场',
            });
        }
        return {
            userName,
            items: [...contacts.values()],
        };
    }

    function contactAvatarUrl(avatar) {
        const value = String(avatar || '').trim();
        if (!value || value === 'none') return '';
        if (/^data:image\//i.test(value)) return value;
        return `/thumbnail?type=avatar&file=${encodeURIComponent(value)}`;
    }

    function toggleRow(label, hint, name, checked) {
        return `
            <label class="tp-toggle-row">
                <span><strong>${escapeHtml(label)}</strong><small>${escapeHtml(hint)}</small></span>
                <input type="checkbox" data-setting="${name}" ${checked ? 'checked' : ''}>
            </label>
        `;
    }

    async function ensureWorldbookCatalog({ force = false } = {}) {
        if (state.worldbooksLoading || (state.worldbooksLoaded && !force)) return;
        const token = ++state.worldbooksToken;
        state.worldbooksLoading = true;
        state.worldbooksError = '';
        render();
        try {
            const books = await getWorldbookCatalog(getContext() || {});
            if (token !== state.worldbooksToken || disposed) return;
            state.worldbooks = books;
            state.worldbooksLoaded = true;
        } catch (error) {
            if (token !== state.worldbooksToken || disposed) return;
            state.worldbooksError = String(error?.message || error || '读取世界书目录失败');
            state.worldbooksLoaded = false;
        } finally {
            if (token !== state.worldbooksToken) return;
            state.worldbooksLoading = false;
            if (editingLoginScope() || (state.app === 'settings' && state.settingsTab === 'read')) render();
        }
    }

    async function refreshProviderModels() {
        if (state.modelsLoading) return;
        const settings = getSettings();
        state.modelsLoading = true;
        state.modelError = '';
        render();
        try {
            state.models = await fetchProviderModels(getContext() || {}, settings);
            announce(`找到 ${state.models.length} 个模型`);
        } catch (error) {
            state.models = [];
            state.modelError = String(error?.message || error || '获取模型列表失败');
        } finally {
            state.modelsLoading = false;
            if (state.app === 'settings' && state.settingsTab === 'connection') render();
        }
    }

    function editingLoginScope() {
        return state.app === 'chat' && state.accountPage === 'scope';
    }

    function editedSettings() {
        const settings = state.settingsApp ? appSettings.read(state.settingsApp) : getSettings();
        if (state.settingsApp === 'mcseas' && state.pendingPresetName !== null) {
            return { ...settings, chatPresetMode: 'picked', chatPresetName: state.pendingPresetName };
        }
        return settings;
    }

    function saveSetting(name, value) {
        return state.settingsApp ? appSettings.save(state.settingsApp, name, value) : store.updateSettings({ [name]: value });
    }

    function matchesWorldbookEntry(entry, keyword) {
        return entry.title.toLowerCase().includes(keyword)
            || entry.keys.some(key => key.toLowerCase().includes(keyword))
            || entry.content.toLowerCase().includes(keyword);
    }

    async function openWorldbookEditor(target) {
        const name = target.dataset.worldbook;
        const index = state.worldbooks.findIndex(book => book.name === name);
        let book = state.worldbooks[index];
        if (!book || state.worldbooksLoading) return;
        if (book.loadFailed) {
            target.disabled = true;
            const [retry] = await getWorldbookCatalog(getContext(), new Set([name]));
            if (!target.isConnected || disposed) return;
            target.disabled = false;
            if (!retry || retry.loadFailed) return announce('读取失败，请检查酒馆里的世界书后重试');
            book = retry;
            state.worldbooks[index] = retry;
        }
        if (!book.entries.length) return announce('这本书没有可读取的正文条目');
        const source = editingLoginScope() ? state.loginScope : editedSettings();
        const saved = source.worldbookSelection.find(item => item.name === name);
        const selected = new Set(saved?.entries);
        const picked = book.entries.filter(entry => saved ? selected.has(entry.uid) : entry.enabled);
        const keyword = state.worldbookFilter.trim().toLowerCase();
        state.worldbookEditor = {
            book, picked: new Set(picked.map(entry => entry.uid)),
            pickedOnly: state.pickedBooksOnly,
            filter: name.toLowerCase().includes(keyword) ? '' : state.worldbookFilter,
            scroll: contentEl.querySelector('.tp-scroll').scrollTop,
        };
        state.scrollRequest = 'top';
        render();
    }

    function closeWorldbookEditor(confirm) {
        const { book, picked, scroll } = state.worldbookEditor;
        if (confirm) {
            const source = editingLoginScope() ? state.loginScope : editedSettings();
            const selection = source.worldbookSelection.filter(item => item.name !== book.name);
            if (picked.size > MAX_SELECTED_ENTRIES) return announce(`每本书最多选 ${MAX_SELECTED_ENTRIES} 条，请减少勾选`);
            if (picked.size && selection.length >= MAX_SELECTED_BOOKS) return announce(`最多选择 ${MAX_SELECTED_BOOKS} 本世界书`);
            if (picked.size) selection.push({ name: book.name, entries: [...picked] });
            if (editingLoginScope()) state.loginScope.worldbookSelection = selection;
            else saveSetting('worldbookSelection', selection);
        }
        state.worldbookEditor = null;
        state.scrollRequest = scroll;
        render();
        if (confirm) announce(picked.size ? `已确认 ${picked.size} 条` : '已清空本书选择');
    }

    function worldbookRows() {
        const { book, picked, filter, pickedOnly } = state.worldbookEditor;
        const keyword = filter.trim().toLowerCase();
        const rows = book.entries.filter(entry => (!pickedOnly || picked.has(entry.uid))
            && (!keyword || matchesWorldbookEntry(entry, keyword)));
        return rows.map(entry => `
            <label class="tp-check-row ${entry.enabled ? '' : 'is-disabled'}">
                <input type="checkbox" data-world-entry="${escapeHtml(entry.uid)}" ${picked.has(entry.uid) ? 'checked' : ''}>
                <span><strong>${escapeHtml(entry.title)}</strong>
                    <small>${entry.enabled ? '' : '已禁用 · '}${entry.constant ? '常驻 · ' : ''}${escapeHtml(entry.keys.slice(0, 4).join('、') || '无关键词')} · ${entry.content.length} 字</small>
                </span>
            </label>`).join('') || '<p class="tp-settings-copy">没有匹配的条目</p>';
    }

    function renderWorldbookEditor() {
        const { book, picked, filter, pickedOnly } = state.worldbookEditor;
        const confirm = '<button type="button" class="tp-primary-button" data-action="worldbook-confirm">确认选择</button>';
        return `<section class="tp-app tp-book-editor">
            ${appHeader('选择条目', book.name, confirm, 'worldbook-cancel')}
            <div class="tp-book-tools">
                <label class="tp-field"><input type="search" data-ui-input="entryFilter" maxlength="80" value="${escapeHtml(filter)}"
                    aria-label="筛选条目" placeholder="搜索标题、关键词或正文"></label>
                <div class="tp-worldbook-actions">
                    <button type="button" class="tp-mini-button" data-action="worldbook-enabled">只选启用条目</button>
                    <button type="button" class="tp-mini-button" data-action="worldbook-all">全选（含禁用）</button>
                    <button type="button" class="tp-mini-button danger" data-action="worldbook-clear">清空</button>
                </div>
                <div class="tp-book-count"><span aria-live="polite">全书已选 <b data-book-count>${picked.size}</b> / ${book.entries.length} 条</span>
                    <button type="button" class="tp-mini-button" data-action="picked-entries" aria-pressed="${pickedOnly}">${pickedOnly ? '显示全部条目' : '只看已选条目'}</button>
                </div>
            </div>
            <div class="tp-scroll tp-app-body tp-worldbook-entries">${worldbookRows()}</div>
        </section>`;
    }

    function startMcseasPresetPick(name) {
        state.pendingPresetName = name;
        state.presetPicks = null;
        state.presetChanged = true;
        render();
    }

    function savePresetSnapshot() {
        const settings = editedSettings();
        const blocks = presetSourceBlocks(getContext(), settings.chatPresetName);
        const picked = state.presetPicks instanceof Set
            ? state.presetPicks
            : new Set(settings.chatPresetSnapshot.map(item => item.identifier));
        const snapshot = blocks
            .filter(block => picked.has(block.identifier))
            .map(block => ({
                identifier: block.identifier,
                name: block.name,
                role: block.role,
                afterHistory: block.afterHistory,
                content: block.content,
            }));
        if (!snapshot.length) {
            announce('至少勾选一个预设条目');
            return;
        }
        if (state.settingsApp === 'mcseas') {
            const scope = { ...mcseas.current().scope, chatPresetMode: 'picked', chatPresetName: settings.chatPresetName };
            store.updateAppSettings('mcseas', { scope, chatPresetSnapshot: snapshot });
            state.pendingPresetName = null;
        } else {
            saveSetting('chatPresetSnapshot', snapshot);
        }
        state.presetChanged = false;
        state.presetPicks = new Set(snapshot.map(item => item.identifier));
        announce(`已保存 ${snapshot.length} 个预设条目`);
        render();
    }

    function currentPresetPicks(settings, blocks) {
        if (state.presetPicks instanceof Set) return state.presetPicks;
        const saved = new Set(settings.chatPresetSnapshot.map(item => item.identifier));
        if (state.presetChanged) saved.clear();
        const initial = saved.size
            ? saved
            : new Set(blocks.filter(block => block.enabled).map(block => block.identifier));
        state.presetPicks = initial;
        return initial;
    }

    function renderConnectionSettings(settings) {
        const profiles = getConnectionProfiles(getContext() || {});
        const profileOptions = [
            '<option value="">请选择酒馆连接配置</option>',
            ...profiles.map(profile => `
                <option value="${escapeHtml(profile.id)}" ${settings.chatProfileId === profile.id ? 'selected' : ''}>${escapeHtml(profile.name)}</option>
            `),
        ].join('');
        const profileFields = `
            <label class="tp-field">
                <span>酒馆连接配置</span>
                <select data-setting="chatProfileId">${profileOptions}</select>
            </label>
            <p class="tp-settings-copy">${profiles.length
                ? '使用你在酒馆里保存的连接配置；扩展只保存配置编号与名称，不读取密钥。'
                : '当前没有可用连接。请先在酒馆的“连接配置文件”里创建并保存一个配置，再回来选择。'}</p>
        `;
        const modelChoices = state.models.length
            ? `
                <label class="tp-field">
                    <span>已获取的模型（${state.models.length} 个）</span>
                    <select data-model-choice>
                        <option value="">选择后会填入上面的模型名</option>
                        ${state.models.map(model => `
                            <option value="${escapeHtml(model)}" ${settings.chatModel === model ? 'selected' : ''}>${escapeHtml(model)}</option>
                        `).join('')}
                    </select>
                </label>
            `
            : '';
        const directFields = `
            <label class="tp-field">
                <span>API 地址</span>
                <input data-setting="chatApiUrl" type="url" value="${escapeHtml(settings.chatApiUrl)}" placeholder="https://your-proxy.com/v1" autocomplete="off">
            </label>
            <label class="tp-field">
                <span>API 密钥</span>
                <input data-setting="chatApiKey" type="password" value="${escapeHtml(settings.chatApiKey)}" placeholder="sk-..." autocomplete="new-password" spellcheck="false">
            </label>
            <label class="tp-field">
                <span>模型</span>
                <div class="tp-inline-field">
                    <input data-setting="chatModel" type="text" value="${escapeHtml(settings.chatModel)}" placeholder="例如 deepseek-chat" autocomplete="off" spellcheck="false">
                    <button type="button" class="tp-mini-button" data-action="fetch-models" ${state.modelsLoading ? 'disabled' : ''}>
                        ${state.modelsLoading ? '获取中…' : '获取模型'}
                    </button>
                </div>
            </label>
            ${state.modelError ? `<p class="tp-settings-error" role="alert">${escapeHtml(state.modelError)}</p>` : ''}
            ${modelChoices}
            <div class="tp-settings-note">直连密钥会按你的选择明文保存在酒馆设置文件里；不使用时可以清空。</div>
            ${toggleRow('经酒馆服务器转发', '浏览器直连遇到跨域或 failed to fetch 时打开', 'chatViaBackend', settings.chatViaBackend === true)}
            ${toggleRow('地址原样使用', '不自动补 /v1；路径特殊的中转站使用', 'chatRawUrl', settings.chatRawUrl === true)}
        `;
        const archives = (settings.chatArchives || []).map(archive => `
            <div class="tp-archive-row">
                <div>
                    <strong>${escapeHtml(archive.name)}</strong>
                    <small>${escapeHtml(archive.model || '未填模型')} · ${escapeHtml(archive.apiUrl || '未填地址')}</small>
                </div>
                <div class="tp-row-actions">
                    <button type="button" class="tp-mini-button" data-action="load-archive" data-name="${escapeHtml(archive.name)}">加载</button>
                    <button type="button" class="tp-mini-button danger" data-action="delete-archive" data-name="${escapeHtml(archive.name)}">${state.confirmArchiveDelete === archive.name ? '确认删除' : '删除'}</button>
                </div>
            </div>
        `).join('');
        return `
            <section class="tp-settings-card">
                <div class="tp-section-title"><div><span>连接方式</span><small>${settings.chatConnectionMode === 'direct' ? '直连' : '酒馆连接配置'}</small></div></div>
                <label class="tp-field">
                    <span>手机模型连接</span>
                    <select data-setting="chatConnectionMode">
                        <option value="profile" ${settings.chatConnectionMode === 'profile' ? 'selected' : ''}>用酒馆的连接配置文件</option>
                        <option value="direct" ${settings.chatConnectionMode === 'direct' ? 'selected' : ''}>直连（自己填地址、密钥和模型）</option>
                    </select>
                </label>
                ${settings.chatConnectionMode === 'direct' ? directFields : profileFields}
            </section>
            <section class="tp-settings-card">
                <div class="tp-section-title"><div><span>连接存档</span><small>保存地址、密钥、模型和路由选项</small></div></div>
                <div class="tp-inline-field">
                    <input data-ui-input="archiveName" type="text" maxlength="80" value="${escapeHtml(state.archiveName)}" placeholder="给这套直连设置起个名字" autocomplete="off">
                    <button type="button" class="tp-mini-button" data-action="save-archive">保存</button>
                </div>
                ${archives || '<p class="tp-settings-copy">还没有连接存档。保存后可以随时切换回来。</p>'}
            </section>
            <section class="tp-settings-card">
                <details class="tp-advanced" ${settings.chatPostProcessing !== 'none' || settings.chatIncludeBody || settings.chatExcludeBody || settings.chatIncludeHeaders ? 'open' : ''}>
                    <summary>连不上或报错时再看</summary>
                    <label class="tp-field">
                        <span>提示词后处理</span>
                        <select data-setting="chatPostProcessing">
                            <option value="none" ${settings.chatPostProcessing === 'none' ? 'selected' : ''}>不处理</option>
                            <option value="merge" ${settings.chatPostProcessing === 'merge' ? 'selected' : ''}>合并同一角色的连续发言</option>
                            <option value="semi" ${settings.chatPostProcessing === 'semi' ? 'selected' : ''}>半严格（强制对话角色交替）</option>
                            <option value="strict" ${settings.chatPostProcessing === 'strict' ? 'selected' : ''}>严格（强制交替，你先说）</option>
                        </select>
                    </label>
                    <p class="tp-settings-copy">有些中转站只读第一段设定、丢掉后面的故事；这种情况可先试试“严格”。它只改变手机这一次请求，不会改主线或手机记录。</p>
                    <label class="tp-field">
                        <span>包括主体参数（YAML 或 JSON）</span>
                        <textarea data-setting="chatIncludeBody" rows="3" spellcheck="false" placeholder="enable_thinking: false">${escapeHtml(settings.chatIncludeBody)}</textarea>
                    </label>
                    <label class="tp-field">
                        <span>排除主体参数（YAML 或 JSON）</span>
                        <textarea data-setting="chatExcludeBody" rows="3" spellcheck="false" placeholder="presence_penalty: false">${escapeHtml(settings.chatExcludeBody)}</textarea>
                    </label>
                    <label class="tp-field">
                        <span>包含请求标头（YAML 或 JSON）</span>
                        <textarea data-setting="chatIncludeHeaders" rows="3" spellcheck="false" placeholder="X-Example: value">${escapeHtml(settings.chatIncludeHeaders)}</textarea>
                    </label>
                    <p class="tp-settings-copy">留空就保持原样。直连与“经酒馆服务器转发”都会带上；酒馆连接配置是否采用附加参数，要看该配置的类型。</p>
                </details>
            </section>
        `;
    }

    function renderReplySettings(settings) {
        return `
            <section class="tp-settings-card">
                <div class="tp-section-title"><div><span>回复设置</span><small>仅用于本应用</small></div></div>
                <div class="tp-form-grid">
                    <label class="tp-field">
                        <span>回复长度上限（token）</span>
                        <input data-setting="chatMaxTokens" type="number" min="32" max="32768" step="1" value="${settings.chatMaxTokens}">
                    </label>
                    <label class="tp-field">
                        <span>温度</span>
                        <input data-setting="chatTemperature" type="number" min="0" max="2" step="0.05" value="${settings.chatTemperature}" ${settings.chatSendTemperature ? '' : 'disabled'}>
                    </label>
                </div>
                ${toggleRow('发送温度', '个别模型不接受温度参数时关闭', 'chatSendTemperature', settings.chatSendTemperature !== false)}
                ${toggleRow('流式输出', '分段接收模型回复，需服务商支持', 'chatStream', settings.chatStream === true)}
                <p class="tp-settings-copy" data-reply-info>${settings.appReplyLimitSet ? '已使用手动上限，过短可能截断内容。' : '可单独调整本应用每次回复的上限。'}</p>
                <button type="button" class="tp-secondary-button" data-action="reply-auto">恢复默认上限（${DEFAULT_SETTINGS.chatMaxTokens}）</button>
            </section>
        `;
    }

    function worldbookList(selectedBooks) {
        const keyword = state.worldbookFilter.trim().toLowerCase();
        const books = state.worldbooks.map(book => {
            const picked = selectedBooks.get(book.name);
            if (state.pickedBooksOnly && !picked?.size) return '';
            if (keyword && !book.name.toLowerCase().includes(keyword)
                && !book.entries.some(entry => matchesWorldbookEntry(entry, keyword))) return '';
            const count = book.entries.length;
            let summary = picked ? `已选 ${picked.size} / ${count} 条` : `${count} 个条目`;
            if (picked?.size) {
                const titles = book.entries.filter(entry => picked.has(entry.uid)).slice(0, 3).map(entry => entry.title);
                if (titles.length) summary += ' · ' + escapeHtml(titles.join('、')) + (picked.size > titles.length ? '…' : '');
            }
            if (!count) summary = book.loadFailed ? '读取失败，点此重试' : '没有可读取的正文条目';
            return `<button type="button" class="tp-worldbook-book" data-action="worldbook-open"
                    data-worldbook="${escapeHtml(book.name)}" ${state.worldbooksLoading ? 'disabled' : ''}>
                <span><strong>${escapeHtml(book.name)}</strong>
                    <small>${book.source === 'character' ? '角色内嵌书 · ' : ''}${summary}</small>
                </span>
                ${count ? `<span>${picked ? '修改' : '选条目'} ${icon('arrow')}</span>` : ''}
            </button>`;
        }).join('');
        return books || `<p class="tp-settings-copy">${keyword ? '没有匹配筛选词的世界书或条目。' : state.pickedBooksOnly ? '没有已选的世界书。' : '当前没有可读取的世界书。'}</p>`;
    }

    function renderReadSettings(settings, login = false) {
        const app = state.settingsApp;
        const hidden = toggleRow('读取隐藏楼层', '包括酒馆中用 /hide 隐藏的原文', 'chatIncludeHidden', settings.chatIncludeHidden);
        const story = settings.story ? rangeFields('story', settings.story, getContext()?.chat?.length || 0) : '';
        if (
            settings.chatWorldbookMode === 'manual'
            && !state.worldbooksLoaded
            && !state.worldbooksLoading
            && !state.worldbooksError
        ) {
            queueMicrotask(() => { void ensureWorldbookCatalog(); });
        }
        const modeCopy = {
            none: '本应用不读取世界书。',
            active: '跟随主聊天当前启用的世界书，按酒馆自己的常驻、关键词和预算规则读取。想排除某一本，请改用“自己挑”。',
            character: '只读当前角色绑定的那本角色书，不读全局世界书或用户人设书。',
            all: '读取目录中每本书的所有条目，不管关键词、启用状态或预算。世界书很大时会明显增加输入长度。',
            manual: '点书名挑选条目，点「确认选择」后生效。首次打开会预选已启用的条目。',
        };
        const selectedBooks = new Map(
            settings.worldbookSelection.map(item => [item.name, new Set(item.entries || [])]),
        );
        let selectedEntryCount = 0;
        let selectedCharCount = 0;
        for (const book of state.worldbooks) {
            const picked = selectedBooks.get(book.name);
            if (!picked || book.loadFailed) continue;
            for (const entry of book.entries) {
                if (picked.has(entry.uid)) {
                    selectedEntryCount += 1;
                    selectedCharCount += entry.content.length;
                }
            }
        }
        const missing = state.worldbooks.some(book => book.loadFailed) ? 0
            : settings.worldbookSelection.reduce((sum, book) => sum + book.entries.length, 0) - selectedEntryCount;
        const worldbookPicker = settings.chatWorldbookMode === 'manual'
            ? `
                ${!login && ['mcseas', 'shop', 'ylg'].includes(app) ? '' : toggleRow('混合模式', '手动勾选之外，再加当前已触发绿灯的条目', 'chatWorldbookMixed', settings.chatWorldbookMixed === true)}
                ${state.worldbooksError ? `<p class="tp-settings-error" role="alert">${escapeHtml(state.worldbooksError)}</p>` : ''}
                <div class="tp-worldbook-toolbar">
                    <span>${state.worldbooksLoaded
                        ? `已选 ${selectedEntryCount} 条 · 约 ${selectedCharCount} 字（≈${Math.ceil(selectedCharCount * 0.7)} token）`
                        : state.worldbooksLoading ? '正在读取世界书目录…' : '还没读取目录'}</span>
                    <button type="button" class="tp-mini-button" data-action="refresh-worldbooks" ${state.worldbooksLoading ? 'disabled' : ''}>
                        ${state.worldbooksLoading ? '读取中…' : state.worldbooksLoaded ? '重新整理' : '读取世界书目录'}
                    </button>
                </div>
                ${state.worldbooksLoaded
                    ? `
                        ${missing > 0 ? `<button type="button" class="tp-mini-button" data-action="worldbook-prune">移除 ${missing} 条失效的选择</button>` : ''}
                        <label class="tp-field">
                            <span>筛选世界书或条目</span>
                            <input data-ui-input="worldbookFilter" type="search" maxlength="80" value="${escapeHtml(state.worldbookFilter)}" placeholder="按书名、标题、关键词搜索……" autocomplete="off">
                        </label>
                        <button type="button" class="tp-mini-button" data-action="picked-books" aria-pressed="${state.pickedBooksOnly}">${state.pickedBooksOnly ? '显示全部书' : '只看已选书'}</button>
                        <div class="tp-worldbook-list">${worldbookList(selectedBooks)}</div>
                    `
                    : ''}
            `
            : '';
        const worldbookCard = `
            <section class="tp-settings-card">
                <div class="tp-section-title"><div><span>世界书</span><small>可以整本不读，也可以只挑几条</small></div></div>
                <label class="tp-field"><span>读哪些条目</span>
                    <select data-setting="chatWorldbookMode">
                        ${Object.entries({ none: '不读（默认）', active: '按酒馆规则（常驻 + 关键词）', character: '只读角色的书', all: '全部条目', manual: '自己挑书和条目' })
                            .map(([mode, label]) => `<option value="${mode}" ${settings.chatWorldbookMode === mode ? 'selected' : ''}>${label}</option>`).join('')}
                    </select>
                </label>
                <p class="tp-settings-copy">${escapeHtml(modeCopy[settings.chatWorldbookMode] || modeCopy.none)}</p>
                ${worldbookPicker}
                ${login ? '' : '<p class="tp-settings-note">世界书正文会作为背景资料交给手机模型，但不会套用主聊天的世界书正则或执行 EJS 模板，避免模板顺手改写变量或把手机格式改掉。</p>'}
            </section>`;
        if (login) return worldbookCard;
        if (app === 'lore') return `<section class="tp-settings-card">${story}${hidden}
            <label class="tp-field"><span>输入字符上限</span>
                <input data-setting="loreBudget" type="number" min="2000" max="500000" value="${settings.loreBudget}"></label>
            </section>${worldbookCard}`;
        return `
            <section class="tp-settings-card">
                ${app === 'mcseas' ? rangeFields('history', settings.history, mcseas.current().messages.length / 2) : ''}
                ${story || `<label class="tp-field">
                    <span>读取主聊天最近几楼</span>
                    <input data-setting="chatReadRecent" type="number" min="-1" max="200" step="1" value="${settings.chatReadRecent}">
                </label>
                <p class="tp-settings-copy">填 <strong>-1</strong> 读取全部，填 <strong>0</strong> 不读。</p>`}
                ${toggleRow('一起带上角色卡', '读取当前角色卡的描述、性格和场景', 'chatIncludeCharacterCard', settings.chatIncludeCharacterCard === true)}
                ${hidden}
            </section>
            ${worldbookCard}
            <section class="tp-settings-card">
                <div class="tp-section-title"><div><span>额外状态与总结</span><small>只读；没装对应扩展时自动跳过</small></div></div>
                ${toggleRow('当前变量数值（MVU）', app === 'chat' ? '只提取姓名与身份关系' : '读取最新 stat_data，不发送变量更新规则', 'chatIncludeVariables', settings.chatIncludeVariables === true)}
                ${toggleRow('世界引擎后台状态', '已装 World Engine 或世界状态提供者时读取', 'chatIncludeWorldEngine', settings.chatIncludeWorldEngine === true)}
                ${toggleRow('柏宝书历史剧情摘要', '仅当柏宝书已安装且公开接口可用', 'chatIncludeBaiBai', settings.chatIncludeBaiBai === true)}
                ${toggleRow('小白X剧情总结', '只读已缓存的总结；拿不到时自动跳过', 'chatIncludeLittleWhiteBox', settings.chatIncludeLittleWhiteBox === true)}
            </section>
        `;
    }

    function renderPresetSettings(settings) {
        const context = getContext() || {};
        const names = getChatPresetNames(context);
        const selectedName = names.includes(settings.chatPresetName) ? settings.chatPresetName : '';
        const options = [
            '<option value="">请选择酒馆对话补全预设</option>',
            ...names.map(name => `
                <option value="${escapeHtml(name)}" ${selectedName === name ? 'selected' : ''}>${escapeHtml(name)}</option>
            `),
        ].join('');
        const liveName = getCurrentPresetName(context);
        const blocks = ['preset', 'picked'].includes(settings.chatPresetMode) && selectedName
            ? getPresetBlocks(context, selectedName, {
                userName: context.name1 || '玩家',
                characterName: context.name2 || '角色',
            })
            : [];
        const picks = settings.chatPresetMode === 'picked' ? currentPresetPicks(settings, blocks) : new Set();
        const blockPicker = settings.chatPresetMode === 'picked'
            ? `
                <div class="tp-worldbook-list">${presetRows(blocks, picks, escapeHtml)}</div>
                <button type="button" class="tp-secondary-button" data-action="freeze-preset">${icon('check')} 把当前勾选冻结成快照</button>
                <p class="tp-settings-copy">已保存 ${settings.chatPresetSnapshot.length} 个条目。原预设变更后，重新勾选并保存即可更新快照。</p>
            `
            : '';
        const enabled = blocks.length
            ? `<p class="tp-settings-copy">当前这份预设共有 ${blocks.length} 个文字条目，其中 ${blocks.filter(block => block.enabled).length} 个在原预设里启用。</p>`
            : '';
        const modeFields = ['preset', 'picked', 'live'].includes(settings.chatPresetMode)
            ? `
                ${settings.chatPresetMode === 'live' ? '' : `
                    <label class="tp-field">
                        <span>酒馆对话补全预设</span>
                        <select data-setting="chatPresetName" ${names.length ? '' : 'disabled'}>${options}</select>
                    </label>
                `}
                ${settings.chatPresetMode === 'live'
                    ? `<p class="tp-settings-copy">每次发送时读取酒馆当前预设${liveName ? `“${escapeHtml(liveName)}”` : ''}中启用的条目。</p>`
                    : enabled}
                ${state.settingsApp === 'mcseas' && settings.chatPresetMode === 'preset' && selectedName
                    ? '<button type="button" class="tp-secondary-button" data-action="pick-preset-items">改为逐条勾选</button>' : ''}
                ${blockPicker}
            `
            : '';
        return `
            <section class="tp-settings-card">
                <div class="tp-section-title"><div><span>使用哪份预设</span><small>默认不用</small></div></div>
                <label class="tp-field">
                    <span>预设方式</span>
                    <select data-setting="chatPresetMode">
                        <option value="none" ${settings.chatPresetMode === 'none' ? 'selected' : ''}>关闭预设</option>
                        <option value="preset" ${settings.chatPresetMode === 'preset' ? 'selected' : ''}>指定酒馆预设</option>
                        <option value="picked" ${settings.chatPresetMode === 'picked' ? 'selected' : ''}>自己挑条目并冻结成快照</option>
                        <option value="live" ${settings.chatPresetMode === 'live' ? 'selected' : ''}>跟随酒馆当前预设</option>
                    </select>
                </label>
                ${modeFields}
            </section>
            ${modeFields && state.settingsApp === 'chat' ? `<section class="tp-settings-card">
                ${toggleRow('微信私聊', '全局更新中的好友对话', 'chatPresetWechat', settings.chatPresetWechat)}
                ${toggleRow('微信生活', '登录及全局更新', 'chatPresetLife', settings.chatPresetLife)}
                <p class="tp-settings-copy">${settings.chatPostProcessing === 'none'
                    ? '预设按原角色排在历史前后，本次提问始终放在最后。'
                    : '已开启消息后处理。预设按角色标注，集中放在系统消息中，避免混入实际问答。'}</p>
            </section>` : ''}
        `;
    }

    function renderPromptSettings(settings) {
        const app = state.settingsApp;
        const tasks = appPrompts[app];
        const key = state.promptKey || Object.keys(tasks)[0];
        const prompt = settings.appPrompts[key] || tasks[key].text;
        const editor = `<section class="tp-settings-card">
            <div class="tp-section-title">
                <div><span>生成规则</span><small>共 ${Object.keys(tasks).length} 个条目</small></div>
                <button class="tp-mini-button" type="button" data-action="prompt-reset-all">${icon('refresh')} 恢复默认</button>
            </div>
            <div class="tp-settings-note" data-reset-confirm hidden>
                恢复本应用全部提示词和补充要求？所有角色卡都会生效。
                <div class="tp-row-actions">
                    <button type="button" class="tp-mini-button" data-action="prompt-cancel">取消</button>
                    <button type="button" class="tp-mini-button danger" data-action="prompt-confirm">确认恢复</button>
                </div>
            </div>
            <label class="tp-field"><span>选择条目</span>
                <select data-prompt-task>${Object.entries(tasks).map(([id, task]) =>
                    `<option value="${id}" ${key === id ? 'selected' : ''}>${escapeHtml(task.label)}${settings.appPrompts[id] ? ' · 已修改' : ''}</option>`).join('')}
                </select>
            </label>
            <label class="tp-field"><span>内容生成提示词</span>
                <textarea data-prompt="${key}" maxlength="32000" rows="10">${escapeHtml(prompt)}</textarea>
            </label>
            <p class="tp-settings-copy">修改后自动保存。自定义内容优先，字数、数量和写法由提示词决定。请保留界面需要的字段和格式。</p>
            <button class="tp-secondary-button" type="button" data-action="prompt-reset" data-id="${key}">${icon('refresh')} 恢复当前条目</button>
        </section>`;
        if (app === 'lore' || app === 'mcseas' || app === 'ylg') {
            const lore = app === 'lore';
            const name = lore ? 'lorePrompt' : 'instructions';
            return editor + `<section class="tp-settings-card"><label class="tp-field"><span>${lore ? '补充写作要求' : '自定义指令'}</span>
                <textarea data-setting="${name}" maxlength="4000" rows="4">${escapeHtml(settings[name])}</textarea></label></section>`;
        }
        if (app !== 'chat') return editor;
        return editor + `
            <section class="tp-settings-card">
                <div class="tp-section-title"><div><span>说话人格</span><small>只改语气，不改手机消息格式</small></div></div>
                <label class="tp-field">
                    <span>自定义人格说明</span>
                    <textarea data-setting="chatPersona" rows="4" placeholder="例如：说话简短、偶尔冷幽默，不说教。">${escapeHtml(settings.chatPersona)}</textarea>
                </label>
                <p class="tp-settings-copy">点微信「更新」时，好友私聊会参考这里的说话方式。</p>
            </section>
            <section class="tp-settings-card">
                <div class="tp-section-title"><div><span>微信私聊补充要求</span><small>不改就使用内置版本</small></div></div>
                <label class="tp-field">
                    <span>自定义内容</span>
                    <textarea data-setting="chatCustomSystemPrompt" rows="7" placeholder="补充好友私聊的语气和写法，留空使用内置规则。">${escapeHtml(settings.chatCustomSystemPrompt)}</textarea>
                </label>
                ${settings.chatCustomSystemPrompt
                    ? `<button type="button" class="tp-secondary-button" data-action="reset-phone-prompt">${icon('refresh')} 清空补充要求</button>`
                    : ''}
            </section>
        `;
    }

    function renderPhoneAppearanceSettings(settings) {
        const themes = THEMES.map(theme => `
            <button class="tp-theme-option" type="button" data-action="set-theme" data-value="${theme.id}" aria-pressed="${settings.theme === theme.id}">
                <span class="tp-theme-swatch swatch-${theme.id}"></span>
                <span><strong>${escapeHtml(theme.label)}</strong><small>${escapeHtml(theme.hint)}</small></span>
                ${settings.theme === theme.id ? `<i>${icon('check')}</i>` : ''}
            </button>
        `).join('');
        const accents = ACCENTS.map(accent => `
            <button class="tp-accent-dot ${settings.accent === accent.id ? 'is-selected' : ''}" type="button" data-action="set-accent" data-value="${accent.id}" style="--swatch:${accent.color}" aria-label="${escapeHtml(accent.label)}" aria-pressed="${settings.accent === accent.id}">
                <span></span>
            </button>
        `).join('');
        return `
            <section class="tp-settings-card">
                <div class="tp-section-title"><div><span>屏幕气质</span><small>随你此刻的阅读习惯</small></div></div>
                <div class="tp-theme-list">${themes}</div>
            </section>
            <section class="tp-settings-card">
                <div class="tp-section-title"><div><span>一抹强调色</span><small>用在按钮、选中与心跳上</small></div></div>
                <div class="tp-accent-row">${accents}</div>
            </section>
            <section class="tp-settings-card">
                <div class="tp-section-title"><div><span>使用方式</span><small>悬浮球和窗口分别记住位置</small></div></div>
                ${toggleRow('清宵动态壁纸', '在手机桌面静音循环播放', 'liveWallpaper', settings.liveWallpaper)}
                ${toggleRow('柔和动效', '关闭后减少壁纸与窗口过渡', 'motion', settings.motion !== false)}
                ${toggleRow('载入时自动打开', '默认收起，轻点悬浮球展开，按住拖动', 'openOnStart', settings.openOnStart)}
                <label class="tp-launcher-size">
                    <span>悬浮球大小</span>
                    <output data-launcher-size>${settings.launcherSize} px</output>
                    <input type="range" data-setting="launcherSize" min="${MIN_LAUNCHER_SIZE}" max="${MAX_LAUNCHER_SIZE}" value="${settings.launcherSize}" aria-label="悬浮球大小">
                    <span class="tp-ball" aria-hidden="true">${launcherIcon()}</span>
                </label>
                <button class="tp-secondary-button" type="button" data-action="reset-position">${icon('refresh')} 恢复手机和悬浮球位置</button>
            </section>
            <section class="tp-settings-card">
                <div class="tp-section-title"><div><span>数据与边界</span><small>酷狗手机 ${escapeHtml(version)}</small></div></div>
                <p class="tp-settings-copy">微信、短信、知乎、设定簿、mcseas AI、大份新闻、爽购和 ylg论坛的记录随当前酒馆聊天保存。模型密钥仅保存在「连接」设置中。</p>
                <button class="tp-danger-button ${state.confirmReset ? 'is-confirming' : ''}" type="button" data-action="clear-data">
                    ${icon('trash')} ${state.confirmReset ? '再点一次，确认清空' : '清空本聊天的手机数据'}
                </button>
            </section>
        `;
    }

    function renderSettings() {
        if (state.worldbookEditor) return renderWorldbookEditor();
        const settings = editedSettings();
        const owner = APPS.find(item => item.id === state.settingsApp);
        const tabs = owner
            ? [['read', '读什么'], ['preset', '预设'], ['prompt', '提示词'], ['reply', '回复设置']]
            : [['connection', '连接'], ['appearance', '外观与数据']];
        const active = state.settingsTab;
        let body = '';
        if (active === 'connection') body = renderConnectionSettings(settings);
        else if (active === 'read') body = renderReadSettings(settings);
        else if (active === 'preset') body = renderPresetSettings(settings);
        else if (active === 'prompt') body = renderPromptSettings(settings);
        else if (active === 'reply') body = renderReplySettings(settings);
        else body = renderPhoneAppearanceSettings(settings);
        return `
            <section class="tp-app">
                ${appHeader(owner ? owner.label + ' · 设置' : '设置', owner ? '同一应用跨角色卡共用' : '酷狗手机',
                    owner ? '<button type="button" class="tp-mini-button" data-action="settings-save">保存</button>' : '', 'settings-back')}
                <nav class="tp-settings-tabs" aria-label="设置分类">
                    ${tabs.map(([id, label]) => `
                        <button type="button" data-action="settings-tab" data-tab="${id}" aria-pressed="${active === id}">${label}</button>
                    `).join('')}
                </nav>
                <div class="tp-scroll tp-app-body">
                    ${body}
                </div>
            </section>
        `;
    }

    function render() {
        if (!contentEl) return;
        lastAvatarTap = null;
        const previousScroll = contentEl.querySelector('.tp-scroll')?.scrollTop ?? 0;
        applyAppearance();
        let html;
        switch (state.app) {
            case 'chat': html = renderChat(); break;
            case 'sms': html = renderSms(); break;
            case 'zhihu': html = renderZhihu(); break;
            case 'lore': html = renderLore(); break;
            case 'mcseas': html = mcseas.render(); break;
            case 'news': html = news.render(); break;
            case 'ylg': html = ylg.render(); break;
            case 'shop': html = shop.render(); break;
            case 'settings': html = renderSettings(); break;
            default: html = renderHome();
        }
        contentEl.innerHTML = html;
        lorePreviewRead = null;
        if (state.app === 'lore' && state.lorePage === 'options') {
            void updateLorePreview(contentEl.querySelector('.tp-lore-options'));
        }
        if (state.app === 'mcseas') mcseas.mounted(contentEl.firstElementChild);
        if (state.app === 'ylg') ylg.mounted(contentEl.firstElementChild);
        if (state.app === 'shop') shop.mounted(contentEl.firstElementChild);
        if (state.app === 'home') statusTimeEl.textContent = account()?.name || getContext()?.name1 || '旅人';
        syncWallpaper();
        const scroller = contentEl.querySelector('.tp-scroll');
        if (scroller) {
            if (state.app === 'mcseas' && typeof state.scrollRequest === 'string' && scroller.matches('.ms-thread')) scroller.scrollTop = scroller.scrollHeight;
            else if (state.app === 'lore' && !state.lorePage && typeof state.scrollRequest === 'string') scroller.scrollTop = scroller.scrollHeight;
            else if (typeof state.scrollRequest === 'number') scroller.scrollTop = state.scrollRequest;
            else if (state.scrollRequest === 'top') scroller.scrollTop = 0;
            else if (state.scrollRequest === 'chat-bottom') scroller.scrollTop = scroller.scrollHeight;
            else scroller.scrollTop = previousScroll;
        }
        state.scrollRequest = null;
        updateClock();
    }

    function defaultPosition() {
        const width = Math.min(382, Math.max(280, innerWidth - 24));
        const height = Math.min(768, Math.max(320, innerHeight - 24));
        return {
            x: Math.max(8, innerWidth - width - 24),
            y: Math.max(8, (innerHeight - height) / 2),
        };
    }

    function applyLauncherPosition({ x, y }) {
        if (!Number.isFinite(x) || !Number.isFinite(y)) {
            launcher.style.removeProperty('--tp-launcher-x');
            launcher.style.removeProperty('--tp-launcher-y');
            return;
        }
        launcher.style.setProperty('--tp-launcher-x', `${x}px`);
        launcher.style.setProperty('--tp-launcher-y', `${y}px`);
    }

    function applyPosition(position = state.position, persist = false) {
        if (!phoneEl || isMobile()) {
            phoneEl?.style.removeProperty('left');
            phoneEl?.style.removeProperty('top');
            return;
        }
        const width = Math.min(382, Math.max(280, innerWidth - 24));
        const height = Math.min(768, Math.max(320, innerHeight - 24));
        const fallback = defaultPosition();
        const requestedX = Number.isFinite(position?.x) ? Number(position.x) : fallback.x;
        const requestedY = Number.isFinite(position?.y) ? Number(position.y) : fallback.y;
        const x = Math.min(Math.max(8, requestedX), Math.max(8, innerWidth - width - 8));
        const y = Math.min(Math.max(8, requestedY), Math.max(8, innerHeight - height - 8));
        phoneEl.style.left = `${Math.round(x)}px`;
        phoneEl.style.top = `${Math.round(y)}px`;
        phoneEl.style.right = 'auto';
        state.position = { x: Math.round(x), y: Math.round(y) };
        if (persist) store.updateSettings({ position: { ...state.position } });
    }

    function positionFold() {
        const x = launcher.offsetLeft + launcher.offsetWidth / 2 - phoneEl.offsetLeft;
        const y = launcher.offsetTop + launcher.offsetHeight / 2 - phoneEl.offsetTop;
        phoneEl.style.transformOrigin = `${x}px ${y}px`;
    }

    function syncWallpaper() {
        const enabled = state.app === 'home' && getSettings().liveWallpaper;
        screenEl.classList.toggle('has-wallpaper', enabled);
        if (!enabled || !state.open || document.hidden) {
            wallpaper.pause();
            return;
        }
        if (!wallpaper.src) {
            wallpaper.muted = true;
            wallpaper.poster = new URL('../assets/qingxiao.jpg', import.meta.url).href;
            wallpaper.src = new URL('../assets/qingxiao.mp4', import.meta.url).href;
        }
        // Leave the poster visible when the browser declines inline playback.
        if (wallpaper.paused) wallpaper.play().catch(() => {});
    }

    function open(app, options = {}) {
        if (!host || !layer) return;
        if (displayedChatKey !== store.getChatKey()) refresh('switch');
        const resuming = !app && !state.open && !!contentEl.firstElementChild;
        state.loreConfirm = '';
        if (app) {
            state.worldbookEditor = null;
            state.settingsReturn = 'home';
            state.settingsApp = '';
            state.settingsTab = 'connection';
            if (app === 'contacts' || app === 'moments') {
                state.wechatFriend = null;
                state.wechatTab = app;
                state.wechatPeerKey = '';
            }
            state.app = normalizeApp(app);
        }
        applyAppearance();
        applyPosition(state.position || getSettings().position, false);
        if (!state.open) positionFold();
        state.open = true;
        layer.dataset.open = 'true';
        launcher.inert = true;
        phoneEl.inert = false;
        phoneEl.setAttribute('aria-hidden', 'false');
        const conversation = state.app === 'chat' && state.wechatPeerKey;
        const unread = conversation && conversationUnread();
        if (unread) store.updateData(clearConversationUnread);
        // Keep live WeChat editors when minimizing. A pending reply needs a fresh render.
        const keepEditor = resuming && state.app === 'chat' && (!state.accountPage || state.accountPage === 'group-create') && !unread
            && !state.updating && !contentEl.querySelector('.is-confirming, .wx-update[data-busy]')
            && contentEl.querySelector('form:not([data-form="wx-login"])');
        if (state.app === 'lore' && state.lorePage === 'options' && contentEl.querySelector('.tp-lore-options')) {
            refresh('message');
        } else if (!keepEditor) {
            state.scrollRequest = resuming ? null : 'top';
            if (conversation && unread) state.scrollRequest = 'chat-bottom';
            render();
        }
        if (isMobile() && options.focus !== false) {
            requestAnimationFrame(() => phoneEl?.focus({ preventScroll: true }));
        } else if (options.focus !== false) {
            requestAnimationFrame(() => {
                try { phoneEl?.focus({ preventScroll: true }); } catch { /* ignore */ }
            });
        }
    }

    function close() {
        cancelAvatarPress();
        if (!host || !layer || !state.open) return;
        state.loreConfirm = '';
        positionFold();
        state.open = false;
        layer.dataset.open = 'false';
        wallpaper.pause();
        launcher.inert = false;
        phoneEl.inert = true;
        launcher.focus({ preventScroll: true });
        phoneEl.setAttribute('aria-hidden', 'true');
        state.confirmReset = false;
        clearTimeout(resetConfirmTimer);
    }

    function toggle() {
        if (state.open) close();
        else open();
    }

    function openApp(app) {
        hideSmsNotice();
        state.worldbookEditor = null;
        if (app !== 'chat' && app !== 'sms') loginFromShop = false;
        state.loreConfirm = '';
        state.settingsApp = '';
        state.settingsTab = 'connection';
        state.settingsReturn = app === 'settings' && !!appPrompts[state.app] ? state.app : 'home';
        if (app === 'contacts' || app === 'moments') {
            state.wechatFriend = null;
            state.wechatTab = app;
            state.wechatPeerKey = '';
        }
        state.app = normalizeApp(app);
        state.payment = null;
        state.confirmReset = false;
        state.wechatContactModal = false;
        state.editingWechatContactId = '';
        state.wechatPlusOpen = false;
        state.wechatComposerKind = '';
        state.scrollRequest = 'top';
        render();
    }

    function hideSmsNotice() {
        clearTimeout(smsTimer);
        screenEl.querySelector('.tp-sms-notice')?.remove();
    }

    function resetWechat() {
        cancelAvatarPress();
        clearTimeout(toastTimer);
        if (toastEl) {
            toastEl.dataset.show = 'false';
            toastEl.textContent = '';
        }
        lifeController?.abort();
        lifeController = null;
        hideSmsNotice();
        state.smsId = '';
        state.updating = false;
        state.copying = false;
        state.payment = null;
        state.wechatDraft = '';
        state.loginScope = null;
        state.loginFailed = false;
        state.accountPage = '';
        state.accountError = '';
        state.login = { name: '', identity: '', code: '' };
        state.verifying = false;
        state.wechatTab = 'chats';
        state.wechatFriend = null;
        state.wechatPeerKey = '';
        state.wechatPlusOpen = false;
        state.wechatComposerKind = '';
        state.wechatContactModal = false;
        state.editingWechatContactId = '';
        state.momentComposerOpen = false;
        state.momentCommentId = '';
        state.editingWechatProfile = false;
        state.chatShowAll = false;
    }

    function refresh(reason = 'manual') {
        if (!host) return;
        applyAppearance();
        const chatKey = store.getChatKey();
        if (reason === 'switch' || displayedChatKey !== chatKey) {
            displayedChatKey = chatKey;
            loginFromShop = false;
            shop.reset();
            ylg.reset();
            mcseas.reset();
            news.reset();
            resetZhihu();
            resetLore();
            resetWechat();
            state.confirmReset = false;
            state.confirmArchiveDelete = '';
            state.worldbooks = [];
            state.worldbooksLoaded = false;
            state.worldbooksLoading = false;
            state.worldbooksError = '';
            state.worldbooksToken += 1;
            state.worldbookEditor = null;
            state.worldbookFilter = '';
            state.pickedBooksOnly = false;
            state.presetPicks = null;
            state.presetChanged = false;
            state.pendingPresetName = null;
            state.settingsScroll = 0;
            state.promptKey = '';
            state.scrollRequest = 'top';
            if (!state.open) {
                contentEl.replaceChildren();
                return;
            }
            render();
            return;
        }
        if (!state.open) return;
        if (reason === 'message') {
            if (state.app === 'lore' && state.lorePage === 'options') {
                const form = contentEl.querySelector('form[data-form="lore-options"]');
                const total = getContext()?.chat?.length || 0;
                form.querySelector('[data-floor-count]').textContent = total ? `#0 至 #${total - 1}` : '暂无主线';
                for (const input of form.querySelectorAll('[data-mode="range"] input')) input.max = Math.max(0, total - 1);
                updateLorePreview(form);
                return;
            }
            if (!['home', 'chat'].includes(state.app)) return;
            if (state.app === 'chat' && (state.wechatPeerKey || contentEl.querySelector('form'))) return;
            state.scrollRequest = null;
            render();
            return;
        }
        state.scrollRequest = null;
        render();
    }

    function phoneGenerationProblem(copyToMain = true, settings = getSettings()) {
        const context = getContext() || {};
        if (settings.chatConnectionMode === 'direct') {
            if (!String(settings.chatApiUrl || '').trim()) return '请先在连接设置里填写 API 地址';
            if (!String(settings.chatModel || '').trim()) return '请先在连接设置里填写模型名称';
            if (settings.chatViaBackend === true && typeof context.ChatCompletionService?.processRequest !== 'function') {
                return '当前酒馆不支持经服务器转发，请改用浏览器直连或连接配置文件';
            }
        } else {
            if (!context.ConnectionManagerRequestService?.sendRequest) {
                return '当前酒馆未提供连接配置调用接口';
            }
            const profiles = getConnectionProfiles(context);
            const selected = settings.chatProfileId;
            if (!selected || !profiles.some(profile => profile.id === selected)) {
                return '请先在连接设置里选择一个可用的酒馆连接配置';
            }
        }
        if (copyToMain && (
            !Array.isArray(context.chat)
            || typeof context.addOneMessage !== 'function'
            || typeof context.saveChat !== 'function'
        )) {
            return '当前酒馆无法把手机记录写入主聊天历史';
        }
        return '';
    }

    function stopLore() {
        loreController?.abort();
        loreController = null;
        state.lorePartial = '';
        state.loreRetry = -1;
    }

    function resetLore() {
        stopLore();
        lorePreviewRead = null;
        state.lorePage = '';
        state.loreConfirm = '';
        state.loreDraft = '';
        state.loreArchiveDrafts = [];
        state.loreBlankDraft = '';
        state.loreError = '';
    }

    function showLorePage(page = '') {
        state.lorePage = page;
        state.loreConfirm = '';
        state.scrollRequest = 'top';
        render();
    }

    async function updateLorePreview(form, reloadBooks = true) {
        if (!form) return;
        const mode = form.elements.namedItem('mode').value;
        for (const fields of form.querySelectorAll('[data-mode]')) {
            fields.hidden = fields.disabled = fields.dataset.mode !== mode;
        }
        const preview = form.querySelector('[data-lore-preview]');
        const settings = appConnection('lore');
        if (reloadBooks || !lorePreviewRead) {
            lorePreviewRead = collectLoreWorldbooks(getContext(), settings, readLoreOptions(form).scope);
            if (settings.chatWorldbookMode !== 'none') preview.textContent = '正在读取世界书…';
        }
        const pending = lorePreviewRead;
        let worldbooks;
        try {
            worldbooks = await pending;
        } catch (error) {
            if (form.isConnected && pending === lorePreviewRead) {
                preview.innerHTML = `<p role="alert">${escapeHtml(error?.message || '读取世界书失败，请重新选择。')}</p>`;
                lorePreviewRead = null;
            }
            return;
        }
        if (!form.isConnected || pending !== lorePreviewRead) return;
        if (!form.elements.namedItem('budget').validity.valid) {
            preview.innerHTML = '<p role="alert">请输入 2000 至 500000 之间的整数作为字符上限。</p>';
            return;
        }
        const options = readLoreOptions(form);
        const request = loreRequest({
            question: state.loreDraft.trim(), scope: options.scope,
            settings: { ...settings, ...options.settings }, worldbooks,
        });
        const expanded = [...preview.querySelectorAll('details')].map(item => item.open);
        preview.innerHTML = renderLorePreview(request, settings.chatWorldbookMode);
        preview.querySelectorAll('details').forEach((item, index) => { item.open = expanded[index] ?? item.open; });
        return { ...options, request };
    }

    async function askLore(question, retry = -1) {
        if (loreController) return;
        if (!question) return announce('请先输入问题');
        const settings = appConnection('lore');
        const problem = phoneGenerationProblem(false, settings);
        if (problem) return announce(problem);
        state.loreConfirm = '';
        const context = getContext();
        const scope = loreScope();
        const chatKey = store.getChatKey();
        const controller = new AbortController();
        loreController = controller;
        state.loreRetry = retry;
        if (retry < 0) state.loreDraft = question;
        state.loreError = '';
        state.scrollRequest = 'chat-bottom';
        render();
        const isCurrent = () => loreController === controller && store.getChatKey() === chatKey;
        const currentStory = () => {
            const current = getContext();
            return formatStory(selectStory(current, settings, scope).selected, current);
        };
        try {
            const initialStory = currentStory();
            const worldbooks = await collectLoreWorldbooks(context, settings, scope, controller.signal);
            if (!isCurrent()) return;
            const request = loreRequest({ question, retry, scope, settings, worldbooks });
            if (request.error) throw new Error(request.error);
            if (initialStory !== request.story) throw new Error('读取世界书期间剧情有变动，请核对楼层后重试。');
            if (request.skipped) announce(`已省略最早 ${request.skipped} 轮问答`);
            const reply = await requestPhoneReply({
                context,
                settings,
                messages: request.messages,
                maxReplyChars: MAX_LORE_CONTENT_CHARS,
                signal: controller.signal,
                onDelta(partial) {
                    if (!isCurrent()) return;
                    state.lorePartial = partial;
                    const bubble = contentEl.querySelector('[data-lore-partial]');
                    if (bubble) {
                        bubble.textContent = partial;
                        bubble.parentElement.scrollTop = bubble.parentElement.scrollHeight;
                    }
                },
            });
            if (!isCurrent()) return;
            if (currentStory() !== request.story) {
                state.loreError = '生成期间读取的剧情有变动，请核对楼层后重试。';
                return;
            }
            store.updateData(data => {
                const answer = { role: 'assistant', content: reply };
                if (retry < 0) data.loreMessages.push({ role: 'user', content: question }, answer);
                else data.loreMessages[retry] = answer;
            });
            if (retry < 0) state.loreDraft = '';
        } catch (error) {
            if (isCurrent()) state.loreError = error?.message || '生成失败，请重试';
        } finally {
            if (loreController === controller) {
                if (store.getChatKey() !== chatKey) resetLore();
                loreController = null;
                state.lorePartial = '';
                state.loreRetry = -1;
                if (state.open && state.app === 'lore') {
                    state.scrollRequest = 'chat-bottom';
                    render();
                    if (retry >= 0 && !state.loreError) {
                        contentEl.querySelector(`[data-action="lore-copy"][data-id="${retry}"]`)?.closest('article')?.scrollIntoView({ block: 'nearest' });
                    }
                }
            }
        }
    }

    function resolveActiveWechatPeer(peerKey = state.wechatPeerKey || MAIN_WECHAT_PEER_KEY) {
        const { byKey, mainName } = collectWechatPeers();
        return byKey.get(peerKey) || byKey.get(MAIN_WECHAT_PEER_KEY) || {
            key: MAIN_WECHAT_PEER_KEY,
            name: mainName || '对方',
            isMainCharacter: true,
            persona: '',
            signature: '',
        };
    }

    function voiceForm() {
        return `<form class="tp-wx-special-sheet" data-form="wechat-special">
            <input type="hidden" name="kind" value="voice">
            <div class="tp-wx-sheet-head"><strong>发送语音条</strong><button type="button" data-action="close-wx-special">取消</button></div>
            <input name="text" maxlength="400" placeholder="输入语音内容，自动生成秒数和转文字" required>
            <button class="tp-primary-button tp-wx-green-btn" type="submit">发送语音</button>
        </form>`;
    }

    function patWechat(target) {
        const group = openGroup();
        if (group && !group.members.includes(target)) return;
        if (state.accountPage === 'group-info') state.accountPage = '';
        sendPhoneMessage(`${account().name}拍了拍“${target}”`, { kind: 'pat', meta: { target } });
    }

    function sendPhoneMessage(text, { kind = 'text', meta = null } = {}, borrow = false) {
        if (state.updating) return;
        const group = openGroup();
        const peer = group ? null : resolveActiveWechatPeer();
        const message = {
            id: makeId('phone'), role: 'user', kind, meta,
            text: String(text || '').trim().slice(0, 4000), createdAt: Date.now(),
        };
        if (!message.text) return;
        try {
            if (kind === 'redpacket' || kind === 'transfer') {
                const amount = toCents(meta.amount);
                const balance = account().balanceCents;
                if (amount > balance && !borrow) {
                    state.payment = { message, balance, amount, peer: peer.name };
                    contentEl.querySelector('.tp-wx-conversation').insertAdjacentHTML('beforeend', paymentDialog());
                    contentEl.querySelector('[data-action="wx-cancel-pay"]').focus();
                    return;
                }
                message.meta = { ...meta, amount: yuan(amount), payable: true, claimed: false };
            }
            store.updateData(data => {
                if (group) sendGroupMessage(data, group.id, message.text, { kind, meta });
                else sendLocal(data, getContext(), peer.name, message, borrow);
            });
        } catch (error) {
            return announce(error.message);
        }
        if (kind === 'text') state.wechatDraft = '';
        state.wechatPlusOpen = false;
        state.wechatComposerKind = '';
        state.scrollRequest = 'chat-bottom';
        render();
    }

    function showLogin(person = {}, quick = false) {
        resetWechat();
        state.login = {
            name: person.name || '', identity: person.identity || '', code: '', quick,
            balance: quick ? '' : person.balanceCents != null ? yuan(person.balanceCents) : person.name ? '100.00' : '',
        };
        state.accountPage = 'login';
        openApp('chat');
    }

    function openLoginScope() {
        state.worldbookFilter = '';
        state.pickedBooksOnly = false;
        const settings = appConnection('chat');
        const n = settings.chatReadRecent;
        state.loginScope ??= {
            mode: n < 0 ? 'all' : n === 0 ? 'none' : 'recent', chatReadRecent: n > 0 ? n : 24,
            start: 0, end: Math.max(0, getContext().chat.length - 1),
            chatIncludeHidden: settings.chatIncludeHidden,
            chatIncludeCharacterCard: settings.chatIncludeCharacterCard,
            chatIncludeVariables: settings.chatIncludeVariables,
            chatWorldbookMode: settings.chatWorldbookMode,
            chatWorldbookMixed: settings.chatWorldbookMixed,
            worldbookSelection: structuredClone(settings.worldbookSelection),
        };
        state.accountPage = 'scope';
        state.scrollRequest = 'top';
        render();
    }

    async function requestLoginCode() {
        if (state.verifying || state.updating) return;
        const draft = state.login;
        const name = draft.name.trim();
        const identity = draft.identity.trim();
        let initialCents;
        try {
            if (!name || !identity) throw new Error('请填写姓名和个人简介');
            initialCents = draft.quick ? null : toCents(draft.balance, true);
        } catch (error) {
            state.accountError = error.message;
            return render();
        }
        const key = store.getChatKey();
        const controller = new AbortController();
        lifeController = controller;
        state.verifying = true;
        state.accountError = '';
        state.loginFailed = false;
        draft.code = '';
        render();
        try {
            const scope = state.loginScope;
            const settings = { ...appConnection(), ...scope };
            const data = getData();
            const context = getContext();
            const existing = data.wechatAccounts.find(item => item.name === name);
            if (scope && scope.mode !== 'recent') settings.chatReadRecent = scope.mode === 'none' ? 0 : -1;
            const source = scope?.mode === 'range'
                ? { ...context, chat: context.chat.slice(scope.start, scope.end + 1) } : context;
            const life = await requestWechatUpdate({
                context: source, settings, signal: controller.signal,
                data: { ...data, worldbookSelection: settings.worldbookSelection },
                account: { ...existing, name, identity }, mode: existing?.identity ? 'login' : 'initial',
            });
            if (disposed || controller.signal.aborted || key !== store.getChatKey() || draft !== state.login) return;
            const prepared = { name, identity, initialCents, life };
            const sms = store.updateData(data => issueSms(data, name, identity, Date.now(), prepared));
            hideSmsNotice();
            screenEl.insertAdjacentHTML('beforeend', `
                <button class="tp-sms-notice" data-action="sms-open" data-id="${escapeHtml(sms.id)}">
                    <span class="tp-sms-avatar tone-sms">${icon('sms')}</span>
                    <span><strong>短信 · 微信安全中心</strong><span>${escapeHtml(name)}的验证码已送达</span></span>${icon('arrow')}
                </button>`);
            smsTimer = setTimeout(hideSmsNotice, 5000);
        } catch (error) {
            if (draft === state.login && !controller.signal.aborted) state.loginFailed = true;
        } finally {
            if (lifeController === controller) lifeController = null;
            if (draft === state.login) state.verifying = false;
            if (!disposed && state.open && ['home', 'sms', 'chat'].includes(state.app)) render();
        }
    }

    async function updateWechat() {
        if (state.copying || state.verifying) return;
        if (state.updating) {
            lifeController?.abort();
            return;
        }
        const current = account();
        const settings = appConnection();
        const problem = current.syncBatch ? '' : phoneGenerationProblem(true, settings);
        if (problem) return announce(problem);
        const key = store.getChatKey();
        const context = getContext();
        const controller = new AbortController();
        lifeController = controller;
        const isCurrent = () => !disposed && lifeController === controller && key === store.getChatKey()
            && account()?.name === current.name;
        state.updating = true;
        render();
        try {
            if (!current.syncBatch) {
                const debtPost = makeDebtPost(current);
                const life = await requestWechatUpdate({
                    context, settings, data: { ...getData(), worldbookSelection: settings.worldbookSelection }, account: current, signal: controller.signal, mode: 'global', debtPost,
                });
                if (!isCurrent() || controller.signal.aborted) return;
                store.updateData(data => {
                    commitUpdate(data, context, life, debtPost);
                    if (state.open && state.app === 'chat' && state.wechatPeerKey) {
                        clearConversationUnread(data);
                    }
                });
            }
            const batch = account().syncBatch;
            if (batch) {
                state.copying = true;
                await syncWechatBatch(context, batch);
                if (!isCurrent()) return;
                updateAccount(item => { if (item.syncBatch?.id === batch.id) item.syncBatch = null; });
            }
            announce(batch ? '已同步到主聊天' : '微信已更新');
        } catch (error) {
            if (isCurrent()) announce(state.copying ? '主聊天保存失败，请点补同步' : controller.signal.aborted ? '已停止更新' : error.message);
        } finally {
            if (lifeController === controller) {
                lifeController = null;
                state.updating = false;
                state.copying = false;
                if (state.wechatPeerKey) state.scrollRequest = 'chat-bottom';
                if (state.open && ['home', 'chat'].includes(state.app)) render();
            }
        }
    }

    async function handleSubmit(event) {
        const form = event.target.closest('form[data-form]');
        if (!form) return;
        event.preventDefault();
        if (state.app === 'chat' && (state.updating || state.payment || state.loginFailed)) return;
        const type = form.dataset.form;
        const value = name => String(form.elements.namedItem(name)?.value || '').trim();
        if (type.startsWith('yl-')) return ylg.submit(form);
        if (type.startsWith('sg-')) return shop.submit(form);
        if (type === 'mcseas' || type === 'mcseas-options') return mcseas.submit(form, event.submitter);
        if (type === 'zhihu') {
            if (zhihuController) return;
            const content = value('body');
            if (!content) return announce('请先写下问题');
            const problem = phoneGenerationProblem(false, appConnection());
            if (problem) return announce(problem);
            const id = makeId('zhihu');
            store.updateData(data => {
                data.zhihuQuestions.unshift({ id, title: content, author: zhihuAuthor(), answers: [] });
            });
            resetZhihu();
            state.zhihuId = id;
            state.scrollRequest = 'top';
            return requestZhihuDiscussion();
        }
        if (type === 'zhihu-comment') {
            const content = value('body');
            if (!content) return announce('请先写下评论');
            const index = Number(form.dataset.id);
            store.updateData(data => {
                const question = data.zhihuQuestions.find(item => item.id === state.zhihuId);
                const answer = question?.answers[index];
                if (answer) {
                    answer.comments.push({ author: zhihuAuthor(), content });
                }
            });
            state.zhihuCommentDrafts[index] = '';
            render();
            return;
        }
        if (type === 'lore') return askLore(value('question'));
        if (type === 'lore-options') {
            const options = await updateLorePreview(form, false);
            if (!options) {
                if (form.isConnected) announce(form.querySelector('[role="alert"]')?.textContent || '请核对读取范围');
                return;
            }
            const { settings, scope, request } = options;
            if (request.error) return announce(request.error);
            store.updateAppSettings('lore', { ...settings, scope });
            state.loreError = '';
            showLorePage();
            return;
        }
        if (type === 'wx-repay') {
            try {
                const cents = event.submitter?.value === 'all' ? account().debtCents : toCents(value('amount'));
                updateAccount(current => {
                    const paid = repay(current, cents);
                    queueEvent(current, `${current.name} 偿还贷呗 ¥${yuan(paid)}，剩余欠款 ¥${yuan(current.debtCents)}`, current.name);
                });
                render();
                announce('还款成功');
            } catch (error) { announce(error.message); }
            return;
        }
        if (type === 'wx-login') {
            if (state.verifying) return;
            try {
                store.updateData(data => finishLogin(data, getContext(), state.login));
            } catch (error) {
                state.accountError = error.message;
                return render();
            }
            shop.onLogin();
            resetWechat();
            openApp(loginFromShop ? 'shop' : 'chat');
            return;
        }
        if (type === 'wx-manage') {
            const action = form.dataset.kind;
            const group = openGroup();
            try {
                store.updateData(data => manageGroup(data, group.id, action, value('value')));
                if (action === 'leave') {
                    state.accountPage = '';
                    state.wechatPeerKey = '';
                    state.wechatDraft = '';
                    state.scrollRequest = 'top';
                }
                render();
            } catch (error) { announce(error.message); }
            return;
        }
        if (type === 'wx-packet') {
            const options = { amount: value('amount'), count: Number(value('count')), mode: value('mode'), note: value('note') || '恭喜发财，大吉大利' };
            return sendPacket(options);
        }
        if (type === 'wx-create-group') {
            const selected = new Set(new FormData(form).getAll('member'));
            const members = collectWechatPeers().peers.map(peer => peer.name).filter(name => selected.has(name));
            try {
                if (state.accountPage === 'group-invite') {
                    const { id } = openGroup();
                    store.updateData(data => manageGroup(data, id, 'invite', members));
                    state.accountPage = 'group-info';
                    state.scrollRequest = 'top';
                    return render();
                }
                const group = store.updateData(data => createWechatGroup(data, value('groupName'), members));
                state.accountPage = '';
                state.wechatTab = 'chats';
                state.wechatPeerKey = groupPeer(group).key;
                state.wechatDraft = '';
                state.scrollRequest = 'chat-bottom';
                render();
            } catch (error) { announce(error.message); }
            return;
        }
        if (type === 'wx-group-chat') {
            if (form.dataset.id !== openGroup()?.id) return;
            sendPhoneMessage(value('text'));
            contentEl.querySelector('.tp-wx-inputbar textarea')?.focus({ preventScroll: true });
            return;
        }
        if (type === 'phone-chat') {
            const text = value('text');
            if (!text) return announce('先写一条手机消息');
            sendPhoneMessage(text);
            return;
        }
        if (type === 'wechat-special') {
            const kind = value('kind');
            if (kind === 'voice') {
                const text = value('text');
                if (!text) return announce('先输入语音内容');
                sendPhoneMessage(text, {
                    kind: 'voice',
                    meta: { seconds: estimateVoiceSeconds(text) },
                });
                return;
            }
            if (kind === 'redpacket') {
                const note = value('note') || '恭喜发财，大吉大利';
                const amount = value('amount').replace(/^[¥￥]\s*/, '');
                const meta = amount ? { amount, note, claimed: false } : { note, claimed: false };
                sendPhoneMessage(note, { kind: 'redpacket', meta });
                return;
            }
            if (kind === 'transfer') {
                const amount = value('amount').replace(/^[¥￥]\s*/, '');
                const note = value('note');
                const meta = note ? { amount, note, claimed: false } : { amount, claimed: false };
                sendPhoneMessage(note || '微信转账', { kind: 'transfer', meta });
                return;
            }
            return;
        }
        if (type === 'wechat-contact') {
            const contactId = value('contactId');
            const name = value('name');
            const signature = value('signature');
            const persona = value('persona');
            const pinned = Boolean(form.elements.namedItem('pinned')?.checked);
            if (!name) return announce('请填写好友姓名');
            const userName = account().name;
            if (name === userName) return announce('不能添加自己为好友');
            const original = account().wechatContacts.find(item => item.id === contactId);
            if (original && original.name !== name && getData().wechatAccounts.some(item => item.name === original.name)) {
                return announce('这位好友已有独立会话，请保留原姓名');
            }
            let savedKey = '';
            const mainName = String((getContext() || {}).name2 || '').trim();
            updateAccount(data => {
                data.deletedWechatPeers = data.deletedWechatPeers.filter(item => item !== name);
                if (!Array.isArray(data.wechatContacts)) data.wechatContacts = [];
                const existing = contactId
                    ? data.wechatContacts.find(item => item.id === contactId)
                    : data.wechatContacts.find(item => item.name === name);
                if (existing) {
                    const previousKey = wechatPeerKeyForName(existing.name, mainName);
                    existing.name = name;
                    existing.signature = signature;
                    existing.persona = persona;
                    existing.pinned = pinned;
                    savedKey = wechatPeerKeyForName(name, mainName);
                    if (
                        previousKey !== savedKey
                        && previousKey !== MAIN_WECHAT_PEER_KEY
                        && savedKey !== MAIN_WECHAT_PEER_KEY
                        && Array.isArray(data.wechatThreads?.[previousKey])
                    ) {
                        data.wechatThreads[savedKey] = [
                            ...(data.wechatThreads[savedKey] || []),
                            ...data.wechatThreads[previousKey],
                        ];
                        delete data.wechatThreads[previousKey];
                    }
                } else {
                    data.wechatContacts.unshift({
                        id: makeId('wxc'),
                        name,
                        signature,
                        persona,
                        pinned,
                        createdAt: Date.now(),
                    });
                    savedKey = wechatPeerKeyForName(name, mainName);
                }
            });
            if (state.wechatPeerKey && savedKey) state.wechatPeerKey = savedKey;
            if (state.wechatFriend && savedKey) state.wechatFriend.key = savedKey;
            state.wechatContactModal = false;
            state.editingWechatContactId = '';
            render();
            announce(`已保存微信好友“${name}”`);
            return;
        }
        if (type === 'wechat-profile') {
            const wechatId = value('wechatId').replace(/[^a-zA-Z0-9_-]/g, '');
            const signature = value('signature');
            updateAccount(data => {
                data.wechatProfile = {
                    nickname: value('nickname'),
                    avatar: value('avatar'),
                    wechatId,
                    signature,
                };
            });
            state.editingWechatProfile = false;
            render();
            announce('个人微信资料已保存');
            return;
        }
        if (type === 'moment') {
            const text = value('text');
            if (!text) return announce('先写下一点此刻');
            const userName = account().name;
            const author = value('author') || userName;
            updateAccount(data => {
                queueEvent(data, `${author} 发布朋友圈：${text}`);
                data.moments.unshift({
                    id: makeId('moment'),
                    author,
                    text,
                    mood: MOODS[value('mood')] ? value('mood') : 'calm',
                    createdAt: Date.now(),
                    liked: false,
                    comments: [],
                });
            });
            state.momentComposerOpen = false;
            render();
            announce('已发表到朋友圈');
            return;
        }
        if (type === 'moment-comment') {
            const momentId = value('momentId');
            const text = value('text');
            if (!momentId || !text) return;
            const userName = account().name;
            updateAccount(data => {
                const target = data.moments.find(item => item.id === momentId);
                if (!target) return;
                if (!Array.isArray(target.comments)) target.comments = [];
                queueEvent(data, `${userName} 评论${target.author}的朋友圈「${target.text.slice(0, 48)}」：${text}`);
                target.comments.push({
                    id: makeId('mcmt'),
                    author: userName,
                    text,
                    createdAt: Date.now(),
                });
            });
            state.momentCommentId = '';
            render();
            announce('评论已发出');
            return;
        }
    }

    function handleInput(event) {
        const target = event.target;
        if (target.closest('.tp-ylg')) return ylg.input(target);
        if (target.closest('.tp-shop')) return shop.input(target);
        if (target.closest('.tp-mcseas')) return mcseas.input(target);
        if (target.dataset.setting === 'launcherSize') {
            layer.style.setProperty('--tp-launcher-size', `${target.value}px`);
            contentEl.querySelector('[data-launcher-size]').value = `${target.value} px`;
            return;
        }
        if (target.form?.dataset.form === 'zhihu') {
            state.zhihuDraft = target.value;
            return;
        }
        if (target.form?.dataset.form === 'zhihu-comment') {
            state.zhihuCommentDrafts[Number(target.form.dataset.id)] = target.value;
            return;
        }
        if (target.form?.dataset.form === 'lore-options') {
            return updateLorePreview(target.form, !['prompt', 'budget'].includes(target.name));
        }
        if (target.form?.dataset.form === 'lore') {
            state.loreDraft = target.value;
            return;
        }
        if (target.form?.dataset.form === 'phone-chat' || target.form?.dataset.form === 'wx-group-chat') {
            state.wechatDraft = target.value;
            return;
        }
        if (target.form?.dataset.form === 'wx-login') {
            state.login[target.name] = target.value;
            state.accountError = '';
            contentEl.querySelector('.tp-login-feedback span')?.remove();
            if (target.name !== 'code') {
                contentEl.querySelector('.tp-login-feedback button')?.remove();
                contentEl.querySelector('[data-action="wx-request"]').textContent = '获取验证码';
            }
            return;
        }
        if (target?.dataset?.uiInput === 'archiveName') {
            state.archiveName = String(target.value || '').slice(0, 80);
            return;
        }
        if (target.dataset.uiInput === 'entryFilter') {
            state.worldbookEditor.filter = target.value;
            const rows = contentEl.querySelector('.tp-worldbook-entries');
            rows.innerHTML = worldbookRows();
            rows.scrollTop = 0;
            return;
        }
        if (target.dataset.uiInput === 'worldbookFilter') {
            state.worldbookFilter = target.value;
            const source = editingLoginScope() ? state.loginScope : editedSettings();
            const selected = new Map(source.worldbookSelection.map(item => [item.name, new Set(item.entries)]));
            contentEl.querySelector('.tp-worldbook-list').innerHTML = worldbookList(selected);
        }
    }

    function savePrompt(key, text) {
        const prompts = editedSettings().appPrompts;
        const original = appPrompts[state.settingsApp][key].text;
        if (!text.trim() || text.trim() === original.trim()) delete prompts[key];
        else prompts[key] = text.trim();
        saveSetting('appPrompts', prompts);
        return prompts[key] || original;
    }

    function handleChange(event) {
        const target = event.target;
        if (state.settingsApp && displayedChatKey !== store.getChatKey()) return refresh('switch');
        if (target.matches('[data-prompt-task]')) {
            state.promptKey = target.value;
            return render();
        }
        if (target.dataset.prompt) {
            const key = target.dataset.prompt;
            target.value = savePrompt(key, target.value);
            const task = appPrompts[state.settingsApp][key];
            const option = contentEl.querySelector('[data-prompt-task] option:checked');
            option.textContent = task.label + (target.value === task.text ? '' : ' · 已修改');
            return;
        }
        if (target.dataset.range) {
            const { range, part } = target.dataset;
            const next = { ...editedSettings()[range] };
            if (part === 'mode') {
                next.mode = target.value;
                saveSetting(range, next);
                return render();
            }
            next[part] = Math.max(Number(target.min), Math.min(Number(target.max), Math.round(Number(target.value))));
            target.value = saveSetting(range, next)[range][part];
            if (next.mode === 'range' && next.start > next.end) announce('起始位置不能大于结束位置');
            return;
        }
        if (target.matches('[data-avatar-file]')) return void avatars.upload(target);
        if (target.matches('[data-wx-image]')) return stickers.upload(target);
        if (target.form?.dataset.form === 'wx-create-group' && target.name === 'member') {
            const count = target.form.querySelectorAll('input:checked').length;
            const button = target.form.querySelector('[type="submit"]');
            button.disabled = count < (state.accountPage === 'group-invite' ? 1 : 2);
            button.textContent = count ? `完成 (${count})` : '完成';
            return;
        }
        if (target.matches?.('[data-zhihu-question]') && target.value) return showZhihu(target.value);
        if (target?.matches?.('[data-model-choice]')) {
            const model = String(target.value || '').trim();
            if (model) {
                store.updateSettings({ chatModel: model });
                if (state.app === 'settings') render();
            }
            return;
        }
        if (editingLoginScope() && (target.dataset.wxScope || target.dataset.setting)) {
            const key = target.dataset.wxScope || target.dataset.setting;
            if (target.type === 'number') {
                const value = Math.min(Number(target.max), Math.max(Number(target.min), Math.floor(Number(target.value))));
                target.value = value;
                state.loginScope[key] = value;
            } else {
                state.loginScope[key] = target.type === 'checkbox' ? target.checked : target.value;
                if (target.tagName === 'SELECT') render();
            }
            return;
        }
        if (target.matches('[data-world-entry]')) {
            const { picked } = state.worldbookEditor;
            if (target.checked) picked.add(target.dataset.worldEntry);
            else picked.delete(target.dataset.worldEntry);
            contentEl.querySelector('[data-book-count]').textContent = picked.size;
            if (state.worldbookEditor.pickedOnly) {
                const rows = contentEl.querySelector('.tp-worldbook-entries');
                target.closest('label').remove();
                if (!rows.children.length) rows.innerHTML = worldbookRows();
            }
            return;
        }
        if (state.settingsApp && target.matches('[data-preset-pick]')) {
            const settings = editedSettings();
            const blocks = getPresetBlocks(getContext() || {}, settings.chatPresetName);
            const picks = currentPresetPicks(settings, blocks);
            const identifier = target.dataset.presetPick || '';
            if (target.checked) picks.add(identifier);
            else picks.delete(identifier);
            state.presetPicks = picks;
            state.presetChanged = true;
            return;
        }
        if (target?.matches?.('[data-setting]')) {
            const name = target.dataset.setting;
            const booleanSettings = new Set([
                'motion',
                'liveWallpaper',
                'openOnStart',
                'chatViaBackend',
                'chatRawUrl',
                'chatSendTemperature',
                'chatStream',
                'chatIncludeCharacterCard',
                'chatIncludeHidden',
                'chatIncludeVariables',
                'chatIncludeWorldEngine',
                'chatIncludeBaiBai',
                'chatIncludeLittleWhiteBox',
                'chatWorldbookMixed',
                'chatPresetWechat',
                'chatPresetLife',
                'chatPresetLore',
                'chatPresetZhihu',
                'chatPresetNews', 'chatPresetShop',
            ]);
            const numberSettings = new Set([
                'launcherSize',
                'chatMaxTokens',
                'chatTemperature',
                'chatReadRecent', 'loreBudget',
            ]);
            const value = target.type === 'checkbox'
                ? !!target.checked
                : numberSettings.has(name)
                    ? Number(target.value)
                    : target.value;
            if (state.settingsApp === 'mcseas' && (name === 'chatPresetName' || name === 'chatPresetMode')) {
                const settings = editedSettings();
                if (name === 'chatPresetMode' && value === 'picked') return startMcseasPresetPick(settings.chatPresetName);
                if (name === 'chatPresetName' && settings.chatPresetMode === 'picked') return startMcseasPresetPick(value);
                state.pendingPresetName = null;
            }
            const saved = saveSetting(name, value);
            if (name === 'launcherSize') applyAppearance();
            if (name === 'chatMaxTokens') contentEl.querySelector('[data-reply-info]').textContent = '已使用手动上限，过短可能截断内容。';
            // Replacing the form on blur would swallow the click on the next field.
            if (target.matches('textarea, input:not([type="checkbox"])')) {
                target.value = saved[name];
                const choice = contentEl.querySelector('[data-model-choice]');
                if (name === 'chatModel' && choice) choice.value = saved.chatModel;
                return;
            }
            applyAppearance();
            if (name === 'chatConnectionMode') announce('手机连接方式已更新');
            else if (name === 'chatPresetMode') {
                state.presetPicks = null;
                state.presetChanged = false;
                announce(value === 'none' ? '预设已关闭' : '预设已更新');
            } else if (name === 'chatPresetName') {
                state.presetPicks = null;
                state.presetChanged = true;
            } else if (name === 'chatWorldbookMode') {
                announce(value === 'none' ? '已关闭世界书' : '世界书范围已更新');
                if (value === 'manual' && !state.worldbooksLoaded) void ensureWorldbookCatalog();
            }
            else if (booleanSettings.has(name)) announce(value ? '已开启' : '已关闭');
            if (state.app === 'settings') render();
            return;
        }
    }

    function sendPacket(options, borrow = false) {
        const group = openGroup();
        if (!group) return;
        try {
            const amount = toCents(options.amount);
            const balance = account().balanceCents;
            if (amount > balance && !borrow) {
                state.payment = { groupId: group.id, peer: group.name, options, amount, balance };
                contentEl.querySelector('.wx-group-chat').insertAdjacentHTML('beforeend', paymentDialog());
                return;
            }
            store.updateData(data => sendGroupPacket(data, group.id, options, borrow));
            state.scrollRequest = 'chat-bottom';
            render();
        } catch (error) { announce(error.message); }
    }

    function insertEditorText(editor, text) {
        if (!editor || editor.disabled) return;
        const { selectionStart, selectionEnd } = editor;
        if (editor.value.length + text.length - (selectionEnd - selectionStart) > editor.maxLength) return announce('消息太长了');
        editor.setRangeText(text, selectionStart, selectionEnd, 'end');
        editor.dispatchEvent(new Event('input', { bubbles: true }));
        editor.focus({ preventScroll: true });
    }

    function mention(name) {
        if (!openGroup()?.members.includes(name) || name === account().name) return;
        if (state.accountPage === 'group-info') {
            state.accountPage = '';
            state.scrollRequest = 'chat-bottom';
            render();
        }
        const popover = contentEl.querySelector('.wx-popover[open]');
        if (popover) popover.open = false;
        insertEditorText(contentEl.querySelector('.wx-group-chat textarea'), `@${name} `);
    }

    function showGroupDialog(html) {
        contentEl.querySelector('.wx-group-dialog')?.remove();
        contentEl.querySelector('.tp-wx-shell').insertAdjacentHTML('beforeend', html);
    }

    function handleClick(event) {
        if (event.target.matches?.('.wx-sticker-sheet')) {
            return event.target.querySelector('[data-action="wx-sticker-close"]').click();
        }
        const target = event.target.closest?.('[data-action]');
        const popover = contentEl.querySelector('.wx-popover[open]');
        if (popover && !popover.contains(event.target)) popover.open = false;
        if (state.loreConfirm && state.loreConfirm !== 'clear' && target?.dataset.action !== 'lore-delete') {
            const pending = contentEl.querySelector(`[data-action="lore-delete"][data-id="${state.loreConfirm}"]`);
            if (pending) pending.innerHTML = icon('trash');
            state.loreConfirm = '';
        }
        if (!target) return;
        const action = target.dataset.action;
        const id = target.dataset.id;
        const data = getData();
        if (state.app === 'chat' && state.payment && !['wx-borrow', 'wx-cancel-pay', 'close', 'open'].includes(action)) return;
        if (state.app === 'chat' && state.loginFailed && !['wx-dismiss', 'close', 'open'].includes(action)) return;
        if (state.app === 'chat' && state.updating && !['wx-update', 'home', 'close', 'open'].includes(action)) {
            return announce('微信正在更新，请稍候或点停止');
        }
        if (action === 'open') {
            if (suppressLauncherClick && event.detail > 0) {
                suppressLauncherClick = false;
                return;
            }
            if (!state.open) open();
            return;
        }
        if (action === 'close') {
            close();
            return;
        }
        if (action === 'home') {
            openApp('home');
            return;
        }
        if (action === 'app') {
            if (target.dataset.app === 'sms') state.smsId = '';
            openApp(target.dataset.app);
            return;
        }
        if (state.settingsApp && displayedChatKey !== store.getChatKey()) return refresh('switch');
        if (action === 'app-settings' && appPrompts[state.app]) {
            state.settingsScroll = contentEl.querySelector('.tp-scroll')?.scrollTop || 0;
            state.settingsApp = state.app;
            state.pendingPresetName = null;
            state.app = 'settings';
            state.settingsTab = 'read';
            state.scrollRequest = 'top';
            state.worldbookFilter = '';
            state.pickedBooksOnly = false;
            state.presetPicks = null;
            state.presetChanged = false;
            state.promptKey = '';
            return render();
        }
        if (action === 'settings-save') {
            const settings = editedSettings();
            if (settings.chatPresetMode === 'picked' && (state.presetChanged || !settings.chatPresetSnapshot.length)) {
                return savePresetSnapshot();
            }
            appSettings.saveAll(state.settingsApp);
            return announce('已保存，其他角色卡也会沿用');
        }
        if (action === 'settings-back') {
            if (!state.settingsApp) return openApp(state.settingsReturn);
            state.app = state.settingsApp;
            state.settingsApp = '';
            state.scrollRequest = state.settingsScroll;
            state.worldbookFilter = '';
            state.pickedBooksOnly = false;
            return render();
        }
        if (action === 'prompt-reset-all' || action === 'prompt-cancel') {
            contentEl.querySelector('[data-reset-confirm]').hidden = action === 'prompt-cancel';
            return;
        }
        if (action === 'prompt-confirm') {
            appSettings.resetPrompts(state.settingsApp);
            announce('已恢复本应用全部默认提示词');
            return render();
        }
        if (action === 'prompt-reset') {
            savePrompt(id, '');
            announce('当前条目已恢复默认');
            return render();
        }
        if (action === 'reply-auto') {
            saveSetting('appReplyLimitSet', false);
            return render();
        }
        if (action === 'avatar-edit') return avatars.open(target);
        if (action === 'avatar-close') return target.closest('.tp-avatar-sheet').remove();
        if (action === 'avatar-remove') return avatars.remove(target);
        if (action === 'avatar-import') return avatars.importLegacy(target);
        if (action.startsWith('yl-')) return ylg.click(target);
        if (action.startsWith('sg-')) return shop.click(target);
        if (action.startsWith('ms-')) return mcseas.click(target);
        if (action === 'zhihu-back') return showZhihu(state.zhihuId);
        if (action === 'zhihu-open') return openZhihuDetail(Number(id));
        if (action === 'zhihu-load') return openZhihuDetail(state.zhihuIndex);
        if (action === 'zhihu-list') {
            closeZhihuDetail();
            state.scrollRequest = state.zhihuListScroll;
            return render();
        }
        if (action === 'zhihu-stop-detail') {
            zhihuDetailController?.abort();
            zhihuDetailController = null;
            state.zhihuDetailError = '已停止生成';
            return render();
        }
        if (action === 'zhihu-comments') {
            state.zhihuCommentsOpen = !state.zhihuCommentsOpen;
            render();
            if (state.zhihuCommentsOpen) contentEl.querySelector('.tp-zhihu-stats').scrollIntoView({ block: 'start' });
            return;
        }
        if (action === 'zhihu-cancel-clear') {
            target.closest('details').open = false;
            return;
        }
        if (action === 'zhihu-clear') {
            if (displayedChatKey !== store.getChatKey()) return refresh('switch');
            const all = id === 'all';
            store.updateData(draft => {
                draft.zhihuQuestions = all ? [] : draft.zhihuQuestions.filter(item => item.id !== state.zhihuId);
            });
            if (all) state.zhihuId = '';
            else resetZhihu();
            state.scrollRequest = 'top';
            render();
            return announce(all ? '已清空本聊天的知乎问题缓存' : '已删除本题');
        }
        if (action === 'zhihu-edit') return showZhihu(state.zhihuId, true);
        if (action === 'zhihu-retry') return requestZhihuDiscussion();
        if (action === 'zhihu-stop') {
            zhihuController?.abort();
            zhihuController = null;
            return render();
        }
        if (action === 'zhihu-vote') {
            store.updateData(draft => {
                const question = draft.zhihuQuestions.find(item => item.id === state.zhihuId);
                const answer = question?.answers[Number(id)];
                if (answer) answer.upvoted = !answer.upvoted;
            });
            render();
            return;
        }
        if (action === 'lore-connect' || action === 'zhihu-connect' || action === 'mcseas-connect' || action === 'news-connect' || action === 'shop-connect' || action === 'forum-connect') {
            openApp('settings');
            return;
        }
        if (action.startsWith('news-')) return news.click(target);
        if (action === 'lore-back') return showLorePage();
        if (action === 'lore-settings') return showLorePage('options');
        if (action === 'lore-sessions') return showLorePage('sessions');
        if (action === 'lore-new' || action === 'lore-resume' || action === 'lore-clear') {
            if (loreController) return;
            if (action === 'lore-clear' && state.loreConfirm !== 'clear') {
                state.loreConfirm = 'clear';
                render();
                return;
            }
            if (action === 'lore-new' && !data.loreMessages.length) {
                showLorePage();
                return announce('当前已是空白对话');
            }
            const resume = action === 'lore-resume';
            const archive = action !== 'lore-clear' && data.loreMessages.length > 0;
            if (resume && !data.loreArchives[Number(id)]) return;
            store.updateData(draft => {
                const next = resume ? draft.loreArchives.splice(Number(id), 1)[0] : [];
                if (archive) draft.loreArchives.unshift(draft.loreMessages);
                draft.loreMessages = next;
            });
            // Mirror archive order in memory so unsent text never enters saved history.
            const nextDraft = resume ? state.loreArchiveDrafts.splice(Number(id), 1)[0] : state.loreBlankDraft;
            if (archive) state.loreArchiveDrafts.unshift(state.loreDraft);
            if (!data.loreMessages.length) state.loreBlankDraft = state.loreDraft;
            if (!resume) state.loreBlankDraft = '';
            state.loreDraft = nextDraft || '';
            state.loreError = '';
            showLorePage();
            return;
        }
        if (action === 'lore-delete' || action === 'lore-retry') {
            const index = Number(id);
            const message = data.loreMessages[index];
            if (loreController || !message) return;
            if (action === 'lore-retry') {
                if (!message.detached && message.role === 'assistant') void askLore(data.loreMessages[index - 1].content, index);
                return;
            }
            if (state.loreConfirm !== id) {
                state.loreConfirm = id;
                render();
                return;
            }
            store.updateData(draft => {
                if (!message.detached) {
                    const partner = index + (message.role === 'user' ? 1 : -1);
                    draft.loreMessages[partner].detached = true;
                }
                draft.loreMessages.splice(index, 1);
            });
            state.loreConfirm = '';
            render();
            announce(message.detached ? '已删除该条' : '已删除该条，剩余单条只保留展示');
            return;
        }
        if (action === 'lore-example') {
            const input = contentEl.querySelector('textarea[name="question"]');
            if (!input.value.trim()) {
                state.loreDraft = target.textContent.trim();
                input.value = state.loreDraft;
            }
            input.focus();
            return;
        }
        if (action === 'lore-stop') {
            stopLore();
            render();
            return;
        }
        if (action === 'lore-copy' || action === 'lore-copy-all') {
            const message = data.loreMessages[Number(id)];
            if (message?.role !== 'assistant') return;
            const manual = () => announce('请选中或长按正文复制');
            if (!navigator.clipboard?.writeText) return manual();
            const full = action === 'lore-copy-all';
            const text = full ? message.content : loreBody(message.content);
            navigator.clipboard.writeText(text).then(() => announce(full ? '完整条目已复制' : '正文已复制'), manual);
            return;
        }
        if (action === 'sms-open' || action === 'sms-list') {
            hideSmsNotice();
            state.smsId = id || '';
            if (id) store.updateData(draft => {
                const sms = draft.smsInbox.find(item => item.id === id);
                if (sms) sms.read = true;
            });
            openApp('sms');
            return;
        }
        if (action === 'sms-copy' || action === 'sms-return') {
            const sms = data.smsInbox.find(item => item.id === state.smsId);
            if (!sms) return;
            if (action === 'sms-copy') {
                const copy = navigator.clipboard?.writeText(sms.code);
                if (!copy) return announce('请长按验证码复制');
                copy.then(() => announce('验证码已复制'), () => announce('请长按验证码复制'));
                return;
            }
            if (validSms(data, sms) && sms.prepared && !state.verifying) {
                state.login = {
                    name: sms.name, identity: sms.identity, code: sms.code,
                    quick: sms.prepared.initialCents === null,
                    balance: sms.prepared.initialCents === null ? '' : yuan(sms.prepared.initialCents),
                };
                state.accountPage = 'login';
                state.accountError = '';
                state.verifying = false;
            }
            openApp('chat');
            return;
        }
        if (action === 'wx-dismiss') {
            state.loginFailed = false;
            return render();
        }
        if (action === 'wx-scope') return openLoginScope();
        if (action === 'wx-scope-done') {
            const scope = state.loginScope;
            if (scope.mode === 'range' && scope.start > scope.end) return announce('起始楼不能晚于结束楼');
            state.accountPage = 'login';
            state.scrollRequest = 'top';
            return render();
        }
        if (action === 'wx-stickers') {
            const editor = target.form.querySelector('[name="text"], [name="body"], [name="message"]');
            if (!editor || editor.disabled) return;
            editor.dataset.stickerEditor = '';
            return target.closest('.tp-app').insertAdjacentHTML('beforeend', stickers.panel());
        }
        if (action === 'wx-sticker-tab' || action === 'wx-sticker-manage') {
            const managing = action === 'wx-sticker-manage' && target.dataset.managing !== 'true';
            target.closest('.wx-sticker-sheet').outerHTML = stickers.panel(target.dataset.kind || 'custom', managing);
            return;
        }
        if (action === 'wx-sticker-remove') return stickers.remove(target);
        if (action === 'wx-sticker-close' || action === 'wx-sticker-add') {
            const editor = contentEl.querySelector('[data-sticker-editor]');
            target.closest('.wx-sticker-sheet').remove();
            if (!editor) return;
            delete editor.dataset.stickerEditor;
            if (action === 'wx-sticker-add') insertEditorText(editor, `[表情包：${target.dataset.name}]`);
            return;
        }
        if (action === 'wx-update') return void updateWechat();
        if (action === 'wx-wallet' || action === 'wallet-back') {
            state.accountPage = action === 'wx-wallet' ? 'wallet' : '';
            state.scrollRequest = 'top';
            return render();
        }
        if (action === 'wx-borrow' || action === 'wx-cancel-pay') {
            const payment = state.payment;
            state.payment = null;
            target.closest('.wx-overlay')?.remove();
            if (action === 'wx-borrow' && payment?.groupId && payment.groupId === openGroup()?.id
                && payment.balance === account().balanceCents) return sendPacket(payment.options, true);
            if (action === 'wx-borrow' && payment && !payment.groupId && payment.peer === resolveActiveWechatPeer().name
                && payment.balance === account().balanceCents) {
                return sendPhoneMessage(payment.message.text, payment.message, true);
            }
            return contentEl.querySelector('[name="amount"]')?.focus();
        }
        if (action === 'wx-request') return void requestLoginCode();
        if (action === 'wx-example') return showLogin(getContext().tidePreviewIdentities[Number(id)]);
        if (action === 'wx-refill') return showLogin(data.wechatAccounts.find(item => item.name === state.login.name));
        if (action === 'wx-select') {
            const existing = data.wechatAccounts.find(item => item.name === id && item.identity);
            return showLogin(existing, !!existing);
        }
        if (['wx-accounts', 'wx-back', 'wx-logout'].includes(action)) {
            if (action === 'wx-logout') {
                store.updateData(draft => { draft.activeWechatName = ''; });
            }
            resetWechat();
            if (action === 'wx-accounts') state.accountPage = 'accounts';
            openApp('chat');
            return;
        }
        if (action === 'wx-tab') {
            const tab = target.dataset.tab;
            if (['chats', 'contacts', 'moments', 'me'].includes(tab)) {
                state.wechatTab = tab;
                state.wechatPeerKey = '';
                state.wechatPlusOpen = false;
                state.wechatComposerKind = '';
                state.scrollRequest = 'top';
                render();
            }
            return;
        }
        if (action === 'wx-mention') return mention(target.dataset.name);
        if (action === 'wx-dialog-close') return target.closest('.wx-group-dialog')?.remove();
        if (action === 'wx-group-info' || action === 'wx-invite' || action === 'wx-new-group') {
            state.accountPage = { 'wx-group-info': 'group-info', 'wx-invite': 'group-invite', 'wx-new-group': 'group-create' }[action];
            state.scrollRequest = 'top';
            return render();
        }
        if (action === 'wx-cancel-group' || action === 'wx-group-back') {
            state.accountPage = state.accountPage === 'group-invite' ? 'group-info' : '';
            state.scrollRequest = action === 'wx-group-back' ? 'chat-bottom' : 'top';
            return render();
        }
        if (action === 'wx-member') return showGroupDialog(groupViews.member(openGroup(), account().name, target.dataset.name));
        if (action === 'wx-group-edit') return showGroupDialog(groupViews.edit(openGroup(), account().name, target.dataset.kind, target.dataset.name));
        if (action === 'wx-packet-open') {
            const group = openGroup();
            if (group.members.length < 2) return announce('请先邀请其他群成员');
            return showGroupDialog(groupViews.packetForm(group, account().balanceCents));
        }
        if (action === 'wx-packet-detail' || action === 'wx-packet-claim') {
            if (action === 'wx-packet-claim') {
                const groupId = openGroup().id;
                try {
                    const cents = store.updateData(draft => claimGroupPacket(draft, groupId, id));
                    render();
                    announce(`已领取 ¥${yuan(cents)}`);
                } catch (error) { return announce(error.message); }
            }
            const message = openGroup().messages.find(item => item.id === id);
            if (message?.packet) showGroupDialog(groupViews.packetDetail(message, account().name));
            return;
        }
        if (action === 'wx-open-peer') {
            const peerKey = target.dataset.peer || MAIN_WECHAT_PEER_KEY;
            if (state.wechatPeerKey !== peerKey) state.wechatDraft = '';
            state.wechatPeerKey = peerKey;
            if (conversationUnread()) store.updateData(clearConversationUnread);
            state.wechatPlusOpen = false;
            state.wechatComposerKind = '';
            state.chatShowAll = false;
            state.scrollRequest = 'chat-bottom';
            render();
            return;
        }
        if (action === 'wx-close-peer') {
            state.wechatPeerKey = '';
            state.wechatPlusOpen = false;
            state.wechatComposerKind = '';
            state.scrollRequest = 'top';
            render();
            return;
        }
        if (action === 'toggle-wx-plus') {
            state.wechatPlusOpen = !state.wechatPlusOpen;
            if (!state.wechatPlusOpen) state.wechatComposerKind = '';
            state.scrollRequest = 'chat-bottom';
            render();
            return;
        }
        if (action === 'open-wx-special') {
            const kind = target.dataset.kind || '';
            if (['voice', 'redpacket', 'transfer'].includes(kind)) {
                state.wechatComposerKind = state.wechatComposerKind === kind ? '' : kind;
                state.scrollRequest = 'chat-bottom';
                render();
            }
            return;
        }
        if (action === 'close-wx-special') {
            state.wechatComposerKind = '';
            render();
            return;
        }
        if (action === 'send-wx-pat') {
            patWechat(target.dataset.name || resolveActiveWechatPeer().name);
            return;
        }
        if (action === 'toggle-wx-claim') {
            const peer = resolveActiveWechatPeer();
            try {
                store.updateData(draft => receive(draft, getContext(), peer.name, id));
                render();
                announce('已存入微信余额');
            } catch (error) { announce(error.message); }
            return;
        }
        if (action === 'open-wx-contact-modal') {
            state.editingWechatContactId = '';
            state.wechatContactModal = true;
            render();
            return;
        }
        if (action === 'edit-wx-contact') {
            state.editingWechatContactId = id || '';
            state.wechatContactModal = true;
            render();
            return;
        }
        if (action === 'close-wx-contact-modal') {
            state.wechatContactModal = false;
            state.editingWechatContactId = '';
            render();
            return;
        }
        if (action === 'wx-friend') {
            state.wechatFriend = {
                key: target.dataset.peer, scroll: contentEl.querySelector('.tp-scroll').scrollTop,
                expanded: false, confirmDelete: false,
            };
            state.scrollRequest = 'top';
            return render();
        }
        if (action === 'wx-friend-info') {
            state.wechatFriend.expanded = !state.wechatFriend.expanded;
            render();
            if (event.detail === 0) {
                contentEl.querySelector('[data-action="wx-friend-info"]').focus({ preventScroll: true });
            }
            return;
        }
        if (action === 'delete-wx-contact' || action === 'wx-cancel-delete') {
            const confirm = action === 'delete-wx-contact';
            state.wechatFriend.confirmDelete = confirm;
            render();
            const focus = confirm ? 'wx-cancel-delete' : 'delete-wx-contact';
            return contentEl.querySelector(`[data-action="${focus}"]`).focus({ preventScroll: true });
        }
        if (action === 'wx-friend-back' || action === 'wx-confirm-delete') {
            const friend = state.wechatFriend;
            if (action === 'wx-confirm-delete' && friend.confirmDelete) {
                const peer = collectWechatPeers().byKey.get(friend.key);
                if (peer) {
                    updateAccount(current => removeWechatFriend(current, getContext(), peer.name));
                    state.wechatDraft = '';
                    announce(`已删除好友“${peer.name}”`);
                }
            }
            state.scrollRequest = friend.scroll;
            state.wechatFriend = null;
            return render();
        }
        if (action === 'toggle-moment-composer') {
            state.momentComposerOpen = !state.momentComposerOpen;
            render();
            return;
        }
        if (action === 'toggle-moment-comment') {
            state.momentCommentId = state.momentCommentId === id ? '' : (id || '');
            render();
            return;
        }
        if (action === 'toggle-wx-profile-edit') {
            state.editingWechatProfile = !state.editingWechatProfile;
            render();
            return;
        }
        if (action === 'settings-tab') {
            const tab = target.dataset.tab;
            if (['connection', 'read', 'preset', 'prompt', 'reply', 'appearance'].includes(tab)) {
                state.settingsTab = tab;
                state.scrollRequest = 'top';
                render();
            }
            return;
        }
        if (action === 'refresh-worldbooks') {
            void ensureWorldbookCatalog({ force: true });
            return;
        }
        if (action === 'fetch-models') {
            void refreshProviderModels();
            return;
        }
        if (action === 'save-archive') {
            const name = String(state.archiveName || '').trim().slice(0, 80);
            if (!name) {
                announce('先给连接存档起个名字');
                return;
            }
            const settings = getSettings();
            const archive = {
                name,
                apiUrl: settings.chatApiUrl,
                apiKey: settings.chatApiKey,
                model: settings.chatModel,
                viaBackend: settings.chatViaBackend === true,
                rawUrl: settings.chatRawUrl === true,
            };
            const next = (settings.chatArchives || []).filter(item => item.name !== name);
            next.unshift(archive);
            store.updateSettings({ chatArchives: next.slice(0, 30) });
            state.archiveName = '';
            state.confirmArchiveDelete = '';
            render();
            announce(`已保存连接“${name}”`);
            return;
        }
        if (action === 'load-archive') {
            const name = target.dataset.name || '';
            const archive = (getSettings().chatArchives || []).find(item => item.name === name);
            if (!archive) {
                announce('这份连接存档已不存在');
                return;
            }
            store.updateSettings({
                chatConnectionMode: 'direct',
                chatApiUrl: archive.apiUrl,
                chatApiKey: archive.apiKey,
                chatModel: archive.model,
                chatViaBackend: archive.viaBackend === true,
                chatRawUrl: archive.rawUrl === true,
            });
            state.models = [];
            state.modelError = '';
            state.confirmArchiveDelete = '';
            render();
            announce(`已加载连接“${name}”`);
            return;
        }
        if (action === 'delete-archive') {
            const name = target.dataset.name || '';
            if (state.confirmArchiveDelete !== name) {
                state.confirmArchiveDelete = name;
                render();
                announce('再点一次，确认删除这份连接存档');
                return;
            }
            store.updateSettings({
                chatArchives: (getSettings().chatArchives || []).filter(item => item.name !== name),
            });
            state.confirmArchiveDelete = '';
            render();
            announce(`已删除连接“${name}”`);
            return;
        }
        if (action === 'worldbook-prune') {
            const source = editingLoginScope() ? state.loginScope : editedSettings();
            const selection = [];
            for (const item of source.worldbookSelection) {
                const book = state.worldbooks.find(row => row.name === item.name);
                if (!book) continue;
                const valid = new Set(book.entries.map(entry => entry.uid));
                const entries = item.entries.filter(uid => valid.has(uid));
                if (entries.length) selection.push({ name: item.name, entries });
            }
            if (editingLoginScope()) state.loginScope.worldbookSelection = selection;
            else saveSetting('worldbookSelection', selection);
            return render();
        }
        if (action === 'picked-books') {
            state.pickedBooksOnly = !state.pickedBooksOnly;
            return render();
        }
        if (action === 'picked-entries') {
            const editor = state.worldbookEditor;
            editor.pickedOnly = !editor.pickedOnly;
            state.scrollRequest = 'top';
            return render();
        }
        if (action === 'worldbook-open') return void openWorldbookEditor(target);
        if (action === 'worldbook-cancel') return closeWorldbookEditor(false);
        if (action === 'worldbook-confirm') return closeWorldbookEditor(true);
        if (action === 'worldbook-enabled' || action === 'worldbook-all' || action === 'worldbook-clear') {
            const { book, picked } = state.worldbookEditor;
            picked.clear();
            if (action !== 'worldbook-clear') {
                for (const entry of book.entries) {
                    if (action === 'worldbook-all' || entry.enabled) picked.add(entry.uid);
                }
            }
            return render();
        }
        if (action === 'pick-preset-items') return startMcseasPresetPick(editedSettings().chatPresetName);
        if (action === 'freeze-preset') {
            savePresetSnapshot();
            return;
        }
        if (action === 'reset-phone-prompt') {
            saveSetting('chatCustomSystemPrompt', '');
            render();
            announce('已清空微信私聊补充要求');
            return;
        }
        if (action === 'delete-phone-message') return confirmMessageDelete(id);
        if (action === 'wx-delete-confirm') {
            const group = openGroup();
            const peer = group ? '' : resolveActiveWechatPeer().name;
            try {
                store.updateData(data => deleteWechatConversation(data, getContext(), { id, peer, groupId: group?.id }));
                state.scrollRequest = 'chat-bottom';
                render();
                announce('对话已删除，点「更新」继续聊');
            } catch (error) { announce(error.message); }
            return;
        }
        if (action === 'toggle-chat-history') {
            state.chatShowAll = !state.chatShowAll;
            render();
            return;
        }
        if (action === 'like-moment') {
            updateAccount(current => {
                const item = current.moments.find(entry => entry.id === id);
                if (!item) return;
                item.liked = !item.liked;
                queueEvent(current, `${current.name} ${item.liked ? '赞了' : '取消赞'}${item.author}的朋友圈「${item.text.slice(0, 48)}」`);
            });
            render();
            return;
        }
        if (action === 'delete-moment') {
            updateAccount(current => {
                const post = current.moments.find(item => item.id === id);
                if (post) queueEvent(current, `${current.name} 删除了动态「${post.text.slice(0, 48)}」`);
                current.moments = current.moments.filter(entry => entry.id !== id);
            });
            render();
            announce('动态已删除');
            return;
        }
        if (action === 'set-theme') {
            const value = target.dataset.value;
            if (!THEMES.some(theme => theme.id === value)) return;
            store.updateSettings({ theme: value });
            render();
            announce(`已换成${THEMES.find(theme => theme.id === value).label}主题`);
            return;
        }
        if (action === 'set-accent') {
            const value = target.dataset.value;
            if (!ACCENTS.some(accent => accent.id === value)) return;
            store.updateSettings({ accent: value });
            render();
            return;
        }
        if (action === 'reset-position') {
            const reset = { x: null, y: null };
            store.updateSettings({ position: reset, launcherPosition: reset });
            state.position = null;
            applyPosition(reset);
            applyLauncherPosition(reset);
            announce('手机和悬浮球已经回到默认位置');
            return;
        }
        if (action === 'clear-data') {
            if (!state.confirmReset) {
                state.confirmReset = true;
                render();
                announce('再点一次就会清空这段故事里的手机数据');
                clearTimeout(resetConfirmTimer);
                resetConfirmTimer = setTimeout(() => {
                    if (!state.confirmReset) return;
                    state.confirmReset = false;
                    if (state.open && state.app === 'settings') render();
                }, 4500);
                return;
            }
            clearTimeout(resetConfirmTimer);
            state.confirmReset = false;
            mcseas.reset();
            news.reset();
            resetZhihu();
            resetLore();
            resetWechat();
            shop.reset();
            ylg.reset();
            store.resetData();
            openApp('home');
            announce('本聊天的手机数据已经清空');
        }
    }

    function cancelAvatarPress() {
        if (!avatarPress) return;
        clearTimeout(avatarPress.timer);
        avatarPress = null;
    }

    function handlePointerDown(event) {
        if (drag || event.button !== 0 || !event.isPrimary) return;
        const avatar = event.target.closest?.('.wx-tap-avatar');
        if (avatar && !state.updating) {
            cancelAvatarPress();
            avatarPress = {
                avatar, id: event.pointerId, x: event.clientX, y: event.clientY,
                timer: setTimeout(() => {
                    avatarPress = null;
                    lastAvatarTap = null;
                    if (avatar.isConnected && state.open && avatar.matches('.wx-hold-avatar')) mention(avatar.dataset.name);
                }, 480),
            };
            avatar.setPointerCapture(event.pointerId);
            return;
        }
        const handle = event.target.closest?.('.tp-launcher, [data-drag-handle]');
        if (!handle) return;
        const movingBall = handle === launcher;
        if (movingBall) {
            if (state.open) return;
            suppressLauncherClick = false;
        } else {
            if (isMobile() || event.target.closest('button, input, textarea, select')) return;
            phoneEl.dataset.dragging = 'true';
            event.preventDefault();
        }
        const element = movingBall ? launcher : phoneEl;
        drag = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            originX: element.offsetLeft,
            originY: element.offsetTop,
            handle,
        };
        handle.setPointerCapture(event.pointerId);
    }

    function handlePointerMove(event) {
        if (avatarPress?.id === event.pointerId && Math.hypot(event.clientX - avatarPress.x, event.clientY - avatarPress.y) > 9) {
            cancelAvatarPress();
        }
        if (!drag || event.pointerId !== drag.pointerId) return;
        const dx = event.clientX - drag.startX;
        const dy = event.clientY - drag.startY;
        const position = { x: drag.originX + dx, y: drag.originY + dy };
        if (drag.handle === launcher) {
            if (!suppressLauncherClick && Math.hypot(dx, dy) < 5) return;
            suppressLauncherClick = true;
            launcher.dataset.dragging = 'true';
            applyLauncherPosition(position);
            return;
        }
        applyPosition(position);
    }

    function handlePointerUp(event) {
        if (avatarPress?.id === event.pointerId) {
            const { avatar } = avatarPress;
            cancelAvatarPress();
            if (event.type !== 'pointerup' || !avatar.isConnected || !state.open) return;
            if (lastAvatarTap?.avatar === avatar && event.timeStamp - lastAvatarTap.time < 360) {
                lastAvatarTap = null;
                patWechat(avatar.dataset.name);
            } else {
                lastAvatarTap = { avatar, time: event.timeStamp };
            }
            return;
        }
        if (!drag || event.pointerId !== drag.pointerId) return;
        const { handle } = drag;
        drag = null;
        if (handle === launcher) {
            delete launcher.dataset.dragging;
            if (!suppressLauncherClick) {
                // Touch browsers can omit the click on the first tap after dragging.
                if (event.type === 'pointerup' && event.pointerType === 'touch' && !state.open) open();
                return;
            }
            // Save the visible, clamped location only after a completed drag.
            if (event.type === 'pointerup') {
                store.updateSettings({ launcherPosition: { x: launcher.offsetLeft, y: launcher.offsetTop } });
            }
            applyLauncherPosition(getSettings().launcherPosition);
            return;
        }
        delete phoneEl.dataset.dragging;
        if (state.position) store.updateSettings({ position: { ...state.position } });
    }

    function handleKeydown(event) {
        if (state.open && ['Enter', ' '].includes(event.key) && shadow.activeElement?.matches('.wx-tap-avatar')) {
            event.preventDefault();
            const avatar = shadow.activeElement;
            if (event.repeat) return;
            if (avatar.matches('.wx-hold-avatar') && !event.shiftKey) mention(avatar.dataset.name);
            else patWechat(avatar.dataset.name);
            return;
        }
        if (event.key === 'Enter' && !event.isComposing && !event.shiftKey && !isMobile()) {
            const editor = shadow?.activeElement;
            if (state.open && editor?.matches('.ms-compose textarea')) {
                event.preventDefault();
                if (!event.repeat) editor.form.requestSubmit();
                return;
            }
        }
        if (event.key === 'Escape' && state.open) {
            if (state.worldbookEditor) return closeWorldbookEditor(false);
            if (state.app === 'settings' && state.settingsApp) {
                shadow.activeElement?.blur();
                return contentEl.querySelector('[data-action="settings-back"]').click();
            }
            const portrait = contentEl.querySelector('.tp-avatar-sheet');
            if (portrait) return portrait.remove();
            const sheet = contentEl.querySelector('[data-action="wx-sticker-close"]');
            if (sheet) return sheet.click();
            const dialog = contentEl.querySelector('[data-action="wx-dialog-close"]');
            if (dialog && !state.payment) return dialog.click();
            const popover = contentEl.querySelector('.wx-popover[open]');
            if (popover) {
                popover.open = false;
                return;
            }
            if (state.app === 'shop' && contentEl.querySelector('.sg-mask')) {
                return contentEl.querySelector('[data-action="sg-cancel"]').click();
            }
            if (state.wechatFriend?.confirmDelete) {
                state.wechatFriend.confirmDelete = false;
                return render();
            }
            if (state.payment || state.loginFailed) {
                state.payment = null;
                state.loginFailed = false;
                return render();
            }
            if (state.wechatContactModal) {
                state.wechatContactModal = false;
                state.editingWechatContactId = '';
                render();
                return;
            }
            close();
        }
    }

    function handleResize() {
        if (!state.open || isMobile()) return;
        applyPosition(state.position || getSettings().position, false);
    }

    function handleImageError(event) {
        if (event.target?.tagName === 'IMG' && event.target.closest?.('.tp-contact-avatar, .tp-wx-avatar')) {
            event.target.style.display = 'none';
        }
    }

    function mount(parent) {
        if (host) return true;
        if (!parent) return false;
        disposed = false;
        try {
            host = document.createElement('div');
            host.id = 'tide-phone-root';
            host.style.cssText = 'position:fixed;inset:0;z-index:2147482500;pointer-events:none;';
            shadow = host.attachShadow({ mode: 'open' });
            const base = document.createElement('style');
            base.textContent = ':host{all:initial}';
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = new URL('../style.css', import.meta.url).href;
            const shell = document.createElement('div');
            shell.innerHTML = `
                <div class="tp-layer" data-open="false" data-motion="true">
                    <button class="tp-launcher tp-ball" type="button" data-action="open" aria-label="打开酷狗手机" title="轻点打开，按住拖动">
                        <span class="tp-launcher-halo" aria-hidden="true"></span>
                        ${launcherIcon()}
                    </button>
                    <section class="tp-phone" role="dialog" aria-label="酷狗手机" aria-modal="false" aria-hidden="true" inert tabindex="-1">
                        <div class="tp-bezel">
                            <div class="tp-screen" data-theme="abyss" data-accent="coral">
                                <div class="tp-backdrop" aria-hidden="true">
                                    <span class="tp-orb orb-one"></span>
                                    <span class="tp-orb orb-two"></span>
                                    <span class="tp-grain"></span>
                                    <video class="tp-wallpaper" muted loop playsinline preload="none" disablepictureinpicture></video>
                                </div>
                                <header class="tp-status" data-drag-handle>
                                    <span class="tp-status-time"></span>
                                    <svg class="tp-resonance" viewBox="0 0 112 24" fill="currentColor" aria-hidden="true">
                                        <path d="M0 12 35 11 40 6 41 16 45 3 47 14 51 9 56 0 59 14 64 5 66 16 71 7 73 11 112 12 74 13 70 18 69 11 65 21 63 12 59 17 56 24 53 10 48 19 46 11 41 20 39 12 36 13Z"/>
                                        <path d="m8 12 3-3 3 3-3 3Zm90 0 3-3 3 3-3 3Z"/>
                                    </svg>
                                    <div class="tp-status-right">
                                        <span class="tp-signal" aria-hidden="true"><i></i><i></i><i></i></span>
                                        <button class="tp-status-close" type="button" data-action="close" aria-label="收起手机" title="收起为悬浮球">${icon('minimize')}</button>
                                    </div>
                                </header>
                                <main class="tp-content"></main>
                                <div class="tp-toast" role="status" aria-live="polite" data-show="false"></div>
                                <div class="tp-indicator" aria-hidden="true"></div>
                            </div>
                        </div>
                    </section>
                </div>
            `;
            const shellLayer = shell.firstElementChild;
            shadow.append(base, link, shellLayer);
            parent.appendChild(host);
            layer = shellLayer;
            launcher = shadow.querySelector('.tp-launcher');
            phoneEl = shadow.querySelector('.tp-phone');
            screenEl = shadow.querySelector('.tp-screen');
            wallpaper = shadow.querySelector('.tp-wallpaper');
            contentEl = shadow.querySelector('.tp-content');
            toastEl = shadow.querySelector('.tp-toast');
            statusTimeEl = shadow.querySelector('.tp-status-time');

            mobileQuery = typeof matchMedia === 'function' ? matchMedia('(max-width: 720px)') : { matches: false };
            if (mobileQuery.addEventListener) {
                const onQuery = () => {
                    applyAppearance();
                    if (state.open) applyPosition(state.position, false);
                };
                mobileQuery.addEventListener('change', onQuery);
                cleanup.push(() => mobileQuery.removeEventListener('change', onQuery));
            }

            track(shadow, 'click', handleClick);
            track(shadow, 'submit', event => { void handleSubmit(event); });
            track(shadow, 'change', handleChange);
            track(shadow, 'input', handleInput);
            // A tap opens on pointerup. Block the follow-up click from hitting the app beneath it.
            track(launcher, 'touchend', event => event.preventDefault(), { passive: false });
            track(shadow, 'pointerdown', handlePointerDown);
            track(shadow, 'contextmenu', event => {
                if (event.target.closest?.('.wx-tap-avatar')) event.preventDefault();
            });
            track(shadow, 'pointermove', handlePointerMove);
            track(shadow, 'pointerup', handlePointerUp);
            track(shadow, 'pointercancel', handlePointerUp);
            track(shadow, 'lostpointercapture', handlePointerUp);
            track(shadow, 'error', handleImageError, true);
            track(document, 'keydown', handleKeydown);
            track(document, 'visibilitychange', syncWallpaper);
            track(window, 'resize', handleResize);

            clockTimer = setInterval(updateClock, 30_000);
            cleanup.push(() => clearInterval(clockTimer));
            applyAppearance();
            updateClock();
            state.position = getSettings().position || null;
            applyLauncherPosition(getSettings().launcherPosition);
            return true;
        } catch (error) {
            console.error('[酷狗手机] 挂载失败', error);
            dispose();
            return false;
        }
    }

    function dispose() {
        if (disposed) return;
        cancelAvatarPress();
        disposed = true;
        shop.reset();
        ylg.reset();
        mcseas.reset();
        news.reset();
        resetZhihu();
        resetLore();
        lifeController?.abort();
        clearTimeout(smsTimer);
        clearTimeout(toastTimer);
        clearTimeout(resetConfirmTimer);
        clearInterval(clockTimer);
        for (const off of cleanup.splice(0)) {
            try { off(); } catch { /* ignore */ }
        }
        if (wallpaper?.src) {
            wallpaper.pause();
            wallpaper.removeAttribute('src');
            wallpaper.load();
        }
        host?.remove();
        drag = null;
        suppressLauncherClick = false;
        launcher = null;
        host = null;
        shadow = null;
        layer = null;
        phoneEl = null;
        contentEl = null;
        state.open = false;
    }

    return {
        mount,
        open,
        close,
        toggle,
        refresh,
        dispose,
        isOpen: () => state.open,
    };
}
