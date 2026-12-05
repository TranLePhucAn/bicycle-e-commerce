export type FakeCollection = 'bikes' | 'users' | 'addresses' | 'carts' | 'orders' | 'favorites' | 'reviews' | 'returnRequests' | 'notifications' | 'contacts';
export interface FakeRecord { id: string; [key: string]: unknown }

const STORAGE_PREFIX = 'bike_fake_';
const DEFAULT_DELAY = 120;

export function callFakeApi<T>(result: T, delayMs = DEFAULT_DELAY, failRate = 0): Promise<T> {
    return new Promise((resolve, reject) => {
        setTimeout(() => {
            if (failRate > 0 && Math.random() < failRate) {
                reject(new Error('Không kết nối được máy chủ, thử lại sau.'));
                return;
            }
            resolve(result);
        }, delayMs);
    });
}

export function readCollection<T extends FakeRecord>(name: FakeCollection, initial: T[] = []): T[] {
    const key = `${STORAGE_PREFIX}${name}`;
    const stored = localStorage.getItem(key);
    if (stored === null) {
        writeCollection(name, initial);
        return initial;
    }

    try {
        const records = JSON.parse(stored);
        if (!Array.isArray(records)) throw new Error('Dữ liệu phải là một danh sách.');
        return records as T[];
    } catch {
        throw new Error(`Dữ liệu Fake API "${name}" không hợp lệ.`);
    }
}

export function writeCollection<T extends FakeRecord>(name: FakeCollection, records: T[]): void {
    try {
        localStorage.setItem(`${STORAGE_PREFIX}${name}`, JSON.stringify(records));
    } catch (error) {
        throw new Error(error instanceof Error ? `Không thể lưu dữ liệu "${name}": ${error.message}` : `Không thể lưu dữ liệu "${name}".`);
    }
}

export async function getCollection<T extends FakeRecord>(name: FakeCollection, initial: T[] = []): Promise<T[]> {
    return callFakeApi(readCollection(name, initial), DEFAULT_DELAY);
}

export async function getRecord<T extends FakeRecord>(name: FakeCollection, id: string, initial: T[] = []): Promise<T | null> {
    const record = readCollection(name, initial).find((item) => item.id === id) ?? null;
    return callFakeApi(record, DEFAULT_DELAY);
}

export async function createRecord<T extends FakeRecord>(name: FakeCollection, record: T, initial: T[] = []): Promise<T> {
    const records = readCollection(name, initial);
    if (records.some((item) => item.id === record.id)) throw new Error(`Mã "${record.id}" đã tồn tại.`);
    writeCollection(name, [...records, record]);
    return callFakeApi(record, DEFAULT_DELAY);
}

export async function updateRecord<T extends FakeRecord>(name: FakeCollection, id: string, changes: Partial<T>, initial: T[] = []): Promise<T> {
    const records = readCollection(name, initial);
    const index = records.findIndex((item) => item.id === id);
    if (index < 0) throw new Error(`Không tìm thấy dữ liệu mã "${id}".`);
    const updated = { ...records[index], ...changes, id } as T;
    records[index] = updated;
    writeCollection(name, records);
    return callFakeApi(updated, DEFAULT_DELAY);
}

export async function deleteRecord<T extends FakeRecord>(name: FakeCollection, id: string, initial: T[] = []): Promise<void> {
    const records = readCollection(name, initial);
    if (!records.some((item) => item.id === id)) return;
    writeCollection(name, records.filter((item) => item.id !== id));
    await callFakeApi(undefined, DEFAULT_DELAY);
}