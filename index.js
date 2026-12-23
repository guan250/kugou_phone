import { createStore } from './src/store.js';
import { createTidePhone } from './src/ui.js';

const VERSION = '0.30.0';
const MENU_ID = 'tide-phone-menu-entry';

let active = false;
let store = null;
let phone = null;
let subscriptions = [];
let menuObserver = null;
let retryTimer = 0;
let publicApi = null;
let messageRefreshTimer = 0;

function getContext() {
    return globalThis.SillyTavern?.getContext?.() || null;
}

function subscribe(context, name, handler) {
    const source = context?.eventSource;
    const event = context?.eventTypes?.[name] || name;
    if (typeof source?.on === 'function') {
        source.on(event, handler);
        return () => source.removeListener?.(event, handler);
    }
    if (typeof source?.addListener === 'function') {
        source.addListener(event, handler);
        return () => source.removeListener?.(event, handler);
    }
    return () => {};
}

function ensureMenuEntry() {
    if (!active || document.getElementById(MENU_ID)) return;
    const menu = document.getElementById('extensionsMenu');
    if (!menu) return;
    const entry = document.createElement('div');
    entry.id = MENU_ID;
    entry.className = 'list-group-item flex-container flexGap5 interactable';
    entry.setAttribute('role', 'button');
    entry.tabIndex = 0;
    entry.title = '打开酷狗手机';
    entry.innerHTML = '<div class="fa-solid fa-mobile-screen-button extensionsMenuExtensionButton"></div><span>酷狗手机</span>';
    entry.addEventListener('click', () => phone?.open('home'));
    entry.addEventListener('keydown', event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        phone?.open('home');
    });
    menu.appendChild(entry);
}

function watchMenu() {
    ensureMenuEntry();
    if (typeof MutationObserver !== 'function' || menuObserver) return;
    menuObserver = new MutationObserver(() => {
        if (!active) return;
        ensureMenuEntry();
    });
    menuObserver.observe(document.body, { childList: true, subtree: true });
}

function scheduleMessageRefresh() {
    clearTimeout(messageRefreshTimer);
    messageRefreshTimer = setTimeout(() => {
        messageRefreshTimer = 0;
        if (active) phone?.refresh('message');
    }, 120);
}

function bindHostEvents() {
    const context = getContext();
    if (!context) return;

    subscriptions.push(subscribe(context, 'CHAT_CHANGED', () => {
        if (!active) return;
        store?.syncChat(true);
        phone?.refresh('switch');
    }));
    subscriptions.push(subscribe(context, 'CHAT_LOADED', () => {
        if (!active) return;
        store?.syncChat(true);
        phone?.refresh('switch');
    }));
    for (const name of [
        'MESSAGE_RECEIVED',
        'MESSAGE_SENT',
        'MESSAGE_EDITED',
        'MESSAGE_DELETED',
        'MESSAGE_SWIPED',
        'CHARACTER_MESSAGE_RENDERED',
        'GENERATION_ENDED',
        'GENERATION_STOPPED',
    ]) {
        subscriptions.push(subscribe(context, name, scheduleMessageRefresh));
    }
}

function start() {
    if (active || typeof document === 'undefined' || !document.body) return active;
    const context = getContext();
    if (!context) return false;

    store = createStore({ getContext });
    phone = createTidePhone({
        store,
        getContext,
        version: VERSION,
    });
    if (!phone.mount(document.body)) {
        phone = null;
        store = null;
        return false;
    }

    active = true;
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    bindHostEvents();
    watchMenu();

    publicApi = Object.freeze({
        version: VERSION,
        open: app => phone?.open(app),
        close: () => phone?.close(),
        toggle: () => phone?.toggle(),
        refresh: () => phone?.refresh('manual'),
        home: () => phone?.open('home'),
    });
    globalThis.TidePhone = publicApi;

    if (store.getSettings().openOnStart) {
        phone.open('home', { focus: false });
    }
    return true;
}

function onPageHide(event) {
    stop();
    if (event?.persisted) window.addEventListener('pageshow', onPageShow);
}

function onPageShow(event) {
    if (event.persisted) tryStart();
}

function stop() {
    clearTimeout(retryTimer);
    retryTimer = 0;
    clearTimeout(messageRefreshTimer);
    messageRefreshTimer = 0;
    if (!active) return;
    active = false;
    for (const off of subscriptions.splice(0)) {
        try { off(); } catch { /* ignore */ }
    }
    menuObserver?.disconnect();
    menuObserver = null;
    document.getElementById(MENU_ID)?.remove();
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('pageshow', onPageShow);
    phone?.dispose();
    phone = null;
    store?.dispose();
    store = null;
    if (globalThis.TidePhone === publicApi) delete globalThis.TidePhone;
    publicApi = null;
}

function tryStart() {
    if (active) return;
    if (start()) return;
    clearTimeout(retryTimer);
    retryTimer = setTimeout(tryStart, 250);
}

export function activate() {
    tryStart();
}

export function enable() {
    tryStart();
}

export function disable() {
    stop();
}

export function cleanup() {
    stop();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', tryStart, { once: true });
} else {
    queueMicrotask(tryStart);
}
