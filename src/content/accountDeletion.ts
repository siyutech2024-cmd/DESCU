import type { Language } from '@/types';

export interface DeletionText {
    title: string;
    heading: string;
    steps: string;
    deletedTitle: string;
    deleted: string[];
    keptTitle: string;
    kept: string[];
    /** For somebody who cannot sign in any more. "[words](/page)" is a link. */
    locked: string;
}

/** What /eliminar-cuenta promises. api/_lib/services/accountDeletionService.ts does it. The build also writes this text into the page itself (scripts/readablePages.ts). */
export const ACCOUNT_DELETION: Record<Language, DeletionText> = {
    es: {
        title: 'Eliminar mi cuenta',
        heading: 'Quiero eliminar mi cuenta de DESCU.',
        steps: 'Entra con esa cuenta, toca “Eliminar mi cuenta” y confirma. Se elimina en ese momento.',
        deletedTitle: 'Se elimina para siempre',
        deleted: [
            'Tu nombre, tu foto y tu correo',
            'Tus anuncios y sus fotos',
            'Tus direcciones y datos bancarios',
            'Tus favoritos, búsquedas guardadas y avisos',
            'Las fotos de tu identificación',
        ],
        keptTitle: 'Se conserva',
        kept: [
            'El registro de tus compras y ventas, con la dirección de entrega, el tiempo que piden las leyes fiscales (cinco años en México). También sirve para resolver reclamos.',
            'Los mensajes que ya enviaste, en el chat de la otra persona. Ahí apareces como “Cuenta eliminada”.',
        ],
        locked: '¿Ya no puedes entrar? Escríbenos desde el correo de tu cuenta y la eliminamos nosotros. La dirección está al final del [aviso de privacidad](/privacy-policy).',
    },
    en: {
        title: 'Delete my account',
        heading: 'I want to delete my DESCU account.',
        steps: 'Sign in with that account, tap “Delete my account” and confirm. It is deleted right then.',
        deletedTitle: 'Deleted for good',
        deleted: [
            'Your name, photo and email',
            'Your listings and their photos',
            'Your addresses and bank details',
            'Your favorites, saved searches and notifications',
            'The photos of your ID',
        ],
        keptTitle: 'Kept',
        kept: [
            'The record of your purchases and sales, with the delivery address, for as long as tax law requires (five years in Mexico). It also settles claims.',
            'The messages you already sent, in the other person’s chat. There you appear as “Cuenta eliminada” (deleted account).',
        ],
        locked: 'Can’t sign in any more? Write to us from the email of your account and we delete it. The address is at the end of the [privacy policy](/privacy-policy).',
    },
    zh: {
        title: '注销账号',
        heading: '我想注销 DESCU 账号。',
        steps: '登录要注销的账号，点"注销账号"并确认，立即生效。',
        deletedTitle: '会永久删除',
        deleted: [
            '名字、头像和邮箱',
            '你发布的商品和照片',
            '收货地址和银行资料',
            '收藏、保存的搜索和通知',
            '实名认证的证件照片',
        ],
        keptTitle: '会保留',
        kept: [
            '买卖订单的记录和收货地址，按税法要求的期限保留（墨西哥为五年），出现纠纷时也用得上。',
            '已经发出的消息留在对方的聊天里，你的名字会显示为"Cuenta eliminada"（账号已注销）。',
        ],
        locked: '登录不了？请用账号的邮箱写信给我们，我们来注销。邮箱地址在[隐私政策的最后](/privacy-policy)。',
    },
};
