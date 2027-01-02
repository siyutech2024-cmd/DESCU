import { LEFT_OUT } from '../seo/chatgptGoods.js';
import { hasContact, isBarred } from './pluginGoods.js';
import { branded } from './wholesaleChecks.js';

/**
 * Which wholesale goods the assistants (ChatGPT and the others) may show. They refuse goods that are, or look like, copies of
 * somebody else's brand or character, and nothing for adults. All of it stays on DESCU as it is: only the assistants' tools leave
 * it out. The answer is kept next to each product (`plugin_ok`, wholesaleIndex.ts), because the database does the searching: after
 * a change here raise RULE and work it out again for what is there (see database/migrations/2027-01-02_assistant_goods.sql).
 */
export const RULE = 2;

/** More than wholesaleChecks.ts knows: seen in our own catalogue, in Spanish or Chinese. Without accents, lower case. */
const MORE = new RegExp([
    // Characters
    '\\bgarfield|zootopia|intensamente|pompompurin|pochacco|badtz|gudetama|squirtle|charmander|bulbasaur|psyduck|\\beevee|snorlax|gengar|jigglypuff|togepi|pokebola|\\bnailong|\\byoda\\b|grogu|capitan america|\\bthor\\b|deadpool|\\bgroot\\b|spider-?gwen|\\bvenom\\b|demon hunters|huntrix|stranger things|chimuelo|pato donald|\\bdonald\\b|\\bdumbo\\b|\\btigger\\b|\\bbambi\\b|\\bwoody\\b|\\bjessie\\b|buzz lightyear|wazowski|\\bsullivan\\b|stella ?lou|lina ?bell|blancanieves|\\bmoana\\b|\\bmiffy\\b|\\bkirby\\b|\\bmiku\\b|hatsune|poppy playtime|huggy wuggy|incredibox|tom y jerry|\\bjerry\\b|monopoly|\\bpou\\b|eggy party|\\beggy\\b|tortugas? ninja|transformers|\\blol\\b|pusheen|cocomelon|baby shark|dorami|berenstain|nezha|totoro|ultraman|my little pony|lotso|chiikawa',
    '加菲|疯狂动物|布丁狗|酷企鹅|奶龙|初音|柯南|忍者神龟|变形金刚|宝可|三丽|角落生物|驯龙|佩奇|迪士|小黄鸭.*正版|联名|大牌|卡通ip|蛋仔派对',
    // Houses of perfume and fashion, cars, bottles
    'gaultier|azzaro|carolina herrera|rabanne|valentino|xerjoff|armani|lancome|givenchy|bvlgari|hugo boss|tom ford|\\bcreed\\b|sauvage|montblanc|dolce (&|y|and) gabbana|\\bcucci\\b|yves saint|lululemon|\\byeti\\b|\\bowala\\b|lamborghini|chevrolet|\\bjimny\\b|porsche|bugatti|\\btesla\\b|\\bharley\\b|兰博基尼|保时捷|特斯拉|高缇耶|阿玛尼|兰蔻|纪梵希|宝格丽',
    // Players and cups
    '\\bmessi\\b|cristiano ronaldo|\\bfifa\\b|\\bnba\\b|copa mundial|copa del mundo|\\bmundial\\b|世界杯|(?<!溜溜)梅西(?!梅)|c罗',
].join('|'));
/** Nothing for adults. */
const ADULT = /\bdildo|\bbdsm\b|consolador|仿真.{0,4}(jj|阳具)|振动棒/;

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export interface Judged { code?: string | null; title_es: string; title_zh?: string | null; description_es?: string | null }
export const fitForAssistants = (p: Judged): boolean => {
    const names = `${p.title_es} ${p.title_zh ?? ''}`, all = fold(names);
    return !hasContact(p.title_es) && !isBarred(`${p.title_es} ${p.description_es ?? ''}`) && !branded(names.replace(/televisi[oó]n/gi, '')) && !MORE.test(all) && !ADULT.test(all)
        && !LEFT_OUT.has(Number(/^M-(\d+)$/.exec(p.code ?? '')?.[1]));
};
