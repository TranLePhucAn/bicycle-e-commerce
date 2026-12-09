import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useToast } from './ToastContext';
import { useAuth } from './AuthContext';
import { hasPermission } from '../services/permissions';
import {
    addCartItem,
    clearOwnerCart,
    getCartItems,
    getCartOwnerId,
    mergeCart,
    mergeCartItems,
    removeCartItem,
    setCartItemQuantity,
} from '../services/cartFakeService';

export interface CartItem {
    id: string;
    originalBikeId?: string;
    name: string;
    price: number;
    quantity: number;
    image: string;
    category?: string;
    stock?: number;
    selectedSize?: string;
    selectedColor?: string;
}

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

const bikeImages = import.meta.glob('../assets/images/*.png', {
    eager: true,
    import: 'default',
    query: '?url',
});

const CartContext = createContext<CartContextValue | undefined>(undefined);
const LEGACY_CART_KEY = 'bikeshop_cart';

function getImageUrl(image: string | undefined) {
    if (!image) return '';
    if (/^(https?:|data:|blob:|\/assets\/)/i.test(image)) return image;

    const fileName = image.split('/').pop();
    return (bikeImages[`../assets/images/${fileName}`] as string | undefined) ?? image;
}

export function CartProvider({ children }: { children: ReactNode }) {
    const [cartItems, setCartItems] = useState<CartItem[]>([]);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const hasLoadedCart = useRef(false);
    const previousUserIdRef = useRef<string | null>(null);
    const { showToast } = useToast();
    const { user, isAuthLoading } = useAuth();
    const canUseCart = !user || hasPermission(user.role, 'use-cart');

    const refreshCart = useCallback(async () => {
        if (!canUseCart) {
            setCartItems([]);
            setSelectedIds([]);
            return;
        }
        const savedItems = await getCartItems(getCartOwnerId(user?.id));
        const items = savedItems.map((item) => ({ ...item, image: getImageUrl(item.image) }));
        setCartItems(items);
        setSelectedIds((currentIds) => {
            const existingIds = new Set(items.map((item) => item.id));
            const keptIds = currentIds.filter((id) => existingIds.has(id));
            const newIds = items.map((item) => item.id).filter((id) => !currentIds.includes(id));
            return [...keptIds, ...newIds];
        });
    }, [canUseCart, user?.id]);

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
            setCartItems([]);
            setSelectedIds([]);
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
    }, [refreshCart, showToast, user?.id, isAuthLoading]);

    const addToCart = async (bike: any, quantity = 1) => {
        if (!canUseCart) {
            showToast('Tài khoản chỉ xem không thể thêm sản phẩm vào giỏ.', 'warning');
            return false;
        }
        if (!bike?.id || !Number.isInteger(quantity) || quantity < 1) return false;
        const productId = String(bike.originalBikeId || bike.id);
        const cartItemId = String(bike.id);
        try {
            const result = await addCartItem(getCartOwnerId(user?.id), productId, quantity, {
                cartItemId,
                selectedSize: bike.selectedSize,
                selectedColor: bike.selectedColor,
            });
            const items = result.map((item) => ({ ...item, image: getImageUrl(item.image) }));
            setCartItems(items);
            setSelectedIds((currentIds) => currentIds.includes(cartItemId)
                ? currentIds
                : [...currentIds, cartItemId]
            );
            return true;
        } catch (error) {
            showToast(error instanceof Error ? error.message : 'Không thể thêm sản phẩm vào giỏ.', 'danger');
            return false;
        }
    };

    const updateQuantity = async (id: string, delta: number) => {
        if (!canUseCart) return;
        const item = cartItems.find((cartItem) => cartItem.id === id);
        if (!item) return;
        const quantity = Math.max(1, item.quantity + delta);
        try {
            const result = await setCartItemQuantity(getCartOwnerId(user?.id), id, quantity);
            const items = result.map((cartItem) => ({ ...cartItem, image: getImageUrl(cartItem.image) }));
            setCartItems(items);
        } catch (error) {
            showToast(error instanceof Error ? error.message : 'Không thể cập nhật số lượng.', 'danger');
        }
    };

    const removeFromCart = async (id: string) => {
        if (!canUseCart) return;
        try {
            const result = await removeCartItem(getCartOwnerId(user?.id), id);
            const items = result.map((item) => ({ ...item, image: getImageUrl(item.image) }));
            setCartItems(items);
            setSelectedIds((currentIds) => currentIds.filter((itemId) => itemId !== id));
        } catch (error) {
            showToast(error instanceof Error ? error.message : 'Không thể xóa sản phẩm.', 'danger');
        }
    };

    const clearCart = async () => {
        if (!canUseCart) return;
        try {
            await clearOwnerCart(getCartOwnerId(user?.id));
        } catch (error) {
            showToast(error instanceof Error ? error.message : 'Không thể xóa giỏ hàng.', 'danger');
            return;
        }
        setCartItems([]);
        setSelectedIds([]);
    };

    const toggleItem = (id: string) => {
        setSelectedIds((currentIds) => currentIds.includes(id)
            ? currentIds.filter((itemId) => itemId !== id)
            : [...currentIds, id]
        );
    };

    const toggleAll = () => {
        const allSelected = cartItems.length > 0 && cartItems.every((item) => selectedIds.includes(item.id));
        setSelectedIds(allSelected ? [] : cartItems.map((item) => item.id));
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
