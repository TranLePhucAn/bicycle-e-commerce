import React, { createContext, useContext, useState, useEffect } from 'react';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import { readCollection, writeCollection, type FakeRecord } from '../services/fakeApi';
import { hasPermission } from '../services/permissions';

interface WishlistContextType {
    wishlistItems: any[];
    wishlistCount: number;
    isInWishlist: (bikeId: string | number) => boolean;
    toggleWishlist: (bike: any) => boolean;
    removeFromWishlist: (bikeId: string | number) => void;
    clearWishlist: () => void;
    moveToCart: (
        bike: any,
        onAddToCart: (bike: any, quantity: number) => Promise<boolean> | boolean,
        removeAfterMove?: boolean
    ) => Promise<void>;
}

interface FavoriteRecord extends FakeRecord {
    id: string;
    userId: string;
    productId: string;
    product: any;
}

const WishlistContext = createContext<WishlistContextType>({
    wishlistItems: [],
    wishlistCount: 0,
    isInWishlist: () => false,
    toggleWishlist: () => false,
    removeFromWishlist: () => {},
    clearWishlist: () => {},
    moveToCart: async () => {},
});

export const useWishlist = () => useContext(WishlistContext);

export function WishlistProvider({ children }: { children: React.ReactNode }) {
    const { user, isLoggedIn, openLoginModal } = useAuth() as any;
    const { showToast } = useToast();
    const [wishlistItems, setWishlistItems] = useState<any[]>([]);
    const canUseWishlist = !user || hasPermission(user.role, 'use-cart');

    const userKey = isLoggedIn && user
        ? `bikeshop_wishlist_${user.id || user.email || user.username}`
        : null;

    useEffect(() => {
        if (!userKey || !canUseWishlist) {
            setWishlistItems([]);
            return;
        }
        try {
            const userId = user?.id || user?.email || user?.username;
            const favorites = readCollection<FavoriteRecord>('favorites');
            let savedItems = favorites
                .filter((favorite) => favorite.userId === userId)
                .map((favorite) => favorite.product);

            if (savedItems.length === 0) {
                const legacy = localStorage.getItem(userKey);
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
                    localStorage.removeItem(userKey);
                }
            }
            setWishlistItems(savedItems);
        } catch {
            setWishlistItems([]);
        }
    }, [userKey, canUseWishlist]);

    const saveToStorage = (items: any[]) => {
        setWishlistItems(items);
        if (userKey) {
            try {
                const userId = user?.id || user?.email || user?.username;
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
    };

    const isInWishlist = (bikeId: string | number) => {
        return wishlistItems.some((item) => String(item.id) === String(bikeId));
    };

    const toggleWishlist = (bike: any) => {
        if (!isLoggedIn || !userKey) {
            showToast('Vui lòng đăng nhập để lưu sản phẩm yêu thích!', 'warning');
            openLoginModal?.('login');
            return false;
        }
        if (!canUseWishlist) {
            showToast('Tài khoản chỉ xem không thể lưu sản phẩm yêu thích.', 'warning');
            return false;
        }

        const exists = isInWishlist(bike.id);
        if (exists) {
            const updated = wishlistItems.filter((item) => String(item.id) !== String(bike.id));
            saveToStorage(updated);
            showToast(`Đã bỏ "${bike.name}" khỏi danh sách yêu thích.`, 'info');
            return false;
        } else {
            const updated = [bike, ...wishlistItems];
            saveToStorage(updated);
            showToast(`Đã thêm "${bike.name}" vào danh sách yêu thích!`, 'success');
            return true;
        }
    };

    const removeFromWishlist = (bikeId: string | number) => {
        if (!canUseWishlist) {
            showToast('Tài khoản chỉ xem không thể chỉnh sửa danh sách yêu thích.', 'warning');
            return;
        }
        const updated = wishlistItems.filter((item) => String(item.id) !== String(bikeId));
        saveToStorage(updated);
        showToast('Đã xóa sản phẩm khỏi danh sách yêu thích.', 'info');
    };

    const clearWishlist = () => {
        if (!canUseWishlist) {
            showToast('Tài khoản chỉ xem không thể chỉnh sửa danh sách yêu thích.', 'warning');
            return;
        }
        saveToStorage([]);
        showToast('Đã xóa toàn bộ danh sách yêu thích.', 'info');
    };

    const moveToCart = async (
        bike: any,
        onAddToCart: (bike: any, quantity: number) => Promise<boolean> | boolean,
        removeAfterMove = true
    ) => {
        if (!canUseWishlist) {
            showToast('Tài khoản chỉ xem không thể chuyển sản phẩm sang giỏ hàng.', 'warning');
            return;
        }
        const added = await onAddToCart({ ...bike, originalBikeId: bike.id }, 1);
        if (added !== false) {
            showToast(`Đã chuyển "${bike.name}" sang giỏ hàng!`, 'success');
            if (removeAfterMove) {
                const updated = wishlistItems.filter((item) => String(item.id) !== String(bike.id));
                saveToStorage(updated);
            }
        }
    };

    return (
        <WishlistContext.Provider
            value={{
                wishlistItems,
                wishlistCount: wishlistItems.length,
                isInWishlist,
                toggleWishlist,
                removeFromWishlist,
                clearWishlist,
                moveToCart,
            }}
        >
            {children}
        </WishlistContext.Provider>
    );
}