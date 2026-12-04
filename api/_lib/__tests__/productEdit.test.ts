import { needsNewReview } from '../controllers/productController';
import { UpdateOwnProductSchema } from '../schemas/products';

describe('seller listing edits', () => {
    const current = { title: 'Bici', description: 'Rodada 29', images: ['a.jpg'], category: 'sports', price: 3000 };

    it('price and delivery changes keep the listing live', () => {
        expect(needsNewReview(current, { price: 2500 })).toBe(false);
        expect(needsNewReview(current, { delivery_type: 'meetup' })).toBe(false);
        expect(needsNewReview(current, { title: 'Bici' })).toBe(false);
    });

    it('text, photo or category changes go back to review', () => {
        expect(needsNewReview(current, { title: 'Bici Trek' })).toBe(true);
        expect(needsNewReview(current, { images: ['a.jpg', 'b.jpg'] })).toBe(true);
        expect(needsNewReview(current, { category: 'electronics' })).toBe(true);
    });

    it('rejects empty or out-of-range edits', () => {
        expect(UpdateOwnProductSchema.safeParse({}).success).toBe(false);
        expect(UpdateOwnProductSchema.safeParse({ price: -1 }).success).toBe(false);
        expect(UpdateOwnProductSchema.safeParse({ images: [] }).success).toBe(false);
        expect(UpdateOwnProductSchema.safeParse({ price: '1200' }).success).toBe(true);
    });
});
