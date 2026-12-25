/**
 * What a supplier's file may hold and a shop front may not: goods nobody may sell without a licence (or at all), and
 * goods that carry somebody else's brand or character. Read from the names, in Spanish or Chinese, when a file is
 * imported; the first are left out, the second come in hidden until somebody confirms them. No dependencies.
 */
interface Rule { id: string; /** In Chinese, for the back office. */ name: string; match: RegExp; /** Names in which the word means something harmless. */ except?: RegExp }

const FORBIDDEN: readonly Rule[] = [
    { id: 'adultos', name: '成人用品', match: /juguetes? para adultos|\bvibrador(es)?\b|consolador|muneca sexual|juguetes? sexual|lubricante (intimo|sexual)|condon|preservativo|lenceria (erotica|sexy)|\berotic|afrodisiaco|成人(用品|玩具)|情趣|自慰|飞机杯|震动棒|跳蛋|避孕套|安全套|延时喷|壮阳|催情/, except: /raton vibrador|cerdo vibrador|para (perr|gat)|宠物|老鼠/ },
    { id: 'vapeo', name: '电子烟和烟草', match: /\bvape|vapeador|cigarro|cigarrillo|\btabaco|nicotina(?!mida)|narguile|hookah|shisha|电子烟|烟弹|烟油|香烟|雪茄|烟丝|水烟|尼古丁|卷烟/, except: /encendedor|cenicero|estuche|caja para|cigarrera|juguete|烟灰|烟盒|打火机|戒烟|火机|玩具|雪茄枪/ },
    { id: 'alcohol', name: '酒类', match: /\bcervezas?\b|\bvinos?\b|\btequila\b|\bmezcal\b|\bwhisky|\bvodka\b|\bsake\b|\bsoju\b|\blicor(es)?\b|啤酒|白酒|红酒|烧酒|清酒|葡萄酒|米酒|黄酒|洋酒|威士忌|伏特加|鸡尾酒/, except: /vaso|copa|tarro|abridor|destapador|bolsa|hielera|porta|sacacorcho|botella|enfriador|color|globo|topper|vela|llavero|杯|开瓶|壶|架|袋|盒|色|气球|酒具|起子|冰桶|蜡烛|塞|插牌|钥匙|玩具|灯|贴|mantel|mascar|cojin|panuelo|cartel|spray|pantalon|vestido|cuenco|dispensador|apertura|捏|水晶泥|薯|面膜|喷雾|桌布|方巾|垫|碗|牌/ },
    { id: 'armas', name: '武器和管制器具', match: /\bnavajas?\b|\bdagas?\b|\bmachete|\bkatana|ballesta|\bpistola de (balines|aire comprimido|gas)|\btaser|gas pimienta|manopla|\bnunchaku|\bbalines?\b|\bairsoft|匕首|军刀|武士刀|弹簧刀|折叠刀|电击|防狼|辣椒喷|指虎|双节棍|弓弩|气枪|手铐|甩棍/, except: /juguete|disfraz|llavero|globo|afeita|barber|rasur|repuesto|boxe|mosquito|dinosaurio|deshebr|玩具|道具|钥匙|挂件|气球|装饰|派对|cosplay|橡皮|泡沫|剃须|刮须|双面刀片|拳|击手靶|灭蚊|恐龙|夹毛/ },
    { id: 'medicinas', name: '药品', match: /medicament|antibiotic|\bpastillas? (para|de) (el |la )?(dolor|adelgazar|dormir)|adelgazante|inyecci|jeringa|药品|感冒药|止痛药|消炎药|抗生素|减肥药|胶囊(?!咖啡|旅馆|伞|公寓|壳)|注射|针剂|处方|风油精|清凉油|红花油|眼药水|膏药/, except: /pastillero|juguete|mascota|jeringa de agua|cortar medicament|moldead|masaje|limpiador|desmaquill|hielo|玩具|宠物|药盒|分药器|切药|水枪|注塑|卸妆|洁面|冰格|按摩/ },
    { id: 'pirotecnia', name: '烟花爆竹', match: /fuegos? artificial|pirotecni|\bcohetes? (de|para) (fiesta|trueno)|petardo|冷烟花|烟花棒|爆竹|鞭炮|烟花筒/, except: /globo|decoracion|lampara|灯|气球|贴|画|图案|帘|花纹/ },
];

/** Brands and characters that are copied most. A real licence is possible, so somebody has to look. */
const BRANDS: Rule = {
    id: 'marca', name: '疑似品牌或卡通形象',
    match: new RegExp([
        // Characters
        'disney|mickey|\\bminnie|stitch|\\bfrozen\\b|\\belsa\\b|princesas? disney|winnie|\\bpooh\\b|marvel|avengers|spider ?-?man|hombre arana|\\bhulk\\b|iron ?man|batman|superman|\\bdc comics|pokemon|pikachu|hello kitty|sanrio|kuromi|cinnamoroll|my melody|labubu|\\bpop mart|minion|peppa|paw patrol|patrulla canina|bob esponja|sponge ?bob|snoopy|doraemon|shin ?-?chan|\\bnaruto|dragon ball|\\bgoku\\b|one piece|sailor moon|barbie|hot wheels|\\blego\\b|\\bcars\\b.*mcqueen|rayo mcqueen|toy story|\\bbluey\\b|among us|minecraft|roblox|fortnite|super mario|\\bsonic\\b|\\bzelda\\b|harry potter|star wars|skibidi|k-?pop demon|demon slayer|jujutsu|squid game|capibara stitch',
        '迪士尼|迪斯尼|米奇|米老鼠|米妮|史迪(仔|奇)|星黛露|玲娜贝儿|维尼|爱莎|艾莎|冰雪奇缘|草莓熊|漫威|蜘蛛侠|钢铁侠|复仇者|奥特曼|蝙蝠侠|超人(?!气)|宝可梦|皮卡丘|精灵球|凯蒂猫|hello ?kitty|kt ?猫|三丽鸥|库洛米|美乐蒂|玉桂狗|大耳狗|帕恰狗|拉布布|泡泡玛特|小黄人|小猪佩奇|汪汪队|海绵宝宝|派大星|史努比|哆啦|机器猫|蜡笔小新|火影|七龙珠|龙珠|海贼王|美少女战士|芭比|乐高|我的世界|马里奥|索尼克|哈利.?波特|星球大战|马桶人|鬼灭|咒术|鱿鱼游戏|宫崎骏|龙猫|千与千寻|巴斯光年|玩具总动员|睡衣小英雄|小马宝莉|葫芦娃|喜羊羊|熊出没|哪吒|懒羊羊|线条小狗|loopy|chiikawa|ちいかわ|吉伊',
        // Fashion, beauty, technology
        'louis vuitton|\\blv\\b|gucci|chanel|\\bdior\\b|prada|hermes|rolex|cartier|balenciaga|versace|burberry|fendi|michael kors|\\bcoach\\b|\\bysl\\b|\\bnike\\b|adidas|\\bpuma\\b|jordan|yeezy|supreme|north face|ray ?-?ban|oakley|pandora|swarovski|tiffany|van cleef|omega\\b.*reloj|casio|\\bg-?shock|lacoste|calvin klein|tommy hilfiger|levi.?s|crocs|\\bvans\\b|converse|new balance|under armour|victoria.?s secret|\\bmac\\b (labial|lipstick)|\\bnyx\\b|maybelline|airpods|\\biphone \\d+ (original|nuevo)|\\bapple watch|samsung galaxy|\\bjbl\\b|\\bbeats\\b|\\bsony\\b|\\bbose\\b|stanley|starbucks|coca ?-?cola|\\bferrari\\b|\\bbmw\\b|mercedes benz',
        '路易.?威登|驴牌|古驰|香奈儿|小香风?款|迪奥|普拉达|爱马仕|劳力士|卡地亚|巴黎世家|范思哲|巴宝莉|芬迪|圣罗兰|耐克|阿迪|彪马|匡威|万斯|新百伦|北面|雷朋|潘多拉|施华洛|蒂芙尼|四叶草.*梵克|梵克雅宝|卡西欧|浪琴|欧米茄|鳄鱼牌|维密|苹果(手表|耳机)|星巴克|可口可乐|法拉利|宝马|奔驰|(?:^|[^非])仿牌|高仿|复刻|大牌同款|1 ?: ?1 ?(复刻|高仿)|莆田',
    ].join('|')),
    // What fits a phone or a car says so without being one.
    except: /(para|compatible con) (iphone|samsung|apple|carro|auto)/,
};

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export interface Doubt { id: string; name: string; /** The word that gave it away. */ word: string }
const find = (rule: Rule, text: string): Doubt | null => {
    const hit = rule.match.exec(text);
    return hit && !rule.except?.test(text) ? { id: rule.id, name: rule.name, word: hit[0].trim().slice(0, 40) } : null;
};

/** What DESCU may not sell. */
export const forbidden = (names: string): Doubt | null => {
    const text = fold(names);
    for (const rule of FORBIDDEN) { const d = find(rule, text); if (d) return d; }
    return null;
};
/** Somebody else's brand or character, as far as the name tells. */
export const branded = (names: string): Doubt | null => find(BRANDS, fold(names));
/** Words of the supplier behind which the photo shows a brand: too little to hold goods back, enough not to put them in front. */
const HINTED = /风火轮|泡泡马特|豪车|豪車|易拉罐|可乐|明星公仔|nice-?sicle|needoh/;
/** May stand in front, in a text or a selection: nobody else's brand and nothing that only looks like it slipped in. */
export const presentable = (p: { title_es: string; title_zh?: string | null }): boolean => { const names = fold(`${p.title_es} ${p.title_zh ?? ''}`); return !forbidden(names) && !branded(names) && !HINTED.test(names); };
