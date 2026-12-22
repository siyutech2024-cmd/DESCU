/** Already counted or pointed at: "unos tenis", "algo para mi hija", "2 sillas". */
const COUNTED = /^(?:un[oa]?s?|el|l[oa]s?|algo|alg[uú]n(?:[oa]s?)?|cualquier|otr[oa]s?|mi|tu|su|dos|tres|cuatro|\d.*)$/i;
/** Bought by the pile, not by the piece: "quiero comprar maquillaje". */
const UNCOUNTED = /^(?:ropa|maquillaje|joyer[ií]a|bisuter[ií]a|papeler[ií]a|perfumer[ií]a|calzado|mobiliario|mercanc[ií]a|herramienta|comida|m[uú]sica|arte|estambre|tela|papel|cuero|madera|material|decoraci[oó]n|cosm[eé]ticos)$/i;
/** One thing in spite of the s. */
const SINGULAR_S = /^(?:microondas|paraguas|gas|(?:auto)?b[uú]s|comp[aá]s|arn[eé]s|atlas|tocadiscos|parabrisas|lavavajillas|abrelatas|sacacorchos|salvavidas)$/i;
/** Feminine without looking like it, and what Mexico calls "una": una laptop, una tele, una bici. */
const FEMININE = /^(?:bici|moto|foto|mano|tele|compu|lap|laptop|tablet|bike|tv|pc|usb|mac(?:book)?|gopro|llave|nave|base|torre|clase|nube|carne|leche|sal|red|pared|imagen|piel|flor|luz|cruz|serie|suite|app)$/i;
/** Masculine in spite of the a, and "un arpa", "un hacha" before a stressed a. */
const MASCULINE = /^(?:sofa|d[ií]a|mapa|planeta|sistema|programa|tema|diploma|poema|esquema|panorama|plasma|arma|ala|agua|hacha|arpa|aula|[aá]guila|ancla|[aá]rea|alma|hada)$/i;

/** The small word before a thing: "un sillón", "una lámpara", "un iPhone 13"; nothing for "audífonos" or "maquillaje". */
export const spanishArticle = (thing: string): 'un ' | 'una ' | '' => {
    const noun = thing.trim().split(/\s+/)[0].replace(/[,.;:]+$/, '');
    if (!/^[a-záéíóúüñ]/i.test(noun) || COUNTED.test(noun) || UNCOUNTED.test(noun)) return '';
    if (/s$/i.test(noun) && !SINGULAR_S.test(noun)) return '';
    if (MASCULINE.test(noun) || SINGULAR_S.test(noun)) return 'un ';
    return FEMININE.test(noun) || /(?:a|ci[oó]n|si[oó]n|dad|tad|tud|umbre)$/i.test(noun) ? 'una ' : 'un ';
};
