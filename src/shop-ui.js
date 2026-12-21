import { activeAccount } from './accounts.js';
import { makeId } from './store.js';
import { createOrder, cancelOrder, payOrder, refundOrder, reviewOrder } from './shop.js';
import { requestShopUpdate } from './shop-update.js';
import { isCompleteShopDetail, requestShopProducts, requestShopDetail, requestShopReply } from './shop-ai.js';
import { PHONE_RECORD_NOTE, syncPhoneBatch } from './phone-chat.js';
import { PRODUCTS } from './shop-catalog.js';
import { yuan } from './wallet.js';

const categories = ['推荐', ...new Set(PRODUCTS.map(product => product.category))];
const tabs = [['home', '首页', 'shopHome'], ['messages', '消息', 'chatBubble'], ['cart', '购物车', 'cart'], ['orders', '我的订单', 'orders']];
const filters = { all: '全部', pending: '待付款', paid: '待评价', refunded: '退款/售后' };

function count(items) {
    return items.reduce((sum, item) => sum + item.quantity, 0);
}

function total(items) {
    return items.reduce((sum, item) => sum + item.priceCents * item.quantity, 0);
}

function money(cents) {
    return `<span class="sg-price"><small>¥</small>${yuan(cents).replace(/[.]00$/, '')}</span>`;
}

function lineKey(item) {
    return JSON.stringify([item.id, item.sku]);
}

function initialView() {
    return {
        tab: 'home', category: '推荐', filter: 'all', scroll: 0,
        product: null, sku: 0, quantity: 1, excluded: new Set(),
        thread: '', draft: '', payment: '', payer: '', loan: null,
        editor: null, loading: '', error: '',
    };
}

export function createShopUI({ store, getContext, connection, connectionProblem, icon, escapeHtml: esc, redraw, announce, login, updating }) {
    let view = initialView();
    let controller = null;
    let syncing = false;
    const shop = () => store.getData().shop;
    const update = edit => store.updateData(data => edit(data.shop));
    const account = () => activeAccount(store.getData());
    const thread = () => shop().threads.find(row => row.shop === view.thread);
    const detail = () => shop().details.find(item => item.id === view.product?.id);
    const noticeFor = product => shop().notices.find(row => row.product.id === product.id);
    const selected = () => shop().cart.filter(item => !view.excluded.has(lineKey(item)));

    function stop() {
        controller?.abort();
        controller = null;
        view.loading = '';
        view.error = '';
    }

    function reset() {
        stop();
        syncing = false;
        view = initialView();
    }

    function onLogin() {
        view.payer = account()?.name || '';
        view.loan = null;
    }

    // Persist the purchase or conversation first. Failed saves retry the same message id.
    async function sync(manual = false) {
        if (syncing || !shop().outbox.length) return;
        const current = view;
        const key = store.getChatKey();
        const context = getContext();
        const valid = () => current === view && store.getChatKey() === key;
        let saved = false;
        syncing = true;
        redraw();
        try {
            while (valid() && shop().outbox.length) {
                const entry = shop().outbox[0];
                const text = PHONE_RECORD_NOTE + '\n' + esc(entry.text);
                await syncPhoneBatch(context, { id: entry.id, text }, 'tideShopBatch');
                if (!valid()) return;
                // Keep the successful copy separate from its AI refresh, including across reloads.
                update(data => {
                    data.outbox.shift();
                    data.pendingUpdates.push(entry.text);
                });
                saved = true;
            }
            if (manual && valid()) announce('已同步到主聊天');
        } catch {
            if (valid()) announce('已存入爽购，请点补同步');
        } finally {
            if (valid()) {
                syncing = false;
                if (saved) await refreshShop('sync');
                else redraw();
            }
        }
    }

    async function generate(label, request, commit, scroll = 'top') {
        if (controller) return;
        const settings = connection();
        settings.shopScope = settings.scope || store.getData().shopScope;
        const problem = connectionProblem(false, settings);
        if (problem) {
            view.error = problem;
            return redraw();
        }
        const key = store.getChatKey();
        const task = new AbortController();
        controller = task;
        view.loading = label;
        view.error = '';
        redraw(view.thread ? 'chat-bottom' : null);
        try {
            const result = await request({ context: getContext(), settings, signal: task.signal });
            if (controller !== task || key !== store.getChatKey()) return;
            update(data => commit(data, result));
        } catch (error) {
            if (controller === task && key === store.getChatKey()) view.error = error.message || '请求失败，请重试';
        } finally {
            if (controller === task) {
                controller = null;
                view.loading = '';
                redraw(scroll);
            }
        }
    }

    function refreshShop(reason) {
        const data = shop();
        const snapshot = { ...data, home: data.home.length ? data.home : PRODUCTS };
        const refreshHome = reason === 'home';
        return generate('正在更新爽购',
            options => requestShopUpdate({ ...options, shop: snapshot, reason, events: data.pendingUpdates }),
            (draft, { products, notices }) => {
                const sources = [...products, ...snapshot.home, ...data.results, ...data.cart,
                    ...data.threads.map(row => row.product), ...data.orders.flatMap(row => row.items)];
                draft.notices = notices.map(({ productId, text }) => ({
                    product: sources.find(product => product.id === productId), text,
                }));
                draft.home = products;
                draft.pendingUpdates = [];
                if (refreshHome) {
                    draft.results = [];
                    draft.query = '';
                    draft.details = [];
                    view.search = null;
                    view.category = '推荐';
                }
            }, refreshHome ? 'top' : null);
    }

    function loadProducts(query) {
        return generate('正在搜索商品',
            options => requestShopProducts({ ...options, query }), (data, products) => {
                data.results = products;
                view.search = null;
                data.query = query;
                data.details = [];
                view.category = '推荐';
            });
    }

    function openProduct(product, scroll, preferredSku = '') {
        view.product = product;
        view.scroll = scroll;
        view.quantity = 1;
        const cached = detail();
        view.sku = Math.max(0, cached?.skus.findIndex(row => row.name === preferredSku) ?? 0);
        view.error = '';
        const complete = isCompleteShopDetail(cached, product);
        if (complete && cached.copyStyle === 'catalog') return redraw('top');
        const source = cached?.skus.length ? { ...product, skus: cached.skus } : product;
        return generate('正在加载商品详情', options => requestShopDetail({ ...options, product: source }),
            (data, info) => {
                data.details = data.details.filter(row => row.id !== product.id);
                data.details.push({ ...info, copyStyle: 'catalog', comments: complete ? cached.comments : info.comments });
                view.sku = Math.max(0, info.skus.findIndex(row => row.name === preferredSku));
            });
    }

    function contact(product, scroll) {
        const name = product.shop;
        view.returnScroll = scroll;
        view.thread = name;
        view.draft = '';
        update(data => {
            const row = data.threads.find(item => item.shop === name);
            if (!row) data.threads.unshift({ shop: name, product, messages: [] });
            else if (row.messages.at(-1)?.role !== 'user') row.product = product;
        });
        redraw('chat-bottom');
    }

    async function send(text) {
        if (controller) return;
        const current = view;
        const name = view.thread;
        if (text && thread().messages.at(-1)?.role === 'user') return;
        if (text) {
            update(data => {
                const row = data.threads.find(item => item.shop === name);
                row.messages.push({ role: 'user', text, createdAt: Date.now() });
                data.threads = [row, ...data.threads.filter(item => item !== row)];
            });
            view.draft = '';
        }
        const { product, messages } = thread();
        const notice = noticeFor(product);
        const subject = notice ? { ...product, description: ['店铺动态：' + notice.text, product.description].join('\n') } : product;
        const question = messages.at(-1);
        if (question?.role !== 'user') return;
        const buyer = getContext().name1 || '我';
        await generate('客服正在输入', options => requestShopReply({ ...options, shop: name, product: subject, messages }),
            (data, answer) => {
                const row = data.threads.find(item => item.shop === name);
                row.messages.push({ role: 'assistant', text: answer, createdAt: Date.now() });
                const text = `【爽购 · 客服对话 · ${name} · ${product.title}】\n${buyer}：${question.text}\n客服：${answer}`;
                data.outbox.push({ id: makeId(), text });
            }, 'chat-bottom');
        if (current === view && view.thread === name && thread()?.messages.at(-1)?.role === 'assistant') await sync();
    }

    function poster(product) {
        const seed = Array.from(product.name + product.shop).reduce((sum, char) => (sum * 31 + char.codePointAt(0)) % 360, 0);
        const size = [...product.name].length > 6 ? ' sg-long' : '';
        return `<span class="sg-poster${size}${categories.slice(1).includes(product.category) ? '' : ' sg-other'}" style="--hue:${seed}" data-art="${esc(product.id)}" data-group="${esc(product.category)}" role="img" aria-label="${esc(product.name)}，${esc(product.feature)}">
            <i aria-hidden="true"></i><b>${esc(product.name)}</b><span>${esc(product.feature)}</span>
        </span>`;
    }

    function nav() {
        const number = count(shop().cart);
        return `<nav class="sg-tabs" aria-label="爽购导航">${tabs.map(([id, label, symbol]) => `
            <button data-action="sg-tab" data-id="${id}" aria-pressed="${view.tab === id}">
                <span>${icon(symbol)}${id === 'cart' && number ? `<em>${number}</em>` : ''}</span>${label}
            </button>`).join('')}</nav>`;
    }

    function heading(title, back = 'home') {
        return `<header class="sg-head"><button data-action="${back}" aria-label="返回">${icon('back')}</button>
            <strong>${esc(title)}</strong></header>`;
    }

    function empty(text) {
        return `<div class="sg-empty">${icon('shop')}<p>${text}</p>
            <button class="sg-primary" data-action="sg-tab" data-id="home">去逛逛</button></div>`;
    }

    function homeProducts() {
        const { query, results, home } = shop();
        if (query) return results;
        const products = home.length ? home : PRODUCTS;
        if (view.category === '推荐') return products;
        return products.filter(item => item.category === view.category);
    }

    function mounted(root) {
        root.querySelector('[data-action="sg-cancel"]')?.focus();
    }

    function home() {
        const { query } = shop();
        const products = homeProducts();
        return `<header class="sg-top">
            <button data-action="home" aria-label="返回桌面">${icon('back')}</button>
            <strong>爽购</strong>
            <form data-form="sg-search" role="search">${icon('search')}
                <input type="search" name="query" placeholder="搜商品" aria-label="搜索商品" value="${esc(view.search ?? query)}" maxlength="120" ${controller ? 'disabled' : ''}>
                <button type="submit">搜索</button>
            </form>
            <button data-action="sg-refresh" aria-label="刷新首页并更新爽购" title="刷新首页并更新爽购">${icon('refresh')}<small>刷新</small></button>
            <button data-action="app-settings" aria-label="爽购设置" title="爽购设置">${icon('settings')}<small>设置</small></button>
        </header>
        ${query ? `<div class="sg-results"><button data-action="sg-clear">${icon('back')}首页</button><strong>${esc(query)}</strong><span>${products.length} 件</span></div>`
            : `<nav class="sg-categories" aria-label="商品分类">${categories.map(label => `
                <button data-action="sg-category" data-id="${label}" aria-pressed="${view.category === label}">${label}</button>`).join('')}
            </nav>`}
        <div class="tp-scroll sg-body">
            <div class="sg-grid">${products.map(product => `
                <article>
                    <button class="sg-product" data-action="sg-detail" data-id="${esc(product.id)}">
                        ${poster(product)}
                        <span class="sg-title">${esc(product.title)}</span>
                        ${money(product.priceCents)}
                    </button>
                    <button class="sg-quick" data-action="sg-add" data-id="${esc(product.id)}" aria-label="选择${esc(product.name)}规格加入购物车">${icon('cart')}</button>
                </article>`).join('')}</div>
        </div>${nav()}`;
    }


    function stepper(id, value) {
        return `<span class="sg-step">
            <button data-action="sg-less" data-id="${id}" aria-label="减少数量" ${value <= 1 ? 'disabled' : ''}>−</button>
            <b>${value}</b>
            <button data-action="sg-more" data-id="${id}" aria-label="增加数量" ${value >= 99 ? 'disabled' : ''}>+</button>
        </span>`;
    }

    function chosenLine() {
        const sku = detail().skus[view.sku];
        return { ...view.product, priceCents: sku.priceCents, sku: sku.name, quantity: view.quantity };
    }

    function descriptionHtml(description) {
        return description.split(/\n+/).map(line => {
            const text = line.trim();
            if (!text) return '';
            const heading = text.match(/^【([^】]{1,32})】\s*/);
            if (!heading) return `<p>${esc(text)}</p>`;
            const body = text.slice(heading[0].length);
            return `<h4>${esc(heading[1])}</h4>` + (body ? `<p>${esc(body)}</p>` : '');
        }).join('');
    }

    function productPage() {
        const product = view.product;
        const info = detail();
        const start = `${heading('商品详情', 'sg-back')}<div class="tp-scroll sg-body">${poster(product)}`;
        if (info?.copyStyle !== 'catalog' || !isCompleteShopDetail(info, product)) return `${start}<section class="sg-block sg-summary">${money(product.priceCents)}
            <h3>${esc(product.title)}</h3>${view.loading ? '' : '<button class="sg-primary" data-action="sg-retry">重新加载详情</button>'}</section></div>`;
        const reviews = shop().orders.filter(row => row.review && row.items.some(item => item.id === product.id))
            .map(row => ({ author: '我的评价', ...row.review }));
        const comments = [...reviews, ...info.comments];
        return `${start}
            <section class="sg-block sg-summary">${money(chosenLine().priceCents)}
                <h3>${esc(product.title)}</h3>
                <strong>选择规格</strong>
                <div class="sg-skus">${info.skus.map((sku, i) => `<button data-action="sg-sku" data-id="${i}" aria-pressed="${view.sku === i}">${esc(sku.name)} · ¥${yuan(sku.priceCents)}</button>`).join('')}</div>
                <div class="sg-between">购买数量 ${stepper('detail', view.quantity)}</div>
            </section>
            <section class="sg-block sg-desc sg-between"><strong>${icon('shopHome')}${esc(product.shop)}</strong>
                <button data-action="sg-consult" class="sg-outline">联系客服</button></section>
            <section class="sg-block sg-desc sg-intro"><strong>商品详情</strong>
                ${descriptionHtml(info.description)}
            </section>
            <section class="sg-block sg-desc"><strong>商品评价 (${comments.length})</strong>
                ${comments.map(row => `<article><div class="sg-between"><b>${esc(row.author)}</b><span aria-label="${row.rating}星">${'★'.repeat(row.rating)}${'☆'.repeat(5 - row.rating)}</span></div><p>${esc(row.text)}</p></article>`).join('')}
            </section>
        </div>
        <div class="sg-buy">
            <button data-action="sg-tab" data-id="cart">${icon('cart')}购物车 ${count(shop().cart) || ''}</button>
            <button data-action="sg-add">加入购物车</button>
            <button data-action="sg-buy">立即购买</button>
        </div>`;
    }

    function tick(id, checked, label) {
        return `<button class="sg-tick" data-action="sg-select" data-id="${id}" aria-label="${esc(label)}" aria-pressed="${checked}">
            <span>${checked ? icon('check') : ''}</span>${id === 'all' ? '全选' : ''}</button>`;
    }

    function itemLine(item, index, orderId = '') {
        const editable = view.tab === 'cart' && !orderId;
        const tip = !view.payment && !view.editor && noticeFor(item);
        return `<div class="sg-line">
            ${editable ? tick(index, !view.excluded.has(lineKey(item)), item.name) : ''}
            <button class="sg-thumb" data-action="sg-item" data-id="${index}" data-order="${esc(orderId)}" ${view.payment || view.editor ? 'disabled' : ''}>${poster(item)}</button>
            <div class="sg-copy"><div>${esc(item.title)}</div><small>${esc(item.shop)} · ${esc(item.sku)}</small>
                <div class="sg-between">${money(item.priceCents)}${editable ? stepper(index, item.quantity) : `×${item.quantity}`}</div>
                ${tip ? `<aside class="sg-tip">${esc(tip.text)}</aside>` : ''}
                ${orderId && !view.payment && !view.editor ? `<button class="sg-help" data-action="sg-consult" data-order="${esc(orderId)}" data-id="${index}">${icon('chatBubble')} 联系客服</button>` : ''}
            </div>
            ${editable ? `<button class="sg-remove" data-action="sg-remove" data-id="${index}" aria-label="移出购物车">${icon('trash')}</button>` : ''}
        </div>`;
    }

    function cartPage() {
        const rows = shop().cart;
        const items = selected();
        return `${heading(`购物车 (${count(rows)})`)}
            <div class="tp-scroll sg-body">
                ${rows.length ? rows.map((row, index) => `<section class="sg-block">${itemLine(row, index)}</section>`).join('') : empty('购物车还是空的')}
            </div>
            ${rows.length ? `<div class="sg-bar">${tick('all', items.length === rows.length, '全选')}
                <span>合计 ${money(total(items))}</span>
                <button class="sg-primary" data-action="sg-buy" ${items.length ? '' : 'disabled'}>结算 (${count(items)})</button>
            </div>` : ''}${nav()}`;
    }

    const orderById = id => shop().orders.find(order => order.id === id);
    const orderLines = order => order.items.map((item, i) => itemLine(item, i, order.id)).join('');

    function orderCard(order) {
        const id = esc(order.id);
        const status = { paid: '待评价', reviewed: '已评价', pending: '待付款', refunded: '已退款' }[order.status];
        const pending = order.status === 'pending';
        return `<section class="sg-block sg-order">
            <div class="sg-between"><time>${new Date(order.createdAt).toLocaleString('zh-CN', { hour12: false })}</time><b>${status}</b></div>
            ${orderLines(order)}
            <footer>共 ${count(order.items)} 件，合计 ${money(order.totalCents)}
                ${pending ? '' : `<small>微信付款人 · ${esc(order.payer)}${order.borrowedCents ? `　含贷呗 ¥${yuan(order.borrowedCents)}` : ''}</small>`}
                ${order.review ? `<p>${'★'.repeat(order.review.rating)}　${esc(order.review.text)}</p>` : ''}
                ${order.refundReason ? `<p>退款原因 · ${esc(order.refundReason)}</p>` : ''}
                ${pending ? `<div class="sg-actions"><button data-action="sg-drop" data-id="${id}">取消订单</button><button class="sg-outline" data-action="sg-resume" data-id="${id}">去付款</button></div>` : ''}
                ${order.status === 'paid' || order.status === 'reviewed' ? `<div class="sg-actions"><button data-action="sg-refund" data-id="${id}">申请退款</button>
                    <button class="sg-outline" data-action="sg-review" data-id="${id}">${order.review ? '修改评价' : '去评价'}</button></div>` : ''}
            </footer></section>`;
    }

    function ordersPage() {
        const orders = shop().orders.filter(order => view.filter === 'all' || view.filter === order.status);
        return `${heading('我的订单')}
            <nav class="sg-filters">${Object.entries(filters).map(([id, title]) => `<button data-action="sg-filter" data-id="${id}" aria-pressed="${view.filter === id}">${title}</button>`).join('')}</nav>
            <div class="tp-scroll sg-body">${orders.length ? orders.map(orderCard).join('') : empty('暂无相关订单')}</div>${nav()}`;
    }

    function editorPage() {
        const { id, refund, text, rating } = view.editor;
        const order = orderById(id);
        const title = refund ? '申请退款' : '评价订单';
        return `${heading(title, 'sg-back')}<div class="tp-scroll sg-body">
            <section class="sg-block">${orderLines(order)}</section>
            <form class="sg-block sg-editor" data-form="sg-editor">
                ${refund ? `<strong>整单退款 ${money(order.totalCents)}</strong><p>退回微信「${esc(order.payer)}」。${order.borrowedCents ? `优先偿还贷呗，最多 ¥${yuan(order.borrowedCents)}，其余退回余额。` : ''}</p>` : `<label>订单评分 <select name="rating">${[5,4,3,2,1].map(n => `<option value="${n}" ${rating === n ? 'selected' : ''}>${'★'.repeat(n)}</option>`).join('')}</select></label>`}
                <textarea required name="body" maxlength="${refund ? 1000 : 2000}" placeholder="${refund ? '请填写退款原因' : '说说这次购物体验'}">${esc(text)}</textarea>
                <button type="submit" class="sg-primary">${refund ? '确认整单退款' : '提交评价'}</button>
            </form></div>`;
    }

    function checkoutPage() {
        const order = orderById(view.payment);
        const owner = account();
        const shortage = owner ? order.totalCents - owner.balanceCents : 0;
        return `<div class="sg-confirm" ${view.loan ? 'inert' : ''}>
            ${heading('确认付款', 'sg-back')}
            <div class="tp-scroll sg-body">
                <section class="sg-block">${orderLines(order)}</section>
                <section class="sg-block sg-method">
                    <div class="sg-between"><strong>${icon('wechat')}微信付款人</strong><span>${esc(owner?.name || '未登录')}</span></div>
                    ${owner ? `<div class="sg-between">微信余额 <span>¥${yuan(owner.balanceCents)}</span></div>` : ''}
                    ${shortage > 0 ? `<div class="sg-between sg-short">余额还差 <span>¥${yuan(shortage)}</span></div>` : ''}
                </section><p class="sg-note">订单已保存，可在「我的订单 → 待付款」继续支付。</p>
            </div>
            <div class="sg-bar"><span>共 ${count(order.items)} 件，合计 ${money(order.totalCents)}</span>
                <button class="sg-primary" data-action="${owner ? 'sg-pay' : 'sg-login'}">${owner ? '确认付款' : '登录微信付款'}</button>
            </div>
        </div>
        ${view.loan ? `<div class="sg-mask"><div class="sg-loan" role="alertdialog" aria-modal="true" aria-label="余额不足">
            <strong>微信余额不足</strong><p>${esc(view.payer)}是否使用贷呗支付差额 ¥${yuan(view.loan.shortage)}？</p>
            <div><button data-action="sg-cancel">取消</button><button data-action="sg-borrow">使用贷呗支付</button></div>
        </div></div>` : ''}`;
    }


    function stores() {
        const shops = new Map(shop().threads.map(row => [row.shop, row]));
        for (const product of homeProducts()) {
            if (!shops.has(product.shop)) shops.set(product.shop, { shop: product.shop, product, messages: [] });
        }
        return [...shops.values()];
    }

    function storeNews() {
        const { notices } = shop();
        if (!notices.length) return '';
        return `<section class="sg-news"><h3>${icon('shopHome')}店铺动态</h3>
            ${notices.map(({ product, text }, index) => `<button data-action="sg-notice" data-id="${index}">
                ${poster(product)}<span><strong>${esc(product.shop)}</strong>${esc(text)}</span>${icon('arrow')}
            </button>`).join('')}
        </section><h3>客服会话</h3>`;
    }

    function messagesPage() {
        return `${heading('消息')}<div class="tp-scroll sg-body sg-inbox">
            ${storeNews()}
            ${stores().map(({ shop, product, messages }, index) => `<button data-action="sg-thread" data-id="${index}">
                ${poster(product)}<span><strong>${esc(shop)}</strong><small>${esc(messages.at(-1)?.text || '咨询 · ' + product.name)}</small></span>${icon('arrow')}</button>`).join('')}
        </div>${nav()}`;
    }

    function conversation() {
        const { product, messages } = thread();
        const pending = messages.at(-1)?.role === 'user';
        const notice = noticeFor(product);
        return `${heading(view.thread, 'sg-back')}
            <div class="sg-topic">${poster(product)}<div>${esc(product.title)}${money(product.priceCents)}</div></div>
            <div class="tp-scroll sg-body sg-chat">
                ${notice ? `<aside class="sg-tip">${esc(notice.text)}</aside>` : ''}
                ${messages.map(row => `<div class="sg-${row.role}">${row.role === 'assistant' ? icon('shopHome') : ''}<p>${esc(row.text)}</p></div>`).join('')}</div>
            <form class="sg-bar sg-compose" data-form="sg-chat">
                ${pending ? `<button type="button" class="sg-primary" data-action="sg-resend" ${controller ? 'disabled' : ''}>${controller ? '等待回复' : '重试客服回复'}</button>`
                    : `<input name="message" placeholder="咨询店铺客服" maxlength="2000" required value="${esc(view.draft)}"><button class="sg-primary" type="submit">发送</button>`}
            </form>`;
    }

    function render() {
        let page;
        if (view.editor) page = editorPage();
        else if (view.payment) page = checkoutPage();
        else if (view.thread) page = conversation();
        else if (view.product) page = productPage();
        else if (view.tab === 'cart') page = cartPage();
        else if (view.tab === 'orders') page = ordersPage();
        else if (view.tab === 'messages') page = messagesPage();
        else page = home();
        const pending = shop().outbox.length;
        const needsUpdate = shop().pendingUpdates.length > 0 && !syncing && !controller;
        return `<section class="tp-app tp-shop">
            ${syncing ? '<div class="sg-alert" role="status">正在同步主聊天…</div>' : ''}
            ${needsUpdate ? '<div class="sg-alert">主聊天已同步，爽购待更新<button data-action="sg-retry-update">重试更新</button></div>' : ''}
            ${pending && !syncing && !controller ? `<div class="sg-alert">${pending} 条记录待同步主聊天<button data-action="sg-sync">补同步</button></div>` : ''}
            ${view.loading ? `<div class="sg-alert" role="status">${view.loading}…<button data-action="sg-stop">停止</button></div>` : ''}
            ${view.error ? `<div class="sg-alert" role="alert">${esc(view.error)}<button data-action="shop-connect">连接设置</button></div>` : ''}
            ${page}</section>`;
    }

    function addItem() {
        const line = chosenLine();
        const key = lineKey(line);
        update(data => {
            const item = data.cart.find(row => lineKey(row) === key);
            if (!item) data.cart.push(line);
            else {
                if (item.priceCents !== line.priceCents) throw new Error('购物车里有不同价格的同款规格，请先移出旧商品');
                if (item.quantity + line.quantity > 99) throw new Error('同一规格最多加入 99 件');
                item.quantity += line.quantity;
            }
        });
        view.excluded.delete(key);
        redraw();
        announce('已加入购物车');
    }

    function showOrders(filter) {
        view.tab = 'orders';
        view.filter = filter;
        view.product = null;
        view.payment = '';
        view.loan = null;
        view.editor = null;
        redraw('top');
    }

    function checkout(id) {
        view.payment = id;
        onLogin();
        redraw('top');
    }

    function pay(borrow) {
        if (updating()) return announce('请等微信更新完成后再付款');
        const owner = account();
        const order = orderById(view.payment);
        if (!owner || owner.name !== view.payer) {
            onLogin();
            redraw();
            return announce('请重新确认微信付款人');
        }
        const shortage = order.totalCents - owner.balanceCents;
        if (shortage > 0 && (!borrow || view.loan?.shortage !== shortage)) {
            view.loan = { shortage };
            return redraw();
        }
        store.updateData(data => payOrder(data, order.id, borrow, view.payer));
        showOrders('all');
        announce('付款成功');
        void sync();
    }

    function input(target) {
        if (target.name === 'query') view.search = target.value;
        if (target.name === 'message') view.draft = target.value;
        if (target.name === 'body') view.editor.text = target.value;
        if (target.name === 'rating') view.editor.rating = Number(target.value);
    }

    function submit(form) {
        if (controller || syncing) return;
        const fields = new FormData(form);
        const value = name => String(fields.get(name) || '').trim();
        switch (form.dataset.form) {
            case 'sg-search': return value('query') ? loadProducts(value('query')) : clearSearch();
            case 'sg-chat': return value('message') ? send(value('message')) : announce('请输入咨询内容');
            case 'sg-editor': {
                const { refund, id } = view.editor;
                const text = value('body');
                if (refund && updating()) return announce('请等微信更新完成后再退款');
                try {
                    if (refund) store.updateData(data => refundOrder(data, id, text));
                    else store.updateData(data => reviewOrder(data, id, { text, rating: Number(value('rating')) }));
                } catch (error) {
                    return announce(error.message);
                }
                showOrders(refund ? 'refunded' : 'all');
                announce(refund ? '已退回原付款账号' : '评价已提交');
                if (refund) void sync();
            }
        }
    }

    function clearSearch() {
        view.search = null;
        view.category = '推荐';
        view.error = '';
        update(data => { data.query = ''; data.results = []; });
        redraw('top');
    }

    function back() {
        if (view.payment) return showOrders('pending');
        if (view.editor) view.editor = null;
        else if (view.thread) view.thread = '';
        else {
            view.product = null;
            return redraw(view.scroll);
        }
        redraw(view.returnScroll);
    }

    function handleAction(target) {
        const { action, id, order } = target.dataset;
        const scroll = target.closest('.tp-scroll')?.scrollTop || 0;
        if (action === 'sg-stop') {
            stop();
            return redraw();
        }
        if (controller || syncing) return;
        view.error = '';
        switch (action) {
            case 'sg-sync': return sync(true);
            case 'sg-refresh': return refreshShop('home');
            case 'sg-retry-update': return refreshShop('sync');
            case 'sg-notice': return contact(shop().notices[id].product, scroll);
            case 'sg-clear': return clearSearch();
            case 'sg-login': return login();
            case 'sg-tab':
                if (id === 'home' && view.tab === 'home') return clearSearch();
                view.tab = id;
                view.product = null;
                return redraw('top');
            case 'sg-category':
                view.category = id;
                return redraw('top');
            case 'sg-back': return back();
            case 'sg-retry': return openProduct(view.product, view.scroll);
            case 'sg-sku':
                view.sku = Number(id);
                return redraw();
            case 'sg-add':
            case 'sg-detail':
                if (view.product) return addItem();
                return openProduct(homeProducts().find(item => item.id === id), scroll);
            case 'sg-item': {
                const line = order ? orderById(order).items[id] : shop().cart[id];
                const base = [...shop().home, ...shop().results, ...PRODUCTS].find(item => item.id === line.id);
                return openProduct(base || line, scroll, line.sku);
            }
            case 'sg-thread': return contact(stores()[id].product, scroll);
            case 'sg-resend': return send('');
            case 'sg-consult': {
                const line = order ? orderById(order).items[id] : chosenLine();
                const info = shop().details.find(item => item.id === line.id);
                const options = info?.skus.map(sku => sku.name + ' ¥' + yuan(sku.priceCents)).join('、');
                const description = [options, info?.description || line.description].filter(Boolean).join('。');
                return contact({ ...line, description: `当前规格：${line.sku}。${description}` }, scroll);
            }
            case 'sg-more':
            case 'sg-less': {
                const delta = action === 'sg-more' ? 1 : -1;
                if (view.product) view.quantity += delta;
                else update(data => { data.cart[id].quantity += delta; });
                return redraw();
            }
            case 'sg-remove':
                view.excluded.delete(lineKey(shop().cart[id]));
                update(data => { data.cart.splice(Number(id), 1); });
                return redraw();
            case 'sg-select': {
                if (id === 'all') view.excluded = view.excluded.size ? new Set() : new Set(shop().cart.map(lineKey));
                else {
                    const key = lineKey(shop().cart[id]);
                    if (view.excluded.has(key)) view.excluded.delete(key);
                    else view.excluded.add(key);
                }
                return redraw();
            }
            case 'sg-buy': {
                const items = view.product ? [chosenLine()] : selected();
                const created = store.updateData(data => createOrder(data, { id: makeId(), items, fromCart: !view.product }));
                return checkout(created.id);
            }
            case 'sg-filter': return showOrders(id);
            case 'sg-resume': return checkout(id);
            case 'sg-drop':
                store.updateData(data => cancelOrder(data, id));
                return redraw();
            case 'sg-review':
            case 'sg-refund': {
                view.returnScroll = scroll;
                const refund = action === 'sg-refund';
                const review = refund ? null : orderById(id).review;
                view.editor = { id, refund, text: review?.text || '', rating: review?.rating || 5 };
                return redraw('top');
            }
            case 'sg-pay': return pay(false);
            case 'sg-cancel':
                view.loan = null;
                return redraw();
            case 'sg-borrow': return pay(true);
        }
    }

    function click(target) {
        try {
            return handleAction(target);
        } catch (error) {
            announce(error.message);
        }
    }

    return { render, mounted, click, input, submit, reset, onLogin };
}
