export const VNPAY_PENDING_CHECKOUT_KEY = 'bike_fake_vnpay_pending';

export interface VnpayPaymentStatus {
    txnRef: string;
    orderId: string;
    amount: number;
    status: 'pending' | 'paid' | 'failed';
    responseCode: string | null;
}

async function readApiResponse<T>(response: Response): Promise<T> {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data.error || 'Không thể kết nối cổng thanh toán.');
    }
    return data as T;
}

export async function createVnpayPayment({
    orderId,
    items,
    couponCode,
    deliveryMethod,
    displayedTotal,
}: {
    orderId: string;
    items: Array<{ id: string; quantity: number }>;
    couponCode: string;
    deliveryMethod: string;
    displayedTotal: number;
}): Promise<{ paymentUrl: string; txnRef: string; amount: number }> {
    const response = await fetch('/api/payments/vnpay/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, items, couponCode, deliveryMethod, displayedTotal }),
    });
    return readApiResponse(response);
}

export async function getVnpayPaymentStatus(txnRef: string): Promise<VnpayPaymentStatus> {
    const response = await fetch(`/api/payments/vnpay/status?txnRef=${encodeURIComponent(txnRef)}`);
    return readApiResponse(response);
}

export async function waitForVnpayPaymentStatus(txnRef: string, attempts = 20): Promise<VnpayPaymentStatus> {
    let status = await getVnpayPaymentStatus(txnRef);
    for (let attempt = 1; status.status === 'pending' && attempt < attempts; attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 1000));
        status = await getVnpayPaymentStatus(txnRef);
    }
    return status;
}

export async function syncServerStock(
    stocks: Array<{ id: string; stock: number }>,
    bestEffort = true,
): Promise<void> {
    try {
        const response = await fetch('/api/bikes/stock', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ stocks }),
        });
        if (!bestEffort) {
            await readApiResponse(response);
        }
    } catch (error) {
        if (!bestEffort) {
            throw error instanceof Error ? error : new Error('Không thể đồng bộ tồn kho với máy chủ thanh toán.');
        }
    }
}

export async function syncServerCatalog(
    bikes: Array<{ id: string; name: string; brand?: string; category?: string; image?: string; price: number; stock: number }>,
    bestEffort = true,
): Promise<void> {
    try {
        const response = await fetch('/api/bikes/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                bikes: bikes.map((item) => ({
                    id: item.id,
                    name: item.name,
                    brand: item.brand,
                    category: item.category,
                    image: item.image,
                    price: item.price,
                    stock: item.stock,
                })),
            }),
        });
        if (!bestEffort) {
            await readApiResponse(response);
        }
    } catch (error) {
        if (!bestEffort) {
            throw error instanceof Error ? error : new Error('Không thể đồng bộ sản phẩm với máy chủ thanh toán.');
        }
    }
}
