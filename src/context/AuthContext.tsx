import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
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
}

interface AuthContextValue {
    user: User | null;
    isLoggedIn: boolean;
    isAuthLoading: boolean;
    login: (email: string, password: string) => Promise<AuthResult>;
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

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [isAuthLoading, setIsAuthLoading] = useState(true);
    const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
    const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('login');
    const hasLoadedSession = useRef(false);

    const loadCurrentUser = useCallback(async () => {
        try {
            await importLegacyUsers();
            const savedUser = readCurrentUser();
            if (!savedUser) return;
            const account = await findUserById(savedUser.id);
            if (!account) {
                saveCurrentUser(null);
                return;
            }
            const currentUser = { ...savedUser, name: account.name, email: account.email, phone: account.phone, role: account.role };
            setUser(currentUser);
            saveCurrentUser(currentUser);
        } catch (error) {
            console.error('Không thể kiểm tra phiên đăng nhập:', error);
            saveCurrentUser(null);
        } finally {
            setIsAuthLoading(false);
        }
    }, []);

    useEffect(() => {
        if (hasLoadedSession.current) return;
        hasLoadedSession.current = true;
        loadCurrentUser();
    }, [loadCurrentUser]);

    const login = async (email: string, password: string): Promise<AuthResult> => {
        try {
            const signedIn = await authenticateUser(email, password);
            setUser(signedIn);
            saveCurrentUser(signedIn);
            setIsLoginModalOpen(false);
            return { success: true, message: `Chào mừng trở lại, ${signedIn.name}!` };
        } catch (error) {
            return {
                success: false,
                message: error instanceof Error ? error.message : 'Không thể đăng nhập.',
            };
        }
    };

    const register = async (userData: { name: string; email: string; password: string }): Promise<AuthResult> => {
        try {
            const created = await createUser(userData);
            setUser(created);
            saveCurrentUser(created);
            setIsLoginModalOpen(false);
            return { success: true, message: `Chúc mừng ${created.name}! Bạn đã đăng ký thành công.` };
        } catch (error) {
            return {
                success: false,
                message: error instanceof Error ? error.message : 'Không thể đăng ký tài khoản.',
            };
        }
    };

    const quickLogin = async (): Promise<AuthResult> => {
        try {
            const demoUser = await authenticateUser('an.tran@example.com', 'password123');
            setUser(demoUser);
            saveCurrentUser(demoUser);
            setIsLoginModalOpen(false);
            return { success: true, message: `Chào mừng trở lại, ${demoUser.name}!` };
        } catch (error) {
            return {
                success: false,
                message: error instanceof Error ? error.message : 'Không thể đăng nhập tài khoản demo.',
            };
        }
    };

    const updateProfile = async (data: { name: string; phone?: string }): Promise<AuthResult> => {
        try {
            if (!user) throw new Error('Vui lòng đăng nhập lại.');
            const updated = await updateStoredUser(user.id, data);
            setUser(updated);
            saveCurrentUser(updated);
            return { success: true, message: 'Cập nhật hồ sơ thành công!' };
        } catch (error) {
            return { success: false, message: error instanceof Error ? error.message : 'Không thể cập nhật hồ sơ.' };
        }
    };

    const changePassword = async (oldPassword: string, newPassword: string): Promise<AuthResult> => {
        try {
            if (!user) throw new Error('Vui lòng đăng nhập lại.');
            const account = await findUserById(user.id);
            if (!account) throw new Error('Không tìm thấy tài khoản.');
            if (account.password !== oldPassword) throw new Error('Mật khẩu hiện tại không đúng.');
            await updateStoredUser(user.id, { password: newPassword });
            return { success: true, message: 'Đổi mật khẩu thành công!' };
        } catch (error) {
            return { success: false, message: error instanceof Error ? error.message : 'Không thể đổi mật khẩu.' };
        }
    };

    const logout = async () => {
        setUser(null);
        saveCurrentUser(null);
    };

    const openLoginModal = (mode?: AuthModalMode) => {
        setAuthModalMode(mode === 'register' ? 'register' : 'login');
        setIsLoginModalOpen(true);
    };

    const closeLoginModal = () => setIsLoginModalOpen(false);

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
