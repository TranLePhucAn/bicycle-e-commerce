import bikeSeed from '../data/bikes.json';
import { createRecord, deleteRecord, getCollection, getRecord, readCollection, updateRecord, writeCollection, type FakeRecord } from './fakeApi';

export interface BikeProduct extends FakeRecord {
    id: string;
    name: string;
    brand: string;
    category: string;
    frameSize?: string[];
    colors?: string[];
    image: string;
    images?: string[];
    price: number;
    originalPrice?: number;
    discount?: string;
    stock: number;
    status?: string;
    description?: string;
    specs?: Record<string, Record<string, string>>;
}

const initialBikes = bikeSeed as BikeProduct[];

function refreshProductStatus(product: BikeProduct): BikeProduct {
    return {
        ...product,
        status: product.stock <= 0 ? 'Hết hàng' : product.stock <= 5 ? 'Sắp hết' : 'Còn hàng',
    };
}

export function getAllProducts(): Promise<BikeProduct[]> {
    return getCollection<BikeProduct>('bikes', initialBikes);
}

export async function getProductById(id: string): Promise<BikeProduct | null> {
    return getRecord<BikeProduct>('bikes', id, initialBikes);
}

export async function addProduct(product: Omit<BikeProduct, 'id'> & { id?: string }): Promise<BikeProduct> {
    const saved = refreshProductStatus({ ...product, id: product.id || `BK-${crypto.randomUUID()}` } as BikeProduct);
    return createRecord<BikeProduct>('bikes', saved, initialBikes);
}

export async function editProduct(id: string, changes: Partial<BikeProduct>): Promise<BikeProduct> {
    const current = await getProductById(id);
    if (!current) throw new Error('Không tìm thấy xe cần cập nhật.');
    const updated = refreshProductStatus({ ...current, ...changes, id });
    return updateRecord<BikeProduct>('bikes', id, updated, initialBikes);
}

export async function removeProduct(id: string): Promise<void> {
    return deleteRecord<BikeProduct>('bikes', id, initialBikes);
}

export async function updateProductStock(id: string, change: number): Promise<BikeProduct> {
    if (!Number.isSafeInteger(change)) throw new Error('Số lượng thay đổi tồn kho không hợp lệ.');
    const current = await getProductById(id);
    if (!current) throw new Error(`Không tìm thấy sản phẩm mã ${id}.`);
    const stock = current.stock + change;
    if (!Number.isSafeInteger(stock) || stock < 0) throw new Error(`Tồn kho của "${current.name}" không đủ.`);
    return editProduct(id, { stock });
}

export function getProductsSnapshot(): BikeProduct[] {
    return readCollection<BikeProduct>('bikes', initialBikes);
}

export function saveProductsSnapshot(products: BikeProduct[]): void {
    writeCollection('bikes', products.map(refreshProductStatus));
}
