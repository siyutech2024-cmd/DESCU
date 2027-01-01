/** Other platforms as the back office talks about them: where a customer came from and which of them take the goods by themselves. */
type Words = Record<'es' | 'zh', string>;

const PLACES: Record<string, Words> = {
    'facebook / grupo': { es: 'Grupo de Facebook', zh: 'Facebook 小组' }, 'facebook / pagina': { es: 'Página de Facebook', zh: 'Facebook 主页' }, 'facebook / catalogo': { es: 'Catálogo de Facebook', zh: 'Facebook 目录' },
    'whatsapp / mensaje': { es: 'WhatsApp', zh: 'WhatsApp' }, 'instagram / perfil': { es: 'Instagram', zh: 'Instagram' }, 'tiktok / perfil': { es: 'TikTok', zh: 'TikTok' }, 'google / catalogo': { es: 'Google', zh: 'Google 商品' }, 'chatgpt.com / catalogo': { es: 'Productos en ChatGPT', zh: 'ChatGPT 商品' }, 'chatgpt.com / anuncio': { es: 'Anuncio en ChatGPT', zh: 'ChatGPT 广告' },
};
/** Assistants put their own name on the links they give. */
const ASSISTANTS: Record<string, string> = { 'chatgpt.com': 'ChatGPT', 'chat.openai.com': 'ChatGPT', 'perplexity': 'Perplexity', 'perplexity.ai': 'Perplexity', 'gemini.google.com': 'Gemini', 'copilot.microsoft.com': 'Copilot', 'claude.ai': 'Claude' };
/** What an order keeps ("facebook / grupo / papelerias-cdmx", or the name of a site), in words. */
export const sourceName = (from: string, lang: 'es' | 'zh'): string => {
    const [source, medium, ...label] = from.split(' / '), name = PLACES[`${source} / ${medium}`]?.[lang], assistant = ASSISTANTS[source];
    return name ? [name, label.join(' / ')].filter(Boolean).join(' · ') : assistant ? [assistant, medium, ...label].filter(Boolean).join(' · ') : from;
};

/** Platforms that come and fetch the goods. The account there is opened by the owner; the address is all they ask for. */
export const FEEDS: readonly { name: string; path: string; how: Words }[] = [
    { name: 'Pinterest', path: '/rss-mayoreo.xml', how: {
        zh: '新品自动变成图钉，免费，每天最多 200 张。需要 Pinterest 商业账号并认领网站，然后在“批量创建图钉”的自动发布里粘贴这个地址。',
        es: 'Cada producto nuevo se vuelve un pin, gratis, hasta 200 al día. Necesitas una cuenta de empresa y reclamar el sitio; luego pega esta dirección en “Crear Pines en lote”, publicación automática.',
    } },
    { name: 'Facebook / Instagram', path: '/feeds/meta-mayoreo.xml', how: {
        zh: '商品目录按时自动更新价格和库存。在 Meta 商务管理工具里新建目录，数据源选“定时数据源”，粘贴这个地址。',
        es: 'El catálogo se actualiza solo, con precios y existencia. Crea un catálogo en el Administrador de ventas de Meta, elige “lista de datos programada” y pega esta dirección.',
    } },
    { name: 'Google', path: '/feeds/google-mayoreo.xml', how: {
        zh: '给 Google 商家中心用。我们在 WhatsApp 上收款，网站没有付款页，Google 有可能不通过。',
        es: 'Para Google Merchant Center. Cobramos por WhatsApp y el sitio no tiene página de pago, así que Google puede rechazarlo.',
    } },
    { name: 'ChatGPT', path: '/feeds/openai-mayoreo-seleccion.jsonl.gz', how: {
        zh: '给 ChatGPT 购物用，先放约 4,400 款，图片都看过。在 ChatGPT 的 Business Hub“产品”里选“使用托管网址”，粘贴这个地址。要放全部商品，把地址换成 /feeds/openai-mayoreo.jsonl.gz。',
        es: 'Para las compras en ChatGPT, con unos 4,400 productos para empezar, con las fotos revisadas. En el Business Hub de ChatGPT, en “Productos”, elige “Usar una URL alojada” y pega esta dirección. Con todo el catálogo: /feeds/openai-mayoreo.jsonl.gz.',
    } },
];
