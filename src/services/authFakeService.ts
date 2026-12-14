import { createRecord, readCollection, updateRecord, type FakeRecord } from './fakeApi';

export interface StoredUser extends FakeRecord {
    id: string;
    name: string;
    email: string;
    password: string;
    role: string;
    phone?: string;
    createdAt?: string;
}

export type PublicUser = Omit<StoredUser, 'password'>;

const CURRENT_USER_KEY = 'current_user';
const REMEMBER_LOGIN_KEY = 'bikeshop_remember_login';
const RESET_CODE_KEY = 'bikeshop_password_reset';
const initialUsers: StoredUser[] = [
    { id: 'usr-default-01', name: 'Trần Lê Phúc An', email: 'an.tran@example.com', password: 'password123', role: 'customer', createdAt: '2026-01-01T00:00:00.000Z' },
    { id: 'usr-default-02', name: 'Khách hàng Demo', email: 'demo@bikeshop.vn', password: 'password123', role: 'customer', createdAt: '2026-01-01T00:00:00.000Z' },
    { id: 'usr-viewer-01', name: 'Tài khoản chỉ xem', email: 'viewer@bikeshop.vn', password: 'password123', role: 'viewer', createdAt: '2026-01-01T00:00:00.000Z' },
    { id: 'usr-content-01', name: 'Nhân viên nội dung', email: 'content@bikeshop.vn', password: 'password123', role: 'content-manager', createdAt: '2026-01-01T00:00:00.000Z' },
];

export function toPublicUser(user: StoredUser): PublicUser {
    const publicUser: PublicUser = { ...user };
    delete (publicUser as Partial<StoredUser>).password;
    return publicUser;
}

function getUsers(): StoredUser[] {
    return readCollection<StoredUser>('users', initialUsers);
}

export async function findUserByEmail(email: string): Promise<StoredUser | null> {
    const normalizedEmail = email.trim().toLowerCase();
    return getUsers().find((user) => user.email.toLowerCase() === normalizedEmail) ?? null;
}

export async function findUserById(id: string): Promise<StoredUser | null> {
    return getUsers().find((user) => user.id === id) ?? null;
}

export async function createUser(data: { name: string; email: string; password: string }): Promise<PublicUser> {
    const email = data.email.trim().toLowerCase();
    if (await findUserByEmail(email)) throw new Error('Email này đã được đăng ký.');

    const user: StoredUser = {
        id: `usr-${crypto.randomUUID()}`,
        name: data.name.trim(),
        email,
        password: data.password,
        role: 'customer',
        phone: '',
        createdAt: new Date().toISOString(),
    };
    await createRecord('users', user, initialUsers);
    return toPublicUser(user);
}

export async function authenticateUser(email: string, password: string): Promise<PublicUser> {
    const account = await findUserByEmail(email);
    if (!account || account.password !== password) throw new Error('Email hoặc mật khẩu không chính xác.');
    return toPublicUser(account);
}

export async function updateStoredUser(id: string, changes: Partial<StoredUser>): Promise<PublicUser> {
    const updated = await updateRecord<StoredUser>('users', id, changes, initialUsers);
    return toPublicUser(updated);
}

export function readCurrentUser(): PublicUser | null {
    try {
        const raw = localStorage.getItem(CURRENT_USER_KEY) || sessionStorage.getItem(CURRENT_USER_KEY);
        if (!raw) return null;
        const user = JSON.parse(raw) as Partial<StoredUser> | null;
        if (!user || typeof user !== 'object' || !user.id || !user.email) return null;
        delete user.password;
        return user as PublicUser;
    } catch {
        return null;
    }
}

export function saveCurrentUser(user: PublicUser | null, remember = true): void {
    try {
        if (!user) {
            localStorage.removeItem(CURRENT_USER_KEY);
            sessionStorage.removeItem(CURRENT_USER_KEY);
            return;
        }
        const serialized = JSON.stringify(user);
        if (remember) {
            localStorage.setItem(CURRENT_USER_KEY, serialized);
            sessionStorage.removeItem(CURRENT_USER_KEY);
        } else {
            sessionStorage.setItem(CURRENT_USER_KEY, serialized);
            localStorage.removeItem(CURRENT_USER_KEY);
        }
    } catch (error) {
        console.warn('Không thể lưu phiên tài khoản hiện tại:', error);
    }
}

export function readRememberedLogin(): { email: string; remember: boolean } {
    try {
        const raw = localStorage.getItem(REMEMBER_LOGIN_KEY);
        if (!raw) return { email: '', remember: true };
        const parsed = JSON.parse(raw) as { email?: unknown; remember?: unknown } | null;
        return {
            email: typeof parsed?.email === 'string' ? parsed.email : '',
            remember: parsed?.remember !== false,
        };
    } catch {
        return { email: '', remember: true };
    }
}

export function saveRememberedLogin(email: string, remember: boolean): void {
    try {
        if (remember && email.trim()) {
            localStorage.setItem(REMEMBER_LOGIN_KEY, JSON.stringify({ email: email.trim(), remember: true }));
        } else {
            localStorage.setItem(REMEMBER_LOGIN_KEY, JSON.stringify({ email: '', remember: false }));
        }
    } catch {
        // Ignore storage errors when saving login preference.
    }
}

export async function importLegacyUsers(): Promise<void> {
    const rawUsers = localStorage.getItem('bikeshop_users');
    if (!rawUsers) {
        getUsers();
        return;
    }

    try {
        const legacyUsers = JSON.parse(rawUsers);
        if (!Array.isArray(legacyUsers)) return;
        for (const legacy of legacyUsers) {
            if (!legacy?.email || !legacy?.password || await findUserByEmail(legacy.email)) continue;
            const user: StoredUser = {
                id: legacy.id || `usr-${crypto.randomUUID()}`,
                name: legacy.name || 'Khách hàng',
                email: String(legacy.email).trim().toLowerCase(),
                password: legacy.password,
                role: 'customer',
                phone: legacy.phone || '',
                createdAt: legacy.createdAt || new Date().toISOString(),
            };
            await createRecord('users', user, initialUsers);
        }
        localStorage.removeItem('bikeshop_users');
    } catch (error) {
        console.warn('Chưa thể chuyển tài khoản cũ sang Fake API:', error);
    }
}

export async function requestPasswordReset(email: string): Promise<string> {
    const account = await findUserByEmail(email);
    if (!account) throw new Error('Không tìm thấy tài khoản với email này.');
    const code = String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0');
    sessionStorage.setItem(RESET_CODE_KEY, JSON.stringify({ email: account.email, code, expiresAt: Date.now() + 10 * 60_000 }));
    return code;
}

export async function resetStoredPassword(email: string, code: string, newPassword: string): Promise<void> {
    let saved: { email: string; code: string; expiresAt: number } | null = null;
    try {
        saved = JSON.parse(sessionStorage.getItem(RESET_CODE_KEY) || 'null');
    } catch {
        saved = null;
    }
    if (!saved || saved.email !== email.trim().toLowerCase() || saved.code !== code.trim() || saved.expiresAt < Date.now()) {
        throw new Error('Mã xác nhận không đúng hoặc đã hết hạn.');
    }
    const account = await findUserByEmail(email);
    if (!account) throw new Error('Không tìm thấy tài khoản.');
    await updateStoredUser(account.id, { password: newPassword });
    sessionStorage.removeItem(RESET_CODE_KEY);
}
