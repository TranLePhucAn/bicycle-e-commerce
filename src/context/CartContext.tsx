import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useToast } from './ToastContext';
import { useAuth } from './AuthContext';
import { hasPermission } from '../services/permissions';
import { getCartItems, getCartOwnerId, mergeCart, mergeCartItems } from '../services/cartFakeService';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import {
    addCartItemThunk,
    clearCartState,
    clearCartThunk,
    fetchCartItems,
    removeCartItemThunk,
    toggleAllCartItems,
    toggleCartItem,
    updateCartItemQuantityThunk,
    type CartItem,
} from '../store/cartSlice';

export type { CartItem };

interface CartContextValue {
    cartItems: CartItem[];
    selectedIds: string[];
    totalCount: number;
    subtotal: number;
    shippingFee: number;
    totalAmount: number;
    addToCart: (bike: any, quantity?: number) => Promise<boolean>;
    updateQuantity: (id: string, delta: number) => Promise<void>;
    removeFromCart: (id: string) => Promise<void>;
    clearCart: () => Promise<void>;
    refreshCart: () => Promise<void>;
    toggleItem: (id: string) => void;
    toggleAll: () => void;
}

const CartContext = createContext<CartContextValue | undefined>(undefined);
const LEGACY_CART_KEY = 'bikeshop_cart';

function getErrorMessage(error: unknown, fallback: string): string {
    if (typeof error === 'string' && error) return error;
    if (error instanceof Error && error.message) return error.message;
    return fallback;
}

export function CartProvider({ children }: { children: ReactNode }) {
    const dispatch = useAppDispatch();
    const cartItems = useAppSelector((state) => state.cart.items);
    const selectedIds = useAppSelector((state) => state.cart.selectedIds);
    const hasLoadedCart = useRef(false);
    const previousUserIdRef = useRef<string | null>(null);
    const { showToast } = useToast();
    const { user, isAuthLoading } = useAuth();
    const canUseCart = !user || hasPermission(user.role, 'use-cart');

    const refreshCart = useCallback(async () => {
        if (!canUseCart) {
            dispatch(clearCartState());
            return;
        }
        await dispatch(fetchCartItems(user?.id)).unwrap();
    }, [canUseCart, dispatch, user?.id]);

    // Merge guest cart into user account cart on login
    useEffect(() => {
        if (isAuthLoading) return;
        if (!previousUserIdRef.current && user?.id && canUseCart) {
            const mergeGuestCart = async () => {
                const guestOwnerId = getCartOwnerId();
                const guestItems = await getCartItems(guestOwnerId);
                if (guestItems.length > 0) {
                    await mergeCart(getCartOwnerId(user.id), guestOwnerId);
                    showToast('Đã tự động gộp giỏ hàng khách vãng lai vào tài khoản của bạn!', 'info');
                }
                const legacyGuestCart = localStorage.getItem('bikeshop_guest_cart');
                if (legacyGuestCart) {
                    try {
                        const oldItems = JSON.parse(legacyGuestCart) as CartItem[];
                        if (!Array.isArray(oldItems)) throw new Error('Dữ liệu giỏ hàng cũ không hợp lệ.');
                        await mergeCartItems(getCartOwnerId(user.id), oldItems);
                        localStorage.removeItem('bikeshop_guest_cart');
                    } catch (error) {
                        showToast(error instanceof Error ? error.message : 'Chưa thể chuyển giỏ khách cũ.', 'warning');
                    }
                }
                const legacyCart = localStorage.getItem(LEGACY_CART_KEY);
                if (legacyCart) {
                    try {
                        const oldItems = JSON.parse(legacyCart) as CartItem[];
                        if (!Array.isArray(oldItems)) throw new Error('Dữ liệu giỏ hàng cũ không hợp lệ.');
                        await mergeCartItems(getCartOwnerId(user.id), oldItems);
                        localStorage.removeItem(LEGACY_CART_KEY);
                    } catch (error) {
                        showToast(error instanceof Error ? error.message : 'Chưa thể chuyển giỏ hàng cũ.', 'warning');
                    }
                }
                await refreshCart();
            };
            mergeGuestCart().catch((error) => {
                showToast(error instanceof Error ? error.message : 'Không thể gộp giỏ hàng.', 'warning');
                refreshCart().catch(() => {});
            });
        }
        previousUserIdRef.current = user?.id || null;
    }, [user?.id, canUseCart, isAuthLoading, refreshCart, showToast]);

    useEffect(() => {
        if (isAuthLoading) return;
        if (!canUseCart) {
            dispatch(clearCartState());
            return;
        }
        if (hasLoadedCart.current) {
            refreshCart().catch((error: Error) => {
                showToast(error.message || 'Không thể tải giỏ hàng từ máy chủ.', 'danger');
            });
            return;
        }
        hasLoadedCart.current = true;

        const loadCart = async () => {
            const savedCart = localStorage.getItem(LEGACY_CART_KEY);
            if (savedCart) {
                try {
                    const legacyItems = JSON.parse(savedCart) as CartItem[];
                    if (!Array.isArray(legacyItems)) throw new Error('Dữ liệu giỏ hàng cũ không hợp lệ.');
                    await mergeCartItems(getCartOwnerId(user?.id), legacyItems);
                    localStorage.removeItem(LEGACY_CART_KEY);
                } catch (error) {
                    console.warn('Chưa thể chuyển giỏ hàng cũ:', error);
                }
            }
            await refreshCart();
        };

        loadCart().catch((error) => showToast(error instanceof Error ? error.message : 'Không thể tải giỏ hàng từ Fake API.', 'danger'));
    }, [canUseCart, dispatch, refreshCart, showToast, user?.id, isAuthLoading]);

    const addToCart = async (bike: any, quantity = 1) => {
        if (!canUseCart) {
            showToast('Tài khoản chỉ xem không thể thêm sản phẩm vào giỏ.', 'warning');
            return false;
        }
        if (!bike?.id || !Number.isInteger(quantity) || quantity < 1) return false;
        const productId = String(bike.originalBikeId || bike.id);
        const cartItemId = String(bike.id);
        try {
            await dispatch(addCartItemThunk({
                userId: user?.id,
                productId,
                cartItemId,
                quantity,
                selectedSize: bike.selectedSize,
                selectedColor: bike.selectedColor,
            })).unwrap();
            return true;
        } catch (error) {
            showToast(getErrorMessage(error, 'Không thể thêm sản phẩm vào giỏ.'), 'danger');
            return false;
        }
    };

    const updateQuantity = async (id: string, delta: number) => {
        if (!canUseCart) return;
        const item = cartItems.find((cartItem) => cartItem.id === id);
        if (!item) return;
        const quantity = Math.max(1, item.quantity + delta);
        try {
            await dispatch(updateCartItemQuantityThunk({ userId: user?.id, id, quantity })).unwrap();
        } catch (error) {
            showToast(getErrorMessage(error, 'Không thể cập nhật số lượng.'), 'danger');
        }
    };

    const removeFromCart = async (id: string) => {
        if (!canUseCart) return;
        try {
            await dispatch(removeCartItemThunk({ userId: user?.id, id })).unwrap();
        } catch (error) {
            showToast(getErrorMessage(error, 'Không thể xóa sản phẩm.'), 'danger');
        }
    };

    const clearCart = async () => {
        if (!canUseCart) return;
        try {
            await dispatch(clearCartThunk(user?.id)).unwrap();
        } catch (error) {
            showToast(getErrorMessage(error, 'Không thể xóa giỏ hàng.'), 'danger');
        }
    };

    const toggleItem = (id: string) => {
        dispatch(toggleCartItem(id));
    };

    const toggleAll = () => {
        dispatch(toggleAllCartItems());
    };

    const totals = useMemo(() => {
        const totalCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
        const subtotal = cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
        const shippingFee = cartItems.length > 0 ? 150000 : 0;
        return { totalCount, subtotal, shippingFee, totalAmount: subtotal + shippingFee };
    }, [cartItems]);

    return (
        <CartContext.Provider value={{
            cartItems,
            selectedIds,
            ...totals,
            addToCart,
            updateQuantity,
            removeFromCart,
            clearCart,
            refreshCart,
            toggleItem,
            toggleAll,
        }}>
            {children}
        </CartContext.Provider>
    );
}

export function useCart() {
    const context = useContext(CartContext);
    if (!context) throw new Error('useCart phải được dùng bên trong CartProvider');
    return context;
}
