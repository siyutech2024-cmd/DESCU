/**
 * Order domain rules shared by routes, controllers and tests.
 * Keep money/state decisions here so every endpoint agrees.
 * The status graph itself lives in ./orderStatus.ts.
 */
import { IN_FLIGHT_STATUSES } from './orderStatus.js';
import { shippingFeeFor } from './shippingPrices.js';
export * from './orderStatus.js';

export const ORDER_TYPES = ['meetup', 'shipping'] as const;
export const PAYMENT_METHODS = ['online', 'cash'] as const;
export type OrderType = typeof ORDER_TYPES[number];
export type PaymentMethod = typeof PAYMENT_METHODS[number];

/** Platform commission on online payments (buyer pays it on top of the price). */
export const PLATFORM_FEE_RATE = 0.05;
/** Less than this cannot be charged to a card (Stripe's smallest amount in pesos): then it is cash in person. */
export const ONLINE_MIN_TOTAL_MXN = 10;
/**
 * Seller-side service fee on orders paid online: a share of the item price plus a fixed
 * amount per order, deducted from the seller's payout. Cash sales in person carry no fee.
 * Stored on each order at creation (`orders.seller_fee`), so changing these numbers never
 * changes what an existing order pays out.
 */
export const SELLER_FEE_RATE = 0.05;
export const SELLER_FEE_FIXED_MXN = 5;

export interface ViewableOrder { buyer_id: string; seller_id: string; status: string; shipping_address?: unknown }
/** What `userId` may see of an order: the seller gets the buyer's address only while there is a paid parcel to send. */
export const orderFor = <T extends ViewableOrder>(order: T, userId: string): T =>
    order.seller_id === userId && order.shipping_address && ['pending_payment', 'cancelled', 'refunded'].includes(order.status)
        ? { ...order, shipping_address: null }
        : order;

/** Statuses from which a buyer/seller "confirm" is meaningful (= goods/money in flight). */
export const CONFIRMABLE_STATUSES = IN_FLIGHT_STATUSES;

export interface OrderLike {
    status: string;
    payment_method?: string | null;
    payment_captured?: boolean | null;
    escrow_status?: string | null;
}

/** Currencies the platform can charge online (Stripe MX, pesos). Elsewhere deals are cash at a meetup. */
export const ONLINE_PAYMENT_CURRENCIES = ['MXN'] as const;

/** A listing's currency, normalised; legacy rows without one are pesos. */
export const listingCurrency = (currency: unknown): string => String(currency || 'MXN').trim().toUpperCase() || 'MXN';

/**
 * Why this listing cannot be paid online (null = it can). A listing priced in dollars or yuan
 * must never be charged the same number in pesos: online payment and shipping exist for MXN only.
 */
export const onlinePaymentBlockReason = (currency: unknown): string | null =>
    (ONLINE_PAYMENT_CURRENCIES as readonly string[]).includes(listingCurrency(currency))
        ? null
        : 'Online payment is not available for this listing; arrange a meetup and pay in cash';

export const isOrderType = (v: unknown): v is OrderType => ORDER_TYPES.includes(v as OrderType);
export const isPaymentMethod = (v: unknown): v is PaymentMethod => PAYMENT_METHODS.includes(v as PaymentMethod);

/** Money has actually been collected for this order (cash is settled in person). */
export const isPaymentSettled = (order: OrderLike): boolean => {
    if (order.payment_method === 'cash') return true;
    return order.payment_captured === true || order.escrow_status === 'held' || order.escrow_status === 'released';
};

/** Whether a confirm action is allowed right now; returns a reason when it is not. */
export const confirmBlockReason = (order: OrderLike): string | null => {
    if (order.status === 'completed') return 'Order already completed';
    if (!(CONFIRMABLE_STATUSES as readonly string[]).includes(order.status)) {
        return `Order cannot be confirmed in status "${order.status}"`;
    }
    if (!isPaymentSettled(order)) return 'Payment has not been received for this order';
    return null;
};

export interface OrderAmounts {
    productAmount: number;
    shippingFee: number;
    /** Paid by the buyer on top of the price. */
    platformFee: number;
    /** What the buyer is charged. */
    totalAmount: number;
    /** Deducted from the seller's payout (online orders only). */
    sellerFee: number;
    /** What the seller receives: price + shipping − seller fee. */
    sellerPayout: number;
}

/** Seller fee for an order of this item price; never more than the item price itself. */
export const computeSellerFee = (productAmount: number, paymentMethod: PaymentMethod): number =>
    paymentMethod === 'online'
        ? Math.min(round2(productAmount), round2(productAmount * SELLER_FEE_RATE + SELLER_FEE_FIXED_MXN))
        : 0;

/** Amounts in major units (MXN) as stored on the order row. `parcel`: the size the seller gave (domain/shippingPrices.ts). */
export const computeOrderAmounts = (price: number, orderType: OrderType, paymentMethod: PaymentMethod, parcel?: unknown): OrderAmounts => {
    const productAmount = round2(price);
    const shippingFee = orderType === 'shipping' ? shippingFeeFor(parcel) : 0;
    const platformFee = paymentMethod === 'online' ? round2(productAmount * PLATFORM_FEE_RATE) : 0;
    const sellerFee = computeSellerFee(productAmount, paymentMethod);
    return {
        productAmount, shippingFee, platformFee,
        totalAmount: round2(productAmount + shippingFee + platformFee),
        sellerFee,
        sellerPayout: round2(productAmount + shippingFee - sellerFee),
    };
};

export interface ReleaseAmounts {
    totalCents: number;
    /** Buyer-side fee kept by the platform. */
    platformFeeCents: number;
    /** Seller-side fee kept by the platform (0 on orders created before it existed). */
    sellerFeeCents: number;
    transferCents: number;
}

/**
 * What the seller receives when escrow is released, in cents.
 * Legacy rows may lack `platform_fee` (or use `amount` instead of `total_amount`);
 * then the standard commission is applied so an admin release and a buyer confirm
 * always pay out the same number. `seller_fee` is only ever what was stored on the order:
 * orders created before the seller fee existed have none and pay out exactly as before.
 */
export const computeReleaseAmounts = (order: {
    total_amount?: number | string | null;
    amount?: number | string | null;
    platform_fee?: number | string | null;
    seller_fee?: number | string | null;
}): ReleaseAmounts => {
    const total = Number(order.total_amount ?? order.amount ?? 0);
    const totalCents = toCents(Number.isFinite(total) ? total : 0);
    const storedFee = order.platform_fee === null || order.platform_fee === undefined ? NaN : Number(order.platform_fee);
    const platformFeeCents = Number.isFinite(storedFee) && storedFee > 0
        ? toCents(storedFee)
        : Math.round(totalCents * PLATFORM_FEE_RATE);
    const storedSellerFee = order.seller_fee === null || order.seller_fee === undefined ? NaN : Number(order.seller_fee);
    const sellerFeeCents = Number.isFinite(storedSellerFee) && storedSellerFee > 0 ? toCents(storedSellerFee) : 0;
    return { totalCents, platformFeeCents, sellerFeeCents, transferCents: Math.max(0, totalCents - platformFeeCents - sellerFeeCents) };
};

export const toCents = (amount: number): number => Math.round(amount * 100);
const round2 = (n: number) => Math.round(n * 100) / 100;
