import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import {
    addCartItem,
    clearOwnerCart,
    getCartItems,
    getCartOwnerId,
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

export interface CartState {
    items: CartItem[];
    selectedIds: string[];
}

const initialState: CartState = {
    items: [],
    selectedIds: [],
};

const bikeImages = import.meta.glob('../assets/images/*.png', {
    eager: true,
    import: 'default',
    query: '?url',
});

function getImageUrl(image: string | undefined): string {
    if (!image) return '';
    if (/^(https?:|data:|blob:|\/assets\/)/i.test(image)) return image;

    const fileName = image.split('/').pop();
    return (bikeImages[`../assets/images/${fileName}`] as string | undefined) ?? image;
}

function mapCartItems(items: CartItem[]): CartItem[] {
    return items.map((item) => ({ ...item, image: getImageUrl(item.image) }));
}

export const fetchCartItems = createAsyncThunk<CartItem[], string | undefined>(
    'cart/fetchCartItems',
    async (userId) => {
        const savedItems = await getCartItems(getCartOwnerId(userId));
        return mapCartItems(savedItems);
    }
);

export const addCartItemThunk = createAsyncThunk<
    { items: CartItem[]; cartItemId: string },
    {
        userId?: string;
        productId: string;
        cartItemId: string;
        quantity: number;
        selectedSize?: string;
        selectedColor?: string;
    },
    { rejectValue: string }
>(
    'cart/addCartItem',
    async ({ userId, productId, cartItemId, quantity, selectedSize, selectedColor }, { rejectWithValue }) => {
        try {
            const result = await addCartItem(getCartOwnerId(userId), productId, quantity, {
                cartItemId,
                selectedSize,
                selectedColor,
            });
            return { items: mapCartItems(result), cartItemId };
        } catch (error) {
            return rejectWithValue(error instanceof Error ? error.message : 'Không thể thêm sản phẩm vào giỏ.');
        }
    }
);

export const updateCartItemQuantityThunk = createAsyncThunk<
    CartItem[],
    { userId?: string; id: string; quantity: number },
    { rejectValue: string }
>(
    'cart/updateQuantity',
    async ({ userId, id, quantity }, { rejectWithValue }) => {
        try {
            const result = await setCartItemQuantity(getCartOwnerId(userId), id, quantity);
            return mapCartItems(result);
        } catch (error) {
            return rejectWithValue(error instanceof Error ? error.message : 'Không thể cập nhật số lượng.');
        }
    }
);

export const removeCartItemThunk = createAsyncThunk<
    { items: CartItem[]; removedId: string },
    { userId?: string; id: string },
    { rejectValue: string }
>(
    'cart/removeItem',
    async ({ userId, id }, { rejectWithValue }) => {
        try {
            const result = await removeCartItem(getCartOwnerId(userId), id);
            return { items: mapCartItems(result), removedId: id };
        } catch (error) {
            return rejectWithValue(error instanceof Error ? error.message : 'Không thể xóa sản phẩm.');
        }
    }
);

export const clearCartThunk = createAsyncThunk<void, string | undefined, { rejectValue: string }>(
    'cart/clearCart',
    async (userId, { rejectWithValue }) => {
        try {
            await clearOwnerCart(getCartOwnerId(userId));
        } catch (error) {
            return rejectWithValue(error instanceof Error ? error.message : 'Không thể xóa giỏ hàng.');
        }
    }
);

const cartSlice = createSlice({
    name: 'cart',
    initialState,
    reducers: {
        clearCartState(state) {
            state.items = [];
            state.selectedIds = [];
        },
        toggleCartItem(state, action: PayloadAction<string>) {
            const id = action.payload;
            if (state.selectedIds.includes(id)) {
                state.selectedIds = state.selectedIds.filter((itemId) => itemId !== id);
            } else {
                state.selectedIds.push(id);
            }
        },
        toggleAllCartItems(state) {
            const allSelected = state.items.length > 0 && state.items.every((item) => state.selectedIds.includes(item.id));
            state.selectedIds = allSelected ? [] : state.items.map((item) => item.id);
        },
    },
    extraReducers: (builder) => {
        builder
            .addCase(fetchCartItems.fulfilled, (state, action) => {
                const items = action.payload;
                state.items = items;
                const existingIds = new Set(items.map((item) => item.id));
                const keptIds = state.selectedIds.filter((id) => existingIds.has(id));
                const newIds = items.map((item) => item.id).filter((id) => !state.selectedIds.includes(id));
                state.selectedIds = [...keptIds, ...newIds];
            })
            .addCase(addCartItemThunk.fulfilled, (state, action) => {
                state.items = action.payload.items;
                if (!state.selectedIds.includes(action.payload.cartItemId)) {
                    state.selectedIds.push(action.payload.cartItemId);
                }
            })
            .addCase(updateCartItemQuantityThunk.fulfilled, (state, action) => {
                state.items = action.payload;
            })
            .addCase(removeCartItemThunk.fulfilled, (state, action) => {
                state.items = action.payload.items;
                state.selectedIds = state.selectedIds.filter((itemId) => itemId !== action.payload.removedId);
            })
            .addCase(clearCartThunk.fulfilled, (state) => {
                state.items = [];
                state.selectedIds = [];
            });
    },
});

export const { clearCartState, toggleCartItem, toggleAllCartItems } = cartSlice.actions;
export default cartSlice.reducer;
