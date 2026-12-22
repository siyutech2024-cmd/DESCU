import { stem } from '@/features/home/popularThings';

/**
 * Things people buy and sell every day, so the most common searches need no thinking at all.
 * Before the ";": words sellers in Mexico write in a title, best first; these are searched.
 * After it: other ways to ask for the same thing. Whatever is not here goes to the assistant.
 */
const THINGS = `
bicicleta, bici; bike, bicycle, 自行车, 单车, 脚踏车
moto, motocicleta, motoneta; motorcycle, motorbike, 摩托车, 摩托
scooter eléctrico, patín eléctrico, scooter; electric scooter, e-scooter, 电动滑板车
patines; roller skates, skates, rollerblades, 轮滑鞋, 溜冰鞋, 旱冰鞋
patineta, skateboard; 滑板
casco; helmet, 头盔
llanta, neumático; tire, tyre, 轮胎
coche, carro, auto; car, 汽车, 小汽车, 轿车
celular, smartphone, teléfono, iphone; phone, cell phone, cellphone, mobile phone, mobile, 手机, 智能手机
iphone; 苹果手机
audífonos, auriculares, earbuds; headphones, earphones, headset, 耳机
audífonos bluetooth, audífonos inalámbricos, audífonos, auriculares; bluetooth headphones, wireless headphones, wireless earbuds, bluetooth earbuds, 蓝牙耳机, 无线耳机
laptop, computadora portátil, notebook, macbook; portátil, 笔记本电脑, 笔记本, 手提电脑
computadora, computadora de escritorio, pc, all in one; computer, desktop computer, desktop, 电脑, 台式电脑, 台式机
tablet, tableta, ipad; 平板, 平板电脑
monitor, pantalla para pc; computer screen, 显示器
teclado; keyboard, 键盘
mouse, ratón; computer mouse, 鼠标
impresora; printer, 打印机
cargador; charger, 充电器, 充电头
cable, cable usb, cable de carga; charging cable, usb cable, 数据线, 充电线
power bank, batería externa, batería portátil, cargador portátil; powerbank, portable charger, 充电宝, 移动电源
funda, funda para celular, case, carcasa; phone case, 手机壳, 手机套
bocina, bocina bluetooth, altavoz, parlante; speaker, bluetooth speaker, 音箱, 音响, 蓝牙音箱, 蓝牙音响
reloj inteligente, smartwatch, smart watch; 智能手表, 运动手表
reloj; watch, 手表, 腕表
cámara, cámara digital; camera, digital camera, 相机, 照相机, 数码相机
cámara de seguridad, cámara wifi, cámara de vigilancia; security camera, 摄像头, 监控摄像头, 监控
dron, drone; 无人机
proyector; projector, 投影仪
módem, router; wifi router, 路由器
memoria usb, usb; usb drive, flash drive, usb stick, U盘, 优盘
disco duro, ssd; hard drive, hard disk, 硬盘, 移动硬盘
tarjeta de video, tarjeta gráfica; graphics card, gpu, 显卡
micrófono; microphone, mic, 麦克风, 话筒
tripié, trípode; tripod, 三脚架
aro de luz, ring light; 补光灯, 环形灯
pantalla, televisión, tele, televisor, smart tv, tv; television, 电视, 电视机
playstation, ps5, ps4; 索尼游戏机
xbox; xbox one, xbox series
nintendo switch, nintendo; 任天堂
consola, playstation, xbox, nintendo switch, videoconsola; console, game console, 游戏机
videojuego, juego ps4, juego ps5, juego switch; video game, 电子游戏, 游戏卡
sofá, sillón, sala, love seat; sofa, couch, 沙发
cama, base de cama; bed, bed frame, 床, 床架
colchón; mattress, 床垫
mesa; table, 桌子
escritorio; desk, 书桌, 办公桌, 写字台, 电脑桌
silla; chair, 椅子
silla gamer, silla gaming; gaming chair, 电竞椅
silla de oficina, silla ejecutiva; office chair, 办公椅
comedor, mesa de comedor, antecomedor; dining table, dining set, 餐桌
ropero, clóset, armario, guardarropa; wardrobe, closet, 衣柜, 大衣柜
librero, estante, repisa, estantería; bookshelf, bookcase, shelf, 书架, 架子, 置物架
cómoda, cajonera; dresser, chest of drawers, 斗柜, 抽屉柜
lámpara, lámpara de mesa, lámpara de escritorio; lamp, desk lamp, 台灯, 灯
espejo; mirror, 镜子
tapete, alfombra; rug, carpet, 地毯
cortina; curtain, 窗帘
refrigerador, refri, frigobar, nevera; fridge, refrigerator, 冰箱
lavadora; washing machine, washer, 洗衣机
secadora de ropa, secadora; clothes dryer, dryer, 烘干机
microondas, horno de microondas; microwave, 微波炉
estufa, parrilla; stove, 炉子, 灶台, 煤气灶, 燃气灶
horno, horno eléctrico; oven, 烤箱
licuadora, extractor de jugos; blender, 榨汁机, 搅拌机
cafetera; coffee maker, coffee machine, 咖啡机
freidora de aire, air fryer; 空气炸锅
ventilador; fan, 风扇, 电风扇
aire acondicionado, minisplit, clima; air conditioner, 空调
calentador, calefactor; heater, 取暖器, 暖风机
aspiradora; vacuum, vacuum cleaner, 吸尘器
plancha, plancha de vapor; clothes iron, 熨斗, 挂烫机
olla, cacerola, batería de cocina; pot, cookware, 锅, 锅具
sartén; frying pan, 平底锅, 煎锅
termo, vaso térmico, botella; thermos, water bottle, 保温杯, 水杯, 水壶
vajilla, platos; dishes, plates, 餐具, 盘子, 碗
maceta, planta; plant pot, plant, 花盆, 盆栽, 植物
herramienta, juego de herramientas; tool, tool set, 工具, 工具箱
taladro, rotomartillo; drill, 电钻
extensión eléctrica, multicontacto, regleta; power strip, extension cord, 插线板, 插排, 排插
paraguas, sombrilla; umbrella, 雨伞, 伞
carriola, cochecito; stroller, baby stroller, pushchair, 婴儿车, 婴儿推车, 童车
cuna, moisés, corral para bebé; crib, baby crib, 婴儿床
autoasiento, silla para auto, portabebé; car seat, baby car seat, 儿童安全座椅, 安全座椅
ropa de bebé, ropa bebé, mameluco; baby clothes, 婴儿衣服, 宝宝衣服
juguete; toy, 玩具
muñeca, barbie; doll, 娃娃, 洋娃娃
peluche; plush, plushie, stuffed animal, 毛绒玩具, 公仔, 玩偶
lego, bloques; building blocks, 乐高, 积木
rompecabezas; puzzle, jigsaw, 拼图
juego de mesa; board game, 桌游
ropa; clothes, clothing, 衣服
vestido; dress, 裙子, 连衣裙
falda; skirt, 半身裙
playera, camiseta; t-shirt, tshirt, T恤, 短袖
camisa; shirt, 衬衫
blusa; blouse, 女士上衣
pantalón, jeans; pants, trousers, 裤子, 牛仔裤
chamarra, chaqueta, abrigo; jacket, coat, 外套, 夹克, 大衣, 羽绒服
sudadera, hoodie; sweatshirt, 卫衣
suéter; sweater, 毛衣
tenis; sneakers, trainers, running shoes, 运动鞋, 球鞋, 跑鞋
zapato, zapatos, tenis; shoes, 鞋, 鞋子
tacones, zapatillas; heels, high heels, 高跟鞋
botas; boots, 靴子
sandalias; sandals, 凉鞋, 拖鞋
bolsa, bolso, bolsa de mano; bag, handbag, purse, 包, 包包, 手提包, 女包
cartera, billetera; wallet, 钱包
mochila; backpack, 背包, 书包, 双肩包
maleta, equipaje; suitcase, luggage, 行李箱, 旅行箱, 拉杆箱
lentes, gafas, anteojos; glasses, eyeglasses, 眼镜
lentes de sol, gafas de sol, lentes; sunglasses, 墨镜, 太阳镜
gorra, sombrero; cap, hat, 帽子
collar, cadena; necklace, 项链
aretes; earrings, 耳环, 耳钉
anillo; ring, 戒指
pulsera; bracelet, 手链, 手镯
joyería, collar, pulsera, aretes, anillo; jewelry, jewellery, 首饰, 饰品
perfume, fragancia, loción; fragrance, 香水
maquillaje, cosméticos, labial, paleta de sombras; makeup, cosmetics, 化妆品, 彩妆
secadora de cabello, secadora de pelo, secador; hair dryer, 吹风机
plancha de cabello, plancha para cabello, alaciadora; hair straightener, 直发器, 夹板
rasuradora, afeitadora, máquina para cortar cabello; shaver, razor, hair clipper, 剃须刀, 理发器
guitarra, guitarra acústica, guitarra eléctrica; guitar, 吉他
piano, teclado musical; electric piano, 钢琴, 电子琴
libro; book, 书, 书籍
cd; 光盘
vinilo, vinyl, disco de vinilo; vinyl record, 黑胶唱片, 黑胶
balón, balón de futbol; soccer ball, football, 足球
balón de basquetbol, balón de básquet, balón; basketball, 篮球
mancuernas, pesas; dumbbells, weights, 哑铃, 杠铃
caminadora, cinta para correr; treadmill, 跑步机
bicicleta fija, bicicleta estática, bicicleta de spinning; exercise bike, stationary bike, 健身车, 动感单车
tapete de yoga; yoga mat, 瑜伽垫
casa de campaña, tienda de campaña; tent, camping tent, 帐篷
cama para perro, cama para mascota, casa para perro; dog bed, 狗窝, 宠物窝
jaula, transportadora; cage, pet carrier, 笼子
`;

const CHINESE = /[\u4e00-\u9fff]/;
const key = (s: string): string => (CHINESE.test(s) ? s.replace(/\s+/g, '').toLowerCase() : s.trim().split(/\s+/).map(stem).join(' '));

/** Every way to ask → the words to search. The first line that knows a word keeps it. */
const known = new Map<string, string[]>();
const load = () => {
    for (const line of THINGS.trim().split('\n')) {
        const [searched, others = []] = line.split(';').map(half => half.split(',').map(w => w.trim()).filter(Boolean));
        for (const name of [...searched, ...others]) if (!known.has(key(name))) known.set(key(name), searched);
    }
};

/** Words sellers use for a common thing; empty when the device does not know it. */
export const commonWords = (thing: string): string[] => {
    if (known.size === 0) load();
    return known.get(key(thing)) ?? [];
};
