/**
 * What somebody with a link of their own sends, and to whom: one message for each kind of customer, and each opens what that
 * customer looks for. The messages are in Spanish, like the customers. Shared by /mayoreo/socios and its page for search engines.
 */
export interface PartnerMessage {
    id: string;
    to: Record<'es' | 'en' | 'zh', string>;
    text: string;
    /** What the link opens. */
    path: string;
    /** Opens this instead, once it can be read: a page written in the back office (domain/pages.ts). */
    page?: string;
}

export const PARTNER_MESSAGES: readonly PartnerMessage[] = [
    { id: 'empezar', to: { es: 'Quien quiere empezar a vender', en: 'Somebody who wants to start selling', zh: '想做点小生意的人' }, path: '/mayoreo?tienda=mercado&monto=1700', page: '/guias/que-vender-con-2000-pesos',
        text: 'Hola, ¿sigues con ganas de vender algo? Aquí hay listas ya armadas que salen en menos de 2,000 pesos con envío. Traen fotos, precio y cuántas piezas son, y puedes cambiar lo que quieras. Se pide por WhatsApp.' },
    { id: 'papeleria', to: { es: 'Papelerías', en: 'Stationery shops', zh: '文具店' }, path: '/mayoreo/c/papeleria',
        text: 'Hola, vi que tienes papelería. Aquí hay plumas, libretas, stickers y manualidades por mayoreo, con el precio y desde cuántas piezas. Armas tu lista en la página y la mandas por WhatsApp, sin hacer cuenta.' },
    { id: 'regalos', to: { es: 'Tiendas de regalos', en: 'Gift shops', zh: '礼品店' }, path: '/mayoreo/c/regalos',
        text: 'Hola, vi que vendes regalos. Aquí hay bolsas, cajas y moños por mayoreo, y en la misma página peluches y llaveros. Cada uno dice precio y mínimo, y se pide por WhatsApp.' },
    { id: 'belleza', to: { es: 'Estéticas y uñas', en: 'Beauty and nail salons', zh: '美容美甲店' }, path: '/mayoreo/c/belleza',
        text: 'Hola, ¿dónde surtes lo de tu estética? Aquí hay brochas, uñas, pinzas y espejos por mayoreo, con precio y mínimo en cada cosa. Te confirman existencia y envío por WhatsApp antes de que pagues.' },
    { id: 'fiestas', to: { es: 'Dulcerías y fiestas', en: 'Sweet and party shops', zh: '糖果和派对店' }, path: '/mayoreo/c/fiesta',
        text: 'Hola, te paso esta página por si te sirve para la tienda: globos, velas, platos y adornos de fiesta por mayoreo. Dice el precio y desde cuántas piezas, y mandan a todo México.' },
    { id: 'juguetes', to: { es: 'Jugueterías', en: 'Toy shops', zh: '玩具店' }, path: '/mayoreo/c/juguetes',
        text: 'Hola, vi que vendes juguetes. Aquí hay peluches, carritos y antiestrés por mayoreo, con fotos y precio. Eliges, armas tu lista y la mandas por WhatsApp.' },
    { id: 'celulares', to: { es: 'Locales de celulares', en: 'Phone shops', zh: '手机店' }, path: '/mayoreo/c/electronica',
        text: 'Hola, para tu local: cables, cargadores, audífonos y soportes por mayoreo. Cada uno dice precio y desde cuántas piezas. Te confirman existencia y envío por WhatsApp antes de que pagues.' },
    { id: 'mascotas', to: { es: 'Veterinarias y mascotas', en: 'Vets and pet shops', zh: '宠物店' }, path: '/mayoreo/c/mascotas',
        text: 'Hola, vi que tienes cosas para mascotas. Aquí hay correas, platos y juguetes por mayoreo, con precio y mínimo en cada uno. Armas tu lista y la mandas por WhatsApp, sin hacer cuenta.' },
    { id: 'puesto', to: { es: 'Puestos y tianguis', en: 'Market stalls', zh: '摆摊的人' }, path: '/mayoreo', page: '/mayoreo/t/para-vender-en-10-pesos',
        text: 'Hola, ¿dónde surtes lo de tu puesto? Aquí hay cosas para vender barato, con foto, precio y desde cuántas piezas. Mandan a todo México y se pide por WhatsApp.' },
];

/** `live`: the addresses of the written pages that can be read now. */
export const messagePath = (m: PartnerMessage, live: readonly string[]): string => (m.page && live.includes(m.page) ? m.page : m.path);
