import {
    getCouponDiscount,
    getShippingFee,
    isCouponCodeValid,
    normalizeCouponCode,
} from './couponService';
import { createRecord, readCollection, writeCollection, type FakeRecord } from './fakeApi';
import { getCartItems, getCartOwnerId, replaceCartItems } from './cartFakeService';
import { readCurrentUser } from './authFakeService';
import { getProductsSnapshot, saveProductsSnapshot, type BikeProduct } from './productService';
import { syncServerStock } from './vnpayClient';
import type { DeliveryMethod, PaymentMethod } from './couponService';
export type { DeliveryMethod, PaymentMethod } from './couponService';

export interface CheckoutItem {
    id: string;
    originalBikeId?: string;
    name: string;
    price: number;
    quantity: number;
    image?: string;
    selectedSize?: string;
    selectedColor?: string;
}

export interface RecipientDetails {
    name: string;
    phone: string;
    email: string;
    address: string;
    note?: string;
}

export type OrderStatus =
    | 'Chờ xác nhận'
    | 'Đang chuẩn bị'
    | 'Đang vận chuyển'
    | 'Giao hàng thành công'
    | 'Đã hủy';

export interface OrderRecord extends FakeRecord {
    id: string;
    createdAt: string;
    userId: string | null;
    userEmail: string | null;
    recipient: RecipientDetails;
    items: CheckoutItem[];
    subtotal: number;
    discount: number;
    shipping: number;
    total: number;
    couponCode: string;
    deliveryMethod: DeliveryMethod;
    paymentMethod: PaymentMethod;
    status: OrderStatus;
    demoStatus?: OrderStatus;
    paymentStatus?: 'paid' | 'pending' | 'refunded';
    paymentTxnRef?: string;
}

export const ORDERS_STORAGE_KEY = 'bike_fake_orders';
export const STOCK_STORAGE_KEY = 'bike_fake_stock';
const LEGACY_ORDERS_KEY = 'my_orders';

function readOrders(): OrderRecord[] {
    const orders = readCollection<OrderRecord>('orders');
    if (orders.length > 0) return orders;
    const legacyRaw = localStorage.getItem(LEGACY_ORDERS_KEY);
    if (!legacyRaw) return orders;
    try {
        const legacyOrders = JSON.parse(legacyRaw);
        if (!Array.isArray(legacyOrders)) return orders;
        writeCollection('orders', legacyOrders);
        localStorage.removeItem(LEGACY_ORDERS_KEY);
        return legacyOrders as OrderRecord[];
    } catch {
        throw new Error('Dữ liệu lịch sử đơn hàng cũ không hợp lệ.');
    }
}

export function getOrderStatus(order: OrderRecord, now = Date.now()): OrderStatus {
    if (order.status === 'Đã hủy') return 'Đã hủy';
    if (order.demoStatus) return order.demoStatus;

    const createdAt = Date.parse(order.createdAt);
    if (!Number.isFinite(createdAt)) return 'Chờ xác nhận';

    const elapsed = Math.max(0, now - createdAt);
    if (elapsed >= 90 * 1000) return 'Giao hàng thành công';
    if (elapsed >= 60 * 1000) return 'Đang vận chuyển';
    if (elapsed >= 30 * 1000) return 'Đang chuẩn bị';
    return 'Chờ xác nhận';
}

export function getOrdersForUser(userId: string): OrderRecord[] {
    const orders = readOrders();
    if (!Array.isArray(orders)) {
        throw new Error(`Dữ liệu ${ORDERS_STORAGE_KEY} trong bộ nhớ trình duyệt không hợp lệ.`);
    }

    return orders.filter((order) => order.userId === userId).map((order) => ({ ...order, status: getOrderStatus(order) }));
}

export function syncOrderStatuses(userId: string): { orders: OrderRecord[]; changed: OrderRecord[] } {
    const orders = readOrders();
    const changed: OrderRecord[] = [];
    const updated = orders.map((order) => {
        if (order.userId !== userId) return order;
        const status = getOrderStatus(order);
        if (status === order.status) return order;
        const next = { ...order, status };
        changed.push(next);
        return next;
    });
    if (changed.length > 0) writeCollection('orders', updated);
    return { orders: updated.filter((order) => order.userId === userId), changed };
}

export function cancelOrder(orderId: string, userId: string): OrderRecord {
    const orders = readOrders();
    if (!Array.isArray(orders)) {
        throw new Error(`Dữ liệu ${ORDERS_STORAGE_KEY} trong bộ nhớ trình duyệt không hợp lệ.`);
    }

    const orderIndex = orders.findIndex((order) => order.id === orderId && order.userId === userId);
    if (orderIndex < 0) throw new Error('Không tìm thấy đơn hàng.');

    const order = orders[orderIndex];
    const status = getOrderStatus(order);
    if (status !== 'Chờ xác nhận') throw new Error('Chỉ có thể hủy đơn hàng đang chờ xác nhận.');

    const previousProducts = getProductsSnapshot();
    const products = previousProducts.map((product) => ({ ...product }));

    const quantities = new Map<string, number>();
    for (const item of order.items) {
        if (!Number.isSafeInteger(item.quantity) || item.quantity < 1) {
            throw new Error(`Số lượng sản phẩm "${item.name}" trong đơn hàng không hợp lệ.`);
        }
        quantities.set(item.id, (quantities.get(item.id) ?? 0) + item.quantity);
    }

    for (const [bikeId, quantity] of quantities) {
        const bike = products.find((candidate) => candidate.id === bikeId);
        if (!bike) throw new Error(`Không tìm thấy sản phẩm mã ${bikeId} để hoàn tồn kho.`);
        const restored = bike.stock + quantity;
        if (!Number.isSafeInteger(bike.stock) || bike.stock < 0 || !Number.isSafeInteger(restored)) {
            throw new Error(`Tồn kho sản phẩm "${bike.name}" không hợp lệ.`);
        }
        bike.stock = restored;
    }

    const cancelledOrder: OrderRecord = {
        ...order,
        status: 'Đã hủy',
        paymentStatus: order.paymentStatus === 'paid' ? 'refunded' : order.paymentStatus,
    };
    const updatedOrders = orders.map((savedOrder, index) => index === orderIndex ? cancelledOrder : savedOrder);
    try {
        saveProductsSnapshot(products);
        writeCollection('orders', updatedOrders);
    } catch (error) {
        saveProductsSnapshot(previousProducts);
        throw error instanceof Error ? error : new Error('Không thể hủy đơn hàng.');
    }
    void syncServerStock(products.map(({ id, stock }) => ({ id, stock })), true);
    return cancelledOrder;
}

export function advanceOrderStatus(orderId: string, userId: string, now = Date.now()): OrderRecord {
    const orders = readOrders();
    if (!Array.isArray(orders)) {
        throw new Error(`Dữ liệu ${ORDERS_STORAGE_KEY} trong bộ nhớ trình duyệt không hợp lệ.`);
    }

    const orderIndex = orders.findIndex((order) => order.id === orderId && order.userId === userId);
    if (orderIndex < 0) throw new Error('Không tìm thấy đơn hàng.');

    const order = orders[orderIndex];
    const status = getOrderStatus(order, now);
    const nextStatus: Partial<Record<OrderStatus, OrderStatus>> = {
        'Chờ xác nhận': 'Đang chuẩn bị',
        'Đang chuẩn bị': 'Đang vận chuyển',
        'Đang vận chuyển': 'Giao hàng thành công',
    };
    const nextOrderStatus = nextStatus[status];
    if (!nextOrderStatus) throw new Error('Đơn hàng đã ở trạng thái cuối, không thể đẩy nhanh thêm.');

    const advancedOrder = {
        ...order,
        status: nextOrderStatus,
        demoStatus: nextOrderStatus,
        statusUpdatedAt: new Date(now).toISOString(),
    };
    const updatedOrders = orders.map((savedOrder, index) => index === orderIndex ? advancedOrder : savedOrder);
    try {
        writeCollection('orders', updatedOrders);
    } catch (error) {
        throw new Error(error instanceof Error ? `Không thể cập nhật trạng thái đơn hàng: ${error.message}` : 'Không thể cập nhật trạng thái đơn hàng.');
    }
    return advancedOrder;
}

export async function createOrder({
    items,
    recipient,
    couponCode,
    deliveryMethod,
    paymentMethod,
    orderId,
    expectedTotal,
    paymentTxnRef,
}: {
    items: CheckoutItem[];
    recipient: RecipientDetails;
    couponCode: string;
    deliveryMethod: DeliveryMethod;
    paymentMethod: PaymentMethod;
    orderId?: string;
    expectedTotal?: number;
    paymentTxnRef?: string;
}): Promise<OrderRecord> {
    const normalizedCoupon = normalizeCouponCode(couponCode);
    if (items.length === 0) throw new Error('Giỏ hàng đang trống.');
    if (normalizedCoupon && !isCouponCodeValid(normalizedCoupon)) {
        throw new Error('Mã giảm giá không hợp lệ.');
    }

    const user = readCurrentUser();
    const existingOrder = orderId ? readOrders().find((order) => order.id === orderId) : null;
    if (existingOrder) {
        if (existingOrder.userId !== (user?.id ?? null) || existingOrder.paymentTxnRef !== paymentTxnRef) {
            throw new Error('Mã đơn đã được sử dụng cho một giao dịch khác.');
        }
        return existingOrder;
    }
    const ownerId = getCartOwnerId(user?.id);
    const cartItems = await getCartItems(ownerId);
    const previousProducts = getProductsSnapshot();
    const products = previousProducts.map((product) => ({ ...product }));
    const orderItems: CheckoutItem[] = [];
    const purchasedCartQty = new Map<string, number>();

    for (const requested of items) {
        const cartLine = cartItems.find((item) => item.id === requested.id)
            || (requested.originalBikeId ? cartItems.find((item) => item.id === requested.originalBikeId) : undefined);
        const productId = requested.originalBikeId || cartLine?.originalBikeId || requested.id;
        const product = products.find((bike) => bike.id === productId);
        const alreadyPurchased = cartLine ? (purchasedCartQty.get(cartLine.id) ?? 0) : 0;
        if (!cartLine || !product || !Number.isSafeInteger(requested.quantity) || requested.quantity < 1 || alreadyPurchased + requested.quantity > cartLine.quantity) {
            throw new Error(`Sản phẩm "${requested.name || requested.id}" không còn trong giỏ hàng.`);
        }
        if (requested.quantity > product.stock) throw new Error(`Sản phẩm "${product.name}" không đủ tồn kho.`);

        purchasedCartQty.set(cartLine.id, alreadyPurchased + requested.quantity);
        orderItems.push({
            id: product.id,
            originalBikeId: product.id,
            name: product.name,
            price: product.price,
            quantity: requested.quantity,
            image: product.image,
            selectedSize: requested.selectedSize ?? cartLine.selectedSize,
            selectedColor: requested.selectedColor ?? cartLine.selectedColor,
        });
        product.stock -= requested.quantity;
    }

    const subtotal = orderItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const discount = getCouponDiscount(normalizedCoupon, subtotal);
    const shipping = getShippingFee(deliveryMethod, normalizedCoupon);
    const total = Math.max(0, subtotal - discount + shipping);
    if (expectedTotal !== undefined && total !== expectedTotal) {
        throw new Error('Tổng tiền đơn hàng đã thay đổi. Vui lòng tạo lại giao dịch thanh toán.');
    }
    const now = new Date().toISOString();
    const order: OrderRecord = {
        id: orderId || `DH-${Date.now()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
        createdAt: now,
        userId: user?.id ?? null,
        userEmail: user?.email ?? recipient.email,
        recipient,
        items: orderItems,
        subtotal,
        discount,
        shipping,
        total,
        couponCode: normalizedCoupon,
        deliveryMethod,
        paymentMethod,
        status: 'Chờ xác nhận',
        paymentStatus: paymentMethod === 'vnpay' ? 'paid' : 'pending',
        paymentTxnRef,
    };
    const nextCart = cartItems.flatMap((cartLine) => {
        const purchasedQty = purchasedCartQty.get(cartLine.id) ?? 0;
        if (!purchasedQty) return [cartLine];
        const remaining = cartLine.quantity - purchasedQty;
        return remaining > 0 ? [{ ...cartLine, quantity: remaining }] : [];
    });
    const previousCart = cartItems;
    const previousOrders = readOrders();

    try {
        saveProductsSnapshot(products);
        replaceCartItems(ownerId, nextCart);
        await createRecord<OrderRecord & FakeRecord>('orders', order, []);
    } catch (error) {
        try {
            saveProductsSnapshot(previousProducts);
            replaceCartItems(ownerId, previousCart);
            writeCollection('orders', previousOrders);
        } catch (rollbackError) {
            throw new Error(rollbackError instanceof Error
                ? `Không thể hoàn tác dữ liệu sau lỗi đặt hàng: ${rollbackError.message}`
                : 'Không thể hoàn tác dữ liệu sau lỗi đặt hàng.');
        }
        throw error instanceof Error ? error : new Error('Không thể lưu đơn hàng.');
    }
    void syncServerStock(products.map(({ id, stock }) => ({ id, stock })), true);
    return order;
}
