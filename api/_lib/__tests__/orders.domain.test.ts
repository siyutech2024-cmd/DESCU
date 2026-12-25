import { computeOrderAmounts, confirmBlockReason, isOrderType, isPaymentMethod, isPaymentSettled, toCents } from '../domain/orders';

describe('order amounts', () => {
    it('adds shipping and a 5% platform fee for online orders', () => {
        expect(computeOrderAmounts(1000, 'shipping', 'online')).toEqual({
            productAmount: 1000, shippingFee: 50, platformFee: 50, totalAmount: 1100,
            sellerFee: 55, sellerPayout: 995,
        });
    });
    it('charges no platform fee for cash meetups', () => {
        expect(computeOrderAmounts(199.99, 'meetup', 'cash')).toEqual({
            productAmount: 199.99, shippingFee: 0, platformFee: 0, totalAmount: 199.99,
            sellerFee: 0, sellerPayout: 199.99,
        });
    });
    it('rounds to cents without floating point drift', () => {
        const a = computeOrderAmounts(10.1, 'meetup', 'online');
        expect(a.platformFee).toBe(0.51);
        expect(a.totalAmount).toBe(10.61);
        expect(toCents(a.totalAmount)).toBe(1061);
    });
    it('validates enums', () => {
        expect(isOrderType('meetup')).toBe(true);
        expect(isOrderType('pickup')).toBe(false);
        expect(isPaymentMethod('online')).toBe(true);
        expect(isPaymentMethod('crypto')).toBe(false);
    });
});

describe('confirmBlockReason', () => {
    it('blocks unpaid online orders', () => {
        expect(confirmBlockReason({ status: 'pending_payment', payment_method: 'online' })).toMatch(/cannot be confirmed/);
        expect(confirmBlockReason({ status: 'paid', payment_method: 'online', payment_captured: false })).toMatch(/Payment has not been received/);
    });
    it('allows captured online orders and cash orders', () => {
        expect(confirmBlockReason({ status: 'paid', payment_method: 'online', payment_captured: true })).toBeNull();
        expect(confirmBlockReason({ status: 'escrow_held', payment_method: 'online', escrow_status: 'held' })).toBeNull();
        expect(confirmBlockReason({ status: 'paid', payment_method: 'cash' })).toBeNull();
    });
    it('blocks completed, cancelled and disputed orders', () => {
        expect(confirmBlockReason({ status: 'completed', payment_method: 'cash' })).toBe('Order already completed');
        expect(confirmBlockReason({ status: 'cancelled', payment_method: 'cash' })).toMatch(/cancelled/);
        expect(confirmBlockReason({ status: 'disputed', payment_method: 'cash' })).toMatch(/disputed/);
    });
    it('isPaymentSettled treats cash as settled', () => {
        expect(isPaymentSettled({ status: 'paid', payment_method: 'cash' })).toBe(true);
        expect(isPaymentSettled({ status: 'paid', payment_method: 'online' })).toBe(false);
    });
});

describe('computeReleaseAmounts', () => {
    const { computeReleaseAmounts } = require('../domain/orders');

    it('uses the stored platform fee when present', () => {
        expect(computeReleaseAmounts({ total_amount: 1050, platform_fee: 50 }))
            .toEqual({ totalCents: 105000, platformFeeCents: 5000, sellerFeeCents: 0, transferCents: 100000 });
    });
    it('falls back to the standard commission for legacy rows without a fee', () => {
        expect(computeReleaseAmounts({ total_amount: 200, platform_fee: null }))
            .toEqual({ totalCents: 20000, platformFeeCents: 1000, sellerFeeCents: 0, transferCents: 19000 });
        expect(computeReleaseAmounts({ amount: '200' }).transferCents).toBe(19000);
    });
    it('never pays out the full total for an online order', () => {
        const r = computeReleaseAmounts({ total_amount: 99.99, platform_fee: 0 });
        expect(r.transferCents).toBeLessThan(r.totalCents);
    });
});

describe('seller fee', () => {
    const { computeReleaseAmounts, computeSellerFee, SELLER_FEE_RATE, SELLER_FEE_FIXED_MXN, PLATFORM_FEE_RATE, ONLINE_MIN_TOTAL_MXN } = require('../domain/orders');
    const pricing = require('../../../src/lib/pricing');

    it('is 5% of the item price plus MX$5, on online orders only', () => {
        expect(computeSellerFee(1000, 'online')).toBe(55);
        expect(computeSellerFee(199.99, 'online')).toBe(15);
        expect(computeSellerFee(1000, 'cash')).toBe(0);
    });
    it('is not charged on the shipping fee', () => {
        const a = computeOrderAmounts(1000, 'shipping', 'online');
        expect(a.sellerFee).toBe(computeOrderAmounts(1000, 'meetup', 'online').sellerFee);
        expect(a.sellerPayout).toBe(1000 + 50 - 55);
    });
    it('never exceeds the item price', () => {
        const a = computeOrderAmounts(3, 'meetup', 'online');
        expect(a.sellerFee).toBe(3);
        expect(a.sellerPayout).toBe(0);
    });
    it('is deducted from the payout using the amount stored on the order', () => {
        const a = computeOrderAmounts(1000, 'shipping', 'online');
        const r = computeReleaseAmounts({ total_amount: a.totalAmount, platform_fee: a.platformFee, seller_fee: a.sellerFee });
        expect(r).toEqual({ totalCents: 110000, platformFeeCents: 5000, sellerFeeCents: 5500, transferCents: 99500 });
        expect(r.transferCents).toBe(toCents(a.sellerPayout));
    });
    it('leaves orders created before the fee untouched', () => {
        for (const seller_fee of [null, undefined, 0, '']) {
            expect(computeReleaseAmounts({ total_amount: 1050, platform_fee: 50, seller_fee }).transferCents).toBe(100000);
        }
    });
    it('never produces a negative transfer', () => {
        expect(computeReleaseAmounts({ total_amount: 10, platform_fee: 1, seller_fee: 50 }).transferCents).toBe(0);
    });
    it('matches the preview shown in the app', () => {
        expect(pricing.SELLER_FEE_RATE).toBe(SELLER_FEE_RATE);
        expect(pricing.SELLER_FEE_FIXED_MXN).toBe(SELLER_FEE_FIXED_MXN);
        expect(pricing.PLATFORM_FEE_RATE).toBe(PLATFORM_FEE_RATE);
        expect(pricing.ONLINE_MIN_TOTAL_MXN).toBe(ONLINE_MIN_TOTAL_MXN);
        for (const parcel of ['s', 'm', 'l', null]) {
            const { shippingFee, platformFee, totalAmount } = computeOrderAmounts(450, 'shipping', 'online', parcel);
            expect(pricing.previewOrderAmounts(450, 'shipping', 'online', parcel)).toEqual({ shippingFee, platformFee, total: totalAmount });
        }
        for (const price of [3, 19.9, 100, 199.99, 1000, 25999]) {
            const a = computeOrderAmounts(price, 'meetup', 'online');
            expect(pricing.previewSellerPayout(price)).toEqual({ sellerFee: a.sellerFee, payout: a.sellerPayout });
            expect(pricing.sellerNetOfOrder({ product_amount: a.productAmount, shipping_fee: a.shippingFee, seller_fee: a.sellerFee }).net).toBe(a.sellerPayout);
        }
        expect(pricing.sellerNetOfOrder({ product_amount: 1000, shipping_fee: 50, seller_fee: null })).toEqual({ sellerFee: 0, net: 1050 });
    });
});
