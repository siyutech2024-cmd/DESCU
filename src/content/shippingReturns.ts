import type { Language } from '@/types';
import { WAITS } from '../../api/_lib/domain/deadlines';
import { CARRIER_DAYS } from '../../api/_lib/domain/shippingPrices';
import { WHOLESALE_SHIPPING } from '../../api/_lib/domain/wholesaleOrder';
import { SHIPS_IN_DAYS } from '../../api/_lib/domain/wholesaleOrders';
import type { TextPage } from './textPage';

const days = (ms: number) => Math.round(ms / 86_400_000);
const parcel = WHOLESALE_SHIPPING, send = days(WAITS.ship), arrive = days(WAITS.receive), way = CARRIER_DAYS;

/** /envios-y-devoluciones: what sending costs, how long it takes and what happens when something comes wrong. The same rules the orders follow. */
export const SHIPPING_RETURNS: Record<Language, TextPage> = {
    es: {
        title: 'Envíos y devoluciones',
        desc: 'Cuánto cuesta y cuánto tarda el envío, y qué hacemos si tu pedido llega dañado, incompleto o no es lo que pediste. Mayoreo y segunda mano en DESCU.',
        lastUpdated: 'Última actualización: 25 de diciembre de 2026',
        back: 'Volver',
        sections: [
            {
                title: 'Envío de mayoreo',
                content: `• **Costo**: $${parcel.parcelMxn} MXN por paquete de hasta ${parcel.parcelKg} kg y ${parcel.parcelCm} cm, a todo México. Lo de bodegas distintas viaja en paquetes distintos. Pagas el costo real, que te confirmamos por WhatsApp antes de que pagues.
• **Cuándo sale**: a más tardar ${SHIPS_IN_DAYS} días después de tu pago. Te mandamos por WhatsApp la guía de cada paquete.
• **Cuánto tarda**: por lo general de ${way.from} a ${way.to} días hábiles en camino, según la ciudad.`,
            },
            {
                title: 'Envío de segunda mano',
                content: `• **Costo**: lo ves antes de pagar y lo paga quien compra. Si se ven en persona, no pagas envío.
• **Cuándo sale**: quien vende tiene ${send} días para mandarlo. Si no lo manda, el pedido se cancela solo y te devolvemos todo.
• **Cuánto tarda**: por lo general de ${way.from} a ${way.to} días hábiles en camino, según la ciudad.
• **Cuando va en camino**: tienes ${arrive} días para confirmar en tu pedido que llegó. Si todavía no llega, avísanos ahí mismo y seguimos guardando tu dinero.`,
            },
            {
                title: 'Si tu pedido de mayoreo llega mal',
                content: `Mándanos fotos por [WhatsApp](https://wa.me/525545854886) en cuanto lo recibas.
• **Falta algo o se perdió en el camino**: te lo reponemos o te devolvemos lo que pagaste por ello.
• **Llegó dañado o no es lo que pediste**: lo resolvemos contigo en el mismo chat. Te mandamos otro, te devolvemos lo que pagaste por ello o te lo dejamos a favor en tu siguiente pedido.`,
            },
            {
                title: 'Si tu compra de segunda mano llega mal',
                content: `Si no llega, llega dañada o no es como decía el anuncio, no confirmes la entrega. Abre tu pedido, toca “Reportar un problema” y cuéntanos qué pasó, con fotos. Tu dinero sigue guardado mientras nuestro equipo lo revisa y decide si te lo devolvemos.

Si la recoges en persona, revísala antes de pagar o de confirmar. Lo que se paga en efectivo no pasa por DESCU y no lo podemos devolver.`,
            },
            {
                title: 'Si cambias de opinión',
                content: `• **Todavía no pagas**: cancelas y no se cobra nada.
• **Ya pagaste y no ha salido**: si es de segunda mano, cancelas en tu pedido y te devolvemos todo. Si es de mayoreo, escríbenos cuanto antes por WhatsApp y vemos cómo cambiarlo.
• **Ya salió o ya lo tienes**: no hay devoluciones solo por cambiar de opinión, salvo cuando la ley te da ese derecho.`,
            },
            {
                title: 'Cuándo regresa tu dinero',
                content: 'Lo que pagaste con tarjeta en DESCU regresa a esa misma tarjeta; tu banco suele tardar de 5 a 10 días hábiles en mostrarlo. En mayoreo acordamos contigo la devolución por WhatsApp.',
            },
            {
                title: 'Tus derechos',
                content: `Nada de esto limita los derechos que te da la Ley Federal de Protección al Consumidor. Si algo no queda claro, [escríbenos](/contacto).`,
            },
        ],
    },
    en: {
        title: 'Shipping and returns',
        desc: 'What shipping costs, how long it takes, and what we do if your order arrives damaged, incomplete or wrong. Wholesale and second-hand on DESCU.',
        lastUpdated: 'Last updated: December 25, 2026',
        back: 'Back',
        sections: [
            {
                title: 'Shipping of wholesale orders',
                content: `• **Cost**: MX$${parcel.parcelMxn} per parcel of up to ${parcel.parcelKg} kg and ${parcel.parcelCm} cm, anywhere in Mexico. Goods from different warehouses travel in different parcels. You pay the real cost, which we confirm on WhatsApp before you pay.
• **When it leaves**: within ${SHIPS_IN_DAYS} days of your payment. We send you the tracking number of every parcel on WhatsApp.
• **How long it takes**: usually ${way.from} to ${way.to} working days on the way, depending on the city.`,
            },
            {
                title: 'Shipping of second-hand items',
                content: `• **Cost**: you see it before you pay, and the buyer pays it. If you meet in person there is no shipping to pay.
• **When it leaves**: the seller has ${send} days to send it. Otherwise the order is cancelled by itself and you get everything back.
• **How long it takes**: usually ${way.from} to ${way.to} working days on the way, depending on the city.
• **Once it is on its way**: you have ${arrive} days to confirm in your order that it arrived. If it is not there yet, say so there and we keep holding your money.`,
            },
            {
                title: 'If your wholesale order arrives wrong',
                content: `Send us photos on [WhatsApp](https://wa.me/525545854886) as soon as you receive it.
• **Something is missing or was lost on the way**: we send it again or refund what you paid for it.
• **It is damaged or not what you ordered**: we sort it out with you in the same chat. We send another one, refund what you paid for it or leave it as credit for your next order.`,
            },
            {
                title: 'If your second-hand purchase arrives wrong',
                content: `If it does not arrive, arrives damaged or is not as described, do not confirm the delivery. Open your order, tap “Report a problem” and tell us what happened, with photos. We keep holding your money while our team looks into it and decides whether you get it back.

If you pick it up in person, check it before you pay or confirm. Cash does not pass through DESCU and we cannot refund it.`,
            },
            {
                title: 'If you change your mind',
                content: `• **You have not paid yet**: cancel, and nothing is charged.
• **You paid and it has not left**: cancel a second-hand order yourself and get everything back. For a wholesale order, write to us on WhatsApp as soon as you can and we see how to change it.
• **It has left or you already have it**: there are no returns just for changing your mind, except where the law gives you that right.`,
            },
            {
                title: 'When your money comes back',
                content: 'What you paid by card on DESCU goes back to the same card; your bank usually takes 5 to 10 working days to show it. For wholesale we agree on the refund with you on WhatsApp.',
            },
            {
                title: 'Your rights',
                content: `None of this limits the rights Mexico's consumer protection law (Ley Federal de Protección al Consumidor) gives you. If anything is unclear, [write to us](/contacto).`,
            },
        ],
    },
    zh: {
        title: '配送与退换货',
        desc: '运费多少、多久能到，收到的东西破损、少货或发错了怎么处理。DESCU 批发和二手都适用。',
        lastUpdated: '最后更新：2026 年 12 月 25 日',
        back: '返回',
        sections: [
            {
                title: '批发订单怎么送',
                content: `• **运费**：全墨西哥每个包裹 ${parcel.parcelMxn} 比索，不超过 ${parcel.parcelKg} 公斤、${parcel.parcelCm} 厘米。不同仓库的货分开寄。按实际运费收，付款前会在 WhatsApp 上告诉你。
• **什么时候发**：付款后 ${SHIPS_IN_DAYS} 天内发出，每个包裹的单号都会用 WhatsApp 发给你。
• **多久能到**：发出后一般 ${way.from} 到 ${way.to} 个工作日，看城市远近。`,
            },
            {
                title: '二手商品怎么送',
                content: `• **运费**：付款前就能看到，由买家付。当面交易不用付运费。
• **什么时候发**：卖家有 ${send} 天时间寄出，超过时间订单自动取消，全额退款。
• **多久能到**：发出后一般 ${way.from} 到 ${way.to} 个工作日，看城市远近。
• **寄出以后**：你有 ${arrive} 天时间在订单里确认收货。还没到就在订单里说一声，钱继续由平台保管。`,
            },
            {
                title: '批发收到的货有问题',
                content: `收到货后马上拍照，用 [WhatsApp](https://wa.me/525545854886) 发给我们。
• **少货或寄丢了**：补发，或者退还这部分货款。
• **破损或发错**：在同一个对话里和你商量解决，可以重发、退还这部分货款，或者留到下一单抵扣。`,
            },
            {
                title: '二手商品收到有问题',
                content: `没收到、破损或者和描述不一样，先不要确认收货。打开订单，点“反馈问题”，写清楚情况并附上照片。我们处理期间，钱一直由平台保管，由 DESCU 团队判断是否退款。

当面交易的，付款或确认之前先验货。现金不经过 DESCU，我们没办法退。`,
            },
            {
                title: '改变主意了怎么办',
                content: `• **还没付款**：直接取消，不会扣款。
• **付了款还没寄出**：二手订单自己取消，全额退款；批发订单请尽快在 WhatsApp 上告诉我们，看怎么调整。
• **已经寄出或已经收到**：不支持仅仅因为改变主意而退货，法律规定可以退的除外。`,
            },
            {
                title: '退款什么时候到',
                content: '在 DESCU 用银行卡付的钱，退回原来的卡，银行一般要 5 到 10 个工作日才显示。批发订单的退款在 WhatsApp 上和你商定。',
            },
            {
                title: '你的权利',
                content: `以上内容不影响墨西哥《联邦消费者保护法》给你的权利。有不清楚的地方，[联系我们](/contacto)。`,
            },
        ],
    },
};
