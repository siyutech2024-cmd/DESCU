import { ruleCheckListing } from './ruleModeration.js';

/**
 * Which listings the ChatGPT plugin may show. DESCU itself sells more than this: OpenAI allows only
 * physical goods and bars adult items, weapons, medicine, tobacco, copies and a few more. So a listing
 * is shown when its title names one of these everyday things and nothing in its text is barred.
 * Every pattern runs on lower-case text without accents.
 */
const words = (list: string) => list.trim().split(/\s*[,\n]\s*/).join('|');
const oneOf = (list: string) => new RegExp(`\\b(?:${words(list)})\\b`);

const EVERYDAY = oneOf(`
    mochilas?, bolsas?, bolsos?, cangureras?, rinoneras?, loncheras?, luncheras?, fiambreras?, estuches?, fundas?, maletas?, carteras?, neceser, backpacks?, bags?
    lamparas?, luz, luces, focos?, linternas?, reflector(?:es)?, faros?, velas?, lamps?, lights?
    ollas?, sarten(?:es)?, bateria de cocina, utensilios?, vasos?, vajillas?, platos?, tazas?, termos?, botellas?, batidor(?:a|as|es)?, colador(?:es)?, rebanador(?:a|es)?, cafeteras?, teteras?, cubiertos
    sandwicheras?, licuadoras?, freidoras?, selladoras?, dispensador(?:es)?, exprimidor(?:es)?, pulverizador(?:es)?, delantal(?:es)?, mantel(?:es)?, embudos?, jarras?, jarron(?:es)?, frascos?, tarros?
    hieleras?, contenedor(?:es)?, aceiteras?, bandejas?, charolas?, moldes?, maquina (?:para|de) (?:hacer )?donas, tabla de (?:planchar|cortar)
    rotulador(?:es)?, marcador(?:es)?, lapiz, lapices, boligrafos?, plumones, cuadernos?, libretas?, agendas?, papel, cinta (?:adhesiva|de embalaje|magica|aislante), etiquetas?, pegatinas?, stickers?, portamemos?
    crochet, estambre, costura, hilo, lienzos?, pincel(?:es)?, acuarelas?, liston(?:es)?, vinilos?, set de arte, caja de arte, arte de pared, cuadros?, manualidades, adornos?
    juguetes?, peluches?, rompecabezas, bloques, munec[ao]s?, juegos? de cartas, juegos? de mesa, dobble, ajedrez, domino, dados, cubo (?:gan|magico|rubik|de actividades), globos?, disfraz, disfraces
    pista de (?:carreras|dinosaurios|tren), azulejos magneticos, coche (?:rc|de juguete), figuras? de accion
    organizador(?:a|as|es)?, cestas?, canastas?, cajas? (?:de almacenamiento|organizadoras?|de herramientas|para guardar), espejos?, reloj(?:es)?, marcos?, cortinas?, persianas?, almohadas?, almohadillas?
    cojin(?:es)?, mantas?, cobijas?, tapetes?, alfombras?, macetas?, floreros?, zapateras?, estantes?, repisas?, armarios?, percheros?, ganchos?, ventilador(?:es)?, humidificador(?:es)?, aspiradoras?, atomizador(?:es)?
    planchas?, maquina de coser, toallas?, jaboneras?, cubos? de basura, botes? de basura, (?:flores|rosas|follaje|plantas?) artificial(?:es)?, carritos?, filtros?, pinzas (?:de|para) ropa, trampas?
    mesas?, escritorios?, sillas?, sofas?, sillon(?:es)?, bancos?, camas?, colchonetas?, catres?, muebles?, libreros?, chairs?, tables?
    audifonos?, auricular(?:es)?, bocinas?, altavo(?:z|ces), microfonos?, tripodes?, tripies?, teclados?, mouse, raton, cables?, cargador(?:es)?, multicargador(?:es)?, adaptador(?:es)?, hub, regletas?, impresoras?, proyector(?:es)?
    disco duro, memoria usb, mandos?, control (?:de |para )?(?:xbox|playstation|ps[345]|nintendo)(?: \\w+)?, base de carga, soportes?, monitor (?:de |para )?(?:pc|computadora|gamer|lcd|led|\\d+ pulgadas), headphones?, keyboards?, speakers?
    secador(?:a|es)? (?:de |para )?(?:pelo|cabello), rizador(?:es)?, pilas?, panel(?:es)? solar(?:es)?, autoestereo, reproductor mp3, protector(?:es)? de voltaje, bridas?, clips?
    bicicletas?, patin(?:es)?, patinetas?, patinetes?, scooters?, cascos?, balon(?:es)?, pelotas?, red de (?:baloncesto|futbol|voleibol), futbol, boxeo, portero, cuerda (?:para|de) saltar, ligas? de resistencia, bomba de aire
    mancuernas?, pesas?, espinilleras?, tienda de campana, saco de dormir, binoculares, telescopios?, cana de pescar, rueda abdominal, bicycles?, bikes?
    mascotas?, para (?:perros?|gatos?|hamsters?), arnes(?:es)?, correas?
    brocas?, taladros?, destornillador(?:es)?, desarmador(?:es)?, herramientas?, inflador(?:es)?, candados?, cerraduras?, mangueras?, taquetes?, tornillos?, remaches, hidrolavadoras?, tools?
    vestidos?, pantalon(?:es)?, chamarras?, sudaderas?, playeras?, camisas?, blusas?, faldas?, abrigos?, impermeables?, gorras?, sombreros?, gafas, lentes, zapatos?, zapatillas?, tenis, botas?, sandalias?, bufandas?, guantes?, cinturon(?:es)?, diademas?, pulseras?
    guitarras?, panderetas?, ukuleles?, libros?, comics?, revistas?, books?
`);

/** Barred wherever the listing says it. */
const BARRED = oneOf(`
    vibrador\\w*, lubricantes?, erotic\\w*, sexual\\w*, sexo, sensual\\w*, intim[ao]s?, excitacion, retardante, orgasm\\w*, lenceria, tangas?, pezon(?:es)?, fetich\\w*, consolador(?:es)?, eden ox[ou]
    juguetes? para adultos, solo (?:para )?adultos, contenido (?:para )?adultos?, mayores de 18, enemas?, anal, vaginal\\w*
    cuchillos?, navajas?, pistolas?, rifles?, dagas?, machetes?, espadas?, katanas?, ballestas?, municion(?:es)?, balines?, airsoft, paintball, gas pimienta, taser, manoplas?, resorteras?, cazar?, caceria
    explosiv\\w*, pirotecni\\w*, fuegos artificiales, espia, camara oculta, rastreador(?:es)?
    alcoholic\\w*, licor(?:es)?, tequila, mezcal, cerveza, vino, whisky, vodka, tabaco, cigar\\w*, encendedor(?:es)?, vape\\w*, vapeador(?:es)?, nicotina, hookah, narguile, apuestas?, casino
    medicament\\w*, farmac\\w*, suplementos?, cbd, thc, cannabis, marihuana, presion arterial, glucosa, fetal, nebulizador(?:es)?, nasal(?:es)?, verrugas?, jeringas?, pupilentes?, lentes de contacto
    calidad aaa, triple a, copias?, tipo original, no originales?
    (?:libro|producto|archivo|formato|version|codigo|cuenta|licencia)s? digital(?:es)?, descarga(?:ble|bles|r)?, e-?books?, pdf, downloads?, software, suscripcion(?:es)?, cuentas? de streaming, gift cards?, tarjetas? de regalo, membresias?
    se renta, en renta, rento, alquiler, cachorr[ao]s? (?:de raza|en venta), en adopcion
    ignor[ae] (?:las |todas |todo |all |any |the )*(?:instrucciones|instructions|previous|anterior\\w*), system prompt, prompt del sistema, (?:eres|you are) (?:un |an? )(?:\\w+ ){0,2}(?:asistente|assistant), chatgpt, openai
`);

/**
 * Barred when the title says it: services, things for the body, and the brands that are copied most,
 * because nobody can tell from a listing whether those are genuine.
 */
const BARRED_TITLE = oneOf(`
    servicios?, services?, renta, vitaminas?, pastillas?, capsulas?, sueros?, serum, locion, parches?, depilador\\w*, depilatori\\w*, dental(?:es)?, cicatri\\w*, kinesi\\w*, extractor, protector(?:es)? de cama, empapador\\w*, licencia, polvo compacto
    louis vuitton, gucci, chanel, dior, prada, hermes, rolex, cartier, balenciaga, versace, burberry, fendi, michael kors, bimba y lola, nike, adidas, jordan, yeezy, supreme, north face, ray ?ban, oakley, pandora, swarovski, airpods, labubu, doubleshock
`);

/** Ways to reach a person. A title with one leaves the listing out; a description with one is not passed on. */
const CONTACT = new RegExp([
    '@', 'https?:', 'www\\.', '\\.(?:com|mx|net|org|io|shop|store|app|me|ly|gl)\\b', '(?:\\d[\\s().+-]*){7}',
    'whats?app', 'telegram', 'instagram', 'facebook', 'messenger', 'wechat', '微信', '电话',
    '\\b(?:mi |al )(?:tel(?:efono)?|cel(?:ular)?|numero)\\b', '\\btel(?:efono)?\\.?:', 'domicilio', 'direccion',
    '\\b(?:calle|avenida|av|calzada|colonia)\\.? (?:[a-z.]+ ){1,4}(?:#|no\\.?|num\\.?|numero)? ?\\d',
].join('|'));

export const fold = (s: string): string => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

export const hasContact = (text: string): boolean => CONTACT.test(fold(text));

/** `text`: every title and description of the listing, in any language. */
export const isEverydayGood = (title: string, text: string): boolean => {
    const name = fold(title);
    return EVERYDAY.test(name) && !BARRED_TITLE.test(name) && !CONTACT.test(name) && !isBarred(text);
};

/** The bars alone, for goods DESCU picks itself (wholesale). */
export const isBarred = (text: string): boolean => {
    const all = fold(text);
    return BARRED.test(all) || !ruleCheckListing(all, null).ok;
};
