const DEFAULT_NAME = '路过的吧友';
const DEFAULT_BAR = '闲聊吧';
const MESSAGE_KINDS = new Set(['reply', 'mute', 'unmute']);
const PENDING_KINDS = new Set(['comment', 'publish', 'reply', 'unmute']);
const MAX_LIKES = 99999999;
let fallbackSequence = 0;

function isObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function text(value) {
    if (value === null || value === undefined) return '';
    return String(value).trim();
}

function comparable(value) {
    return text(value).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
}

function makeId() {
    try {
        const id = globalThis.crypto?.randomUUID?.();
        if (id) return `ylg-${id}`;
    } catch {
        // Use the local fallback below when crypto is unavailable.
    }
    fallbackSequence += 1;
    return `ylg-${Date.now().toString(36)}-${fallbackSequence.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function freshId(seen) {
    let id;
    do {
        id = makeId();
    } while (seen.has(id));
    seen.add(id);
    return id;
}

function recordId(value, seen) {
    const id = text(value);
    if (!id) return freshId(seen);
    if (seen.has(id)) return null;
    seen.add(id);
    return id;
}

function idsFrom(...lists) {
    const ids = new Set();
    for (const list of lists) {
        if (!Array.isArray(list)) continue;
        for (const item of list) {
            const id = text(item?.id);
            if (id) ids.add(id);
        }
    }
    return ids;
}

function shuffled(values) {
    const out = values.slice();
    for (let index = out.length - 1; index > 0; index -= 1) {
        const swap = Math.floor(Math.random() * (index + 1));
        [out[index], out[swap]] = [out[swap], out[index]];
    }
    return out;
}

function normalizeBar(value, fallback = DEFAULT_BAR) {
    const bar = text(value) || fallback || DEFAULT_BAR;
    return bar.endsWith('吧') ? bar : `${bar}吧`;
}

function integerAtLeast(value, minimum) {
    if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null;
    const number = typeof value === 'string' ? Number(value.trim()) : value;
    return Number.isInteger(number) && number >= minimum ? number : null;
}

function explicitLikes(value) {
    if (!isObject(value) || !Object.hasOwn(value, 'likes')) return null;
    const raw = value.likes;
    if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') return null;
    const number = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw.trim()) : NaN;
    if (!Number.isFinite(number) || number < 0) return null;
    return Math.min(MAX_LIKES, Math.round(number));
}

function backgroundLikes(seed) {
    const source = text(seed);
    let hash = 2166136261;
    for (let index = 0; index < source.length; index += 1) {
        hash = Math.imul(hash ^ source.charCodeAt(index), 16777619);
    }
    return 5 + ((hash >>> 0) % 986);
}

function resolvedLikes(value, isMine, seed) {
    const explicit = explicitLikes(value);
    if (explicit !== null) return explicit;
    return isMine ? 0 : backgroundLikes(seed);
}

function postContentKey(post) {
    return [normalizeBar(post?.bar), post?.title, post?.body, post?.author].map(text).join('\u001f');
}

function replyContentKey(parentKey, reply) {
    return [parentKey, reply?.author, reply?.body].map(text).join('\u001f');
}

export function isYlgMuted(state, bar) {
    const name = comparable(normalizeBar(bar));
    return state.muted.some(item => comparable(item) === name);
}

export function toggleYlgLike(state, postId, replyIndex = -1) {
    if (!isObject(state) || !Array.isArray(state.posts)) return false;
    const post = state.posts.find(item => item?.id === text(postId));
    if (!post) return false;
    const rawIndex = typeof replyIndex === 'string' && replyIndex.trim() ? Number(replyIndex) : replyIndex;
    if (!Number.isInteger(rawIndex) || rawIndex < -1) return false;

    let target = post;
    if (rawIndex >= 0) {
        if (!Array.isArray(post.replies) || rawIndex >= post.replies.length) return false;
        target = post.replies[rawIndex];
        if (!isObject(target)) return false;
    }
    target.liked = target.liked !== true;
    return true;
}

export function toggleYlgFavorite(state, postId) {
    if (!isObject(state) || !Array.isArray(state.posts)) return false;
    const post = state.posts.find(item => item?.id === text(postId));
    if (!post) return false;
    post.favorite = post.favorite !== true;
    return true;
}

export function canClearYlgPost(state, post) {
    if (!isObject(state)) return false;
    const target = isObject(post)
        ? post
        : (Array.isArray(state.posts) ? state.posts.find(item => item?.id === text(post)) : null);
    if (!isObject(target) || !text(target.id)) return false;
    return target.mine !== true;
}

export function clearYlgCache(state, ids) {
    if (!isObject(state) || !Array.isArray(ids)) return 0;
    ensureMutableState(state);
    const requested = new Set(ids.map(text).filter(Boolean));
    if (!requested.size) return 0;

    const deleted = new Set();
    const kept = [];
    let cleared = 0;
    for (const post of state.posts) {
        const id = text(post?.id);
        if (requested.has(id) && canClearYlgPost(state, post)) {
            deleted.add(id);
            cleared += 1;
            continue;
        }
        kept.push(post);
    }
    if (!cleared) return 0;

    state.posts = kept;
    state.feed = state.feed.filter(id => !deleted.has(text(id)));
    state.pending = state.pending.filter(action => !(
        deleted.has(text(action?.postId))
        || (action?.kind === 'publish' && deleted.has(text(action?.id)))
    ));
    for (const message of state.messages) {
        if (isObject(message) && deleted.has(text(message.postId))) message.postId = '';
    }
    return cleared;
}

function replyKey(reply) {
    const replyTo = integerAtLeast(reply?.replyTo, 1);
    return `${comparable(reply?.author)}\u0000${comparable(reply?.body)}\u0000${replyTo ?? ''}`;
}

function postKey(post) {
    return `${comparable(normalizeBar(post?.bar))}\u0000${comparable(post?.title)}`;
}

function normalizeReply(value, parentKey = '') {
    if (!isObject(value)) return null;
    const author = text(value.author);
    const body = text(value.body);
    if (!author && !body) return null;
    const mine = value.mine === true;
    const reply = {
        author: author || '匿名吧友',
        body,
        liked: value.liked === true,
        likes: resolvedLikes(value, mine, replyContentKey(parentKey, { author, body })),
    };
    if (mine) reply.mine = true;
    const to = text(value.to);
    if (to) reply.to = to;
    const replyTo = integerAtLeast(value.replyTo, 1);
    if (replyTo !== null) reply.replyTo = replyTo;
    const quote = text(value.quote);
    if (quote) reply.quote = quote;
    return reply;
}

function normalizeReplies(value, parentKey = '') {
    if (!Array.isArray(value)) return [];
    const replies = [];
    for (const item of value) {
        const reply = normalizeReply(item, parentKey);
        if (reply) replies.push(reply);
    }
    return replies;
}

function normalizePost(value, seenIds) {
    if (!isObject(value)) return null;
    const id = recordId(value.id, seenIds);
    if (!id) return null;

    const title = text(value.title);
    const body = text(value.body);
    if (!title && !body) return null;
    const bar = normalizeBar(value.bar);
    const author = text(value.author) || '匿名吧友';
    const mine = value.mine === true;
    const key = postContentKey({ bar, title: title || '无标题', body, author });
    const post = {
        id,
        bar,
        title: title || '无标题',
        author,
        body,
        replies: normalizeReplies(value.replies, key),
        liked: value.liked === true,
        favorite: value.favorite === true,
        likes: resolvedLikes(value, mine, key),
    };
    if (mine) post.mine = true;
    return post;
}

function normalizeMessage(value, seenIds, fallbackAuthor) {
    if (!isObject(value)) return null;
    const kind = text(value.kind);
    if (!MESSAGE_KINDS.has(kind)) return null;

    const id = recordId(value.id, seenIds);
    if (!id) return null;

    const message = {
        id,
        kind,
        bar: normalizeBar(value.bar),
        postId: text(value.postId),
        author: text(value.author) || (value.mine === true ? fallbackAuthor : ''),
        body: text(value.body),
        read: value.read === true,
    };
    if (value.mine === true) message.mine = true;
    if (text(value.to)) message.to = text(value.to);
    const replyTo = integerAtLeast(value.replyTo, 1);
    if (replyTo !== null) message.replyTo = replyTo;
    const quote = text(value.quote);
    if (quote) message.quote = quote;
    return message;
}

function normalizePending(value, seenIds, fallbackAuthor) {
    if (!isObject(value)) return null;
    const kind = text(value.kind);
    if (!PENDING_KINDS.has(kind)) return null;

    const id = recordId(value.id, seenIds);
    if (!id) return null;

    const pending = {
        id,
        kind,
        bar: normalizeBar(value.bar),
        postId: text(value.postId),
        title: text(value.title),
        body: text(value.body),
        author: text(value.author) || fallbackAuthor,
    };
    const to = text(value.to);
    if (to) pending.to = to;
    const replyTo = integerAtLeast(value.replyTo, 2);
    if (replyTo !== null) pending.replyTo = replyTo;
    const quote = text(value.quote);
    if (quote) pending.quote = quote;
    let floor = integerAtLeast(value.floor, 1);
    if (floor === null && kind === 'publish') floor = 1;
    if (floor !== null) pending.floor = floor;
    return pending;
}

function seedPosts() {
    const entries = [
        {
            bar: '夜航吧',
            title: '末班公交最后一排，为什么总有人把伞忘在座位上？',
            author: '末班乘客',
            body: '连着两周坐末班车，后排每天都多一把伞。司机说不是失物招领，是调度站阿姨怕下雨，悄悄把备用伞放在最容易被看见的位置。结果现在大家开始主动还伞，还留便签写自己借了几站路。',
            replies: [
                { author: '夜班司机老陈', body: '那条线雨多，借伞的人比丢伞的多。昨晚还有人在伞柄绑了颗薄荷糖。' },
                { author: '靠窗第三排', body: '我坐过一站，伞面写着“明早还到起点站”，突然像参加了一个很短的约定。' },
            ],
        },
        {
            bar: '旧城吧',
            title: '老粮仓改自习室，木门该保留还是换隔音门？',
            author: '巷口修表',
            body: '社区准备把废弃粮仓改成免费自习室。有人舍不得那扇一推就响的旧木门，说声音就是老城的钟；也有人担心复习时被门轴声打断。设计图里两种方案只差一扇门的预算。',
            replies: [
                { author: '木屑味', body: '先修门轴再谈隔音，很多旧门响不是老，是合页缺油。' },
                { author: '二楼备考', body: '保留门，门口放一小块软垫和慢推提示，我觉得比全换掉有记忆。' },
            ],
        },
        {
            bar: '食光吧',
            title: '番茄炒蛋到底该不该放糖？食堂窗口贴了两张投票纸',
            author: '食堂三楼常客',
            body: '窗口师傅把糖罐放在台面，让两派各投一票，目前 37 比 36。最离谱的是有人投完咸口又去甜口那边排队，说想科学对比，师傅居然认真记了双份意见。',
            replies: [
                { author: '一勺半糖', body: '只要别做成番茄果酱，半勺糖确实能把酸味收住。' },
                { author: '只认葱花', body: '我宣布葱花才是中立派，放不放糖它都能救场。' },
            ],
        },
        {
            bar: '手作吧',
            title: '第一次做陶杯，杯底裂了但装水不漏，该留着吗？',
            author: '泥点满袖',
            body: '拉坯时手一抖，杯底留下一条细裂纹，烧完竟然能装热水。老师说结构不稳，朋友却觉得像闪电纹。现在它被供在窗台，谁路过都要投一次“用”或“藏”。',
            replies: [
                { author: '窑边等火', body: '先做一次冷热测试，不漏再当笔筒，别拿热茶赌它的脾气。' },
                { author: '歪杯收藏家', body: '留着吧，裂纹是那次手抖唯一没被修掉的证据。' },
            ],
        },
        {
            bar: '影迷吧',
            title: '老电影里的报纸道具，细看日期全穿帮',
            author: '散场再走',
            body: '昨晚重看一部黑白片，主角紧张地翻报纸，镜头扫到角落，日期比剧情里的季节晚了三个月。更妙的是下一页广告和上一场戏里的海报还是同一家店，像剧组把道具直接传了场。',
            replies: [
                { author: '暂停键常驻', body: '我以前只盯手表，后来发现报纸和车票才是道具组的藏宝图。' },
                { author: '后排观众', body: '这种小穿帮反而可爱，说明那天全组都在忙着把故事讲圆。' },
            ],
        },
        {
            bar: '摸鱼吧',
            title: '办公室饮水机换成了会报天气的，结果全组开始等它说晴',
            author: '工位盆栽',
            body: '新饮水机接水时会播报天气。周一大家还嫌吵，周三开始有人端着空杯站在旁边等一句“午后转晴”，听完才回去改表。行政说下个月可以关语音，全组罕见地联名反对。',
            replies: [
                { author: '咖啡续杯', body: '我们组需要的是每天一句“今天适合准点下班”。' },
                { author: '靠窗工位', body: '建议把天气预报改成“水已烧开”，至少不会有人等错杯子。' },
            ],
        },
        {
            bar: '书页吧',
            title: '读完一本借来的旧书，发现上一位读者用铅笔画了面包店地图',
            author: '夹书签的人',
            body: '书里每隔几十页就出现一个小面包图标，连起来居然是街区的散步路线。最后一页写着“如果书回到你手里，替我去买一个盐面包”。我按图走了四十分钟，店真的还在。',
            replies: [
                { author: '旧书摊常客', body: '这比夹一张收据浪漫多了，至少收据不会指路。' },
                { author: '盐面包同盟', body: '所以买到没有？没买到的话这地图今天又多了一位接力读者。' },
            ],
        },
        {
            bar: '露营吧',
            title: '公园草坪露营，隔壁帐篷用锅盖当风铃，声音居然挺治愈',
            author: '周末搭棚',
            body: '风一大，锅盖撞在木叉上叮叮当当，起初以为谁家开饭，后来整个草坡都安静下来听。小朋友给这套装置起名“开饭铃”，天黑前还有两顶帐篷专程搬过来借风。',
            replies: [
                { author: '折叠椅研究员', body: '记得别用不粘锅，风大时涂层先抗议。' },
                { author: '草地观察员', body: '露营的仪式感有时候就是一根绳和一口锅。' },
            ],
        },
    ];

    return entries.map(entry => {
        const id = makeId();
        const key = postContentKey(entry);
        return {
            id,
            bar: entry.bar,
            title: entry.title,
            author: entry.author,
            body: entry.body,
            replies: entry.replies.map(reply => normalizeReply(reply, key)),
            liked: false,
            favorite: false,
            likes: resolvedLikes(entry, false, key),
        };
    });
}

function initialYlg() {
    const posts = shuffled(seedPosts());
    return {
        name: DEFAULT_NAME,
        bio: '',
        posts,
        feed: posts.map(post => post.id),
        messages: [],
        muted: [],
        pending: [],
    };
}

export function normalizeYlg(raw) {
    if (raw === undefined || raw === null) return initialYlg();
    const source = isObject(raw) ? raw : {};
    const name = text(source.name) || DEFAULT_NAME;
    const bio = text(source.bio);

    const postIds = new Set();
    const posts = [];
    if (Array.isArray(source.posts)) {
        for (const item of source.posts) {
            const post = normalizePost(item, postIds);
            if (post) posts.push(post);
        }
    }

    const feed = [];
    const seenFeed = new Set();
    if (Array.isArray(source.feed)) {
        for (const value of source.feed) {
            const id = text(value);
            if (!postIds.has(id) || seenFeed.has(id)) continue;
            seenFeed.add(id);
            feed.push(id);
        }
    }

    const messageIds = new Set();
    const messages = [];
    if (Array.isArray(source.messages)) {
        for (const item of source.messages) {
            const message = normalizeMessage(item, messageIds, name);
            if (message) messages.push(message);
        }
    }

    const muted = [];
    const seenMuted = new Set();
    if (Array.isArray(source.muted)) {
        for (const value of source.muted) {
            const bar = normalizeBar(value);
            if (seenMuted.has(bar)) continue;
            seenMuted.add(bar);
            muted.push(bar);
        }
    }

    const pendingIds = new Set();
    const pending = [];
    if (Array.isArray(source.pending)) {
        for (const item of source.pending) {
            const action = normalizePending(item, pendingIds, name);
            if (action) pending.push(action);
        }
    }

    return { name, bio, posts, feed, messages, muted, pending };
}

function ensureMutableState(state) {
    if (!Array.isArray(state.posts)) state.posts = [];
    if (!Array.isArray(state.feed)) state.feed = [];
    if (!Array.isArray(state.messages)) state.messages = [];
    if (!Array.isArray(state.muted)) state.muted = [];
    if (!Array.isArray(state.pending)) state.pending = [];
    state.name = text(state.name) || DEFAULT_NAME;
    state.bio = text(state.bio);
}

export function queueYlg(state, action) {
    if (!isObject(state) || !isObject(action)) return null;
    ensureMutableState(state);
    const kind = text(action.kind);
    const author = state.name;

    if (kind === 'unmute') {
        const name = comparable(normalizeBar(action.bar));
        const bar = state.muted.find(item => comparable(item) === name);
        if (!bar) return null;
        state.muted = state.muted.filter(item => item !== bar);

        const id = freshId(idsFrom(state.messages, state.pending));
        state.messages.push({
            id,
            kind: 'unmute',
            bar,
            postId: '',
            author,
            body: `已解除「${bar}」的禁言`,
            read: true,
            mine: true,
        });
        const pending = {
            id,
            kind: 'unmute',
            bar,
            postId: '',
            title: '',
            body: '',
            author,
        };
        state.pending.push(pending);
        return pending;
    }

    if (kind === 'publish') {
        const bar = normalizeBar(action.bar);
        const title = text(action.title);
        const body = text(action.body);
        if (!title || !body || bar === '吧' || bar.length > 60 || isYlgMuted(state, bar)) return null;

        const id = freshId(idsFrom(state.posts, state.messages, state.pending));
        state.posts.push({
            id,
            bar,
            title,
            author,
            body,
            replies: [],
            liked: false,
            favorite: false,
            likes: 0,
            mine: true,
        });
        state.feed = [id, ...state.feed.filter(item => item !== id)];
        const pending = {
            id,
            kind: 'publish',
            bar,
            postId: id,
            title,
            body,
            author,
            floor: 1,
        };
        state.pending.push(pending);
        return pending;
    }

    if (kind === 'comment') {
        const post = state.posts.find(item => item?.id === text(action.postId));
        const body = text(action.body);
        if (!post || !body) return null;
        const bar = normalizeBar(post.bar);
        if (isYlgMuted(state, bar)) return null;
        post.bar = bar;
        if (!Array.isArray(post.replies)) post.replies = [];

        let replyTo = null;
        let target = null;
        if (action.replyTo !== undefined && action.replyTo !== null && action.replyTo !== '') {
            replyTo = integerAtLeast(action.replyTo, 2);
            if (replyTo === null) return null;
            target = post.replies[replyTo - 2];
            if (!isObject(target)) return null;
        }

        const ownFloor = post.replies.length + 2;
        const id = freshId(idsFrom(state.pending));
        const reply = { author, body, liked: false, likes: 0, mine: true };
        const pending = {
            id,
            kind: 'comment',
            bar,
            postId: post.id,
            title: text(post.title),
            body,
            author,
            floor: ownFloor,
        };
        if (target) {
            const to = text(target.author);
            const quote = text(target.body);
            reply.to = to;
            reply.replyTo = replyTo;
            reply.quote = quote;
            pending.to = to;
            pending.replyTo = replyTo;
            pending.quote = quote;
        }
        post.replies.push(reply);
        state.pending.push(pending);
        return pending;
    }

    if (kind === 'reply') {
        const source = state.messages.find(item => item?.id === text(action.messageId));
        const body = text(action.body);
        if (!source || !body) return null;
        const bar = normalizeBar(source.bar);
        if (isYlgMuted(state, bar)) return null;

        source.bar = bar;
        source.read = true;
        const id = freshId(idsFrom(state.messages, state.pending));
        state.messages.push({
            id,
            kind: 'reply',
            bar,
            postId: text(source.postId),
            author,
            to: text(source.author),
            body,
            read: true,
            mine: true,
        });
        const post = state.posts.find(item => item?.id === text(source.postId));
        const pending = {
            id,
            kind: 'reply',
            bar,
            postId: text(source.postId),
            title: post ? text(post.title) : '',
            body,
            author,
        };
        if (text(source.author)) pending.to = text(source.author);
        state.pending.push(pending);
        return pending;
    }

    return null;
}

function replaceFeed(state, request, result) {
    if (!Array.isArray(result?.posts)) return false;

    const existing = new Map();
    for (const post of state.posts) {
        if (!isObject(post)) continue;
        const key = postKey(post);
        if (!existing.has(key)) existing.set(key, post);
    }

    const knownIds = idsFrom(state.posts, state.pending);
    const feed = [];
    const seenFeed = new Set();
    const seenKeys = new Set();
    for (const item of result.posts) {
        if (!isObject(item)) continue;
        const bar = normalizeBar(item.bar || request.bar);
        const title = text(item.title);
        const body = text(item.body);
        if (!title && !body) continue;
        const key = postKey({ bar, title: title || '无标题' });
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);

        let post = existing.get(key);
        if (!post) {
            const id = freshId(knownIds);
            const author = text(item.author) || '匿名吧友';
            const cleanTitle = title || '无标题';
            const contentKey = postContentKey({ bar, title: cleanTitle, body, author });
            post = {
                id,
                bar,
                title: cleanTitle,
                author,
                body,
                replies: [],
                liked: false,
                favorite: false,
                likes: resolvedLikes(item, false, contentKey),
            };
            state.posts.push(post);
            existing.set(key, post);
        }
        if (!seenFeed.has(post.id)) {
            seenFeed.add(post.id);
            feed.push(post.id);
        }
    }
    state.feed = feed;
    return true;
}

function applyPost(result, request, state) {
    if (!isObject(result)) return false;
    const post = state.posts.find(item => item?.id === text(request.postId));
    if (!post) return false;

    let changed = false;
    const body = text(result.body);
    if (body && post.mine !== true && post.body !== body) {
        post.body = body;
        changed = true;
    }
    if (Array.isArray(result.replies)) {
        if (!Array.isArray(post.replies)) post.replies = [];
        const existing = new Set(post.replies.map(replyKey));
        for (const item of result.replies) {
            const reply = normalizeReply(item, postContentKey(post));
            if (!reply) continue;
            const key = replyKey(reply);
            if (existing.has(key)) continue;
            existing.add(key);
            post.replies.push(reply);
            changed = true;
        }
    }
    return changed;
}

function actionBar(action, state) {
    const direct = text(action?.bar);
    if (direct) return normalizeBar(direct);
    const postId = text(action?.postId) || (action?.kind === 'publish' ? text(action?.id) : '');
    const post = state.posts.find(item => item?.id === postId);
    return normalizeBar(post?.bar || DEFAULT_BAR);
}

function applyUpdate(state, request, result) {
    if (!isObject(result) || !Array.isArray(result.events)) return false;

    const requested = Array.isArray(request.actions)
        ? new Map(request.actions.map((item, index) => [text(item?.id), index]).filter(([id]) => id))
        : null;
    const active = new Map();
    for (const [pendingIndex, action] of state.pending.entries()) {
        const id = text(action?.id);
        if (!id || (requested && !requested.has(id))) continue;
        active.set(id, { action, index: requested ? requested.get(id) : pendingIndex });
    }

    const unmuteAt = new Map();
    for (const item of active.values()) {
        if (item.action.kind !== 'unmute') continue;
        const bar = comparable(normalizeBar(item.action.bar));
        unmuteAt.set(bar, Math.max(unmuteAt.get(bar) ?? -1, item.index));
    }

    const messageIds = idsFrom(state.messages);
    const handled = new Set();
    const seenEvents = new Set();
    for (const event of result.events) {
        if (!isObject(event)) continue;
        const actionId = text(event.actionId);
        const current = active.get(actionId);
        if (!current) continue;
        const { action, index } = current;
        const kind = text(event.kind);
        if (kind !== 'reply' && kind !== 'mute') continue;

        const body = text(event.body);
        if (!body) continue;
        const author = text(event.author) || (kind === 'mute' ? '吧务' : '匿名吧友');
        const bar = actionBar(action, state);
        const postId = text(action.postId) || (action.kind === 'publish' ? text(action.id) : '');
        const eventKey = JSON.stringify([actionId, kind, comparable(author), comparable(body)]);
        handled.add(actionId);
        if (seenEvents.has(eventKey)) continue;
        seenEvents.add(eventKey);

        if (kind === 'mute') {
            const id = freshId(messageIds);
            state.messages.push({
                id,
                kind: 'mute',
                bar,
                postId,
                author,
                body,
                read: false,
            });
            if (index > (unmuteAt.get(comparable(bar)) ?? -1) && !isYlgMuted(state, bar)) {
                state.muted.push(bar);
            }
            continue;
        }

        const id = freshId(messageIds);
        const floor = integerAtLeast(action.floor, 1);
        const context = floor === null ? {} : {
            replyTo: floor,
            to: text(action.author),
            quote: text(action.body),
        };
        state.messages.push({
            id,
            kind: 'reply',
            bar,
            postId,
            author,
            body,
            read: false,
            ...context,
        });
        if (action.kind === 'comment' || action.kind === 'publish') {
            const post = state.posts.find(item => item?.id === postId);
            if (post) {
                if (!Array.isArray(post.replies)) post.replies = [];
                const reply = normalizeReply({ author, body, likes: event.likes, ...context }, postContentKey(post));
                const key = reply ? replyKey(reply) : '';
                if (reply && !post.replies.some(item => replyKey(item) === key)) {
                    post.replies.push(reply);
                }
            }
        }
    }

    for (const [id, current] of active) {
        if (current.action.kind === 'unmute') handled.add(id);
    }
    if (handled.size) {
        state.pending = state.pending.filter(item => !handled.has(text(item?.id)));
    }
    return handled.size > 0;
}

export function applyYlg(state, request = {}, result = null) {
    if (!isObject(state)) return false;
    ensureMutableState(state);
    if (!isObject(request)) return false;

    const mode = text(request.mode);
    if (mode === 'home' || mode === 'search' || mode === 'bar') {
        return replaceFeed(state, request, result);
    }
    if (mode === 'post') {
        return applyPost(result, request, state);
    }
    if (mode === 'update') {
        return applyUpdate(state, request, result);
    }
    return false;
}
