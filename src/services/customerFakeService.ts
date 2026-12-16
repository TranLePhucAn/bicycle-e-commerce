import { getOrderStatus, type OrderRecord } from './checkoutService';
import { readCollection, writeCollection, type FakeRecord } from './fakeApi';

export interface ProductReview extends FakeRecord {
    id: string;
    userId: string;
    orderId: string;
    productId: string;
    rating: number;
    comment: string;
    createdAt: string;
}

export interface ReturnRequest extends FakeRecord {
    id: string;
    userId: string;
    orderId: string;
    productIds: string[];
    productNames: string[];
    reason: string;
    details: string;
    status: 'Chờ xử lý';
    createdAt: string;
}

export interface CustomerNotification extends FakeRecord {
    id: string;
    userId: string;
    orderId?: string;
    title: string;
    message: string;
    type: 'order' | 'review' | 'return';
    read: boolean;
    createdAt: string;
}

export const REVIEWS_STORAGE_KEY = 'bike_fake_reviews';
export const RETURNS_STORAGE_KEY = 'bike_fake_returnRequests';
export const NOTIFICATIONS_STORAGE_KEY = 'bike_fake_notifications';

const legacyKeys = {
    reviews: 'bike_reviews',
    returnRequests: 'bike_return_requests',
    notifications: 'bike_notifications',
};

function readArray<T extends FakeRecord>(collection: 'reviews' | 'returnRequests' | 'notifications'): T[] {
    const records = readCollection<T>(collection);
    if (records.length > 0) return records;

    const legacyKey = legacyKeys[collection];
    const raw = localStorage.getItem(legacyKey);
    if (!raw) return records;
    try {
        const legacyRecords = JSON.parse(raw);
        if (!Array.isArray(legacyRecords)) return records;
        writeCollection(collection, legacyRecords);
        localStorage.removeItem(legacyKey);
        return legacyRecords as T[];
    } catch {
        return records;
    }
}

function writeArray<T extends FakeRecord>(collection: 'reviews' | 'returnRequests' | 'notifications', value: T[]): void {
    writeCollection(collection, value);
}

function matchesBaseProductId(reviewProductId: string, productId: string): boolean {
    return reviewProductId === productId || reviewProductId.startsWith(`${productId}-`);
}

export function canReviewProduct(orderId: string, productId: string, userId: string): boolean {
    const order = readCollection<OrderRecord & FakeRecord>('orders').find((saved) => saved.id === orderId);
    return Boolean(order
        && order.userId === userId
        && getOrderStatus(order) === 'Giao hàng thành công'
        && order.items.some((item) => (item.originalBikeId || item.id) === productId || item.id === productId));
}

export function getProductReview(orderId: string, productId: string, userId: string, variantId?: string): ProductReview | null {
    return readArray<ProductReview>('reviews').find((review) =>
        review.orderId === orderId
        && review.userId === userId
        && (matchesBaseProductId(review.productId, productId) || (variantId ? review.productId === variantId : false))
    ) ?? null;
}

export function getProductReviews(productId: string): ProductReview[] {
    return readArray<ProductReview>('reviews')
        .filter((review) => matchesBaseProductId(review.productId, productId))
        .sort((first, second) => Date.parse(second.createdAt) - Date.parse(first.createdAt));
}

export function getProductReviewsWithAuthors(productId: string): Array<ProductReview & { userName: string }> {
    const users = readCollection<{ id: string; name?: string }>('users');
    const nameById = new Map(users.map((u) => [u.id, u.name || 'Khách hàng']));
    return getProductReviews(productId).map((review) => ({
        ...review,
        userName: nameById.get(review.userId) || 'Khách hàng',
    }));
}

export function getUserReviewEligibility(
    productId: string,
    userId: string,
): { eligibleOrderId: string | null; hasPurchased: boolean; hasReviewedAllDeliveredOrders: boolean } {
    const deliveredOrders = readCollection<OrderRecord & FakeRecord>('orders')
        .filter((order) =>
            order.userId === userId
            && getOrderStatus(order) === 'Giao hàng thành công'
            && order.items.some((item) => (item.originalBikeId || item.id) === productId)
        )
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    const eligible = deliveredOrders.find((order) => !getProductReview(order.id, productId, userId));
    return {
        eligibleOrderId: eligible?.id ?? null,
        hasPurchased: deliveredOrders.length > 0,
        hasReviewedAllDeliveredOrders: deliveredOrders.length > 0 && !eligible,
    };
}

export function getProductRating(productId: string): { average: number; count: number } {
    const reviews = getProductReviews(productId);
    const total = reviews.reduce((sum, review) => sum + review.rating, 0);
    return { average: reviews.length ? total / reviews.length : 0, count: reviews.length };
}

export function saveProductReview({
    orderId,
    productId,
    userId,
    rating,
    comment,
}: {
    orderId: string;
    productId: string;
    userId: string;
    rating: number;
    comment: string;
}): ProductReview {
    if (!canReviewProduct(orderId, productId, userId)) {
        throw new Error('Chỉ khách đã mua sản phẩm trong đơn đã giao mới được đánh giá.');
    }
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new Error('Vui lòng chọn số sao từ 1 đến 5.');
    const trimmedComment = comment.trim();
    if (!trimmedComment) throw new Error('Vui lòng nhập nội dung đánh giá.');

    const reviews = readArray<ProductReview>('reviews');
    if (reviews.some((review) => review.orderId === orderId && review.userId === userId && matchesBaseProductId(review.productId, productId))) {
        throw new Error('Bạn đã đánh giá sản phẩm này trong đơn hàng.');
    }
    const review: ProductReview = {
        id: `RV-${crypto.randomUUID()}`,
        userId,
        orderId,
        productId,
        rating,
        comment: trimmedComment,
        createdAt: new Date().toISOString(),
    };
    writeArray('reviews', [...reviews, review]);
    addNotification(userId, 'Đánh giá đã được lưu', `Cảm ơn bạn đã đánh giá sản phẩm trong đơn ${orderId}.`, 'review', orderId);
    return review;
}

export function getReturnRequest(orderId: string, userId: string): ReturnRequest | null {
    return readArray<ReturnRequest>('returnRequests').find((request) => request.orderId === orderId && request.userId === userId) ?? null;
}

export function createReturnRequest({
    orderId,
    userId,
    productIds,
    productNames,
    reason,
    details,
}: {
    orderId: string;
    userId: string;
    productIds: string[];
    productNames: string[];
    reason: string;
    details: string;
}): ReturnRequest {
    if (productIds.length === 0) throw new Error('Vui lòng chọn ít nhất một sản phẩm cần đổi trả.');
    if (!reason.trim()) throw new Error('Vui lòng chọn lý do đổi trả.');
    if (getReturnRequest(orderId, userId)) throw new Error('Đơn hàng này đã có yêu cầu đổi trả.');

    const request: ReturnRequest = {
        id: `DT-${crypto.randomUUID()}`,
        userId,
        orderId,
        productIds,
        productNames,
        reason: reason.trim(),
        details: details.trim(),
        status: 'Chờ xử lý',
        createdAt: new Date().toISOString(),
    };
    writeArray('returnRequests', [...readArray<ReturnRequest>('returnRequests'), request]);
    addNotification(userId, 'Đã gửi yêu cầu đổi trả', `Đơn ${orderId}: ${productNames.join(', ')} đang chờ xử lý đổi trả.`, 'return', orderId);
    return request;
}

export function getNotifications(userId: string): CustomerNotification[] {
    return readArray<CustomerNotification>('notifications')
        .filter((notification) => notification.userId === userId)
        .sort((first, second) => Date.parse(second.createdAt) - Date.parse(first.createdAt));
}

export function addNotification(
    userId: string,
    title: string,
    message: string,
    type: CustomerNotification['type'] = 'order',
    orderId?: string,
): CustomerNotification {
    const notification: CustomerNotification = {
        id: `TB-${crypto.randomUUID()}`,
        userId,
        orderId,
        title,
        message,
        type,
        read: false,
        createdAt: new Date().toISOString(),
    };
    writeArray('notifications', [notification, ...readArray<CustomerNotification>('notifications')]);
    window.dispatchEvent(new CustomEvent('bike-notifications-changed', { detail: { userId } }));
    return notification;
}

export function markNotificationsRead(userId: string): void {
    writeArray('notifications', readArray<CustomerNotification>('notifications').map((notification) =>
        notification.userId === userId ? { ...notification, read: true } : notification
    ));
    window.dispatchEvent(new CustomEvent('bike-notifications-changed', { detail: { userId } }));
}
