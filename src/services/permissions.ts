export type UserRole = 'viewer' | 'customer' | 'content-manager';
export type Permission = 'browse-catalog' | 'use-cart' | 'place-order' | 'manage-catalog' | 'manage-content';

const permissionsByRole: Record<UserRole, Permission[]> = {
    viewer: ['browse-catalog'],
    customer: ['browse-catalog', 'use-cart', 'place-order'],
    'content-manager': ['browse-catalog', 'use-cart', 'place-order', 'manage-catalog', 'manage-content'],
};

export function hasPermission(role: string | null | undefined, permission: Permission): boolean {
    const normalizedRole = role as UserRole;
    return permissionsByRole[normalizedRole]?.includes(permission) ?? false;
}

export function getRoleLabel(role: string | null | undefined): string {
    if (role === 'content-manager') return 'Nhân viên nội dung';
    if (role === 'viewer') return 'Khách chỉ xem';
    return 'Khách hàng';
}
