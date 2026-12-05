import { callFakeApi, readCollection, writeCollection, type FakeRecord } from './fakeApi';

export interface AddressItem extends FakeRecord {
    id: string;
    userId: string;
    fullName: string;
    phone: string;
    province: string;
    district: string;
    ward: string;
    streetAddress: string;
    isDefault: boolean;
}

export async function getUserAddresses(userId: string): Promise<AddressItem[]> {
    if (!userId) return [];
    const saved = readCollection<AddressItem>('addresses');
    const legacyRaw = localStorage.getItem('bikeshop_addresses');
    if (saved.filter((address) => address.userId === userId).length === 0 && legacyRaw) {
        try {
            const legacy = JSON.parse(legacyRaw) as AddressItem[];
            const forUser = Array.isArray(legacy) ? legacy.filter((address) => address.userId === userId) : [];
            if (forUser.length > 0) {
                writeCollection('addresses', [...saved, ...forUser]);
                localStorage.setItem('bikeshop_addresses', JSON.stringify(legacy.filter((address) => address.userId !== userId)));
            }
        } catch (error) {
            console.warn('Chưa thể chuyển sổ địa chỉ cũ sang Fake API:', error);
        }
    }
    return callFakeApi(readCollection<AddressItem>('addresses').filter((address) => address.userId === userId), 100);
}

export async function getDefaultAddress(userId?: string | null): Promise<AddressItem | null> {
    if (!userId) return null;
    const userAddresses = await getUserAddresses(userId);
    if (userAddresses.length === 0) return null;
    return userAddresses.find((addr) => addr.isDefault) || userAddresses[0];
}

export function formatFullAddress(addr: AddressItem): string {
    const parts = [addr.streetAddress, addr.ward, addr.district, addr.province].filter(Boolean);
    return parts.join(', ');
}

export async function saveAddress(
    userId: string,
    data: Omit<AddressItem, 'id' | 'userId' | 'isDefault'> & { isDefault?: boolean },
    editId?: string
): Promise<AddressItem> {
    if (!userId) throw new Error('Vui lòng đăng nhập để lưu địa chỉ.');
    if (!data.fullName.trim()) throw new Error('Họ và tên không được để trống.');
    if (!data.phone.trim()) throw new Error('Số điện thoại không được để trống.');
    if (!data.streetAddress.trim()) throw new Error('Địa chỉ cụ thể không được để trống.');

    const existingUserAddrs = await getUserAddresses(userId);
    const shouldBeDefault = data.isDefault || existingUserAddrs.length === 0;
    if (shouldBeDefault) {
        const addresses = readCollection<AddressItem>('addresses');
        writeCollection('addresses', addresses.map((address) => address.userId === userId && address.id !== editId
            ? { ...address, isDefault: false }
            : address));
    }

    const addressData = {
        userId,
        fullName: data.fullName.trim(),
        phone: data.phone.trim(),
        province: data.province.trim(),
        district: data.district.trim(),
        ward: data.ward.trim(),
        streetAddress: data.streetAddress.trim(),
        isDefault: shouldBeDefault,
    };
    if (editId) {
        const existing = existingUserAddrs.find((address) => address.id === editId);
        if (!existing) throw new Error('Không tìm thấy địa chỉ để cập nhật.');
        const savedItem = { ...existing, ...addressData };
        writeCollection('addresses', readCollection<AddressItem>('addresses').map((address) => address.id === editId ? savedItem : address));
        return callFakeApi(savedItem, 100);
    }
    const savedItem: AddressItem = { id: `addr-${crypto.randomUUID()}`, ...addressData };
    writeCollection('addresses', [...readCollection<AddressItem>('addresses'), savedItem]);
    return callFakeApi(savedItem, 100);
}

export async function deleteAddress(userId: string, addressId: string): Promise<void> {
    const all = await getUserAddresses(userId);
    const target = all.find((address) => address.id === addressId);
    if (!target) return;
    const allAddresses = readCollection<AddressItem>('addresses');
    let updated = all.filter((address) => address.id !== addressId);
    if (target.isDefault) {
        const replacement = updated.find((address) => address.userId === userId);
        if (replacement) updated = updated.map((address) => address.id === replacement.id ? { ...address, isDefault: true } : address);
    }
    const remainingIds = new Set(updated.map((address) => address.id));
    writeCollection('addresses', allAddresses
        .filter((address) => address.userId !== userId || remainingIds.has(address.id))
        .map((address) => address.userId === userId
            ? updated.find((savedAddress) => savedAddress.id === address.id) ?? address
            : address));
    await callFakeApi(undefined, 100);
}

export async function setDefaultAddress(userId: string, addressId: string): Promise<void> {
    const all = await getUserAddresses(userId);
    if (!all.some((address) => address.id === addressId)) throw new Error('Không tìm thấy địa chỉ.');
    writeCollection('addresses', readCollection<AddressItem>('addresses').map((address) => address.userId === userId
        ? { ...address, isDefault: address.id === addressId }
        : address));
    await callFakeApi(undefined, 100);
}
