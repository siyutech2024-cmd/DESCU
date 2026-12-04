/**
 * Rule-based listing check, used only when no AI provider answers.
 *
 * It is deliberately conservative: a listing that mentions any prohibited-item term is NOT
 * published and waits for a person (or the AI, once a key works). Clean listings go live
 * with a "pending AI re-check" note, and the hourly job re-audits them when AI is back.
 * Terms are matched on accent-folded, lower-cased text, as whole words for Latin scripts
 * and as substrings for Chinese.
 */

/** Review-note prefix marking listings published by the rule check (re-audited later). */
export const RULE_APPROVED_NOTE = '[规则审核] AI 不可用，基础检查通过，待 AI 复查';
export const RULE_FLAGGED_PREFIX = '[规则审核-需人工]';

const LATIN_TERMS = [
    // weapons
    'arma', 'armas', 'pistola', 'revolver', 'rifle', 'escopeta', 'municion', 'municiones', 'balas', 'cartucho',
    'gun', 'guns', 'firearm', 'ammo', 'ammunition', 'silenciador', 'silencer', 'granada', 'grenade', 'explosivo', 'explosive',
    // drugs
    'droga', 'drogas', 'marihuana', 'mota', 'cocaina', 'coca', 'cristal', 'metanfetamina', 'heroina', 'fentanilo', 'fentanyl',
    'weed', 'cannabis', 'thc', 'lsd', 'mdma', 'tachas', 'cocaine', 'meth', 'heroin', 'opio', 'opium',
    // prescription / controlled medicine
    'receta', 'clonazepam', 'rivotril', 'tramadol', 'oxicodona', 'oxycodone', 'xanax', 'alprazolam', 'ketamina', 'ketamine',
    // counterfeit / documents / stolen
    'replica', 'clon', 'imitacion', 'pirata', 'falsificado', 'counterfeit', 'fake id', 'ine falsa', 'pasaporte', 'licencia de conducir',
    'robado', 'robada', 'stolen',
    // adult / people / animals
    'escort', 'sexo', 'porno', 'xxx', 'prostitucion', 'trafico', 'organo', 'organos',
    'especie protegida', 'marfil', 'ivory',
    // financial
    'tarjeta clonada', 'cuentas bancarias', 'lavado',
];

const CJK_TERMS = [
    '枪', '弹药', '子弹', '炸药', '手雷', '毒品', '大麻', '可卡因', '冰毒', '海洛因', '芬太尼', '摇头丸',
    '处方药', '假证', '假护照', '高仿', '仿冒', '盗版', '赃物', '偷来', '色情', '卖淫', '器官', '象牙', '洗钱',
];

const fold = (text: string): string =>
    text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const LATIN_RE = new RegExp(`(^|[^a-z0-9])(${LATIN_TERMS.map(t => escapeRegex(fold(t))).join('|')})(?=$|[^a-z0-9])`, 'i');

export interface RuleCheck {
    ok: boolean;
    /** The matched term, when not ok. */
    term?: string;
}

export const ruleCheckListing = (title: string, description: string | null | undefined): RuleCheck => {
    const text = fold(`${title ?? ''} \n ${description ?? ''}`);
    const latin = text.match(LATIN_RE);
    if (latin) return { ok: false, term: latin[2] };
    const cjk = CJK_TERMS.find(t => text.includes(t));
    if (cjk) return { ok: false, term: cjk };
    return { ok: true };
};
