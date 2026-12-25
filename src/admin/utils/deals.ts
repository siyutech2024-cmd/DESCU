/** Names for everything an order can be, for whoever works in the back office. */
interface Deal { status: string; payment_method?: string | null; order_type?: string | null }

const COLOR: Record<string, string> = {
    pending_payment: 'bg-yellow-50 text-yellow-800', paid: 'bg-blue-50 text-blue-800', escrow_held: 'bg-blue-50 text-blue-800', meetup_arranged: 'bg-blue-50 text-blue-800',
    shipped: 'bg-indigo-50 text-indigo-800', delivered: 'bg-indigo-50 text-indigo-800', completed: 'bg-green-50 text-green-800', completed_pending_payout: 'bg-orange-50 text-orange-800',
    disputed: 'bg-red-50 text-red-800', refunded: 'bg-gray-100 text-gray-700', cancelled: 'bg-gray-100 text-gray-600',
};
export const orderState = ({ status, payment_method, order_type }: Deal): { name: string; color: string } => {
    const meet = order_type === 'meetup', cash = payment_method === 'cash';
    const names: Record<string, string> = {
        pending_payment: '待付款', paid: cash ? '现金，待见面' : meet ? '已付款，待见面' : '已付款，待发货', escrow_held: meet ? '担保中，待见面' : '担保中，待发货',
        meetup_arranged: cash ? '已约见面，现金' : '已约见面，已付款', shipped: '已发货', delivered: '已送达', completed: '已完成', completed_pending_payout: '待人工打款',
        disputed: '纠纷中', refunded: cash ? '已关闭' : '已退款', cancelled: '已取消',
    };
    return { name: names[status] ?? status, color: COLOR[status] ?? 'bg-gray-100 text-gray-700' };
};
/** For the filter: every state an order can be in, in the order in which they follow. */
export const ORDER_FILTER: [string, string][] = [
    ['pending_payment', '待付款'], ['paid', '已付款或现金单'], ['escrow_held', '担保中'], ['meetup_arranged', '已约见面'], ['shipped', '已发货'], ['delivered', '已送达'],
    ['completed_pending_payout', '待人工打款'], ['completed', '已完成'], ['disputed', '纠纷中'], ['refunded', '已退款'], ['cancelled', '已取消'],
];

/** Why somebody asked for help, or why the system did. */
export const DISPUTE_REASON: Record<string, string> = {
    not_received: '没收到货', not_as_described: '和描述不符', damaged: '收到时已损坏', other: '其他', not_paid: '买家没付钱', no_show: '对方没来', wrong_claim: '对方说得不对',
    handed_over: '买家要取消，卖家说已经交货', no_confirmation: '约好的时间过了，没人确认',
};
/** Why an order was closed. */
export const CLOSE_REASON: Record<string, string> = {
    buyer: '买家取消', seller: '卖家取消', unpaid: '超时未付款', replaced: '买家换了付款方式', sold: '卖给了别人', no_meetup: '一直没见面', not_shipped: '卖家没按时寄出',
    cancel_unanswered: '卖家没回答取消申请', late: '付款时订单已关闭', admin: '平台裁决',
};
/** Why the money is not back yet; what Stripe says in its own words stays as it is. */
export const refundReason = (error: string): string | null => (error.includes('insufficient_funds') ? '收款账户余额不够，退款已经在排队，有新的付款到账就会自动退出去，也可以先给账户充值。一个半月还不够，这笔退款会失败。' : null);
/** The steps of an order, as they are kept in order_timeline. */
export const STEP: Record<string, string> = {
    created: '下单', payment_intent_created: '打开付款', payment_completed: '付款成功', escrow_payment_received: '付款成功', payment_failed: '付款失败', payment_amount_mismatch: '付款金额不对',
    pay_reminder: '提醒买家付款', ship_reminder: '提醒卖家寄出', auto_release_reminder: '提醒买家确认收货', meetup_check: '问双方有没有见面', arrange_reminder: '提醒约时间',
    shipped: '寄出', more_time: '买家说还没到，多等几天', meetup_arranged: '约好见面', buyer_confirmed: '买家确认', seller_confirmed: '卖家确认', order_confirmed: '交易完成',
    cancel_asked: '买家申请取消', cancelled: '取消', dispute_opened: '交给平台核实', dispute_refunded: '裁决：支持买家', dispute_released: '裁决：支持卖家',
    refunded: '退款', refund_sent: '退款已发出', refund_held: '退款排队，等余额', refund_failed: '退款没成功', late_payment_returned: '迟到的付款已退回',
    escrow_released: '货款给卖家', transfer_failed: '转账失败', finalize_failed: '收尾失败', manual_payout_completed: '已人工打款',
};
export const money = (n: number | null | undefined, currency?: string | null): string => new Intl.NumberFormat('es-MX', { style: 'currency', currency: currency || 'MXN' }).format(Number(n) || 0);
export const moment = (iso: string | null | undefined): string => (iso ? new Date(iso).toLocaleString(undefined, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
