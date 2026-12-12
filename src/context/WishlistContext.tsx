import React, { createContext, useContext, useEffect } from 'react';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import { hasPermission } from '../services/permissions';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import {
    clearWishlistState,
    loadUserWishlistFromStorage,
    saveUserWishlistToStorage,
    setWishlistItems,
} from '../store/wishlistSlice';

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
    const dispatch = useAppDispatch();
    const wishlistItems = useAppSelector((state) => state.wishlist.items);
    const { user, isLoggedIn, openLoginModal } = useAuth() as any;
    const { showToast } = useToast();
    const canUseWishlist = !user || hasPermission(user.role, 'use-cart');

    const userId = user?.id || user?.email || user?.username;
    const userKey = isLoggedIn && userId ? `bikeshop_wishlist_${userId}` : null;

    useEffect(() => {
        if (!userKey || !userId || !canUseWishlist) {
            dispatch(clearWishlistState());
            return;
        }
        const savedItems = loadUserWishlistFromStorage(String(userId), userKey);
        dispatch(setWishlistItems(savedItems));
    }, [canUseWishlist, dispatch, userId, userKey]);

    const saveToStorage = (items: any[]) => {
        dispatch(setWishlistItems(items));
        if (userKey && userId) {
            saveUserWishlistToStorage(String(userId), items);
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
        }

        const updated = [bike, ...wishlistItems];
        saveToStorage(updated);
        showToast(`Đã thêm "${bike.name}" vào danh sách yêu thích!`, 'success');
        return true;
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
