import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { readCollection, writeCollection, type FakeRecord } from '../services/fakeApi';

interface FavoriteRecord extends FakeRecord {
    id: string;
    userId: string;
    productId: string;
    product: any;
}

export interface WishlistState {
    items: any[];
}

const initialState: WishlistState = {
    items: [],
};

export function loadUserWishlistFromStorage(userId: string, legacyKey: string): any[] {
    try {
        const favorites = readCollection<FavoriteRecord>('favorites');
        let savedItems = favorites
            .filter((favorite) => favorite.userId === userId)
            .map((favorite) => favorite.product);

        if (savedItems.length === 0) {
            const legacy = localStorage.getItem(legacyKey);
            const parsedLegacy = legacy ? JSON.parse(legacy) : [];
            if (Array.isArray(parsedLegacy) && parsedLegacy.length > 0) {
                savedItems = parsedLegacy;
                writeCollection('favorites', [
                    ...favorites,
                    ...savedItems.map((product) => ({
                        id: `${userId}-${product.id}`,
                        userId,
                        productId: String(product.id),
                        product,
                    })),
                ]);
                localStorage.removeItem(legacyKey);
            }
        }
        return savedItems;
    } catch {
        return [];
    }
}

export function saveUserWishlistToStorage(userId: string, items: any[]): void {
    try {
        const favorites = readCollection<FavoriteRecord>('favorites');
        writeCollection('favorites', [
            ...favorites.filter((favorite) => favorite.userId !== userId),
            ...items.map((product) => ({
                id: `${userId}-${product.id}`,
                userId,
                productId: String(product.id),
                product,
            })),
        ]);
    } catch (err) {
        console.error('Lỗi lưu danh sách yêu thích:', err);
    }
}

const wishlistSlice = createSlice({
    name: 'wishlist',
    initialState,
    reducers: {
        setWishlistItems(state, action: PayloadAction<any[]>) {
            state.items = action.payload;
        },
        clearWishlistState(state) {
            state.items = [];
        },
    },
});

export const { setWishlistItems, clearWishlistState } = wishlistSlice.actions;
export default wishlistSlice.reducer;
