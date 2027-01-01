import type { Language } from '@/types';
import { COMPANY, COMPANY_ADDRESS } from '../../api/_lib/domain/company';
import { WAITS } from '../../api/_lib/domain/deadlines';
import { PLATFORM_FEE_RATE, SELLER_FEE_FIXED_MXN, SELLER_FEE_RATE } from '../../api/_lib/domain/orders';
import type { TextPage } from './textPage';

const percent = (rate: number) => `${Math.round(rate * 100)}%`;
const buyerFee = percent(PLATFORM_FEE_RATE), sellerFee = percent(SELLER_FEE_RATE), fixed = SELLER_FEE_FIXED_MXN;
const pay = Math.round(WAITS.pay / 3_600_000), arrive = Math.round(WAITS.receive / 86_400_000);

/** /terminos: the rules the site already works by, in one place. When a rule changes in the code, change it here and raise the date. */
export const TERMS: Record<Language, TextPage> = {
    es: {
        title: 'Términos y condiciones',
        desc: 'Las reglas de DESCU para comprar y vender de segunda mano y para pedir al mayoreo: pagos, comisiones, entregas y lo que no se puede vender.',
        lastUpdated: 'Última actualización: 1 de enero de 2027',
        back: 'Volver',
        sections: [
            {
                title: '1. Qué es DESCU',
                content: `DESCU (descu.ai y su app para Android) tiene dos partes:
• **Segunda mano**: las personas publican lo que venden y otras lo compran. El trato es entre quien vende y quien compra. DESCU pone el anuncio y el chat y, si pagan en línea, guarda el dinero hasta la entrega.
• **Mayoreo**: productos nuevos que vende DESCU por cantidad en [descu.ai/mayoreo](/mayoreo).

DESCU es operado por ${COMPANY.legalName} · RFC ${COMPANY.rfc}, con domicilio fiscal en ${COMPANY_ADDRESS}.

Al usar DESCU aceptas estos términos y el [aviso de privacidad](/privacy-policy).`,
            },
            {
                title: '2. Tu cuenta',
                content: 'Puedes ver, buscar y pedir al mayoreo sin cuenta; para publicar, chatear y comprar de segunda mano necesitas una. Usa datos verdaderos y cuida quién entra a tu cuenta. Si eres menor de edad, úsala con permiso de tu mamá, tu papá o tu tutor. La puedes [eliminar](/eliminar-cuenta) cuando quieras.',
            },
            {
                title: '3. Lo que publicas',
                content: `• Publica solo lo que es tuyo o puedes vender, con fotos reales y una descripción honesta. La inteligencia artificial te ayuda a escribir el anuncio y a calcular un precio; revísalo, porque el anuncio es tuyo y el precio es solo una estimación.
• Al publicar nos permites mostrar y traducir tu anuncio en DESCU y en los buscadores, redes, catálogos y asistentes donde la gente busca productos. Si lo borras, dejamos de mostrarlo.
• No se pueden vender armas, drogas, medicamentos con receta, falsificaciones, cosas robadas, documentos oficiales, contenido sexual, animales protegidos ni nada que prohíba la ley. Tampoco se permiten el odio, el acoso, los engaños ni la propaganda política falsa.
• Revisamos los anuncios. Podemos quitar los que no cumplan y limitar o cerrar la cuenta de quien engañe a otros.`,
            },
            {
                title: '4. Comprar y vender de segunda mano',
                content: `• **Precio**: lo pone quien vende y se puede negociar en el chat.
• **Pago en línea**: con tarjeta, por medio de Stripe. El dinero queda guardado hasta que quien compra confirma que recibió el artículo, o hasta que pasan ${arrive} días desde el envío sin que diga nada. Después se manda a la cuenta de quien vende. Un pedido sin pagar se cierra solo a las ${pay} horas.
• **En efectivo**: se paga al verse en persona. Ese dinero no pasa por DESCU y no lo podemos devolver.
• **Comisiones**: publicar es gratis y las ventas en efectivo no tienen comisión. En los pagos en línea, quien compra paga ${buyerFee} sobre el precio y a quien vende se le descuenta ${sellerFee} del precio + $${fixed} MXN por pedido.
• **Seguridad**: véanse en un lugar público y revisa el artículo antes de pagar o de confirmar.`,
            },
            {
                title: '5. Pedir al mayoreo',
                content: `• Cada producto muestra su mínimo de piezas y sus precios en pesos mexicanos.
• Mandar tu lista por WhatsApp no te obliga a comprar. Ahí te confirmamos existencia, envío y total, y pagas solo si estás de acuerdo. Hasta ese momento los precios y las existencias pueden cambiar.
• Si necesitas factura, pregunta por WhatsApp antes de pagar.
• Quien gana comisión por recomendar productos sigue también las reglas de [distribuidores](/mayoreo/socios).`,
            },
            {
                title: '6. Entregas, cancelaciones y devoluciones',
                content: 'Los costos, los tiempos y lo que hacemos si algo llega mal están en [Envíos y devoluciones](/envios-y-devoluciones), que es parte de estos términos.',
            },
            {
                title: '7. Hasta dónde llega DESCU',
                content: `Trabajamos para que todo funcione y te ayudamos si algo sale mal. Pero en la segunda mano no somos quien vende: no podemos garantizar lo que publica cada persona ni los tratos en efectivo, ni que el servicio nunca se interrumpa.

Nada de esto limita los derechos que te da la Ley Federal de Protección al Consumidor.`,
            },
            {
                title: '8. Cambios a estos términos',
                content: 'Si cambian, los publicamos aquí con su fecha. Un pedido ya hecho sigue con las reglas del día en que se hizo.',
            },
            {
                title: '9. Ley y contacto',
                content: 'Se aplican las leyes de México. Si algo no quedó bien, [escríbenos](/contacto) primero; también puedes acudir a la Profeco.',
            },
        ],
    },
    en: {
        title: 'Terms and conditions',
        desc: 'The rules of DESCU for buying and selling second-hand and for ordering wholesale: payments, fees, delivery and what may not be sold.',
        lastUpdated: 'Last updated: January 1, 2027',
        back: 'Back',
        sections: [
            {
                title: '1. What DESCU is',
                content: `DESCU (descu.ai and its Android app) has two parts:
• **Second-hand**: people list what they sell and others buy it. The deal is between the seller and the buyer. DESCU provides the listing and the chat and, for online payments, holds the money until delivery.
• **Wholesale**: new goods that DESCU sells in quantity at [descu.ai/mayoreo](/mayoreo).

DESCU is operated by ${COMPANY.legalName} · RFC (tax ID) ${COMPANY.rfc}, with its registered address at ${COMPANY_ADDRESS}.

By using DESCU you accept these terms and the [privacy policy](/privacy-policy).`,
            },
            {
                title: '2. Your account',
                content: 'You can look, search and order wholesale without an account; to list, chat and buy second-hand you need one. Use true details and take care of who gets into your account. If you are under age, use it with permission from your parent or guardian. You can [delete it](/eliminar-cuenta) whenever you want.',
            },
            {
                title: '3. What you list',
                content: `• List only what is yours or what you may sell, with real photos and an honest description. Artificial intelligence helps you write the listing and work out a price; check it, because the listing is yours and the price is only an estimate.
• By listing you allow us to show and translate your listing on DESCU and in the search engines, social networks, catalogues and assistants where people look for products. When you delete it, we stop showing it.
• You may not sell weapons, drugs, prescription medicine, counterfeits, stolen goods, official documents, sexual content, protected animals or anything the law forbids. Hate, harassment, deceit and false political propaganda are not allowed either.
• We review listings. We can remove those that break these rules and limit or close the account of anyone who deceives others.`,
            },
            {
                title: '4. Buying and selling second-hand',
                content: `• **Price**: the seller sets it, and it can be negotiated in the chat.
• **Online payment**: by card, through Stripe. The money is held until the buyer confirms that the item arrived, or until ${arrive} days after it was sent have passed without a word. Then it goes to the seller's account. An unpaid order closes by itself after ${pay} hours.
• **Cash**: you pay when you meet in person. That money does not pass through DESCU and we cannot refund it.
• **Fees**: listing is free and cash sales carry no fee. On online payments the buyer pays ${buyerFee} on top of the price, and ${sellerFee} of the price + MX$${fixed} per order is deducted from what the seller receives.
• **Safety**: meet in a public place and check the item before you pay or confirm.`,
            },
            {
                title: '5. Ordering wholesale',
                content: `• Every product shows its minimum quantity and its prices in Mexican pesos.
• Sending your list on WhatsApp does not oblige you to buy. We confirm stock, shipping and total there, and you pay only if you agree. Until then prices and stock can change.
• If you need an invoice (factura), ask about it on WhatsApp before you pay.
• Whoever earns a commission by recommending products also follows the rules for [partners](/mayoreo/socios).`,
            },
            {
                title: '6. Delivery, cancellations and returns',
                content: 'What it costs, how long it takes and what we do when something arrives wrong is in [Shipping and returns](/envios-y-devoluciones), which is part of these terms.',
            },
            {
                title: '7. How far DESCU goes',
                content: `We work to keep everything running and help you if something goes wrong. But we are not the seller of second-hand items: we cannot guarantee what each person lists, deals in cash, or that the service is never interrupted.

None of this limits the rights Mexico's consumer protection law (Ley Federal de Protección al Consumidor) gives you.`,
            },
            {
                title: '8. Changes to these terms',
                content: 'If they change, we publish them here with their date. An order already placed keeps the rules of the day it was placed.',
            },
            {
                title: '9. Law and contact',
                content: 'The laws of Mexico apply. If something did not turn out right, [write to us](/contacto) first; you can also go to Profeco, the consumer protection agency.',
            },
        ],
    },
    zh: {
        title: '服务条款',
        desc: 'DESCU 二手买卖和批发下单的规则：付款、手续费、配送，以及哪些东西不能卖。',
        lastUpdated: '最后更新：2027 年 1 月 1 日',
        back: '返回',
        sections: [
            {
                title: '1. DESCU 是什么',
                content: `DESCU（descu.ai 和 Android 应用）分两部分：
• **二手**：大家发布自己要卖的东西，由别人来买。交易双方是卖家和买家。DESCU 提供商品页面和聊天；在线付款的，钱由平台保管到交货。
• **批发**：DESCU 在 [descu.ai/mayoreo](/mayoreo) 按量出售的全新商品。

DESCU 由 ${COMPANY.legalName} 运营 · 税号（RFC）${COMPANY.rfc}，注册地址：${COMPANY_ADDRESS}。

使用 DESCU 即表示同意这些条款和[隐私政策](/privacy-policy)。`,
            },
            {
                title: '2. 你的账号',
                content: '浏览、搜索和批发下单不需要账号；发布商品、聊天和购买二手需要账号。请填写真实资料，保管好账号。未成年人要经父母或监护人同意才能使用。你可以随时[注销账号](/eliminar-cuenta)。',
            },
            {
                title: '3. 你发布的内容',
                content: `• 只发布属于你、或者你有权出售的东西，照片要真实，描述要诚实。AI 会帮你写商品介绍和估价，请自己检查一遍：内容由你负责，价格只是估计。
• 发布即表示允许我们在 DESCU 以及搜索引擎、社交网络、商品目录和 AI 助手里展示和翻译这件商品。删除后我们就不再展示。
• 不能卖：武器、毒品、处方药、假货、赃物、官方证件、色情内容、受保护动物，以及法律禁止的任何东西。也不允许仇恨言论、骚扰、欺骗和虚假政治宣传。
• 我们会审核商品。不符合规则的可以下架；欺骗他人的账号可以被限制或关闭。`,
            },
            {
                title: '4. 二手买卖',
                content: `• **价格**：由卖家定，可以在聊天里商量。
• **在线付款**：通过 Stripe 用银行卡付。钱由平台保管，直到买家确认收货，或者寄出 ${arrive} 天后买家没有任何反馈，才转给卖家。没付款的订单 ${pay} 小时后自动关闭。
• **现金**：当面交易时付。现金不经过 DESCU，我们没办法退。
• **手续费**：发布免费，现金交易不收费。在线付款时，买家在商品价格上另付 ${buyerFee}，卖家的收款中扣除价格的 ${sellerFee} + 每单 ${fixed} 比索。
• **安全**：约在公共场所见面，付款或确认之前先验货。`,
            },
            {
                title: '5. 批发下单',
                content: `• 每件商品都标明最小起订量，价格以墨西哥比索计。
• 用 WhatsApp 发清单不等于必须购买。我们会在那里确认库存、运费和总价，你同意了再付款。在此之前价格和库存可能变动。
• 需要发票的，请在付款前先用 WhatsApp 问。
• 推荐商品拿佣金的人，还要遵守[分销商规则](/mayoreo/socios)。`,
            },
            {
                title: '6. 配送、取消和退换货',
                content: '费用、时间，以及收到的东西有问题时怎么处理，都写在[配送与退换货](/envios-y-devoluciones)里，它也是本条款的一部分。',
            },
            {
                title: '7. DESCU 负责到哪里',
                content: `我们尽力让一切正常运行，出了问题也会帮忙处理。但二手商品不是我们卖的：我们不能保证每个人发布的内容、现金交易，也不能保证服务永不中断。

以上内容不影响墨西哥《联邦消费者保护法》给你的权利。`,
            },
            {
                title: '8. 条款变动',
                content: '有变动会在这里公布并注明日期。已经下的订单，按下单当天的规则执行。',
            },
            {
                title: '9. 适用法律和联系方式',
                content: '适用墨西哥法律。有不满意的地方，请先[联系我们](/contacto)；也可以找墨西哥消费者保护机构 Profeco。',
            },
        ],
    },
};
