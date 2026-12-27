import { categoryById, groupById } from './wholesaleGroups.js';

/**
 * What small shops look for by its name: "termos al mayoreo", "uñas postizas por mayoreo". Smaller than a group, and each with a
 * page of its own, /mayoreo/de/{slug}: the goods are searched in the catalogue of today, nobody has to file anything. A name is
 * in this list when people search for it and the catalogue has a dozen different ones of it or more; with fewer the page still
 * works, but search engines are asked to leave it out. A slug is never changed or used for something else. Shared by the server
 * and the page.
 *
 *   slug (* wanted most) | article | Spanish | English | Chinese | where (~ listed there, searched everywhere) | searched as | also called
 */
const LIST = `
bolsas-de-papel-kraft | las | Bolsas de papel kraft | Kraft paper bags | 牛皮纸袋 | bolsas-de-regalo | bolsas kraft | bolsas de papel estraza, bolsas cafés de papel
*bolsas-de-regalo-grandes | las | Bolsas de regalo grandes | Large gift bags | 大号礼品袋 | bolsas-de-regalo
bolsas-de-regalo-chicas | las | Bolsas de regalo chicas | Small gift bags | 小号礼品袋 | bolsas-de-regalo |  | bolsas de regalo pequeñas
bolsas-de-regalo-de-cumpleanos | las | Bolsas de regalo de cumpleaños | Birthday gift bags | 生日礼品袋 | bolsas-de-regalo
bolsas-de-regalo-de-corazones | las | Bolsas de regalo de corazones | Heart gift bags | 爱心礼品袋 | bolsas-de-regalo | bolsas de regalo corazon | bolsas de regalo para San Valentín
bolsas-transparentes | las | Bolsas transparentes | Clear bags | 透明袋 | regalos
bolsas-de-plastico | las | Bolsas de plástico | Plastic bags | 塑料袋 | regalos
bolsas-resellables | las | Bolsas resellables | Resealable bags | 自封袋 | regalos |  | bolsas con cierre, bolsas tipo zip
papel-de-regalo | el | Papel de regalo | Wrapping paper | 包装纸 | papel-y-monos |  | papel para envolver, papel de envoltura, papel china
papel-para-flores | el | Papel para flores | Flower wrapping paper | 鲜花包装纸 | papel-y-monos |  | papel coreano, papel para ramos
*listones | los | Listones | Ribbon | 丝带 | papel-y-monos |  | cintas para regalo, cintas para moños
etiquetas-colgantes | las | Etiquetas colgantes | Hang tags | 吊牌和标签 | papeleria | etiquetas | etiquetas para regalo, etiquetas para ropa
*globos-metalicos | los | Globos metálicos | Foil balloons | 铝膜气球 | globos |  | globos de aluminio, globos metalizados
globos-de-latex | los | Globos de látex | Latex balloons | 乳胶气球 | globos |  | globos lisos, globos para arco
globos-de-numero | los | Globos de número | Number balloons | 数字气球 | globos |  | números inflables
globos-de-letras | los | Globos de letras | Letter balloons | 字母气球 | globos |  | letras inflables
globos-de-corazon | los | Globos de corazón | Heart balloons | 爱心气球 | globos |  | globos de San Valentín
toppers-para-pastel | los | Toppers para pastel | Cake toppers | 蛋糕插牌 | velas-de-pastel |  | adornos para pastel, cake toppers
*velas-de-cumpleanos | las | Velas de cumpleaños | Birthday candles | 生日蜡烛 | velas-de-pastel |  | velitas de cumpleaños, velas de número
guirnaldas-y-banderines | las | Guirnaldas y banderines | Garlands and bunting | 拉花拉旗 | decoracion-de-fiesta | guirnaldas | tiras decorativas, letreros de cumpleaños
cortinas-metalicas-para-fiesta | las | Cortinas metálicas para fiesta | Foil party curtains | 派对雨丝帘 | decoracion-de-fiesta | cortinas metálicas | cortinas de flecos, cortinas de lluvia
confeti | el | Confeti | Confetti | 彩纸屑 | decoracion-de-fiesta
antifaces-para-dormir | los | Antifaces para dormir | Sleep masks | 睡眠眼罩 | belleza | antifaz para dormir | cubreojos para dormir
antifaces-para-fiesta | los | Antifaces para fiesta | Party masks | 派对面具 | fiesta | antifaces | máscaras de fiesta
platos-desechables | los | Platos desechables | Disposable plates | 一次性盘子 | platos-y-vasos-de-fiesta |  | platos de cartón, platos de fiesta
vasos-desechables | los | Vasos desechables | Disposable cups | 一次性杯子 | platos-y-vasos-de-fiesta |  | vasos de papel, vasos de cartón
servilletas | las | Servilletas | Napkins | 餐巾纸 | platos-y-vasos-de-fiesta
popotes | los | Popotes | Straws | 吸管 | platos-y-vasos-de-fiesta
coronas-y-tiaras | las | Coronas y tiaras | Crowns and tiaras | 皇冠头饰 | accesorios | coronas | coronas de cumpleaños, tiaras de princesa
notas-adhesivas | las | Notas adhesivas | Sticky notes | 便利贴 | papeleria |  | notitas adhesivas, notas autoadheribles
calculadoras | las | Calculadoras | Calculators | 计算器 | papeleria
cinta-adhesiva | la | Cinta adhesiva | Adhesive tape | 胶带 | papeleria
pizarrones | los | Pizarrones | Whiteboards | 白板 | papeleria |  | pizarras, pintarrones
cartulina | la | Cartulina | Cardstock | 卡纸 | papeleria
encaje | el | Encaje | Lace | 花边 | papeleria |  | cinta de encaje
lentejuela | la | Lentejuela | Sequins | 亮片 | papeleria
plastilina-y-arcilla | la | Plastilina y arcilla | Modelling clay | 橡皮泥和黏土 | papeleria | plastilina | masa para modelar
lapiceras | las | Lapiceras | Pencil cases | 笔袋 | utiles |  | estuches para lápices, estuches escolares
pintura-de-diamantes | la | Pintura de diamantes | Diamond painting | 钻石画 | manualidades |  | cuadros de diamantes, diamond painting
*foamy | el | Foamy (goma EVA) | Foam sheets (EVA) | EVA 泡沫纸 | manualidades | foamy | fomi, foami
limpiapipas | los | Limpiapipas | Pipe cleaners | 毛根 | manualidades |  | limpia pipas, alambre de felpa
chaquira-y-cuentas | la | Chaquira y cuentas | Beads | 串珠 | manualidades | chaquira | cuentas para pulseras, abalorios
lienzos | los | Lienzos | Canvases | 画布 | manualidades |  | bastidores para pintar, canvas
*estambre | el | Estambre | Yarn | 毛线 | manualidades |  | hilaza para tejer
hilo | el | Hilo | Thread | 缝线和编织线 | manualidades
botones | los | Botones | Buttons | 纽扣 | manualidades
*dijes-para-bisuteria | los | Dijes para bisutería | Jewellery charms | 饰品吊坠 | manualidades | dijes | charms, dijes para pulseras
tatuajes-temporales | los | Tatuajes temporales | Temporary tattoos | 纹身贴 | ~belleza |  | tatuajes de calcomanía, tatuajes para niños
stickers-y-calcomanias | los | Stickers y calcomanías | Stickers | 贴纸 | manualidades | stickers | pegatinas, planillas de stickers
carros-a-control-remoto | los | Carros a control remoto | Remote control cars | 遥控车 | carritos |  | carros RC, carritos de control
munecas | las | Muñecas | Dolls | 娃娃 | munecas
peluches-de-oso | los | Peluches de oso | Teddy bears | 毛绒熊 | peluches |  | ositos de peluche, osos de felpa
peluches-de-gato | los | Peluches de gato | Plush cats | 毛绒猫 | peluches |  | gatitos de peluche
peluches-de-perro | los | Peluches de perro | Plush dogs | 毛绒狗 | peluches |  | perritos de peluche
peluches-de-conejo | los | Peluches de conejo | Bunny plush | 毛绒兔 | peluches |  | conejitos de peluche
peluches-de-dinosaurio | los | Peluches de dinosaurio | Dinosaur plush | 毛绒恐龙 | peluches |  | dinosaurios de peluche
peluches-de-capibara | los | Peluches de capibara | Capybara plush | 水豚毛绒 | peluches |  | capibaras de peluche, carpinchos de peluche
peluches-de-unicornio | los | Peluches de unicornio | Unicorn plush | 毛绒独角兽 | peluches |  | unicornios de peluche
rompecabezas | los | Rompecabezas | Puzzles | 拼图 | didacticos
bloques-para-armar | los | Bloques para armar | Building blocks | 积木 | didacticos |  | bloques de construcción, juguetes armables
juegos-de-mesa | los | Juegos de mesa | Board games | 桌游 | didacticos
barajas-y-naipes | las | Barajas y naipes | Playing cards | 扑克牌 | didacticos | barajas | cartas para jugar
*squishies | los | Squishies | Squishies | 捏捏乐 | antiestres |  | juguetes squishy, juguetes para apretar
slime | el | Slime | Slime | 史莱姆 | antiestres
pistolas-de-agua | las | Pistolas de agua | Water guns | 水枪 | aire-libre |  | lanzadores de agua
pelotas-y-balones | las | Pelotas y balones | Balls | 球类 | aire-libre | pelotas
balones-de-futbol | los | Balones de fútbol | Footballs | 足球 | aire-libre |  | pelotas de fútbol
inflables-y-flotadores | los | Inflables y flotadores | Inflatables and pool floats | 充气玩具和泳圈 | aire-libre | inflables | salvavidas para alberca
robots-de-juguete | los | Robots de juguete | Toy robots | 玩具机器人 | juguetes | robots
trompos | los | Trompos | Spinning tops | 陀螺 | juguetes
cocinitas-de-juguete | las | Cocinitas de juguete | Toy kitchens | 玩具厨房 | juguetes | juguetes de cocina | trastecitos de juguete
sonajas | las | Sonajas | Rattles | 摇铃 | juguetes |  | sonajeros
dinosaurios-de-juguete | los | Dinosaurios de juguete | Toy dinosaurs | 恐龙玩具 | juguetes |  | figuras de dinosaurios
pinzas-para-el-cabello | las | Pinzas para el cabello | Hair clips | 抓夹发夹 | para-el-cabello |  | pinzas de garra, caimanes
broches-y-pasadores-para-el-cabello | los | Broches y pasadores para el cabello | Hair clips and slides | 发夹 | para-el-cabello | broches para el cabello | horquillas, broches para niña
ligas-para-el-cabello | las | Ligas para el cabello | Hair ties | 发圈 | para-el-cabello |  | donas para el cabello, scrunchies
*diademas | las | Diademas | Headbands | 发箍 | para-el-cabello |  | diademas para niña, diademas para mujer
monos-para-el-cabello | los | Moños para el cabello | Hair bows | 蝴蝶结发饰 | para-el-cabello |  | lazos para el cabello, moños para niña
turbantes-y-bandas-para-el-cabello | los | Turbantes y bandas para el cabello | Hair wraps and bands | 发带和头巾 | para-el-cabello | turbantes
pelucas-y-extensiones-de-cabello | las | Pelucas y extensiones de cabello | Wigs and hair extensions | 假发和接发 | accesorios | pelucas | postizos de cabello
aretes-de-acero-inoxidable | los | Aretes de acero inoxidable | Stainless steel earrings | 不锈钢耳环 | aretes |  | arracadas de acero inoxidable
aretes-de-perlas | los | Aretes de perlas | Pearl earrings | 珍珠耳环 | aretes | aretes de perla | broqueles de perla
piercings | los | Piercings | Piercings | 穿刺饰品 | aretes |  | perforaciones, aros para nariz
collares | los | Collares | Necklaces | 项链 | collares-y-pulseras |  | cadenas, gargantillas
collares-de-acero-inoxidable | los | Collares de acero inoxidable | Stainless steel necklaces | 不锈钢项链 | collares-y-pulseras |  | cadenas de acero inoxidable
collares-de-perlas | los | Collares de perlas | Pearl necklaces | 珍珠项链 | collares-y-pulseras |  | gargantillas de perlas
*pulseras | las | Pulseras | Bracelets | 手链 | collares-y-pulseras |  | brazaletes, esclavas
pulseras-de-acero-inoxidable | las | Pulseras de acero inoxidable | Stainless steel bracelets | 不锈钢手链 | collares-y-pulseras |  | brazaletes de acero inoxidable
anillos | los | Anillos | Rings | 戒指 | collares-y-pulseras
anillos-de-acero-inoxidable | los | Anillos de acero inoxidable | Stainless steel rings | 不锈钢戒指 | collares-y-pulseras
tobilleras | las | Tobilleras | Anklets | 脚链 | collares-y-pulseras |  | pulseras para el tobillo
joyeros | los | Joyeros | Jewelry organizers | 首饰收纳盒 | ~accesorios |  | alhajeros, cajas para joyería
relojes-de-pared | los | Relojes de pared | Wall clocks | 挂钟 | hogar
despertadores | los | Despertadores | Alarm clocks | 闹钟 | electronica |  | relojes despertadores
lentes-de-sol | los | Lentes de sol | Sunglasses | 太阳镜 | lentes |  | gafas de sol, lentes oscuros
lentes-de-sol-para-ninos | los | Lentes de sol para niños | Kids' sunglasses | 儿童太阳镜 | lentes |  | gafas infantiles
lentes-de-lectura | los | Lentes de lectura | Reading glasses | 老花镜 | lentes |  | lentes de aumento, lentes para leer
llaveros-de-metal | los | Llaveros de metal | Metal keychains | 金属钥匙扣 | llaveros |  | llaveros metálicos
cinturones-para-mujer | los | Cinturones para mujer | Women's belts | 女士腰带 | cinturones |  | cintos para dama
*unas-postizas | las | Uñas postizas | False nails | 假指甲 | unas |  | uñas de presión, press on
esmaltes-de-unas | los | Esmaltes de uñas | Nail polish | 指甲油 | unas |  | barniz de uñas, esmalte en gel
lamparas-para-unas | las | Lámparas para uñas | Nail lamps | 美甲灯 | unas |  | lámparas UV, lámparas para gel
cortaunas | los | Cortaúñas | Nail clippers | 指甲刀 | belleza
limas-de-unas | las | Limas de uñas | Nail files | 指甲锉 | belleza
cepillos-y-peines-para-el-cabello | los | Cepillos y peines para el cabello | Hair brushes and combs | 梳子 | belleza | cepillos para el cabello
maquinas-para-cortar-cabello | las | Máquinas para cortar cabello | Hair clippers | 理发推子 | belleza |  | máquinas de barbería, cortapelo
rastrillos | los | Rastrillos | Razors | 剃须刀 | belleza |  | rasuradoras
cepillos-de-dientes | los | Cepillos de dientes | Toothbrushes | 牙刷 | belleza |  | cepillos dentales
toallitas-humedas | las | Toallitas húmedas | Wet wipes | 湿巾 | belleza
masajeadores | los | Masajeadores | Massagers | 按摩器 | belleza |  | aparatos de masaje
rizadores-de-pestanas | los | Rizadores de pestañas | Eyelash curlers | 睫毛夹 | belleza |  | enchinadores de pestañas
*labiales | los | Labiales | Lipsticks | 口红 | maquillaje |  | pintalabios, lipstick, bilés
lip-gloss | el | Lip gloss | Lip gloss | 唇彩 | maquillaje |  | brillo labial
balsamos-labiales | los | Bálsamos labiales | Lip balm | 润唇膏 | maquillaje |  | lip balm, humectantes para labios
sombras-de-ojos | las | Sombras de ojos | Eyeshadow | 眼影 | maquillaje |  | paletas de sombras
rimel | el | Rímel | Mascara | 睫毛膏 | maquillaje |  | máscara de pestañas
pestanas-postizas | las | Pestañas postizas | False eyelashes | 假睫毛 | maquillaje |  | pestañas falsas
delineadores | los | Delineadores | Eyeliner | 眼线笔 | maquillaje |  | delineador de ojos, eyeliner
bases-de-maquillaje | las | Bases de maquillaje | Foundation | 粉底液 | maquillaje
polvos-compactos | los | Polvos compactos | Pressed powder | 粉饼 | maquillaje |  | polvo facial
rubores | los | Rubores | Blush | 腮红 | maquillaje |  | blush
correctores | los | Correctores | Concealers | 遮瑕膏 | maquillaje |  | corrector de ojeras, concealer
lapices-para-cejas | los | Lápices para cejas | Eyebrow pencils | 眉笔 | maquillaje |  | delineador de cejas
brochas-de-maquillaje | las | Brochas de maquillaje | Make-up brushes | 化妆刷 | brochas-y-espejos | brochas | pinceles de maquillaje
esponjas-de-maquillaje | las | Esponjas de maquillaje | Makeup sponges | 美妆蛋 | brochas-y-espejos |  | borlas para maquillaje
*cosmetiqueras | las | Cosmetiqueras | Makeup bags | 化妆包 | brochas-y-espejos |  | bolsas para maquillaje, neceseres
espejos | los | Espejos | Mirrors | 镜子 | brochas-y-espejos |  | espejos de mano, espejos de tocador
espejos-de-bolsillo | los | Espejos de bolsillo | Pocket mirrors | 随身小镜子 | brochas-y-espejos |  | espejos compactos
planchas-para-el-cabello | las | Planchas para el cabello | Hair straighteners | 直发器 | cabello |  | alaciadoras
secadoras-de-cabello | las | Secadoras de cabello | Hair dryers | 吹风机 | cabello |  | secadoras de pelo
shampoo | el | Shampoo | Shampoo | 洗发水 | cabello |  | champú
mascarillas-faciales | las | Mascarillas faciales | Face masks | 面膜 | cuidado-de-la-piel |  | mascarillas para la cara
cremas-corporales | las | Cremas corporales | Body lotions | 身体乳 | cuidado-de-la-piel |  | cremas humectantes, loción corporal
cremas-para-manos | las | Cremas para manos | Hand creams | 护手霜 | cuidado-de-la-piel
serums-faciales | los | Sérums faciales | Face serums | 面部精华 | cuidado-de-la-piel |  | suero facial
jabones | los | Jabones | Soaps | 香皂 | cuidado-de-la-piel
protectores-solares | los | Protectores solares | Sunscreen | 防晒霜 | cuidado-de-la-piel |  | bloqueadores solares
mancuernas | las | Mancuernas | Dumbbells | 哑铃 | ~ejercicio |  | pesas
*termos | los | Termos | Thermoses | 保温杯 | vasos-y-termos |  | botellas térmicas, vasos térmicos
botellas-de-agua | las | Botellas de agua | Water bottles | 水瓶 | vasos-y-termos |  | cilindros para agua, botellas deportivas
*tazas | las | Tazas | Mugs | 马克杯 | vasos-y-termos |  | tazas para café
tazas-de-ceramica | las | Tazas de cerámica | Ceramic mugs | 陶瓷杯 | vasos-y-termos
vasos-con-popote | los | Vasos con popote | Cups with straw | 吸管杯 | vasos-y-termos |  | vasos con tapa y popote
vasos-de-vidrio | los | Vasos de vidrio | Glass tumblers | 玻璃杯 | vasos-y-termos
vasos-de-plastico | los | Vasos de plástico | Plastic cups | 塑料杯 | vasos-y-termos
jarras | las | Jarras | Pitchers | 水壶（带把） | vasos-y-termos
tazones | los | Tazones | Bowls | 碗 | platos-y-vajilla |  | bowls, platos hondos
cubiertos | los | Cubiertos | Cutlery | 刀叉餐具 | platos-y-vajilla |  | cucharas, tenedores y cuchillos
charolas | las | Charolas | Trays | 托盘 | platos-y-vajilla |  | bandejas
cuchillos-de-cocina | los | Cuchillos de cocina | Kitchen knives | 菜刀 | cocina
sartenes | los | Sartenes | Frying pans | 平底锅 | cocina
ollas | las | Ollas | Pots | 汤锅 | cocina |  | cacerolas
utensilios-de-cocina | los | Utensilios de cocina | Kitchen utensils | 厨具 | cocina
moldes-para-pastel | los | Moldes para pastel | Cake moulds | 蛋糕模具 | cocina |  | moldes para hornear
moldes-para-galletas | los | Moldes para galletas | Cookie cutters and moulds | 饼干模具 | cocina |  | cortadores de galletas
*loncheras | las | Loncheras | Lunch boxes | 饭盒 | cocina |  | luncheras, bolsas para el lunch
especieros | los | Especieros | Spice jars | 调料瓶 | cocina |  | frascos para especias
tablas-para-picar | las | Tablas para picar | Cutting boards | 砧板 | cocina
peladores-y-ralladores | los | Peladores y ralladores | Peelers and graters | 削皮器和刨丝器 | cocina | peladores
abrelatas-y-destapadores | los | Abrelatas y destapadores | Can and bottle openers | 开罐器和开瓶器 | ~cocina | abrelatas
trapeadores | los | Trapeadores | Mops | 拖把 | limpieza |  | mopas
esponjas-para-trastes | las | Esponjas para trastes | Dish sponges | 洗碗海绵 | limpieza | esponjas | fibras para trastes, estropajos
panos-de-microfibra | los | Paños de microfibra | Microfibre cloths | 超细纤维抹布 | limpieza |  | trapos de microfibra
botes-de-basura | los | Botes de basura | Trash cans | 垃圾桶 | limpieza |  | cestos de basura
bolsas-de-basura | las | Bolsas de basura | Bin bags | 垃圾袋 | limpieza
cajas-organizadoras | las | Cajas organizadoras | Storage boxes | 收纳盒 | organizadores |  | cajas de almacenamiento, organizadores de plástico
repisas | las | Repisas | Shelves | 置物架 | organizadores |  | estantes
ganchos-para-ropa | los | Ganchos para ropa | Clothes hangers | 衣架 | organizadores |  | perchas
ganchos-adhesivos | los | Ganchos adhesivos | Adhesive hooks | 粘钩 | organizadores |  | ganchos autoadheribles
zapateras | las | Zapateras | Shoe racks | 鞋架 | organizadores |  | organizadores de zapatos
cortinas-de-bano | las | Cortinas de baño | Shower curtains | 浴帘 | bano
regaderas | las | Regaderas | Shower heads | 花洒 | bano |  | cabezales de ducha
llaves-de-agua | las | Llaves de agua | Taps | 水龙头 | bano |  | grifos, mezcladoras
jaboneras-y-dispensadores | las | Jaboneras y dispensadores | Soap dishes and dispensers | 皂盒和皂液器 | bano | dispensadores de jabón
floreros | los | Floreros | Vases | 花瓶 | decoracion |  | jarrones
plantas-artificiales | las | Plantas artificiales | Artificial plants | 仿真植物 | decoracion |  | macetas con planta artificial
*flores-artificiales | las | Flores artificiales | Artificial flowers | 仿真花 | decoracion |  | ramos artificiales, flores de plástico
cuadros-decorativos | los | Cuadros decorativos | Wall art | 装饰画 | decoracion |  | cuadros para sala
imanes-para-refrigerador | los | Imanes para refrigerador | Fridge magnets | 冰箱贴 | hogar |  | imanes para el refri, magnetos
humidificadores | los | Humidificadores | Humidifiers | 加湿器 | hogar |  | difusores de aroma
inciensos-y-quemadores | los | Inciensos y quemadores | Incense and burners | 香薰和香炉 | hogar | inciensos
alcancias | las | Alcancías | Piggy banks | 存钱罐 | ~hogar |  | cochinitos para ahorrar
velas-aromaticas | las | Velas aromáticas | Scented candles | 香薰蜡烛 | aromas |  | velas decorativas
papel-tapiz | el | Papel tapiz | Wallpaper | 墙纸 | ~decoracion |  | tapiz adhesivo para pared
aromatizantes | los | Aromatizantes | Air fresheners | 空气清新剂 | aromas |  | ambientadores, difusores
persianas | las | Persianas | Blinds | 百叶窗 | cortinas |  | cortinas enrollables
*sabanas | las | Sábanas | Bed sheets | 床单 | blancos |  | juegos de sábanas
*cobijas | las | Cobijas | Blankets | 毯子 | blancos |  | frazadas, cobertores
almohadas | las | Almohadas | Pillows | 枕头 | blancos
*manteles | los | Manteles | Tablecloths | 桌布 | blancos |  | manteles para mesa
tapetes | los | Tapetes | Mats and rugs | 地垫 | blancos |  | alfombras
tapetes-para-bano | los | Tapetes para baño | Bath mats | 浴室地垫 | blancos |  | alfombras para baño
audifonos | los | Audífonos | Headphones | 耳机 | audifonos-y-bocinas |  | auriculares
audifonos-bluetooth | los | Audífonos Bluetooth | Bluetooth earphones | 蓝牙耳机 | audifonos-y-bocinas |  | audífonos inalámbricos
bocinas | las | Bocinas | Speakers | 音箱 | audifonos-y-bocinas |  | bocinas Bluetooth, parlantes
microfonos | los | Micrófonos | Microphones | 麦克风 | ~audifonos-y-bocinas
cables-usb | los | Cables USB | USB cables | 数据线 | cables-y-cargadores |  | cables de carga, cables tipo C
cables-para-iphone | los | Cables para iPhone | iPhone cables | 苹果数据线 | cables-y-cargadores |  | cables de carga para iPhone
cargadores | los | Cargadores | Chargers | 充电器 | cables-y-cargadores |  | cargadores de pared, cubos de carga
pilas | las | Pilas | Batteries | 电池 | cables-y-cargadores |  | baterías
soportes-para-celular | los | Soportes para celular | Phone holders | 手机支架 | soportes-y-fundas |  | porta celular, bases para celular
focos-led | los | Focos LED | LED bulbs | 灯泡 | luces |  | bombillas LED
tiras-led | las | Tiras LED | LED strips | 灯带 | luces |  | luces LED en tira
lamparas-de-escritorio-y-de-noche | las | Lámparas de escritorio y de noche | Desk and bedside lamps | 台灯和小夜灯 | luces | lámparas de escritorio | lámparas de mesa, lámparas de buró
lamparas-solares | las | Lámparas solares | Solar lamps | 太阳能灯 | luces |  | luces solares para jardín
lamparas-recargables | las | Lámparas recargables | Rechargeable lamps | 充电灯 | luces
linternas | las | Linternas | Flashlights | 手电筒 | luces |  | lámparas de mano
multicontactos | los | Multicontactos | Power strips | 插排 | contactos |  | extensiones eléctricas, regletas
mouse | el | Mouse | Computer mice | 鼠标 | computo |  | ratón de computadora
ventiladores | los | Ventiladores | Fans | 风扇 | aparatos |  | ventiladores de mano, abanicos eléctricos
licuadoras | las | Licuadoras | Blenders | 搅拌机 | aparatos |  | licuadoras portátiles
planchas-de-vapor | las | Planchas de vapor | Steam irons | 蒸汽熨斗 | aparatos |  | vaporizadores para ropa
basculas | las | Básculas | Scales | 秤 | aparatos |  | pesas digitales, balanzas
carteras-para-mujer | las | Carteras para mujer | Women's wallets | 女士钱包 | carteras |  | billeteras para dama
carteras-para-hombre | las | Carteras para hombre | Men's wallets | 男士钱包 | carteras |  | billeteras para caballero
bolsas-termicas | las | Bolsas térmicas | Cooler bags | 保温袋 | ~cocina |  | loncheras térmicas
calcetines-para-mujer | los | Calcetines para mujer | Women's socks | 女袜 | calcetines |  | calcetas para dama, tines
*pantuflas | las | Pantuflas | Slippers | 棉拖鞋 | calzado |  | chanclas para casa, babuchas
*sandalias-y-chanclas | las | Sandalias y chanclas | Sandals and flip-flops | 凉鞋拖鞋 | calzado | sandalias
botas | las | Botas | Boots | 靴子 | calzado
gorros-de-invierno | los | Gorros de invierno | Winter hats | 冬帽 | gorras |  | gorros tejidos
impermeables | los | Impermeables | Raincoats | 雨衣 | ropa |  | capas para la lluvia
guantes | los | Guantes | Gloves | 手套 | ropa
bufandas | las | Bufandas | Scarves | 围巾 | ropa
*playeras | las | Playeras | T-shirts | T恤 | prendas |  | camisetas
brasieres-y-cubre-pezones | los | Brasieres y cubre pezones | Bras and nipple covers | 文胸和乳贴 | prendas | brasieres | sostenes
camas-para-perro-y-gato | las | Camas para perro y gato | Dog and cat beds | 猫狗窝 | camas-y-ropa-para-mascotas | camas para perro | cojines para mascota
collares-para-perro-y-gato | los | Collares para perro y gato | Dog and cat collars | 猫狗项圈 | correas-y-collares | collares para perro
correas-y-arneses-para-perro | las | Correas y arneses para perro | Dog leads and harnesses | 牵引绳和胸背带 | correas-y-collares | correas para perro | pecheras para perro
ropa-para-perro | la | Ropa para perro | Dog clothes | 狗衣服 | mascotas |  | suéteres para perro
areneros-para-gato | los | Areneros para gato | Cat litter boxes | 猫砂盆 | mascotas |  | cajas de arena para gato
bolsas-para-desechos-de-perro | las | Bolsas para desechos de perro | Dog waste bags | 宠物拾便袋 | mascotas | bolsas para desechos
accesorios-para-pecera | los | Accesorios para pecera | Aquarium accessories | 鱼缸用品 | mascotas | peceras
rascadores-para-gato | los | Rascadores para gato | Cat scratchers | 猫抓板 | mascotas
candados | los | Candados | Padlocks | 挂锁 | ferreteria
desarmadores | los | Desarmadores | Screwdrivers | 螺丝刀 | herramientas |  | destornilladores
pintura-en-aerosol | la | Pintura en aerosol | Spray paint | 喷漆 | ferreteria |  | pintura en spray
*macetas | las | Macetas | Plant pots | 花盆 | ferreteria |  | maceteros
cubrevolantes | los | Cubrevolantes | Steering wheel covers | 方向盘套 | auto |  | fundas para volante
articulos-de-pesca | los | Artículos de pesca | Fishing tackle | 渔具 | jardin-y-pesca |  | señuelos, anzuelos
galletas | las | Galletas | Cookies | 饼干 | dulces-y-botanas
ramen-y-fideos | el | Ramen y fideos | Ramen and noodles | 方便面和面条 | alimentos | ramen | sopas instantáneas
salsas-y-condimentos | las | Salsas y condimentos | Sauces and seasonings | 酱料调料 | alimentos | salsa
`;

export interface GoodsType {
    slug: string; name: Record<'es' | 'en' | 'zh', string>; article: 'el' | 'la' | 'los' | 'las';
    /** The category or group it is listed in. */
    home: string;
    /** The category or group it is searched in, so that "botas" are no boots for dogs; empty: everywhere. */
    where: string;
    ask: string;
    /** Other names for it, in the Spanish of Mexico. */
    also: string[];
    wanted: boolean;
}
export const TYPES: readonly GoodsType[] = LIST.trim().split('\n').map(line => {
    const [first, article, es, en, zh, place, ask, also] = line.split('|').map(s => s.trim()), home = place.replace('~', '');
    return { slug: first.replace('*', ''), wanted: first.startsWith('*'), article: article as GoodsType['article'], name: { es, en, zh }, home, where: place.startsWith('~') ? '' : home, ask: ask || es.toLowerCase(), also: also ? also.split(',').map(s => s.trim()) : [] };
});
const bySlug = new Map(TYPES.map(t => [t.slug, t]));
export const typeBySlug = (slug: string | null | undefined): GoodsType | undefined => (slug ? bySlug.get(slug) : undefined);
export const WANTED_MOST: readonly GoodsType[] = TYPES.filter(t => t.wanted);
export const typePath = (t: GoodsType): string => `/mayoreo/de/${t.slug}`;

/** Fewer than this are no page worth finding. */
export const ENOUGH = 12;

const categoryOf = (slug: string) => groupById(slug)?.category ?? categoryById(slug)?.id;
/** What a category or group is made of. A group also lists what is searched in all of its category, when nothing is listed in the group itself. */
export const typesIn = (slug: string): GoodsType[] => {
    const own = TYPES.filter(t => t.home === slug || (!groupById(slug) && categoryOf(t.home) === slug));
    return own.length > 0 || !groupById(slug) ? own : TYPES.filter(t => t.home === categoryOf(slug));
};
/** Others of the same kind: those of its group, then those of its category. */
export const typesNear = (t: GoodsType, many = 16): GoodsType[] => {
    const others = TYPES.filter(o => o !== t);
    return [...new Set([...others.filter(o => o.home === t.home), ...others.filter(o => categoryOf(o.home) === categoryOf(t.home))])].slice(0, many);
};

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** "flores" and "flor", "lápices" and "lápiz", "tazas" and "taza" begin alike. */
const stem = (w: string) => (w.length > 4 && w.endsWith('ces') ? `${w.slice(0, -3)}z` : w.length > 4 && w.endsWith('es') ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w);
const EMPTY = new Set(['a', 'con', 'de', 'el', 'en', 'la', 'para', 'y']);
const stems = (s: string) => fold(s).split(/[^a-z0-9]+/).filter(w => w && !EMPTY.has(w)).map(stem);
/** The words a name has to have. What the group says already, nobody repeats: a "pinza mariposa" among the hair accessories is one for the hair. */
const needed = new Map(TYPES.map(t => {
    const said = new Set(stems((groupById(t.where) ?? categoryById(t.where))?.name.es ?? '')), [head, ...rest] = stems(t.ask);
    return [t.slug, [head, ...rest.filter(w => !said.has(w))]];
}));
/** Which of these a product is, by its name; the one that says most about it first. */
export const typesOf = (p: { title_es: string; group?: string | null; category?: string | null }, many = 2): GoodsType[] => {
    const words = fold(p.title_es).split(/[^a-z0-9]+/).filter(Boolean), at = [p.group, p.category ?? groupById(p.group)?.category];
    return TYPES.filter(t => (!t.where || at.includes(t.where)) && needed.get(t.slug)!.every(n => words.some(w => w.startsWith(n))))
        .sort((a, b) => needed.get(b.slug)!.length - needed.get(a.slug)!.length).slice(0, many);
};
