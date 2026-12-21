import {
    collectReadDetails,
    collectWorldbookBlocks,
    firstVariableCandidate,
    getCharacterCard,
    recentStory,
} from './phone-chat.js';

// Only associate an occupation with the person in the same record.
function variableRoles(value, roles, key = '', depth = 0) {
    if (!value || typeof value !== 'object' || depth > 8) return;
    const name = value.姓名 || value.name || key;
    const role = value.社会身份 || value.身份 || value.职业 || value.identity || value.occupation;
    if (typeof name === 'string' && name && typeof role === 'string') roles.push(`${name}是${role}`);
    for (const [childKey, child] of Object.entries(value)) variableRoles(child, roles, childKey, depth + 1);
}

export async function storyEvidence({ context, settings, data }) {
    const mainChat = recentStory(context.chat, settings);
    const card = getCharacterCard(context);
    const lines = mainChat.map(item => item.mes || item.message);
    if (settings.chatIncludeCharacterCard && card) {
        lines.push(`姓名：${card.name}\n${card.description}`, card.personality, card.scenario);
    }
    if (settings.chatIncludeVariables) variableRoles(firstVariableCandidate(context), lines);
    // 微信只用变量里的姓名与身份关系，不把整份变量状态写进故事证据。
    const details = collectReadDetails(context, { ...settings, chatIncludeVariables: false });
    for (const block of details.worldEngineBlocks) {
        if (block?.content) lines.push(`${block.name || '世界引擎'}\n${block.content}`);
    }
    if (details.baiBaiSummary) lines.push(`历史剧情摘要\n${details.baiBaiSummary}`);
    if (details.littleWhiteBoxSummary) lines.push(`扩展剧情总结\n${details.littleWhiteBoxSummary}`);
    const blocks = await collectWorldbookBlocks({ context, settings, data, mainChat, characterCard: card });
    for (const block of blocks) lines.push(`${block.title}\n${block.content}`);
    return lines.filter(Boolean).join('\n\n');
}

function clean(value) {
    return String(value || '').normalize('NFKC').replace(/[\s“”「」『』"《》]/gu, '');
}

function matchesRole(text, role) {
    const candidate = clean(text).replace(/^(?:社会身份|身份|职业|职务)[:为是]/, '').replace(/^(?:一名|一位|一个)/, '');
    return !/(?:不是|并非|曾是|假扮|冒充|不再是|想成为)/.test(candidate)
        && candidate.replaceAll('的', '') === role.replaceAll('的', '');
}

function explicitIdentity(text, name, role) {
    const lines = String(text).split(/[。！？；;\n，,]/u).map(clean);
    return lines.some((line, index) => {
        const record = line.replace(/^(?:姓名|名字):/, '');
        if (record === name && /^(?:社会身份|职业|身份|职务):/.test(lines[index + 1])) {
            return matchesRole(lines[index + 1], role);
        }
        if (!record.startsWith(name)) return false;
        const tail = record.slice(name.length);
        const prefix = /^(?:是|担任|任职于|(?:的)?(?:社会身份|身份|职业|职务)[是为:]|:|\()/.exec(tail);
        if (!prefix) return false;
        return matchesRole(tail.slice(prefix[0].length).replace(/\)$/, ''), role);
    });
}

export async function verifyStoryIdentity({ context, settings, data, name, identity }) {
    const role = clean(identity);
    const person = clean(name);
    if (!person || !role.replaceAll('的', '') || /[。!?;,，:]/.test(person + role)) throw new Error('请填写人物姓名和具体社会身份');
    const evidence = await storyEvidence({ context, settings, data });
    const player = context.name1 === name;
    const persona = player ? (context.personaDescription || context.powerUserSettings?.persona_description || '') : '';
    const card = settings.chatIncludeCharacterCard ? getCharacterCard(context) : null;
    const profile = player ? persona : card?.name === name ? card.description : '';
    const descriptions = String(profile).split(/[。；;，,\n]/).map(clean).filter(Boolean);
    const profileMatch = matchesRole(descriptions[0], role)
        || (descriptions[0]?.startsWith('我是') && matchesRole(descriptions[0].slice(2), role));
    if (!player && card?.name !== name && !evidence.includes(name)) {
        throw new Error('在允许读取的剧情中找不到此人，请检查姓名或「读什么」设置');
    }
    if (profileMatch || explicitIdentity(persona, person, role) || explicitIdentity(evidence, person, role)) return;
    throw new Error('无法核实这项社会身份，请按剧情中的职业或身份填写，或检查「读什么」设置');
}
