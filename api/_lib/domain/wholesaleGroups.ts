/**
 * How thousands of wholesale products are ordered: categories and, inside each, groups. A product belongs to one
 * group, chosen by hand or read from its name. The ids are the addresses of the pages (/mayoreo/c/bolsas-de-regalo),
 * so an id is never changed or used for something else. No dependencies: shared by the server, the page and the admin.
 */
import type { ShopType } from './shops.js';

type Words = Record<'es' | 'en' | 'zh', string>;
export interface Group { id: string; category: string; name: Words }
export interface Category { id: string; name: Words; /** Shops that usually sell it. */ shops: ShopType[]; groups: Group[] }

/** Everything of a category that is in none of its groups. */
const REST: Words = { es: 'Otros', en: 'Other', zh: '其他' };
const rules: { group: string; match: RegExp; within?: RegExp }[] = [];
const words = (es: string, en: string, zh: string): Words => ({ es, en, zh });
/** A group with the words, Spanish or Chinese, that give it away. */
const group = (id: string, es: string, en: string, zh: string, match: RegExp) => ({ id, name: words(es, en, zh), match });
const category = (id: string, es: string, en: string, zh: string, shops: ShopType[], groups: ReturnType<typeof group>[], /** Counts only where this is said as well. */ within?: RegExp, /** The category without one of its groups. */ rest?: RegExp): Category => {
    for (const g of groups) rules.push({ group: g.id, match: g.match, within });
    if (rest) rules.push({ group: `${id}-otros`, match: rest });
    return { id, name: words(es, en, zh), shops, groups: [...groups.map(({ match: _m, ...g }) => ({ ...g, category: id })), { id: `${id}-otros`, category: id, name: REST }] };
};

/** Said of the goods, not drawn on them: a key ring with a dog is not for dogs. */
const PET = /mascota|\bpara (perr|gat)|\bperros\b|\bgatos\b|canin[oa]|acuari|\bpecera|宠物|水族|鱼缸|胸背|牵引|仓鼠|鸟笼|犬|狗(窝|垫|碗|盆|粮|绳|玩|项|衣|链|牌|骨|咬|厕|笼|零食)|猫(砂|爬|抓|窝|碗|粮|绳|玩|项|薄荷|条|厕|颈)|逗猫|遛狗/;

/** In the order of the page. In which order the rules are tried is another matter: see ORDER below. */
export const CATEGORIES: readonly Category[] = [
    category('regalos', 'Bolsas y envolturas de regalo', 'Gift bags and wrapping', '礼品包装', ['regalos', 'papeleria', 'fiestas', 'mercado'], [
        group('cajas-de-regalo', 'Cajas de regalo', 'Gift boxes', '礼品盒', /cajas? (de |para )?(regalo|carton|plegable|joya)|礼品盒|礼物盒|礼盒|折叠盒|首饰盒|天地盖|盒子.*礼|gift box/),
        group('bolsitas', 'Bolsitas para dulces', 'Sweet bags', '糖果袋', /bolsit|celofan|organza|bolsas? (de|para) (dulce|celofan|tul)|糖果袋|纱袋|欧根纱|opp ?袋|自封袋|束口袋|抽绳袋|喜糖/),
        group('bolsas-de-regalo', 'Bolsas de regalo', 'Gift bags', '礼品袋', /bolsas? (de |para )?(regalo|papel|flores)|gift bag|礼品袋|礼物袋|礼袋|手提袋|纸袋|花袋|牛皮纸袋|开窗.*袋/),
        group('tarjetas', 'Tarjetas y sobres', 'Cards and envelopes', '贺卡信封', /\bsobres?\b|tarjetas? (de |para )?(felicit|regalo|cumple)|信封|贺卡|卡片/),
        group('papel-y-monos', 'Papel, moños y listones', 'Paper, bows and ribbon', '包装纸和丝带', /papel (de |para )?(regalo|envolver|envoltura|china)|\bmonos? (de |para )?regalo|\bliston|礼物纸|礼品纸|包装纸|花结|丝带|缎带|拉菲草|雪梨纸|包花纸|鲜花包装/),
    ]),
    category('fiesta', 'Fiesta', 'Party', '派对', ['fiestas', 'papeleria', 'regalos', 'mercado'], [
        group('globos', 'Globos', 'Balloons', '气球', /\bglobos?\b|气球(?!礼炮|灯|台灯|泵)|铝膜(?!.*(纸|袋|桌布|包|水晶泥|彩纸))|拱门(?!造型)|balloon/),
        group('velas-de-pastel', 'Velas y adornos de pastel', 'Cake candles and toppers', '蛋糕蜡烛和插件', /\bvelas?\b.*(cumple|pastel|numero|birthday)|topper|adorno.*pastel|\bcake\b|蛋糕插|插牌|生日蜡烛|数字蜡烛|蛋糕装饰|蛋糕插件|蛋糕架|冷烟花/),
        group('platos-y-vasos-de-fiesta', 'Platos y vasos de papel', 'Paper plates and cups', '纸盘纸杯', /desechable|servilleta|(plato|vaso)s? (de )?(papel|carton|fiesta)|popote|纸盘|纸杯|纸巾|吸管|一次性|桌裙/),
        group('decoracion-de-fiesta', 'Adornos de fiesta', 'Party decorations', '派对装饰', /guirnalda|banderin|cortina (metalica|de lluvia|decorativa)|confeti|pinata|\bfiesta|party|happy birthday|feliz cumple|雨丝帘|拉旗|拉花|派对|生日帽|生日(?!礼)|礼炮|彩带|背景布|横幅|荧光棒|发光头/),
    ]),
    category('papeleria', 'Papelería', 'Stationery', '文具', ['papeleria', 'abarrotes', 'mercado'], [
        group('cuadernos', 'Cuadernos y libretas', 'Notebooks', '本子', /cuaderno|libreta|\bagenda|notas adhesivas|block de|notebook|笔记本(?!电脑)|本子|记事本|便签|便利贴|日记本|手账|练习本|账本/),
        group('manualidades', 'Manualidades', 'Crafts', '手工材料', /foami|goma eva|pintura (de |con |por )?(diamante|numero)|manualidad|calcomania|pegatina|sticker|\bestampas?\b|\bwashi|limpiapipas|limpia pipas|扭扭棒|毛条(?!流沙)|\bcuentas (de|con)|单孔珠|木珠|\bbotones\b|纽扣|\bpompon(es)?\b|海绵纸|钻石画|数字油画|贴纸|贴画|手工|\bdiy\b|泡沫球|毛根|串珠|水钻|粘土|橡皮泥|亮片|画布|画框布|画架|lienzo|libros? (de |para )?colorear|彩画本|涂色|填色/),
        group('plumas-y-colores', 'Plumas y colores', 'Pens and colours', '笔和画材', /\bplumas?\b(?!.*(decorativ|atrapasue))|boligrafo|^(?!.*estuche).*\blapi(z|ces)\b|marcador|\bplumon|crayon|crayola|acuarela|pincel|resaltador|colores? (de |para )|圆珠笔|中性笔|铅笔|彩笔|马克笔|蜡笔|水彩|荧光笔|画笔|水笔|签字笔|白板笔|颜料|笔芯|钢笔/),
        group('utiles', 'Útiles escolares y oficina', 'School and office', '学习办公', /estuche.*(lapi|escolar)|lapicera|\btijera|pegamento|\bregla|sacapunta|borrador|engrapa|\bclip|folder|carpeta|calculadora|perforadora|cinta adhesiva|corrector liquido|笔袋|笔盒|笔筒|剪刀|胶水|胶棒|尺子|直尺|卷笔刀|转笔刀|橡皮擦|订书|文件|计算器|文具|胶带|修正带|白板|书签|书套|印章|打孔/),
    ]),
    category('juguetes', 'Juguetes', 'Toys', '玩具', ['jugueteria', 'regalos', 'papeleria', 'mercado'], [
        group('antiestres', 'Antiestrés', 'Fidget toys', '解压玩具', /squish|anti ?estres|\bslime|pop ?it|fidget|捏捏|解压|发泄|史莱姆|减压|水晶泥|慢回弹/),
        group('peluches', 'Peluches', 'Soft toys', '毛绒玩具', /peluche|felpa|毛绒|公仔|玩偶|趴趴|布娃娃|绒娃娃|plush/),
        group('didacticos', 'Didácticos y de mesa', 'Learning and board games', '益智桌游', /rompecabeza|bloques|didactic|juegos? de mesa|cubo (magico|rubik)|domino|baraja|ajedrez|loteria|montessori|积木|拼图|益智|魔方|桌游|象棋|跳棋|五子棋|飞行棋|扑克|早教|学习机|磁力片|拼装|多米诺|智力|画板|写字板/),
        group('figuras', 'Figuras y sorpresas', 'Figures and surprises', '手办盲盒', /\bfiguras?\b|coleccionable|caja sorpresa|blind box|手办|盲盒|模型(?!车)|圣斗士|奥特曼|扭蛋|机器人|变形/),
        group('munecas', 'Muñecas y casitas', 'Dolls and playsets', '娃娃过家家', /\bmunec|casita|cocinita|juego de (te|cocina|doctor|belleza)|bebe reborn|过家家|芭比|娃娃|医具|仿真厨房|化妆玩具|公主玩具|推车玩具|收银/),
        group('aire-libre', 'Pelotas, burbujas y aire libre', 'Balls, bubbles and outdoor', '球类和户外', /\bpelota|\bbalon|burbujas|pistola de agua|alberca|inflable|papalote|cuerda (de |para )saltar|patines|patineta|足球|篮球|排球|皮球|泡泡(水|机|枪|棒|玩|相机)|吹泡|水枪|泳池|泳圈|充气(玩|泳|池|船|床|球|锤|棒)|风筝|跳绳|飞盘|沙滩|滑板|轮滑|羽毛球|乒乓|弓箭|陀螺|溜溜球|游泳/),
        group('bebes', 'Para bebés', 'For babies', '婴儿用品', /biberon|\bmamila|\bchupon|\bsonaja|mordedera|\bpanal(es)?\b|carriola|\bbabero|para bebes?\b|奶瓶|奶嘴|摇铃|牙胶|婴儿(?!粉|蓝|色)|喂奶|吸奶|围兜|口水巾|尿不湿/),
        group('carritos', 'Carritos y vehículos', 'Toy vehicles', '玩具车', /carrit|\bcarros? (de |a )?(juguete|control|friccion)|camion|helicoptero|\bavion|\btren\b|\bdron|excavadora|玩具车|遥控(车|飞|坦|船|工程|拖车|越野|玩具|赛车)|惯性|回力|合金车|工程车|车模|小火车|坦克|挖掘机|消防车|警车|赛车|跑车|越野车|飞机|直升机/),
    ], undefined, /juguete|\btoys?\b|玩具|儿童玩|女孩玩|男孩玩/),
    category('accesorios', 'Accesorios y bisutería', 'Accessories and jewellery', '饰品配件', ['belleza', 'ropa', 'regalos', 'mercado'], [
        group('para-el-cabello', 'Para el cabello', 'Hair accessories', '发饰', /coletero|cintillo|horquilla|hornilla|peineta|banda (para |de )?(el )?(cabello|pelo)|\bpinzas? (para |de )?(el )?(cabello|pelo|dama)|broche|\bligas?\b|\bdiadema|\bdonas?\b|scrunch|pasador|turbante|para (el )?(cabello|pelo)\b(?!.*(shampoo|tinte|plancha|cepillo))|extension(es)? de (cabello|pelo)|peluca|抓夹|爪夹|鱼夹|发夹|头扣|发扣|插梳|米粉梳|大肠圈|头带|万能巾|发圈|皮筋|头绳|发绳|发箍|头箍|边夹|bb ?夹|对夹|对扁夹|一字夹|鸭嘴夹|头饰|发饰|发带|丸子头|盘发|发簪|发插|头花|香蕉夹|刘海|假发|接发|脏辫|发网|发冠|皇冠/),
        group('aretes', 'Aretes y piercings', 'Earrings and piercings', '耳环和穿刺', /\bpiercing|\bear cuff|鼻钉|舌钉|唇钉|脐钉|\baretes?\b|arracada|(?:^|[^n] |[^e]n )pendientes?|broquel|earring|耳环|耳钉|耳坠|耳饰|耳夹|耳扣|耳线|耳骨/),
        group('relojes', 'Relojes', 'Watches', '手表', /reloj(?!.*(pared|despertador|mesa))|smart ?watch|手表|腕表|电子表|石英表|时装表|表带/),
        group('collares-y-pulseras', 'Collares, pulseras y anillos', 'Necklaces, bracelets and rings', '项链手链戒指', /\bcollar|pulsera|brazalete|\banillo|\bdijes?\b|gargantilla|tobillera|rosario|joyeria|bisuteria|cadena|项链|手链|手镯|戒指|吊坠|脚链|手串|手绳|锁骨链|套链|手环|手臂环|臂镯|首饰(?!盒|架|收纳)|饰品|胸针|身体链/),
        group('lentes', 'Lentes', 'Glasses', '眼镜', /\blentes?\b|\bgafas|anteojos|眼镜|墨镜|太阳镜|老花|镜框|平光镜/),
        group('llaveros', 'Llaveros', 'Key rings', '钥匙扣', /llavero|钥匙|挂件|包挂|挂饰|手机链/),
        group('cinturones', 'Cinturones', 'Belts', '腰带', /cinturon|\bcintos?\b|腰带|皮带(?!.*狗)|腰链|裤带/),
    ]),
    category('belleza', 'Belleza y cuidado', 'Beauty and care', '美妆护理', ['belleza', 'mercado', 'abarrotes'], [
        group('unas', 'Uñas', 'Nails', '美甲', /\bunas?\b|esmalte|gelish|manicur|pedicur|甲油|美甲|穿戴甲|指甲|甲片|光疗|修甲|甲贴|nail|脚刨|磨脚|刮脚|去死皮|cuticula/),
        group('perfumes', 'Perfumes', 'Perfumes', '香水', /perfume|fragancia|\bcolonia|eau de|body (mist|splash|spray)|香水|香体|香氛喷雾|身体喷雾|香膏/),
        group('brochas-y-espejos', 'Brochas, espejos y cosmetiqueras', 'Brushes, mirrors and cases', '化妆工具和收纳', /\bbrochas? (de |para )?(maquill|belleza)|herramienta de belleza|esponja (de |para )maquill|\bespejos?\b(?!.*(pared|bano|auto|carro))|cosmetiquera|neceser|cepillo (de |para )?(el )?(cabello|pelo)|\bpeines?\b|enchinador|rizador de pestan|化妆刷|粉扑|美妆蛋|化妆镜|小镜子|镜子|化妆包|化妆箱|化妆袋|化妆盒|化妆棉|睫毛夹|梳子|气垫梳|卷发筒|修眉|眉刀|眉夹|美容工具|化妆工具|洗脸巾|按摩梳/),
        group('maquillaje', 'Maquillaje', 'Make-up', '彩妆', /maquill|labial|\blip|\bgloss|\brubor|sombras?|delineador|rimel|pestana|\bcorrector|polvo (compacto|suelto|traslucido)|\bbase (liquida|de)|iluminador|\bcejas?|contorno|口红|唇釉|唇|眼影|腮红|眼线|睫毛|粉饼|粉底|气垫|遮瑕|高光|修容|眉|定妆|散粉|彩妆|闪粉|卸妆|脸贴|纹身/),
        group('cabello', 'Cabello y barbería', 'Hair and barber', '美发理发', /\btintes?\b|shampoo|acondicionador|plancha (de |para )?(el )?(cabello|pelo)|\bsecadora|\brizador|keratina|capilar|\bcera\b.*(cabello|pelo)|rastrillo|rasurad|\bbarba|barber|cortadora de pelo|afeitad|染发|洗发|护发|发膜|发蜡|直发|卷发|吹风机|剃须|理发|剃刀|啫喱|生发|美发/),
        group('cuidado-de-la-piel', 'Cuidado de la piel', 'Skin care', '护肤', /mascarilla|\bcremas?\b|\bserum|\bjabon|exfoliant|protector solar|bloqueador|toallitas|gel de bano|aceite corporal|desodorante|parche|面膜|脚膜|手膜|面霜|精华|护肤|洗面奶|洁面|磨砂|身体乳|护手霜|防晒|湿巾|皂(?!盒|液|架)|沐浴露|浴盐|眼膜|唇膜|鼻贴|药膏|膏药|乳液|爽肤|祛痘|美白|脱毛|牙膏|漱口|足贴|止汗/),
        group('ejercicio', 'Ejercicio y deporte', 'Exercise and sport', '运动健身', /mancuerna|\bpesas?\b|\byoga|\bliga.*ejercicio|banda.*(resistencia|ejercicio)|\bejercici|gimnasi|hula hula|abdominal(es)?|dominadas|哑铃|拉力器|拉力绳|握力|健腹|瑜伽|健身(?!包)|呼啦圈|沙袋|俯卧撑|仰卧/),
        group('cuidado-personal', 'Cuidado personal', 'Personal care', '个人护理', /cepillo de dientes|hilo dental|masaj|faja|rodillera|\bferula|cubreboca|pastillero|bolas? de algodon|hisopo|\bbaston|拐杖|牙刷|牙线|按摩|护膝|护腰|护腕|口罩|药盒|棉签|棉柔|耳塞|眼罩|体温/),
    ]),
    category('hogar', 'Hogar y cocina', 'Home and kitchen', '家居厨房', ['hogar', 'abarrotes', 'mercado'], [
        group('vasos-y-termos', 'Vasos y termos', 'Cups and flasks', '杯壶', /\btermos?\b|\bvasos?\b|\btazas?\b|\bbotellas?\b|\bcilindro|\bcopas?\b|\btarros?\b|\bjarras?\b|\bmug\b|tumbler|(?:^|[^罩])杯(?!罩)|水壶|保温|水瓶|冷水壶|茶壶|酒壶/),
        group('bano', 'Baño', 'Bathroom', '浴室用品', /\bbano\b|regadera|jabonera|toallero|\binodoro|\bwc\b|sanitario|浴室|卫浴|马桶|花洒|浴帘|搓澡|牙刷架|皂盒|皂液|淋浴|防滑垫|水龙头|厕|地漏|洗漱/),
        group('limpieza', 'Limpieza', 'Cleaning', '清洁用品', /limpi|escoba|trapeador|\bjalador|\besponja|\bfibra\b|recogedor|plumero|\bcubeta|quita ?pelusa|lavadora|lavander|清洁|拖把|扫把|抹布|海绵(?!纸)|刷子|钢丝球|除尘|扫帚|水桶|洗衣|垃圾桶|垃圾袋|粘毛|百洁|鸡毛掸|除味|basura/),
        group('organizadores', 'Organizadores y repisas', 'Storage and shelves', '收纳置物', /organizador|\brepisa|estante|\bcanasta|caja (de |para )?(almacen|guardar)|perchero|\bgancho|zapatera|contenedor|\bcesto|收纳|置物架|挂钩|衣架|篮|储物|架子|鞋架|挂架|整理箱|抽屉|层架|晾衣/),
        group('platos-y-vajilla', 'Platos y vajilla', 'Plates and tableware', '餐具碗盘', /\bplatos?\b|vajilla|\btazon|\bbowls?\b|ceramica|cubiertos|cuchara|tenedor|charola|碗|盘|餐具|刀叉|勺|筷|碟|托盘|陶瓷/),
        group('cocina', 'Cocina', 'Kitchen', '厨房用品', /cocina|\bsarten|\bollas?\b|cacerola|\bcuchillos?\b|tabla (de |para )?picar|rallador|\bpelador|\bmoldes?\b|reposter|batidor|espatula|colador|lonchera|recipiente|exprimidor|abrelatas|destapador|\bmandil|\bsalero|especiero|tortiller|锅|菜刀|水果刀|厨刀|砧板|菜板|烘焙|模具|锅铲|漏勺|滤|削皮|刨丝|切菜|保鲜|饭盒|便当|厨房|打蛋|开瓶器|围裙|烤|裱花|蒸|擀面|调料盒|调味|油壶|开罐|压蒜|冰格|厨具/),
        group('encendedores', 'Encendedores', 'Lighters', '打火机', /encendedor|\bcerillo|打火机|点火枪|点火棒|火柴/),
        group('muebles', 'Muebles', 'Furniture', '小家具', /\bsillas?\b|\bbanco\b|mesa (auxiliar|plegable|de centro)|\bmueble|\bsofa\b|\bburo\b|茶几|边几|椅子|折叠椅|凳子|折叠凳|折叠桌|书桌|沙发(?!套|垫)|床头柜/),
        group('aromas', 'Velas y aromas', 'Candles and scents', '蜡烛香薰', /\bvelas?\b|incienso|aroma|\bdifusor|humidificador|candelabro|\bcirio|veladora|蜡烛|香薰|倒流香|香炉|熏香|加湿器|烛台|线香|精油|香座|烛/),
        group('decoracion', 'Decoración', 'Decoration', '装饰摆件', /portarretrato|\bmarcos?\b|\bcuadros?\b|florero|\bflor(es)?\b|planta artificial|reloj de (pared|mesa)|\badorno|decorativ|decoracion|papel tapiz|\bvinil|alcancia|\biman|相框|挂画|装饰画|立体画|花瓶|仿真花|仿真植物|假花|花束|玫瑰|挂钟|摆件|墙纸|壁纸|墙贴|装饰|工艺品|绿植|存钱罐|冰箱贴|风铃|捕梦网|音乐盒|水晶球|装饰花|插花|花环|干花|永生花|花瓣|木牌画|板画|画框|雕像|树脂/),
    ]),
    category('electronica', 'Celulares y electrónica', 'Phones and electronics', '手机数码', ['celulares', 'ferreteria', 'mercado'], [
        group('audifonos-y-bocinas', 'Audífonos y bocinas', 'Headphones and speakers', '耳机音箱', /audifono|\bbocina|parlante|microfono|\bradio\b|earbuds|headphone|speaker|耳机|音箱|音响|麦克风|喇叭|收音机|话筒/),
        group('cables-y-cargadores', 'Cables y cargadores', 'Cables and chargers', '数据线充电器', /\bcable|cargador|power ?bank|bateria|\badaptador|\bpilas?\b|充电(?!.*(灯|风扇|剃|钻))|数据线|移动电源|转接|适配器|家充|车充|电池|音频线|点烟器|otg|usb ?转/),
        group('soportes-y-fundas', 'Soportes, fundas y micas', 'Holders, cases and screen guards', '支架和保护壳', /\bsoporte.*(cel|tel|coche|auto|\btv|tablet|pantalla)|\bfunda.*(cel|telefono|iphone|samsung|tablet)|\bmicas?\b|cristal templado|\btripie|selfie|手机壳|手机.*支架|手机座|(车载|重力|磁力|平板|桌面|出风口.*|电视.*)支架|钢化膜|手机.*保护|自拍/),
        group('luces', 'Luces y lámparas', 'Lights and lamps', '灯具', /lampara|\bfocos?\b|\bluz\b|\bluces\b|\bled\b|linterna|\bneon|灯(?!芯)|手电|灯带|灯串/),
        group('aparatos', 'Aparatos para la casa', 'Home appliances', '小家电', /licuadora|ventilador|\bplancha|cafetera|freidora|batidora|hervidor|\bbascula|calentador|aspiradora|waflera|sandwichera|parrilla electrica|electrodomestic|风扇|榨汁|搅拌机|电饭|空气炸|电热|熨斗|挂烫|咖啡机|电子秤|体重秤|吸尘|电器|电磁炉|灭蚊|电蚊|三明治机|华夫|破壁|绞肉|豆浆|加热|烤箱|面包机|除湿|闹钟|despertador|电炉|冷风机|薄饼机/),
        group('contactos', 'Contactos y extensiones', 'Sockets and extensions', '插座开关', /\bcontactos?\b|multicontacto|\bextension|apagador|enchufe|clavija|interruptor|插座|插头|插排|排插|开关|延长线|插板|插线板/),
        group('computo', 'Cómputo y videojuegos', 'Computers and gaming', '电脑游戏', /\bmouse|\bteclado(?! musical)|memoria usb|hub usb|videojuego|control (de |para )?(juego|ps|xbox)|键盘|鼠标|u ?盘|内存卡|网线|路由|电脑|游戏机|游戏手柄|摄像头|监控(?!灯)|投影仪/),
    ]),
    category('bolsas', 'Bolsas y mochilas', 'Bags and backpacks', '箱包', ['ropa', 'regalos', 'mercado'], [
        group('mochilas', 'Mochilas', 'Backpacks', '双肩包', /mochila|双肩包|书包|背包|backpack/),
        group('carteras', 'Carteras y monederos', 'Wallets and purses', '钱包', /\bcarteras?\b|monedero|billetera|tarjetero|钱包|零钱包|卡包|卡套|钱夹/),
        group('viaje', 'Maletas y viaje', 'Luggage and travel', '行李旅行', /\bmaleta|equipaje|de viaje|botellas? (de|para) viaje|分装瓶|行李|旅行|拉杆箱|登机|健身包/),
        group('bolsas-de-mano', 'Bolsas de mano', 'Handbags', '手提包', /bolsas? (de |para )?(mano|mujer|dama|hombro|playa|tela|moda)|bolsa (cruzada|casual|tote|bandolera)|\bbolsos?\b|cangurera|手提包|单肩包|斜挎包|女包|托特|胸包|腰包|手拿包|挎包|包包|手机包|帆布袋|水桶包|购物袋/),
    ]),
    category('ropa', 'Ropa y calzado', 'Clothes and shoes', '服装鞋帽', ['ropa', 'mercado'], [
        group('calcetines', 'Calcetines y medias', 'Socks and tights', '袜子', /calcetin|calceta|\bmedias?\b|\btines\b|\bmallas|\bsocks?\b|袜/),
        group('calzado', 'Calzado', 'Shoes', '鞋', /\bzapat(o|illa)|\btenis\b|sandalia|chancla|pantufla|\bbotas?\b|botin|tacon|鞋|靴|棉拖|凉拖|鞋垫|鞋带/),
        group('gorras', 'Gorras y sombreros', 'Hats', '帽子', /\bgorr[ao]s?\b|sombrero|\bboina|帽/),
        group('paraguas', 'Paraguas e impermeables', 'Umbrellas and rainwear', '雨具', /paragua|sombrilla|impermeable|雨伞|雨衣|太阳伞|遮阳伞|雨披/),
        group('prendas', 'Ropa', 'Clothes', '衣服', /playera|\bcamis|pantalon|\bvestido|\bfaldas?\b|sudadera|chamarra|pijama|ropa interior|\bboxer|brasier|\bguantes?|bufanda|\bshorts?\b|leggin|traje de bano|sueter|\bropa\b|t恤|衬衫|衣|裤|裙|内裤|文胸|手套|围巾|卫衣|外套|打底|塑身|领带|泳装|比基尼|丝巾|披肩|冰袖/),
    ]),
    category('blancos', 'Blancos y cortinas', 'Bedding and curtains', '家纺窗帘', ['hogar', 'mercado'], [
        group('toallas', 'Toallas', 'Towels', '毛巾浴巾', /\btoallas?\b|bata de bano|毛巾|浴巾|浴袍|方巾|干发帽/),
        group('cortinas', 'Cortinas y persianas', 'Curtains and blinds', '窗帘卷帘', /cortina(?!.*bano)|persiana|cortinero|窗帘|卷帘|日夜帘|百叶|窗纱|门帘|纱窗|窗花/),
        group('ropa-de-cama', 'Ropa de cama y cobijas', 'Bedding and blankets', '床品毛毯', /sabana|edredon|cobertor|cobija|frazada|almohada|\bcolcha|mosquitero|床单|被套|被子|毛毯|盖毯|毯子|枕头|枕套|枕芯|床罩|四件套|床垫|凉席|床笠|蚊帐|u ?型枕/),
        group('cojines', 'Cojines', 'Cushions', '抱枕坐垫', /\bcojin|almohadon|funda para sillon|抱枕|坐垫|靠垫|靠枕|腰靠|椅垫|沙发套|椅套/),
        group('manteles-y-tapetes', 'Manteles y tapetes', 'Tablecloths and rugs', '桌布地垫', /\bmantel|tapete|alfombra|camino de mesa|salvamantel|桌布|地毯|地垫|餐垫|脚垫|杯垫|隔热垫|门垫|桌旗/),
    ]),
    category('mascotas', 'Mascotas', 'Pets', '宠物用品', ['mascotas', 'mercado'], [
        group('correas-y-collares', 'Correas y collares', 'Leads and collars', '牵引绳和项圈', /correa|collar|pechera|arnes|cadena|\bplaca|牵引|项圈|颈圈|胸背|狗牌|铁链|背带|领巾|领结|猫 ?绳|狗绳|颈圈/),
        group('platos-para-mascotas', 'Platos y bebederos', 'Bowls and feeders', '食盆水壶', /plato|comedero|bebedero|tazon|dispensador|碗|喂食|喂水|饮水|水壶|食盆|狗盆/),
        group('aseo-de-mascotas', 'Aseo', 'Grooming', '清洁护理', /cepillo|peine|shampoo|corta ?(garra|una)|\bpala|arena|aseo|panal|toallita|guante|梳|剪|香波|铲|猫砂|清洁|护理|尿|沐浴|指甲|湿巾|除毛|便/),
        group('camas-y-ropa-para-mascotas', 'Camas y ropa', 'Beds and clothes', '窝垫和衣服', /\bcama|casa|cobija|ropa|sueter|vestid|disfraz|colchon|cojin|tapete|alfombra|zapat|窝|垫|衣|服饰|帽|袜|毯|鞋|装饰|发夹|裙/),
        group('juguetes-para-mascotas', 'Juguetes', 'Toys', '宠物玩具', /juguete|juquete|pelota|hueso|peluche|mord|varita|rascador|raton|玩具|球|骨头|啃咬|逗猫|磨牙|爬架|抓板|老鼠|飞盘|毛绒/),
    ], PET, PET),
    category('ferreteria', 'Ferretería, auto y jardín', 'Hardware, car and garden', '五金汽配园艺', ['ferreteria', 'mercado'], [
        group('auto', 'Para el auto y la moto', 'Car and motorbike', '汽车摩托用品', /\bauto(movil|s)?\b|para (el )?(carro|coche)|\bparasol|\bvolante|\bmotos?\b|motociclet|车载|汽车|车用|方向盘|摩托|遮阳挡|洗车|雨刮|parabrisa|头盔|bicicleta|自行车|单车/),
        group('pisos-y-paneles', 'Pisos y paneles', 'Floors and wall panels', '地板墙板', /\bpisos? (de |en |spc|pvc|vinil|laminad|autoadh)|lambrin|\bpanel(es)? (de |para )?(pared|pvc|wpc|uv)|\bzocalo|地板(?!刷|清|蜡|擦)|墙板|格栅|踢脚线|石塑|碳晶板|文化石|铝塑板/),
        group('pinturas', 'Pinturas y adhesivos', 'Paints and adhesives', '油漆胶类', /(spray|aerosol) de pintura|pinturas? (en |de )?(spray|aerosol|vinil|aceite|pared)|\baerosol|\brodillo (de|para) pint|\bsilicon\b|\bresistol|kola loka|喷漆|油漆|油漆滚筒|玻璃胶|热熔胶|胶枪|强力胶|502|密封胶|防水胶|双面胶|泡棉胶|super glue/),
        group('senalamientos', 'Señalamientos', 'Signs', '指示牌', /senalamiento|\bletrero|指示牌|标识牌|标牌|警示牌?|门牌|prohibido|no fumar/),
        group('jardin-y-pesca', 'Jardín y pesca', 'Garden and fishing', '园艺渔具', /jardin|manguera|maceta|\briego|\bpesca|anzuelo|\bplantas?\b(?! artificial)|花园|浇水|喷壶|花盆|渔|鱼竿|鱼钩|鱼线|园艺|水管/),
        group('herramientas', 'Herramientas y cerrajería', 'Tools and locks', '工具锁具', /herramienta|desarmador|destornillador|martillo|\bllaves? (inglesa|allen|ajustable|de tuerca)|\bpinzas?\b|taladro|cinta metrica|flexometro|candado|cerradura|\brueda|\btornillo|\bclavos?\b|\bcutter|\bnavaja|\bbroca|\bsierra|\bescalera|\bcuerda\b|\bsoga|bisagra|mensula|三角铁|escuadra|fusible|保险丝|螺丝|钳|锤|扳手|电钻|钻头|卷尺|工具|锁|轮|刀片|美工刀|折叠刀|锯|梯|五金|铰链|合页|绳索|扎带|焊|水平尺/),
    ]),
    category('alimentos', 'Alimentos', 'Food', '食品', ['abarrotes', 'mercado'], [
        group('dulces-y-botanas', 'Dulces y botanas', 'Sweets and snacks', '糖果零食', /\bdulces?\b|caramelo|galleta|chocolate|\bbotana|\bpapas\b|gomita|\bpaleta|malvavisco|糖果|饼干|零食|巧克力|薯片|果冻|软糖|糕点|辣条|瓜子|糖|坚果|海苔|蛋卷|派\b/),
        group('bebidas', 'Bebidas y té', 'Drinks and tea', '饮料茶叶', /\bbebida|\bte (verde|negro|de|helado)|\bcafe\b|refresco|\bjugos?\b|饮料|茶(?!几|具|壶|杯|勺|色|巾|盘|叉|碗)|果汁|奶茶|咖啡(?!色|杯|壶|机|勺)|可乐|气泡水|椰汁/),
        group('despensa', 'Despensa', 'Pantry', '粮油调料', /\bsalsa|\bfideo|\barroz|\bsopa|condimento|\bespecia|\baceite de|\bharina|调料(?!瓶|盒|架|罐)|酱(?!瓶|碟)|面条|拉面|方便面|大米|干货|粉丝|罐头|火锅|酱油|醋|香油|木耳|香菇|米粉|咸菜|豆腐|海带|粉条|胡椒|八角|枸杞/),
    ]),
];

/** In which order the rules are tried: groups whose words decide at once, then the categories with the least ambiguous ones. */
const ORDER = [
    'mascotas', 'senalamientos', 'encendedores', 'pisos-y-paneles', 'bebes', 'fiesta', 'accesorios', 'regalos', 'belleza', 'pinturas', 'jardin-y-pesca', 'papeleria', 'juguetes', 'auto',
    'bolsas', 'ropa', 'blancos', 'electronica', 'hogar', 'ferreteria', 'alimentos',
];
const categoryIn = new Map(CATEGORIES.flatMap(c => c.groups.map(g => [g.id, c.id] as const)));
const turn = (g: string) => { const own = ORDER.indexOf(g); return own >= 0 ? own : ORDER.indexOf(categoryIn.get(g) ?? ''); };
rules.sort((a, b) => turn(a.group) - turn(b.group));

export const OTHER = 'otros';
const OTHER_CATEGORY: Category = { id: OTHER, name: words('Más productos', 'More products', '其他商品'), shops: [], groups: [{ id: OTHER, category: OTHER, name: words('Más productos', 'More products', '其他商品') }] };
export const ALL_CATEGORIES: readonly Category[] = [...CATEGORIES, OTHER_CATEGORY];

const byId = new Map(ALL_CATEGORIES.flatMap(c => c.groups.map(g => [g.id, g] as const)));
export const groupById = (id: string | null | undefined): Group | undefined => (id ? byId.get(id) : undefined);
export const categoryById = (id: string | null | undefined): Category | undefined => ALL_CATEGORIES.find(c => c.id === id);
export const GROUP_IDS: readonly string[] = [...byId.keys()];

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const read = (text: string, all: string): string | null => (text.trim() ? rules.find(r => r.match.test(text) && (!r.within || r.within.test(all)))?.group ?? null : null);

/** "Bolsa de regalo chica · Globos · 18 × 23 cm": the first part says what it is, the second only what is on it. */
const itself = (name: string) => (name.includes(' · ') ? name.split(' · ')[0] : name);
/** A supplier's list may say itself where a product belongs: "=globos 气球 › 数字". */
const OWN = /^=([a-z-]+)(?: |$)/;
/** What the supplier filed it under, without that. */
export const filedAs = (filed: string): string => filed.replace(OWN, '');
export const file = (group: string, filed: string): string => (byId.has(group) ? `=${group} ${filed}`.trim() : filed);
/** The group its list names; the group the names give away; then what the supplier filed it under. Null when nothing says. */
export const classify = (names: string | string[], filed = ''): string | null => {
    const own = OWN.exec(filed)?.[1];
    if (own && byId.has(own)) return own;
    // "color café" is no drink and "color chocolate" no sweet.
    const said = fold([names].flat().map(itself).join(' ')).replace(/\bcolor(es)? \w+/g, ' '), shelf = fold(filedAs(filed)).replace(/nueva carpeta/g, ''), all = `${said} ${shelf}`;
    return read(said, all) ?? read(shelf, all);
};

/** Categories of the first version, for products without a group whose name says nothing. */
const FIRST: Record<string, string> = { celulares: 'electronica-otros', hogar: 'hogar-otros', belleza: 'belleza-otros', papeleria: 'papeleria-otros', juguetes: 'juguetes-otros', herramientas: 'ferreteria-otros', ropa: 'ropa-otros' };

/** Where a stored product belongs. */
export const groupOf = (p: { grp?: string | null; title_es: string; title_zh?: string | null; category?: string | null; filed?: string | null }): Group =>
    groupById(p.grp) ?? groupById(classify([p.title_es, p.title_zh ?? ''], p.filed ?? '')) ?? groupById(FIRST[p.category ?? '']) ?? byId.get(OTHER)!;
