import { getProductById } from './productService';

export interface StockCheckResult {
    id: string;
    name: string;
    requested: number;
    available: number;
    isOverStock: boolean;
}

export async function checkCartStock(items: { id: string; name: string; quantity: number }[]) {
    return Promise.all(items.map(async (item): Promise<StockCheckResult> => {
        const bike = await getProductById(item.id);
        const available = bike?.stock ?? 0;
        return {
            id: item.id,
            name: bike?.name ?? item.name,
            requested: item.quantity,
            available,
            isOverStock: item.quantity > available,
        };
    }));
}
