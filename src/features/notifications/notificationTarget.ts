import { noticePath } from '../../../api/_lib/domain/noticePath';
import type { AppNotification } from './useNotifications';

/** Where tapping a notice leads. */
export const notificationTarget = (n: AppNotification): string =>
    noticePath({ type: n.notification_type, data: n.data, orderId: n.related_order_id, conversationId: n.related_conversation_id, productId: n.related_product_id, about: n.body });
