import type { Language } from '@/types';
import { COMPANY, COMPANY_ADDRESS } from '../../api/_lib/domain/company';
import { SOCIAL } from '../../api/_lib/domain/social';
import type { TextPage } from './textPage';

const accounts = `[Facebook](${SOCIAL.facebook}), [Instagram](${SOCIAL.instagram}), [X](${SOCIAL.x})`;

/** /contacto: who answers what, and where. */
export const CONTACT: Record<Language, TextPage> = {
    es: {
        title: 'Contacto',
        desc: 'Cómo hablar con DESCU: WhatsApp para pedidos de mayoreo, correo para tu cuenta y todo lo demás, y qué hacer si tienes un problema con un pedido.',
        lastUpdated: 'Atendemos en español, inglés y chino.',
        back: 'Volver',
        sections: [
            { title: 'Mayoreo', content: 'Productos, existencias, envíos y pagos: [WhatsApp +52 55 4585 4886](https://wa.me/525545854886).' },
            { title: 'Un pedido de segunda mano', content: 'Abre [tus pedidos](/orders), entra al pedido y toca “Reportar un problema”. Así vemos el pago y el chat de ese trato y lo resolvemos más rápido.' },
            { title: 'Tu cuenta, tus datos y todo lo demás', content: 'Escríbenos a [ventas@descu.ai](mailto:ventas@descu.ai). Si es sobre tu cuenta, hazlo desde el correo con el que entras a DESCU.' },
            { title: 'Redes', content: `También estamos en ${accounts} y [Threads](${SOCIAL.threads}).` },
            { title: 'Quién opera DESCU', content: `DESCU es operado por ${COMPANY.legalName} · RFC ${COMPANY.rfc}\nDomicilio fiscal: ${COMPANY_ADDRESS}. Los pedidos se hacen por WhatsApp.` },
            { title: 'Quizá ya está contestado', content: '• [Cómo funciona DESCU](/como-funciona)\n• [Envíos y devoluciones](/envios-y-devoluciones)\n• [Términos y condiciones](/terminos)\n• [Aviso de privacidad](/privacy-policy)' },
        ],
    },
    en: {
        title: 'Contact',
        desc: 'How to reach DESCU: WhatsApp for wholesale orders, e-mail for your account and everything else, and what to do about a problem with an order.',
        lastUpdated: 'We answer in Spanish, English and Chinese.',
        back: 'Back',
        sections: [
            { title: 'Wholesale', content: 'Products, stock, shipping and payments: [WhatsApp +52 55 4585 4886](https://wa.me/525545854886).' },
            { title: 'A second-hand order', content: 'Open [your orders](/orders), go to the order and tap “Report a problem”. That way we see the payment and the chat of that deal and can settle it faster.' },
            { title: 'Your account, your data and everything else', content: 'Write to [ventas@descu.ai](mailto:ventas@descu.ai). If it is about your account, write from the e-mail address you sign in to DESCU with.' },
            { title: 'Social media', content: `We are also on ${accounts} and [Threads](${SOCIAL.threads}).` },
            { title: 'Who runs DESCU', content: `DESCU is operated by ${COMPANY.legalName}, a company registered in Mexico · RFC (tax ID) ${COMPANY.rfc}\nRegistered address: ${COMPANY_ADDRESS}. Orders are placed on WhatsApp.` },
            { title: 'It may be answered already', content: '• [How DESCU works](/como-funciona)\n• [Shipping and returns](/envios-y-devoluciones)\n• [Terms and conditions](/terminos)\n• [Privacy policy](/privacy-policy)' },
        ],
    },
    zh: {
        title: '联系我们',
        desc: '怎么联系 DESCU：批发订单用 WhatsApp，账号和其他问题发邮件，订单有问题时该怎么做。',
        lastUpdated: '可以用西班牙语、英语或中文联系。',
        back: '返回',
        sections: [
            { title: '批发', content: '商品、库存、运费和付款：[WhatsApp +52 55 4585 4886](https://wa.me/525545854886)。' },
            { title: '二手订单', content: '打开[我的订单](/orders)，进入那个订单，点“反馈问题”。这样我们能看到付款和聊天记录，处理得更快。' },
            { title: '账号、个人资料和其他问题', content: '发邮件到 [ventas@descu.ai](mailto:ventas@descu.ai)。如果是账号的问题，请用登录 DESCU 的邮箱发。' },
            { title: '社交媒体', content: `我们也在 ${accounts.replace(/, /g, '、')} 和 [Threads](${SOCIAL.threads}) 上。` },
            { title: '运营公司', content: `DESCU 由墨西哥公司 ${COMPANY.legalName} 运营 · 税号（RFC）${COMPANY.rfc}\n注册地址：${COMPANY_ADDRESS}。下单请用 WhatsApp。` },
            { title: '也许这里已经有答案', content: '• [DESCU 是如何运作的](/como-funciona)\n• [配送与退换货](/envios-y-devoluciones)\n• [服务条款](/terminos)\n• [隐私政策](/privacy-policy)' },
        ],
    },
};
