import type { CartItem } from '../context/CartContext';
import { callFakeApi, readCollection, writeCollection, type FakeRecord } from './fakeApi';
import { getProductById } from './productService';

interface CartRecord extends FakeRecord {
    id: string;
    ownerId: string;
    items: CartItem[];
}

const GUEST_ID_KEY = 'bikeshop_guest_id';

export function getCartOwnerId(userId?: string): string {
    if (userId) return `user-${userId}`;
    let guestId = localStorage.getItem(GUEST_ID_KEY);
    if (!guestId) {
        guestId = `guest-${crypto.randomUUID()}`;
        localStorage.setItem(GUEST_ID_KEY, guestId);
    }
    return guestId;
}

function getCarts(): CartRecord[] {
    return readCollection<CartRecord>('carts');
}

function saveCart(ownerId: string, items: CartItem[]): CartRecord {
    const carts = getCarts();
    const existing = carts.find((cart) => cart.ownerId === ownerId);
    const updated: CartRecord = { id: ownerId, ownerId, items };
    writeCollection('carts', existing
        ? carts.map((cart) => cart.ownerId === ownerId ? updated : cart)
        : [...carts, updated]);
    return updated;
}

export function replaceCartItems(ownerId: string, items: CartItem[]): void {
    saveCart(ownerId, items);
}

export async function mergeCart(ownerId: string, guestOwnerId: string): Promise<CartItem[]> {
    if (ownerId === guestOwnerId) return getCartItems(ownerId);
    const carts = getCarts();
    const accountItems = carts.find((cart) => cart.ownerId === ownerId)?.items ?? [];
    const guestItems = carts.find((cart) => cart.ownerId === guestOwnerId)?.items ?? [];
    const mergedItems = await combineCartItems(accountItems, guestItems);

    const nextCarts = carts.filter((cart) => cart.ownerId !== ownerId && cart.ownerId !== guestOwnerId);
    nextCarts.push({ id: ownerId, ownerId, items: mergedItems });
    writeCollection('carts', nextCarts);
    return callFakeApi(mergedItems, 100);
}

export async function mergeCartItems(ownerId: string, incomingItems: CartItem[]): Promise<CartItem[]> {
    const carts = getCarts();
    const currentItems = carts.find((cart) => cart.ownerId === ownerId)?.items ?? [];
    const mergedItems = await combineCartItems(currentItems, incomingItems);
    const nextCarts = carts.filter((cart) => cart.ownerId !== ownerId);
    nextCarts.push({ id: ownerId, ownerId, items: mergedItems });
    writeCollection('carts', nextCarts);
    return callFakeApi(mergedItems, 100);
}

async function combineCartItems(currentItems: CartItem[], incomingItems: CartItem[]): Promise<CartItem[]> {
    const mergedItems = currentItems.map((item) => ({ ...item }));
    for (const incomingItem of incomingItems) {
        const baseBikeId = incomingItem.originalBikeId || incomingItem.id;
        const bike = await getProductById(baseBikeId);
        const existing = mergedItems.find((item) => item.id === incomingItem.id);
        const nextLineQty = (existing?.quantity ?? 0) + incomingItem.quantity;
        const otherVariantsQty = mergedItems
            .filter((item) => (item.originalBikeId || item.id) === baseBikeId && item.id !== incomingItem.id)
            .reduce((sum, item) => sum + item.quantity, 0);
        if (!bike || !Number.isSafeInteger(incomingItem.quantity) || incomingItem.quantity < 1 || nextLineQty + otherVariantsQty > bike.stock) {
            throw new Error(`Không thể gộp "${incomingItem.name}" vì tồn kho hiện tại không đủ.`);
        }
        const mergedItem = { ...incomingItem, originalBikeId: bike.id, quantity: nextLineQty, stock: bike.stock };
        if (existing) Object.assign(existing, mergedItem);
        else mergedItems.push(mergedItem);
    }
    return mergedItems;
}

export async function getCartItems(ownerId: string): Promise<CartItem[]> {
    const items = getCarts().find((cart) => cart.ownerId === ownerId)?.items ?? [];
    return callFakeApi(items, 100);
}

export async function addCartItem(
    ownerId: string,
    bikeId: string,
    quantity: number,
    options?: { cartItemId?: string; selectedSize?: string; selectedColor?: string }
): Promise<CartItem[]> {
    const bike = await getProductById(bikeId);
    if (!bike) throw new Error('Không tìm thấy sản phẩm.');
    const itemId = options?.cartItemId || bike.id;
    const items = getCarts().find((cart) => cart.ownerId === ownerId)?.items ?? [];
    const existing = items.find((item) => item.id === itemId);
    const nextQuantity = (existing?.quantity ?? 0) + quantity;
    const otherVariantsQty = items
        .filter((item) => (item.originalBikeId || item.id) === bike.id && item.id !== itemId)
        .reduce((sum, item) => sum + item.quantity, 0);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || nextQuantity + otherVariantsQty > bike.stock) {
        throw new Error(`Sản phẩm "${bike.name}" không đủ tồn kho.`);
    }

    const item: CartItem = {
        id: itemId,
        originalBikeId: bike.id,
        name: bike.name,
        price: bike.price,
        quantity: nextQuantity,
        image: bike.image,
        category: bike.category,
        stock: bike.stock,
        selectedSize: options?.selectedSize,
        selectedColor: options?.selectedColor,
    };
    const updatedItems = existing
        ? items.map((saved) => saved.id === itemId ? item : saved)
        : [...items, item];
    saveCart(ownerId, updatedItems);
    return callFakeApi(updatedItems, 100);
}

export async function setCartItemQuantity(ownerId: string, itemId: string, quantity: number): Promise<CartItem[]> {
    const items = getCarts().find((cart) => cart.ownerId === ownerId)?.items ?? [];
    const item = items.find((saved) => saved.id === itemId);
    if (!item) throw new Error('Không tìm thấy sản phẩm trong giỏ.');
    const baseBikeId = item.originalBikeId || item.id;
    const bike = await getProductById(baseBikeId);
    const otherVariantsQty = items
        .filter((saved) => (saved.originalBikeId || saved.id) === baseBikeId && saved.id !== itemId)
        .reduce((sum, saved) => sum + saved.quantity, 0);
    if (!bike || !Number.isSafeInteger(quantity) || quantity < 1 || quantity + otherVariantsQty > bike.stock) {
        throw new Error(`Sản phẩm "${item.name}" không đủ tồn kho.`);
    }
    const updatedItems = items.map((saved) => saved.id === itemId ? { ...saved, quantity, stock: bike.stock } : saved);
    saveCart(ownerId, updatedItems);
    return callFakeApi(updatedItems, 100);
}

export async function removeCartItem(ownerId: string, itemId: string): Promise<CartItem[]> {
    const items = getCarts().find((cart) => cart.ownerId === ownerId)?.items ?? [];
    const updatedItems = items.filter((item) => item.id !== itemId);
    saveCart(ownerId, updatedItems);
    return callFakeApi(updatedItems, 100);
}

export async function clearOwnerCart(ownerId: string): Promise<void> {
    const carts = getCarts();
    writeCollection('carts', carts.filter((cart) => cart.ownerId !== ownerId));
    await callFakeApi(undefined, 100);
}
