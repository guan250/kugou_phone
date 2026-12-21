import { activeAccount } from './accounts.js';
import { makeId } from './store.js';
import { addLedger, normalizeWallet, spendBalance, yuan } from './wallet.js';

const MAX_QUANTITY = 99;

function isObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function cleanText(value) {
    return typeof value === 'string' ? value.trim() : '';
}

function validQuantity(value) {
    return Number.isInteger(value) && value >= 1 && value <= MAX_QUANTITY;
}

function lineKey(line) {
    return JSON.stringify([cleanText(line?.id), cleanText(line?.sku)]);
}

function shopState(data) {
    if (!isObject(data)) throw new Error('数据格式不正确');
    if (data.shop === undefined || data.shop === null) {
        return { cart: [], orders: [], outbox: [] };
    }
    if (!isObject(data.shop)) throw new Error('爽购数据格式异常');
    const cart = data.shop.cart ?? [];
    const orders = data.shop.orders ?? [];
    const outbox = data.shop.outbox ?? [];
    if (!Array.isArray(cart) || !Array.isArray(orders) || !Array.isArray(outbox)) {
        throw new Error('爽购数据格式异常');
    }
    return { cart, orders, outbox };
}

function ensureShop(data) {
    if (!isObject(data.shop)) data.shop = {};
    if (!Array.isArray(data.shop.cart)) data.shop.cart = [];
    if (!Array.isArray(data.shop.orders)) data.shop.orders = [];
    if (!Array.isArray(data.shop.outbox)) data.shop.outbox = [];
    return data.shop;
}

function normalizeLine(raw) {
    if (!isObject(raw)) throw new Error('商品信息格式不正确');
    const line = {
        id: cleanText(raw.id),
        title: cleanText(raw.title),
        name: cleanText(raw.name),
        shop: cleanText(raw.shop),
        category: cleanText(raw.category),
        feature: cleanText(raw.feature),
        priceCents: raw.priceCents,
        sku: cleanText(raw.sku),
        quantity: raw.quantity,
    };
    if (!line.id || !line.title || !line.name || !line.shop || !line.category || !line.feature || !line.sku) {
        throw new Error('商品快照不完整');
    }
    if (!Number.isSafeInteger(line.priceCents) || line.priceCents <= 0) {
        throw new Error('商品价格无效');
    }
    if (!validQuantity(line.quantity)) {
        throw new Error('购买数量必须是 1 至 99 的整数');
    }
    return line;
}

function buildItems(items) {
    if (!Array.isArray(items) || !items.length) throw new Error('请选择要购买的商品');
    const seen = new Set();
    const lines = [];
    let totalCents = 0;
    for (const raw of items) {
        const line = normalizeLine(raw);
        const key = lineKey(line);
        if (seen.has(key)) throw new Error('订单中存在重复商品规格');
        seen.add(key);
        const lineTotal = line.priceCents * line.quantity;
        if (!Number.isSafeInteger(lineTotal) || !Number.isSafeInteger(totalCents + lineTotal)) {
            throw new Error('订单金额过大，超出可处理范围');
        }
        totalCents += lineTotal;
        lines.push(line);
    }
    return { items: lines, totalCents };
}

function findOrder(orders, id) {
    const orderId = cleanText(id);
    if (!orderId) throw new Error('订单号不能为空');
    const order = orders.find(item => item?.id === orderId);
    if (!order) throw new Error('订单不存在');
    return order;
}

function appendOutbox(shop, text) {
    shop.outbox.push({ id: makeId(), text });
}

function formatItems(items) {
    return items.map(item => {
        const lineTotal = item.priceCents * item.quantity;
        return `- ${item.shop}｜${item.title}｜规格：${item.sku}｜单价：¥${yuan(item.priceCents)}｜数量：${item.quantity}｜小计：¥${yuan(lineTotal)}`;
    }).join('\n');
}

function checkedOrderItems(order) {
    const built = buildItems(order.items);
    if (!Number.isSafeInteger(order.totalCents) || order.totalCents <= 0) {
        throw new Error('订单金额异常');
    }
    if (built.totalCents !== order.totalCents) throw new Error('订单金额异常');
    return built.items;
}

function currentWechat(data) {
    return Array.isArray(data.wechatAccounts) ? activeAccount(data) : null;
}

function paymentText(order, items) {
    const balanceSpent = order.totalCents - order.borrowedCents;
    return [
        '【爽购 · 订单付款】',
        `订单号：${order.id}`,
        '商品：',
        formatItems(items),
        `合计：¥${yuan(order.totalCents)}`,
        `微信付款人：${order.payer}（本人微信扣款）`,
        `微信余额支出：¥${yuan(balanceSpent)}`,
        `贷呗借款：¥${yuan(order.borrowedCents)}`,
        `剩余余额：¥${yuan(order.balanceCents)}`,
        `当前总欠款：¥${yuan(order.debtCents)}`,
    ].join('\n');
}

function refundText(order, items, loanOffset, balanceRefund, nextBalance, nextDebt, reason) {
    const originalBalanceSpent = order.totalCents - order.borrowedCents;
    return [
        '【爽购 · 退款】',
        `订单号：${order.id}`,
        '商品：',
        formatItems(items),
        `退款合计：¥${yuan(order.totalCents)}`,
        `原微信付款人：${order.payer}（退款退回本人微信）`,
        `原微信余额支出：¥${yuan(originalBalanceSpent)}`,
        `原订单贷呗借款：¥${yuan(order.borrowedCents)}`,
        `冲抵本单贷呗欠款：¥${yuan(loanOffset)}`,
        `退回微信余额：¥${yuan(balanceRefund)}`,
        `剩余余额：¥${yuan(nextBalance)}`,
        `当前总欠款：¥${yuan(nextDebt)}`,
        `退款原因：${reason}`,
    ].join('\n');
}

export function createOrder(data, options) {
    const state = shopState(data);
    if (!isObject(options)) throw new Error('订单信息格式不正确');
    const id = cleanText(options.id);
    if (!id) throw new Error('订单号不能为空');
    if (state.orders.some(order => order?.id === id)) throw new Error('订单号已存在');

    const { items, totalCents } = buildItems(options.items);
    const fromCart = options.fromCart === true;
    let boughtKeys = null;
    if (fromCart) {
        for (const item of items) {
            const matches = state.cart.filter(entry => isObject(entry) && lineKey(entry) === lineKey(item));
            if (!matches.length) throw new Error('购物车中没有该商品规格');
            if (matches.length > 1) throw new Error('购物车数据异常');
            if (matches[0].quantity !== item.quantity) {
                throw new Error('购物车数量已变化，请刷新后重试');
            }
            if (matches[0].priceCents !== item.priceCents) {
                throw new Error('购物车价格已变化，请刷新后重试');
            }
        }
        boughtKeys = new Set(items.map(lineKey));
    }

    const order = {
        id,
        createdAt: Date.now(),
        items,
        totalCents,
        borrowedCents: 0,
        paidAt: 0,
        payer: '',
        balanceCents: 0,
        debtCents: 0,
        status: 'pending',
    };
    const shop = ensureShop(data);
    shop.orders.unshift(order);
    if (fromCart) {
        shop.cart = shop.cart.filter(entry => !isObject(entry) || !boughtKeys.has(lineKey(entry)));
    }
    return order;
}

export function cancelOrder(data, id) {
    const { orders } = shopState(data);
    const order = findOrder(orders, id);
    if (order.status !== 'pending') throw new Error('仅未付款订单可以取消');
    orders.splice(orders.indexOf(order), 1);
    return order;
}

export function payOrder(data, id, borrow = false, expectedPayer) {
    const state = shopState(data);
    const order = findOrder(state.orders, id);
    const hasExpectedPayer = expectedPayer !== undefined && expectedPayer !== null;
    const expected = hasExpectedPayer ? cleanText(expectedPayer) : '';
    let account = null;
    if (hasExpectedPayer) {
        account = currentWechat(data);
        if (!account) throw new Error('请先登录微信');
        if (!expected || account.name !== expected) {
            throw new Error('当前付款账号与预期付款人不一致，已拒付');
        }
    }
    if (order.status === 'paid' || order.status === 'reviewed') {
        if (hasExpectedPayer && order.payer !== expected) {
            throw new Error('订单付款账号与预期付款人不一致');
        }
        return order;
    }
    if (order.status === 'refunded') throw new Error('订单已退款，不能重复付款');
    if (order.status !== 'pending') throw new Error('订单当前状态不能付款');

    if (!account) account = currentWechat(data);
    if (!account) throw new Error('请先登录微信');
    const items = checkedOrderItems(order);
    const paidAt = Date.now();
    order.borrowedCents = spendBalance(account, order.totalCents, borrow === true, paidAt);
    addLedger(account, '支出', '爽购', order.totalCents, paidAt);
    order.paidAt = paidAt;
    order.payer = account.name;
    order.balanceCents = account.balanceCents;
    order.debtCents = account.debtCents;
    order.status = 'paid';

    const shop = ensureShop(data);
    appendOutbox(shop, paymentText(order, items));
    return order;
}

export function refundOrder(data, id, reason) {
    const state = shopState(data);
    const order = findOrder(state.orders, id);
    if (order.status === 'refunded') throw new Error('订单已经退款，请勿重复退款');
    if (order.status !== 'paid' && order.status !== 'reviewed') {
        throw new Error('仅已付款订单可以退款');
    }
    const cleanReason = cleanText(reason);
    if (!cleanReason) throw new Error('请填写退款原因');
    const items = checkedOrderItems(order);
    if (
        !Number.isSafeInteger(order.borrowedCents)
        || order.borrowedCents < 0
        || order.borrowedCents > order.totalCents
    ) {
        throw new Error('订单付款数据异常');
    }
    const account = Array.isArray(data.wechatAccounts)
        ? data.wechatAccounts.find(item => isObject(item) && item.name === order.payer)
        : null;
    if (!account) throw new Error('找不到原付款人的微信账号');

    const wallet = normalizeWallet(account);
    const loanOffset = Math.min(order.borrowedCents, wallet.debtCents);
    const balanceRefund = order.totalCents - loanOffset;
    const nextBalance = wallet.balanceCents + balanceRefund;
    const nextDebt = wallet.debtCents - loanOffset;
    if (!Number.isSafeInteger(nextBalance)) throw new Error('余额过大，超出可处理范围');
    const refundedAt = Date.now();
    const text = refundText(order, items, loanOffset, balanceRefund, nextBalance, nextDebt, cleanReason);

    account.balanceCents = nextBalance;
    account.debtCents = nextDebt;
    account.deferredCents = wallet.deferredCents;
    account.ledger = wallet.ledger;
    if (loanOffset > 0) addLedger(account, '贷呗还款', '贷呗', loanOffset, refundedAt);
    if (balanceRefund > 0) addLedger(account, '退款', '爽购', balanceRefund, refundedAt);
    order.status = 'refunded';
    order.refundReason = cleanReason;
    order.refundedAt = refundedAt;

    const shop = ensureShop(data);
    appendOutbox(shop, text);
    return order;
}

export function reviewOrder(data, id, review) {
    const { orders } = shopState(data);
    const order = findOrder(orders, id);
    if (order.status !== 'paid' && order.status !== 'reviewed') {
        throw new Error('仅已付款订单可以评价');
    }
    if (!isObject(review)) throw new Error('评价内容格式不正确');
    const text = cleanText(review.text);
    if (!text) throw new Error('请填写评价内容');
    if (!Number.isInteger(review.rating) || review.rating < 1 || review.rating > 5) {
        throw new Error('评分必须是 1 至 5 的整数');
    }
    order.review = { text, rating: review.rating };
    order.status = 'reviewed';
    return order;
}
