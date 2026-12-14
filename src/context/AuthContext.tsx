import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import {
    changeUserPassword,
    closeLoginModal as closeLoginModalAction,
    initializeAuthSession,
    loginUser,
    logoutUser,
    openLoginModal as openLoginModalAction,
    quickLoginUser,
    registerUser,
    setAuthModalMode as setAuthModalModeAction,
    updateUserProfile,
    type AuthModalMode,
    type AuthResult,
    type User,
} from '../store/authSlice';

export type { AuthModalMode, AuthResult, User };

interface AuthContextValue {
    user: User | null;
    isLoggedIn: boolean;
    isAuthLoading: boolean;
    login: (email: string, password: string, remember?: boolean) => Promise<AuthResult>;
    quickLogin: () => Promise<AuthResult>;
    register: (userData: { name: string; email: string; password: string }) => Promise<AuthResult>;
    logout: () => Promise<void>;
    updateProfile: (data: { name: string; phone?: string }) => Promise<AuthResult>;
    changePassword: (oldPassword: string, newPassword: string) => Promise<AuthResult>;
    isLoginModalOpen: boolean;
    authModalMode: AuthModalMode;
    openLoginModal: (mode?: AuthModalMode) => void;
    closeLoginModal: () => void;
    setAuthModalMode: (mode: AuthModalMode) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function getErrorMessage(error: unknown, fallback: string): string {
    if (typeof error === 'string' && error) return error;
    if (error instanceof Error && error.message) return error.message;
    return fallback;
}

export function AuthProvider({ children }: { children: ReactNode }) {
    const dispatch = useAppDispatch();
    const { user, isAuthLoading, isLoginModalOpen, authModalMode } = useAppSelector((state) => state.auth);
    const hasLoadedSession = useRef(false);

    useEffect(() => {
        if (hasLoadedSession.current) return;
        hasLoadedSession.current = true;
        void dispatch(initializeAuthSession());
    }, [dispatch]);

    const login = async (email: string, password: string, remember = true): Promise<AuthResult> => {
        try {
            const signedIn = await dispatch(loginUser({ email, password, remember })).unwrap();
            return { success: true, message: `Chào mừng trở lại, ${signedIn.name}!`, role: signedIn.role };
        } catch (error) {
            return { success: false, message: getErrorMessage(error, 'Không thể đăng nhập.') };
        }
    };

    const register = async (userData: { name: string; email: string; password: string }): Promise<AuthResult> => {
        try {
            const created = await dispatch(registerUser(userData)).unwrap();
            return { success: true, message: `Chúc mừng ${created.name}! Bạn đã đăng ký thành công.` };
        } catch (error) {
            return { success: false, message: getErrorMessage(error, 'Không thể đăng ký tài khoản.') };
        }
    };

    const quickLogin = async (): Promise<AuthResult> => {
        try {
            const demoUser = await dispatch(quickLoginUser()).unwrap();
            return { success: true, message: `Chào mừng trở lại, ${demoUser.name}!` };
        } catch (error) {
            return { success: false, message: getErrorMessage(error, 'Không thể đăng nhập tài khoản demo.') };
        }
    };

    const updateProfile = async (data: { name: string; phone?: string }): Promise<AuthResult> => {
        try {
            if (!user) throw new Error('Vui lòng đăng nhập lại.');
            await dispatch(updateUserProfile({ userId: user.id, data })).unwrap();
            return { success: true, message: 'Cập nhật hồ sơ thành công!' };
        } catch (error) {
            return { success: false, message: getErrorMessage(error, 'Không thể cập nhật hồ sơ.') };
        }
    };

    const changePassword = async (oldPassword: string, newPassword: string): Promise<AuthResult> => {
        try {
            if (!user) throw new Error('Vui lòng đăng nhập lại.');
            await dispatch(changeUserPassword({ userId: user.id, oldPassword, newPassword })).unwrap();
            return { success: true, message: 'Đổi mật khẩu thành công!' };
        } catch (error) {
            return { success: false, message: getErrorMessage(error, 'Không thể đổi mật khẩu.') };
        }
    };

    const logout = async () => {
        dispatch(logoutUser());
    };

    const openLoginModal = (mode?: AuthModalMode) => dispatch(openLoginModalAction(mode));
    const closeLoginModal = () => dispatch(closeLoginModalAction());
    const setAuthModalMode = (mode: AuthModalMode) => dispatch(setAuthModalModeAction(mode));

    return (
        <AuthContext.Provider value={{
            user,
            isLoggedIn: !!user,
            isAuthLoading,
            login,
            quickLogin,
            register,
            logout,
            updateProfile,
            changePassword,
            isLoginModalOpen,
            authModalMode,
            openLoginModal,
            closeLoginModal,
            setAuthModalMode,
        }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) throw new Error('useAuth phải được dùng bên trong AuthProvider');
    return context;
}
