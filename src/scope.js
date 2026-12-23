import { formatStory, selectStory } from './lore.js';
import {
    collectReadDetails, collectWorldbookBlocks, getCharacterCard,
} from './phone-chat.js';

// The host's worldbook loader does not accept an AbortSignal.
async function readBooks(options, signal) {
    if (!signal) return collectWorldbookBlocks(options);
    let abort;
    const cancelled = new Promise((_, reject) => {
        abort = () => reject(signal.reason);
        signal.addEventListener('abort', abort, { once: true });
    });
    try {
        return await Promise.race([collectWorldbookBlocks(options), cancelled]);
    } finally {
        signal.removeEventListener('abort', abort);
    }
}

export function hasScopeReads(scope = {}) {
    return scope.chatIncludeCharacterCard === true
        || scope.chatIncludeVariables === true
        || scope.chatIncludeWorldEngine === true
        || scope.chatIncludeBaiBai === true
        || scope.chatIncludeLittleWhiteBox === true
        || (!!scope.chatWorldbookMode && scope.chatWorldbookMode !== 'none');
}

export async function collectLoreWorldbooks(context, settings, story, signal) {
    const { chatWorldbookMode, chatWorldbookMixed, worldbookSelection, chatIncludeHidden } = settings;
    if (!chatWorldbookMode || chatWorldbookMode === 'none') return [];
    return collectScopeReferences(context, {
        story, chatWorldbookMode, chatWorldbookMixed, worldbookSelection, chatIncludeHidden,
    }, signal, { includeStory: false });
}

export async function collectScopeReferences(context, scope, signal, options = {}) {
    const includeStory = options.includeStory !== false;
    signal?.throwIfAborted?.();
    const story = selectStory(context, scope, scope.story);
    // A new assistant chat may have neither visible story messages nor a single character.
    const optionalRecent = options.allowMissing && scope.story?.mode === 'recent';
    if (story.error && includeStory && !optionalRecent) throw new Error(story.error);
    const parts = [];
    const card = scope.chatIncludeCharacterCard || scope.chatWorldbookMode === 'character' ? getCharacterCard(context) : null;
    if (scope.chatIncludeCharacterCard && !card && !options.allowMissing) throw new Error('当前聊天没有可读取的角色卡。');
    if (scope.chatIncludeCharacterCard && card) {
        parts.push(['角色卡资料', card.name, card.description, card.personality, card.scenario].filter(Boolean).join('\n'));
    }
    const details = collectReadDetails(context, scope);
    if (details.variableState) parts.push(`当前变量：\n${details.variableState}`);
    for (const block of details.worldEngineBlocks) parts.push(`${block.name}：\n${block.content}`);
    if (details.baiBaiSummary) parts.push(`柏宝书摘要：\n${details.baiBaiSummary}`);
    if (details.littleWhiteBoxSummary) parts.push(`小白盒总结：\n${details.littleWhiteBoxSummary}`);
    if (includeStory && story.selected.length) parts.push(`<当前主线原文>\n${formatStory(story.selected, context)}\n</当前主线原文>`);

    // Only the selected main-chat messages may trigger worldbook keywords.
    const books = await readBooks({
        context, settings: scope, data: scope, characterCard: card,
        mainChat: story.selected.map(item => item.message),
    }, signal);
    signal?.throwIfAborted?.();
    if (scope.chatWorldbookMode === 'manual') {
        const selection = Array.isArray(scope.worldbookSelection) ? scope.worldbookSelection : [];
        if (!selection.length) throw new Error('请先选择世界书条目。');
        for (const item of selection) {
            if (!books.some(block => block.book === item.name)) throw new Error(`《${item.name}》的选择已失效，请重新选择。`);
        }
    }
    for (const block of books) parts.push(`【世界书 · ${block.book} / ${block.title}】\n${block.content}`);
    return parts;
}
