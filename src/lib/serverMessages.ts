/**
 * The API answers in English. These are the refusals a person can run into, said in the other
 * two languages: [what the server says, Spanish, Chinese]. Anything not listed is simply left
 * out of the message, so nobody reads an English sentence in the middle of a Spanish screen.
 */
export const SERVER_MESSAGES: [RegExp, string, string][] = [
    // orders and payments
    [/^Cannot buy your own product/, 'No puedes comprar tu propio artículo.', '不能购买自己的商品。'],
    [/^Product is not available/, 'Este artículo ya no está disponible.', '这件商品已经不在售了。'],
    [/^Product not found/, 'Este anuncio ya no existe.', '这条商品已经不存在。'],
    [/^Delivery option unavailable/, 'El vendedor no ofrece esa entrega.', '卖家不支持这种交货方式。'],
    [/^Price changed/, 'El precio cambió. Vuelve a abrir el anuncio.', '价格变了，请重新打开商品。'],
    [/^Order not found/, 'No encontramos ese pedido.', '找不到这个订单。'],
    [/^Online payment starts at/, 'En línea se paga desde MX$10. Menos que eso, en efectivo.', '线上付款最低 MX$10，低于这个请付现金。'],
    [/^Online payment is not available/, 'Este anuncio no se puede pagar en línea. Acuerden verse y paga en efectivo.', '这件商品不能线上付款，请当面付现金。'],
    [/^Order (changed|cannot|is not|already)|^Invalid order status|^This order (is already|was paid online)|^Not possible in status|^Unknown order status/, 'El pedido cambió mientras tanto. Actualiza la página.', '订单状态刚刚变了，请刷新页面。'],
    [/^It is already on its way/, 'Ya va en camino. Si hay un problema, repórtalo en el pedido.', '已经寄出了。有问题请在订单里反映。'],
    [/^One of you already confirmed/, 'Uno de los dos ya confirmó la entrega. Si hay un problema, repórtalo en el pedido.', '你们其中一方已经确认交货。有问题请在订单里反映。'],
    [/^The payment is being recorded/, 'Estamos registrando el pago. Inténtalo en un minuto.', '付款正在登记，请过一分钟再试。'],
    [/^The seller was already asked/, 'Ya le preguntamos al vendedor. Te avisamos cuando conteste.', '已经问过卖家了，有回复会通知你。'],
    [/^It has been long enough/, 'Ya le diste más tiempo dos veces. Repórtalo y lo revisamos.', '已经延长过两次了，请反映问题，我们来核实。'],
    [/^Payment has not been received/, 'Este pedido todavía no está pagado.', '这个订单还没有付款。'],
    [/^Only (the )?buyer can (confirm|ask)/, 'Solo quien compra puede hacerlo.', '只有买家可以这样做。'],
    [/^Only seller can mark shipped/, 'Solo quien vende puede marcar el envío.', '只有卖家可以标记发货。'],
    [/^Not a (meetup|shipping) order/, 'Este pedido no se entrega de esa forma.', '这个订单不是这种交货方式。'],
    [/^This order is paid in cash/, 'Este pedido se paga en efectivo.', '这个订单是现金支付。'],
    [/^Payment (verification pending|not succeeded|not completed)/, 'El pago todavía no se confirma. Espera un momento.', '付款还没确认，请稍等。'],
    [/^Payment does not match/, 'Ese pago no corresponde a este pedido.', '这笔付款和订单对不上。'],
    [/^An open dispute/, 'Ya lo estamos revisando.', '这个订单已经在核实中。'],
    [/^Upload the pictures again/, 'Las fotos no se subieron bien. Agrégalas otra vez.', '照片没有上传成功，请重新添加。'],
    [/^Choose a future time/, 'Elige una hora que todavía no pase.', '请选择将来的时间。'],
    [/^Choose a time within/, 'Elige un día de aquí a 60 días.', '请选择 60 天以内的时间。'],
    [/^Proposal changed or expired/, 'La propuesta cambió o ya venció.', '提议已修改或过期。'],
    [/^Please complete onboarding/, 'Primero termina de registrar tu cuenta de cobro.', '请先完成收款账户登记。'],
    // offers
    [/^Offer must be below/, 'Tu oferta debe ser menor al precio publicado.', '出价要低于标价。'],
    [/^Offer too low/, 'Tu oferta es muy baja para este artículo.', '出价太低了。'],
    [/^Invalid price/, 'Revisa el precio.', '请检查价格。'],
    [/^Negotiation already processed/, 'Esa oferta ya fue respondida.', '这个报价已经处理过了。'],
    [/^This offer has ended/, 'Esa oferta ya venció. Hagan una nueva.', '这个报价已经过期，请重新出价。'],
    [/^Shipping is already possible/, 'Ya se puede enviar. Vuelve a abrir el anuncio.', '已经可以寄了，请重新打开商品。'],
    [/^Negotiation not found/, 'Esa oferta ya no existe.', '这个报价已经不存在。'],
    [/^Only the buyer (can propose|may accept)/, 'Solo quien compra puede hacerlo.', '只有买家可以这样做。'],
    [/^Only seller can respond/, 'Solo quien vende puede responder.', '只有卖家可以回复。'],
    // chat and people
    [/^Cannot start a conversation with yourself/, 'Este anuncio es tuyo.', '这是你自己的商品。'],
    [/^You cannot message this user/, 'No puedes escribirle a esta persona.', '你无法给对方发消息。'],
    [/^(Not a participant|You must be a participant|Unauthorized$|Not authorized for this order)/, 'Entraste con otra cuenta. Aquí solo pueden verlo quienes hacen el trato.', '你现在登录的是另一个账号，只有交易双方能操作。'],
    [/^Conversation not found/, 'Esa conversación ya no existe.', '这个对话已经不存在。'],
    [/^You cannot (block|report|rate) yourself/, 'No puedes hacerlo contigo.', '不能对自己这样操作。'],
    [/^You can rate someone only after/, 'Solo se puede calificar después de completar un pedido.', '完成交易后才能评价。'],
    [/^User not found/, 'No encontramos a esa persona.', '找不到这个用户。'],
    // listings
    [/^This item has an order in progress/, 'Tiene un pedido en curso. Espera a que termine.', '这件商品有进行中的订单，请等它完成。'],
    [/^A sold listing cannot be edited/, 'Un artículo vendido no se puede editar.', '已售出的商品不能修改。'],
    [/^(The listing changed|Listing is )/, 'El anuncio cambió mientras tanto. Actualiza la página.', '商品刚刚变了，请刷新页面。'],
    [/^Only the seller can/, 'Solo quien lo vende puede hacerlo.', '只有卖家可以这样做。'],
    [/^A minimum price is required/, 'Escribe tu precio mínimo.', '请填写最低价。'],
    [/^The minimum cannot be above/, 'El mínimo no puede ser mayor al precio.', '最低价不能高于标价。'],
    [/^Assistant not available/, 'El asistente todavía no está disponible.', '助手暂时还不能用。'],
    [/^Too many questions/, 'Hiciste muchas preguntas. Inténtalo más tarde.', '问得太频繁了，请稍后再试。'],
    [/^Only published listings can be promoted/, 'Solo se destacan anuncios publicados.', '只有已发布的商品可以推广。'],
    [/^Promotions are not available/, 'Destacar todavía no está disponible aquí.', '这里暂时不能推广。'],
    // searches, verification, addresses
    [/^30 saved searches max/, 'Puedes guardar hasta 30 avisos.', '最多保存 30 个提醒。'],
    [/^Already watching/, 'Ya tienes ese aviso.', '你已经有这个提醒了。'],
    [/^No product recognized/, 'No reconocí el artículo. Prueba con otra foto.', '没认出这件商品，换张照片试试。'],
    [/^Try keywords/, 'No entendí. Prueba con menos palabras.', '没听懂，换几个词试试。'],
    [/^A request is already under review/, 'Tu solicitud ya está en revisión.', '你的申请正在审核中。'],
    [/^Already verified/, 'Tu identidad ya está verificada.', '你已经通过实名。'],
    [/^INE needs both sides/, 'De la INE necesitamos los dos lados.', '身份证（INE）需要正反两面。'],
    [/^Upload not found/, 'La foto no se subió bien. Inténtalo otra vez.', '照片没有上传成功，请重试。'],
    [/^(Validation failed|Invalid value|Malformed)/, 'Revisa los datos.', '请检查填写的内容。'],
    [/^Already exists/, 'Eso ya existe.', '已经存在。'],
    [/card was declined|insufficient funds/i, 'La tarjeta fue rechazada.', '银行卡被拒绝。'],
];

const SITUATIONS = {
    offline: { es: 'Revisa tu conexión e inténtalo otra vez.', en: 'Check your connection and try again.', zh: '请检查网络后重试。' },
    signedOut: { es: 'Tu sesión terminó. Vuelve a entrar.', en: 'Your session ended. Sign in again.', zh: '登录已过期，请重新登录。' },
    tooFast: { es: 'Espera un momento e inténtalo otra vez.', en: 'Wait a moment and try again.', zh: '请稍等再试。' },
    tooBig: { es: 'El archivo es demasiado grande.', en: 'The file is too large.', zh: '文件太大了。' },
    ours: { es: 'Algo falló de nuestro lado. Inténtalo en un momento.', en: 'Something failed on our side. Try again in a moment.', zh: '我们这边出了点问题，请稍后再试。' },
};
export type MessageLanguage = 'es' | 'en' | 'zh';

/** A sentence for the person, or '' when there is nothing useful to add. */
export const explain = (status: number | null, message: string, lang: MessageLanguage): string => {
    const known = SERVER_MESSAGES.find(([says]) => says.test(message));
    if (known) return lang === 'es' ? known[1] : lang === 'zh' ? known[2] : message.replace(/([^.!?])$/, '$1.');
    if (status === null) return /fetch|network|load failed|timed? ?out/i.test(message) ? SITUATIONS.offline[lang] : lang === 'en' ? message : '';
    if (status === 401) return SITUATIONS.signedOut[lang];
    if (status === 413) return SITUATIONS.tooBig[lang];
    if (status === 429) return SITUATIONS.tooFast[lang];
    if (status >= 500) return SITUATIONS.ours[lang];
    return lang === 'en' && !/^Request failed/.test(message) ? message : '';
};
