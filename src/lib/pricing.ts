/**
 * Client-side mirror of the order pricing rules in api/_lib/domain/orders.ts.
 * Used only for previews shown before an order exists; the authoritative
 * amounts are always the ones returned by POST /api/orders/create.
 * A test (api/_lib/__tests__/orders.domain.test.ts) keeps the two in step.
 */
import { shippingFeeFor } from '../../api/_lib/domain/shippingPrices';

export const PLATFORM_FEE_RATE = 0.05;
/** Less than this cannot be charged to a card: then it is cash in person. */
export const ONLINE_MIN_TOTAL_MXN = 10;
/** Seller-side service fee on orders paid online: 5% of the price + MX$5 per order. */
export const SELLER_FEE_RATE = 0.05;
export const SELLER_FEE_FIXED_MXN = 5;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** `parcel`: the size the seller gave; the prices are the ones the server last said (features/orders/useShippingPrices). */
export const previewOrderAmounts = (price: number, orderType: 'meetup' | 'shipping', paymentMethod: 'online' | 'cash', parcel?: unknown) => {
    const shippingFee = orderType === 'shipping' ? shippingFeeFor(parcel) : 0;
    const platformFee = paymentMethod === 'online' ? round2(price * PLATFORM_FEE_RATE) : 0;
    return { shippingFee, platformFee, total: round2(price + shippingFee + platformFee) };
};

/** What a seller keeps from an item sold at `price` and paid online (cash sales keep it all). */
export const previewSellerPayout = (price: number) => {
    const amount = round2(Math.max(0, price));
    const sellerFee = Math.min(amount, round2(amount * SELLER_FEE_RATE + SELLER_FEE_FIXED_MXN));
    return { sellerFee, payout: round2(amount - sellerFee) };
};

/**
 * Net amount for the seller of an existing order, from what the order itself stores.
 * Orders created before the seller fee existed carry none, so they show the full amount.
 */
export const sellerNetOfOrder = (order: { product_amount?: number | null; shipping_fee?: number | null; seller_fee?: number | null }) => {
    const sellerFee = Number(order.seller_fee) > 0 ? Number(order.seller_fee) : 0;
    return { sellerFee, net: round2(Number(order.product_amount || 0) + Number(order.shipping_fee || 0) - sellerFee) };
};
