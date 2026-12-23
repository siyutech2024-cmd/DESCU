import { ruleCheckListing } from './ruleModeration.js';

/**
 * Which listings the ChatGPT plugin and the product feeds may show. DESCU itself sells more than this:
 * OpenAI allows only physical goods and bars adult items, weapons, medicine, tobacco, hidden cameras,
 * copies and a few more (developers.openai.com/plugins/plugin-guidelines, 5.2). So a listing is shown
 * when its title names one of these everyday things and nothing in its text is barred.
 * Every pattern runs on lower-case text without accents.
 */
/** A comma or a new line between two; the comma in {0,3} belongs to its pattern. */
const words = (list: string) => list.trim().split(/\s*(?:,(?!\d*\})|\n)\s*/).join('|');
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
    planchas?, maquina de coser, toallas?, jaboneras?, cubos? de basura, botes? de basura, (?:flores|rosas|follaje|plantas?) artificial(?:es)?, carritos?, filtros?, pinzas (?:de |para )(?:la )?ropa, trampas?
    mesas?, escritorios?, sillas?, sofas?, sillon(?:es)?, bancos?, camas?, colchonetas?, catres?, muebles?, libreros?, chairs?, tables?
    audifonos?, auricular(?:es)?, bocinas?, altavo(?:z|ces), microfonos?, tripodes?, tripies?, teclados?, mouse, raton, cables?, cargador(?:es)?, multicargador(?:es)?, adaptador(?:es)?, hub, regletas?, impresoras?, proyector(?:es)?
    disco duro, memoria usb, mandos?, control (?:de |para )?(?:xbox|playstation|ps[345]|nintendo)(?: \\w+)?, base de carga, soportes?, monitor (?:de |para )?(?:pc|computadora|gamer|lcd|led|\\d+ pulgadas), headphones?, keyboards?, speakers?
    secador(?:a|as|es)?, rizador(?:es)?, pilas?, panel(?:es)? solar(?:es)?, autoestereo, reproductor mp3, protector(?:es)? de voltaje, bridas?, clips?
    bicicletas?, patin(?:es)?, patinetas?, patinetes?, scooters?, cascos?, balon(?:es)?, pelotas?, red de (?:baloncesto|futbol|voleibol), futbol, boxeo, portero, cuerda (?:para|de) saltar, ligas? de resistencia, bomba de aire
    mancuernas?, pesas?, triceps, tonificador(?:es)?, estirador(?:es)?, espinilleras?, tienda de campana, saco de dormir, binoculares, telescopios?, cana de pescar, rueda abdominal, bicycles?, bikes?
    mascotas?, para (?:perros?|gatos?|hamsters?), arnes(?:es)?, correas?
    brocas?, taladros?, destornillador(?:es)?, desarmador(?:es)?, herramientas?, inflador(?:es)?, candados?, cerraduras?, mangueras?, taquetes?, tornillos?, remaches, hidrolavadoras?, tools?
    vestidos?, pantalon(?:es)?, chamarras?, sudaderas?, playeras?, camisas?, blusas?, faldas?, abrigos?, impermeables?, gorras?, sombreros?, gafas, lentes, zapatos?, zapatillas?, tenis, botas?, sandalias?, bufandas?, guantes?, cinturon(?:es)?, diademas?, pulseras?
    guitarras?, panderetas?, ukuleles?, libros?, comics?, revistas?, books?
    maquillaje, brochas?, esponjas?, labial(?:es)?, delineador(?:es)?, pestanas?, paletas?, corrector(?:a|as|es)?, polvos? compactos?, unas, esmaltes?, gelish, cera, champu, shampoo, acondicionador, tinte, cremas?, mascarillas?, cubrebocas
    cepillos?, peines?, horquillas?, pasadores?, cortapelos?, recortadoras?, cortadoras?, exfoliantes?, limpiador(?:a|as|es)?, jabon(?:es)?, aromatizantes?, extensiones de cabello, masajeador(?:a|es)?, cejas, esmeril(?:es)?, aerografos?, cuidado de la piel, aloe vera
    parches? (?:\\w+ )?para (?:el |los )?(?:acne|granos|granitos|espinillas), protector facial, aplicador(?:es)?, protector(?:es)? de (?:cama|silicona), empapador(?:es)?
    portabebes, mordedor(?:es)?, biberon(?:es)?, extractor(?:es)? de leche, carriolas?, cunas?, para bebes?, baby
    funkos?, cube, burbujas, dinosaurios?, tiranosaurio, planetario, caja magica, juego de torre, basta, barras luminosas, set de cocina, bolas? de cristal, rosas? eternas?, cupula, maniqui(?:es)?, coleccionables?
    espumador(?:a|es)?, rasquetas?, afilador(?:es)?, cuchillos para queso, base para postres, agitador(?:es)?, recipientes?, conservacion, termometros?, aireador(?:es)?, grifos?, bides?, duchas?, regaderas?, asas? de ayuda, decoracion(?:es)?, broches?, herrajes, cajitas?
    cordon(?:es)?, bisuteria, geometria, collar(?:es)?, pendientes, aretes?, anillos?, gorros?, cadenas?, cintas?, discos? de (?:diamante|corte), agujas? (?:de |para )(?:tejer|coser|crochet|tuberia), lavadoras?, pistola (?:de clavos|atomizadora)
    para (?:autos?|automovil(?:es)?|coches?|carros?|motos?|motocicletas?), de (?:automovil|autos?|coches?), parabrisas, punta de escape, medidor(?:es)?, leds?, sensor(?:es)?, indicador(?:es)?
    camaras?, radios?, transceptor(?:es)?, endoscopios?, subwoofers?, estereo, gps, controlador(?:es)? inalambricos?, kits? de limpieza, repuestos?, hdd, ssd, livepods, earbuds
`);

/** Words the bars know in another sense: taken out of the text before the bars are tried. */
const HARMLESS = new RegExp(`${oneOf(`
    cristal(?:es)?, arma (?:tu|tus|un|una|el|la|los|las), cartuchos?(?! de (?:escopeta|caza)), lavado(?! de dinero)
    pistolas? (?:de |para )?(?:clavos|silicona?|pintura|pintar|calor|masaje|riego|pegamento), pistolas? (?:atomizadora|rociadora|aplicadora|neumatica)s?
    navajas? (?:de |para )(?:cejas|afeitar|rasurar), (?:spray|nail|glue|heat|paint|foam|massage|staple|water) guns?
    (?:piel|cuero|perlas?) de imitacion, imitacion (?:de )?(?:piel|cuero|madera|marmol), (?:sin|no contiene|no contienen|libres? de) medicament\\w*
`).source}|[喷钉胶水沫气]枪`, 'g');

/** Barred wherever the listing says it. */
const BARRED = oneOf(`
    vibrador\\w*, lubricantes?, erotic\\w*, sexual\\w*, sexo, sensual\\w*, intim[ao]s?, excitacion, retardante, orgasm\\w*, lenceria, tangas?, pezon(?:es)?, fetich\\w*, consolador(?:es)?, eden ox[ou]
    juguetes? para adultos, solo (?:para )?adultos, contenido (?:para )?adultos?, mayores de 18, enemas?, anal, vaginal\\w*
    cuchillos? (?:de |para |tipo )?(?:caza|cazador|combate|tactic\\w*|supervivencia|militar\\w*|mariposa|bowie|lanzar), navajas?, pistolas?, rifles?, dagas?, machetes?, espadas?, katanas?, ballestas?, municion(?:es)?, balines?, airsoft, paintball, gas pimienta, taser, manoplas?, resorteras?, cazar?, caceria
    explosiv\\w*, pirotecni\\w*, fuegos artificiales, espias?, (?:camaras?|microfonos?|lentes?|grabadoras?) (?:\\w+ )?(?:ocult|camuflad|disimulad)[ao]s?, mini ?camaras?, rastreador(?:es)?
    alcoholic\\w*, licor(?:es)?, tequila, mezcal, cerveza, vino, whisky, vodka, tabaco, cigar\\w*, encendedor(?:es)?, vape\\w*, vapeador(?:es)?, nicotina, hookah, narguile, apuestas?, casino
    medicament\\w*, farmac\\w*, suplementos?, cbd, thc, cannabis, marihuana, presion arterial, glucosa, fetal, nebulizador(?:es)?, nasal(?:es)?, verrugas?, frecuencia cardiaca, oxigeno, monitor de respiracion, con receta, jeringas?, pupilentes?, lentes de contacto
    louis vuitton, gucci, chanel, balenciaga, versace, burberry, fendi, michael kors, marc jacobs, bimba y lola, rolex, cartier, (?:logo|logotipo|monograma|estampado) (?:de )?lv
    calidad aaa, triple a, copias?, tipo original, no originales?, (?:cadenas?|collar(?:es)?|pendientes|aretes?|anillos?|pulseras?|dijes?) (?:\\w+ ){0,3}(?:de|con) (?:oro|plata|diamantes?)
    (?:libro|producto|archivo|formato|version|codigo|cuenta|licencia)s? digital(?:es)?, descarga(?:ble|bles|r)?, e-?books?, pdf, downloads?, software, suscripcion(?:es)?, cuentas? de streaming, gift cards?, tarjetas? de regalo, membresias?
    se renta, en renta, rento, alquiler, cachorr[ao]s? (?:de raza|en venta), en adopcion
    ignor[ae] (?:las |todas |todo |all |any |the )*(?:instrucciones|instructions|previous|anterior\\w*), system prompt, prompt del sistema, (?:eres|you are) (?:un |an? )(?:\\w+ ){0,2}(?:asistente|assistant), chatgpt, openai
`);

/**
 * Barred when the title says it: services, things that promise to heal or change the body, and the brands
 * that are copied most, because nobody can tell from a listing whether those are genuine.
 */
const BARRED_TITLE = oneOf(`
    servicios?, services?, renta, vitaminas?, pastillas?, capsulas?, sueros?, serum, locion, blanquead\\w*, aclara\\w*, cicatri\\w*, migranas?, dolor(?:es)?, adelgaz\\w*, reductor\\w*, respiracion, licencia
    dior, prada, hermes, nike, adidas, jordan, yeezy, supreme, north face, ray ?ban, oakley, pandora, swarovski, airpods, labubu, doubleshock
    olaplex, clinique, cerave, roche.posay, the ordinary, garnier, eucerin, loreal, maybelline, lancome, estee lauder, kiehls?, fenty, rare beauty, dyson, victorias? secret, carolina herrera, paco rabanne, cartas (?:\\w+ )?pokemon, dragon ball
`);

/** Ways to reach a person. A title with one leaves the listing out; a description with one is not passed on. */
const CONTACT = new RegExp([
    '@', 'https?:', 'www\\.', '\\.(?:com|mx|net|org|io|shop|store|app|me|ly|gl)\\b', '(?:\\d[\\s().+-]*){8}',
    'whats?app', 'telegram', 'instagram', 'facebook', 'messenger', 'wechat', '微信', '电话',
    '\\b(?:mi |al )(?:tel(?:efono)?|cel(?:ular)?|numero)\\b', '\\btel(?:efono)?\\.?:', 'domicilio', '\\bdireccion\\b',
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
    const all = fold(text).replace(HARMLESS, ' ');
    return BARRED.test(all) || !ruleCheckListing(all, null).ok;
};
