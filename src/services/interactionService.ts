import { readCollection, writeCollection, type FakeRecord } from './fakeApi';

export interface FavoriteRecord extends FakeRecord {
    id: string;
    userId: string;
    productId: string;
    product: any;
}

export interface ReviewRecord extends FakeRecord {
    id: string;
    bikeId: string;
    userId?: string;
    userName: string;
    avatar?: string;
    rating: number;
    comment: string;
    date: string;
}

export interface ContactRecord extends FakeRecord {
    id: string;
    fullName: string;
    email: string;
    phone: string;
    subject: string;
    message: string;
    userId?: string;
    createdAt: string;
}

const FAKE_DELAY = 100;
const delay = (ms = FAKE_DELAY) => new Promise((resolve) => setTimeout(resolve, ms));

export async function getFavoritesByUser(userId: string): Promise<any[]> {
    await delay();
    if (!userId) return [];
    const favorites = readCollection<FavoriteRecord>('favorites');
    return favorites
        .filter((item) => String(item.userId) === String(userId))
        .map((item) => item.product);
}

export async function saveFavoritesForUser(userId: string, products: any[]): Promise<void> {
    await delay();
    if (!userId) return;
    const favorites = readCollection<FavoriteRecord>('favorites');
    const others = favorites.filter((item) => String(item.userId) !== String(userId));
    const userRecords: FavoriteRecord[] = products.map((product) => ({
        id: `${userId}-${product.id}`,
        userId: String(userId),
        productId: String(product.id),
        product,
    }));
    writeCollection('favorites', [...others, ...userRecords]);
}

const DEFAULT_REVIEWS: ReviewRecord[] = [
    {
        id: 'rev-1',
        bikeId: 'ALL',
        userName: 'Minh Tuấn',
        rating: 5,
        comment: 'Xe chạy rất đầm, chuyển số mượt mà, đóng gói giao hàng cẩn thận.',
        date: '10/11/2026',
    },
    {
        id: 'rev-2',
        bikeId: 'ALL',
        userName: 'Hoàng Nam',
        rating: 5,
        comment: 'Khung nhôm nhẹ, nước sơn đẹp đúng như mô tả.',
        date: '05/11/2026',
    },
];

export async function getReviewsByBikeId(bikeId: string | number): Promise<ReviewRecord[]> {
    await delay();
    const stored = readCollection<ReviewRecord>('reviews');
    const bikeReviews = stored.filter((rev) => String(rev.bikeId) === String(bikeId));
    return [...bikeReviews, ...DEFAULT_REVIEWS];
}

export async function addBikeReview(params: {
    bikeId: string | number;
    user: { id?: string; name?: string; fullName?: string; username?: string; email?: string; avatar?: string };
    rating: number;
    comment: string;
}): Promise<ReviewRecord> {
    await delay();
    const { bikeId, user, rating, comment } = params;
    const newReview: ReviewRecord = {
        id: `rev-${Date.now()}`,
        bikeId: String(bikeId),
        userId: user?.id ? String(user.id) : undefined,
        userName: user?.name || user?.fullName || user?.username || user?.email || 'Khách hàng',
        avatar: user?.avatar,
        rating: Number(rating) || 5,
        comment: comment.trim(),
        date: new Date().toLocaleDateString('vi-VN'),
    };

    const stored = readCollection<ReviewRecord>('reviews');
    writeCollection('reviews', [newReview, ...stored]);
    return newReview;
}

export async function submitContactMessage(payload: {
    fullName: string;
    email: string;
    phone: string;
    subject?: string;
    message: string;
    userId?: string;
}): Promise<ContactRecord> {
    await delay();
    const contacts = readCollection<ContactRecord>('contacts');
    const newRecord: ContactRecord = {
        id: `contact-${Date.now()}`,
        fullName: payload.fullName.trim(),
        email: payload.email.trim(),
        phone: payload.phone.trim(),
        subject: payload.subject?.trim() || 'Khác',
        message: payload.message.trim(),
        userId: payload.userId ? String(payload.userId) : undefined,
        createdAt: new Date().toISOString(),
    };
    writeCollection('contacts', [newRecord, ...contacts]);
    return newRecord;
}