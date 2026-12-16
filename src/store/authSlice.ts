import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import {
    authenticateUser,
    createUser,
    findUserById,
    importLegacyUsers,
    readCurrentUser,
    saveCurrentUser,
    updateStoredUser,
} from '../services/authFakeService';

export interface User {
    id: string;
    name: string;
    email: string;
    phone?: string;
    role: string;
    createdAt?: string;
}

export type AuthModalMode = 'login' | 'register';

export interface AuthResult {
    success: boolean;
    message: string;
    role?: string;
}

export interface AuthState {
    user: User | null;
    isAuthLoading: boolean;
    isLoginModalOpen: boolean;
    authModalMode: AuthModalMode;
}

const initialState: AuthState = {
    user: null,
    isAuthLoading: true,
    isLoginModalOpen: false,
    authModalMode: 'login',
};

export const initializeAuthSession = createAsyncThunk<User | null>(
    'auth/initializeSession',
    async () => {
        try {
            await importLegacyUsers();
            const savedUser = readCurrentUser();
            if (!savedUser) return null;
            const account = await findUserById(savedUser.id);
            if (!account) {
                saveCurrentUser(null);
                return null;
            }
            const currentUser: User = {
                ...savedUser,
                name: account.name,
                email: account.email,
                phone: account.phone,
                role: account.role,
            };
            const remember = !localStorage.getItem('current_user') && Boolean(sessionStorage.getItem('current_user'))
                ? false
                : true;
            saveCurrentUser(currentUser, remember);
            return currentUser;
        } catch (error) {
            console.error('Không thể kiểm tra phiên đăng nhập:', error);
            saveCurrentUser(null);
            return null;
        }
    }
);

export const loginUser = createAsyncThunk<User, { email: string; password: string; remember?: boolean }, { rejectValue: string }>(
    'auth/loginUser',
    async ({ email, password, remember = true }, { rejectWithValue }) => {
        try {
            const signedIn = await authenticateUser(email, password);
            saveCurrentUser(signedIn, remember);
            return signedIn;
        } catch (error) {
            return rejectWithValue(error instanceof Error ? error.message : 'Không thể đăng nhập.');
        }
    }
);

export const registerUser = createAsyncThunk<User, { name: string; email: string; password: string }, { rejectValue: string }>(
    'auth/registerUser',
    async (userData, { rejectWithValue }) => {
        try {
            const created = await createUser(userData);
            saveCurrentUser(created);
            return created;
        } catch (error) {
            return rejectWithValue(error instanceof Error ? error.message : 'Không thể đăng ký tài khoản.');
        }
    }
);

export const quickLoginUser = createAsyncThunk<User, void, { rejectValue: string }>(
    'auth/quickLoginUser',
    async (_, { rejectWithValue }) => {
        try {
            const demoUser = await authenticateUser('an.tran@example.com', 'password123');
            saveCurrentUser(demoUser);
            return demoUser;
        } catch (error) {
            return rejectWithValue(error instanceof Error ? error.message : 'Không thể đăng nhập tài khoản demo.');
        }
    }
);

export const updateUserProfile = createAsyncThunk<
    User,
    { userId: string; data: { name: string; phone?: string } },
    { rejectValue: string }
>(
    'auth/updateUserProfile',
    async ({ userId, data }, { rejectWithValue }) => {
        try {
            const updated = await updateStoredUser(userId, data);
            saveCurrentUser(updated);
            return updated;
        } catch (error) {
            return rejectWithValue(error instanceof Error ? error.message : 'Không thể cập nhật hồ sơ.');
        }
    }
);

export const changeUserPassword = createAsyncThunk<
    void,
    { userId: string; oldPassword: string; newPassword: string },
    { rejectValue: string }
>(
    'auth/changeUserPassword',
    async ({ userId, oldPassword, newPassword }, { rejectWithValue }) => {
        try {
            const account = await findUserById(userId);
            if (!account) return rejectWithValue('Không tìm thấy tài khoản.');
            if (account.password !== oldPassword) return rejectWithValue('Mật khẩu hiện tại không đúng.');
            await updateStoredUser(userId, { password: newPassword });
        } catch (error) {
            return rejectWithValue(error instanceof Error ? error.message : 'Không thể đổi mật khẩu.');
        }
    }
);

const authSlice = createSlice({
    name: 'auth',
    initialState,
    reducers: {
        openLoginModal(state, action: PayloadAction<AuthModalMode | undefined>) {
            state.authModalMode = action.payload === 'register' ? 'register' : 'login';
            state.isLoginModalOpen = true;
        },
        closeLoginModal(state) {
            state.isLoginModalOpen = false;
        },
        setAuthModalMode(state, action: PayloadAction<AuthModalMode>) {
            state.authModalMode = action.payload;
        },
        logoutUser(state) {
            state.user = null;
            saveCurrentUser(null);
        },
    },
    extraReducers: (builder) => {
        builder
            .addCase(initializeAuthSession.fulfilled, (state, action) => {
                state.user = action.payload;
                state.isAuthLoading = false;
            })
            .addCase(initializeAuthSession.rejected, (state) => {
                state.user = null;
                state.isAuthLoading = false;
            })
            .addCase(loginUser.fulfilled, (state, action) => {
                state.user = action.payload;
                state.isLoginModalOpen = false;
            })
            .addCase(registerUser.fulfilled, (state, action) => {
                state.user = action.payload;
                state.isLoginModalOpen = false;
            })
            .addCase(quickLoginUser.fulfilled, (state, action) => {
                state.user = action.payload;
                state.isLoginModalOpen = false;
            })
            .addCase(updateUserProfile.fulfilled, (state, action) => {
                state.user = action.payload;
            });
    },
});

export const { openLoginModal, closeLoginModal, setAuthModalMode, logoutUser } = authSlice.actions;
export default authSlice.reducer;
