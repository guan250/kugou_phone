import { catalog } from './shop-catalog.js';

export const DEFAULT_SHOP_STATE = Object.freeze({
    home: Object.freeze([]),
    results: Object.freeze([]),
    query: '',
    details: Object.freeze([]),
    cart: Object.freeze([]),
    orders: Object.freeze([]),
    threads: Object.freeze([]),
    outbox: Object.freeze([]),
    pendingUpdates: Object.freeze([]),
    notices: Object.freeze([]),
    recent: Object.freeze([]),
});

const MAX_ID_CHARS = 128;
const MAX_QUERY_CHARS = 120;
const MAX_CATEGORY_CHARS = 40;
const MAX_NAME_CHARS = 80;
const MAX_FEATURE_CHARS = 160;
const MAX_TITLE_CHARS = 180;
const MAX_DESCRIPTION_CHARS = 4000;
const MAX_SHOP_NAME_CHARS = 80;
const MAX_SKU_CHARS = 80;
const MAX_AUTHOR_CHARS = 40;
const MAX_COMMENT_CHARS = 1000;
const MAX_REVIEW_CHARS = 2000;
const MAX_THREAD_TEXT_CHARS = 4000;
const DEFAULT_SKU = '标准款';
const ORDER_STATUSES = new Set(['pending', 'paid', 'reviewed', 'refunded']);

function isObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function text(value, maxLength, fallback = '') {
    if (value === null || value === undefined) return fallback;
    return String(value).trim().slice(0, maxLength);
}

function timestamp(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? Math.round(number) : Date.now();
}

function nonNegativeTimestamp(value) {
    if (value === null || value === undefined || value === '') return 0;
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? Math.round(number) : 0;
}

function positiveCents(value) {
    let number = value;
    if (typeof value === 'string') {
        if (!value.trim()) return null;
        number = Number(value);
    }
    return typeof number === 'number' && Number.isSafeInteger(number) && number > 0 ? number : null;
}

function nonNegativeCents(value) {
    let number = value;
    if (typeof value === 'string') {
        if (!value.trim()) return null;
        number = Number(value);
    }
    return typeof number === 'number' && Number.isSafeInteger(number) && number >= 0 ? number : null;
}

function optionalCents(value, fallback = 0) {
    if (value === null || value === undefined) return fallback;
    return nonNegativeCents(value);
}

function quantity(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return 1;
    return Math.min(99, Math.max(1, Math.round(number)));
}

function rating(value) {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(value);
    if (!Number.isFinite(number)) return null;
    return Math.min(5, Math.max(1, Math.round(number)));
}

function cleanId(value) {
    return typeof value === 'string' ? value.trim().slice(0, MAX_ID_CHARS) : '';
}

function generatedId(seen, makeId) {
    let id;
    do {
        id = cleanId(makeId());
    } while (!id || seen?.has(id));
    seen?.add(id);
    return id;
}

function recordId(value, seen, makeId) {
    const id = cleanId(value);
    if (!id) return generatedId(seen, makeId);
    if (seen.has(id)) return null;
    seen.add(id);
    return id;
}

function normalizeProduct(value, { makeId, seen = null } = {}) {
    if (!isObject(value)) return null;
    const rawId = cleanId(value.id);
    let id;
    if (rawId) {
        if (seen?.has(rawId)) return null;
        seen?.add(rawId);
        id = rawId;
    } else {
        id = generatedId(seen, makeId);
    }
    const fallback = rawId ? catalog.get(rawId) : null;
    const priceCents = positiveCents(value.priceCents) ?? positiveCents(fallback?.priceCents);
    if (priceCents === null) return null;
    const title = text(value.title, MAX_TITLE_CHARS)
        || text(fallback?.title, MAX_TITLE_CHARS)
        || text(value.name, MAX_NAME_CHARS)
        || text(fallback?.name, MAX_NAME_CHARS);
    if (!title) return null;
    const name = text(value.name, MAX_NAME_CHARS)
        || text(fallback?.name, MAX_NAME_CHARS)
        || title;
    const category = text(value.category, MAX_CATEGORY_CHARS)
        || text(fallback?.category, MAX_CATEGORY_CHARS)
        || '其他';
    const feature = text(value.feature, MAX_FEATURE_CHARS)
        || text(fallback?.feature, MAX_FEATURE_CHARS);
    const description = text(value.description, MAX_DESCRIPTION_CHARS)
        || text(fallback?.description, MAX_DESCRIPTION_CHARS);
    const shop = text(value.shop, MAX_SHOP_NAME_CHARS)
        || text(fallback?.shop, MAX_SHOP_NAME_CHARS);
    const product = { id, category, name, feature, title };
    if (description) product.description = description;
    product.shop = shop;
    product.priceCents = priceCents;
    return product;
}

function normalizeProducts(value, makeId) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    const out = [];
    for (const item of value) {
        const product = normalizeProduct(item, { makeId, seen });
        if (product) out.push(product);
    }
    return out;
}

function normalizeLine(value, makeId) {
    if (!isObject(value)) return null;
    const id = cleanId(value.id) || generatedId(null, makeId);
    const product = normalizeProduct({ ...value, id }, { makeId });
    if (!product) return null;
    return {
        ...product,
        sku: text(value.sku, MAX_SKU_CHARS) || DEFAULT_SKU,
        quantity: quantity(value.quantity),
    };
}

function cartKey(line) {
    return JSON.stringify([line.id, line.sku]);
}

function mergeCartLine(cart, indexes, line) {
    const key = cartKey(line);
    const index = indexes.get(key);
    if (index === undefined) {
        indexes.set(key, cart.length);
        cart.push(line);
        return;
    }
    const current = cart[index];
    current.quantity = Math.min(99, current.quantity + line.quantity);
}

function normalizeDetails(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    const out = [];
    for (const item of value) {
        if (!isObject(item)) continue;
        const id = cleanId(item.id);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const skus = [];
        const seenSkus = new Set();
        if (Array.isArray(item.skus)) {
            for (const rawSku of item.skus) {
                if (!isObject(rawSku)) continue;
                const name = text(rawSku.name, MAX_SKU_CHARS);
                const priceCents = positiveCents(rawSku.priceCents);
                if (!name || priceCents === null || seenSkus.has(name)) continue;
                seenSkus.add(name);
                skus.push({ name, priceCents });
            }
        }
        const comments = [];
        if (Array.isArray(item.comments)) {
            for (const rawComment of item.comments) {
                if (!isObject(rawComment)) continue;
                const author = text(rawComment.author, MAX_AUTHOR_CHARS);
                const body = typeof rawComment.text === 'string' ? rawComment.text.trim() : '';
                const score = rating(rawComment.rating);
                if (!author || !body || score === null) continue;
                comments.push({ author, text: body, rating: score });
            }
        }
        if (!skus.length || !Array.isArray(item.comments) || typeof item.description !== 'string' || !item.description.trim()) continue;
        out.push({
            id,
            description: item.description.trim(),
            ...(item.copyStyle === 'catalog' ? { copyStyle: 'catalog' } : {}),
            skus,
            comments,
        });
    }
    return out;
}

function normalizeOrder(value, {
    makeId,
    seen,
    legacyPayer = '',
    legacyPaid = false,
} = {}) {
    if (!isObject(value)) return null;
    const id = recordId(value.id, seen, makeId);
    if (!id) return null;
    const totalCents = positiveCents(value.totalCents);
    if (totalCents === null) return null;
    const borrowedCents = optionalCents(value.borrowedCents);
    const balanceCents = optionalCents(value.balanceCents);
    const debtCents = optionalCents(value.debtCents);
    if (borrowedCents === null || balanceCents === null || debtCents === null) return null;

    const createdAt = timestamp(value.createdAt);
    const items = [];
    if (Array.isArray(value.items)) {
        for (const rawItem of value.items) {
            const line = normalizeLine(rawItem, makeId);
            if (line) items.push(line);
        }
    }
    const payer = text(value.payer, MAX_NAME_CHARS) || text(legacyPayer, MAX_NAME_CHARS);
    let paidAt = nonNegativeTimestamp(value.paidAt);
    let status = ORDER_STATUSES.has(value.status)
        ? value.status
        : legacyPaid || payer || paidAt > 0 ? 'paid' : 'pending';
    if (status !== 'pending' && !paidAt) paidAt = createdAt;

    const order = {
        id,
        createdAt,
        items,
        totalCents,
        borrowedCents,
        paidAt,
        payer,
        balanceCents,
        debtCents,
        status,
    };
    if (isObject(value.review)) {
        const score = rating(value.review.rating);
        if (score !== null) {
            order.review = {
                text: text(value.review.text, MAX_REVIEW_CHARS),
                rating: score,
            };
        }
    }
    const refundReason = text(value.refundReason, MAX_COMMENT_CHARS);
    if (refundReason) order.refundReason = refundReason;
    const refundedAt = nonNegativeTimestamp(value.refundedAt);
    if (refundedAt > 0) order.refundedAt = refundedAt;
    return order;
}

function normalizeOrders(value, makeId) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    const out = [];
    for (const item of value) {
        const order = normalizeOrder(item, { makeId, seen });
        if (order) out.push(order);
    }
    return out;
}

function normalizeThreads(value, makeId) {
    if (!Array.isArray(value)) return [];
    const out = [];
    for (const item of value) {
        if (!isObject(item)) continue;
        const product = normalizeProduct(item.product, { makeId });
        if (!product) continue;
        const messages = [];
        if (Array.isArray(item.messages)) {
            for (const rawMessage of item.messages) {
                if (!isObject(rawMessage)) continue;
                const role = rawMessage.role === 'user' || rawMessage.role === 'assistant'
                    ? rawMessage.role
                    : '';
                const body = text(rawMessage.text, MAX_THREAD_TEXT_CHARS);
                if (!role || !body) continue;
                messages.push({
                    role,
                    text: body,
                    createdAt: timestamp(rawMessage.createdAt),
                });
            }
        }
        out.push({
            shop: text(item.shop, MAX_SHOP_NAME_CHARS) || product.shop,
            product,
            messages,
        });
    }
    return out;
}

function normalizeNotices(value, makeId) {
    if (!Array.isArray(value)) return [];
    const notices = [];
    for (const entry of value) {
        const product = normalizeProduct(entry?.product, { makeId });
        const body = typeof entry?.text === 'string' ? entry.text.trim() : '';
        if (!product?.shop || !body) continue;
        if (!product.feature) product.feature = product.title;
        notices.push({ product, text: body });
        if (notices.length === 15) break;
    }
    return notices;
}

function normalizeOutbox(value, makeId) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    const out = [];
    for (const item of value) {
        if (!isObject(item)) continue;
        const body = text(item.text);
        if (!body) continue;
        let id = cleanId(item.id);
        if (!id || seen.has(id)) id = generatedId(seen, makeId);
        else seen.add(id);
        out.push({ id, text: body });
    }
    return out;
}

function migrateLegacy(source, legacyAccounts, makeId, state) {
    const accountNames = new Set();
    const indexes = new Map(state.cart.map((line, index) => [cartKey(line), index]));
    const orderIds = new Set(state.orders.map(order => order.id));
    const migratedOrders = [];
    for (const rawAccount of Array.isArray(legacyAccounts) ? legacyAccounts : []) {
        if (!isObject(rawAccount)) continue;
        const name = text(rawAccount.name, MAX_NAME_CHARS);
        if (!name || accountNames.has(name)) continue;
        accountNames.add(name);
        if (Array.isArray(rawAccount.shopCart)) {
            for (const rawLine of rawAccount.shopCart) {
                const line = normalizeLine(rawLine, makeId);
                if (line) mergeCartLine(state.cart, indexes, line);
            }
        }
        if (Array.isArray(rawAccount.shopOrders)) {
            for (const rawOrder of rawAccount.shopOrders) {
                const order = normalizeOrder(rawOrder, {
                    makeId,
                    seen: orderIds,
                    legacyPayer: name,
                    legacyPaid: true,
                });
                if (order) migratedOrders.push(order);
            }
        }
    }
    if (migratedOrders.length) {
        state.orders.push(...migratedOrders);
        state.orders.sort((left, right) => right.createdAt - left.createdAt);
    }
}

export function normalizeShopState(raw, legacyAccounts, makeId) {
    const source = isObject(raw) ? raw : {};
    const cart = [];
    const cartIndexes = new Map();
    if (Array.isArray(source.cart)) {
        for (const rawLine of source.cart) {
            const line = normalizeLine(rawLine, makeId);
            if (line) mergeCartLine(cart, cartIndexes, line);
        }
    }
    const state = {
        home: normalizeProducts(source.home, makeId),
        results: normalizeProducts(source.results, makeId),
        query: text(source.query, MAX_QUERY_CHARS),
        details: normalizeDetails(source.details),
        cart,
        orders: normalizeOrders(source.orders, makeId),
        threads: normalizeThreads(source.threads, makeId),
        outbox: normalizeOutbox(source.outbox, makeId),
        pendingUpdates: Array.isArray(source.pendingUpdates)
            ? source.pendingUpdates.filter(event => typeof event === 'string' && event.trim()) : [],
        notices: normalizeNotices(source.notices, makeId),
        recent: normalizeProducts(source.recent, makeId).slice(0, 8),
    };
    migrateLegacy(source, legacyAccounts, makeId, state);
    return state;
}
