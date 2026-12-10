import { createServer } from 'node:http';
import { createHmac, randomBytes, randomInt, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const scrypt = promisify(scryptCallback);
const serverDirectory = dirname(fileURLToPath(import.meta.url));
const storePath = join(serverDirectory, 'data', 'store.json');
const bikesPath = join(serverDirectory, '..', 'src', 'data', 'bikes.json');
const projectDirectory = join(serverDirectory, '..');
const distDirectory = resolve(projectDirectory, 'dist');
const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.webp': 'image/webp',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.txt': 'text/plain; charset=utf-8',
};
const sessions = new Map();
const passwordResetRequests = new Map();
const sessionCookie = 'bikeshop_session';
const sessionDuration = 30 * 24 * 60 * 60 * 1000;

class ApiError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

let store;

async function loadEnvironment() {
    try {
        const lines = (await readFile(join(projectDirectory, '.env'), 'utf8')).split(/\r?\n/);
        for (const line of lines) {
            const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
            if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
        }
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }
}

function getVnPayConfig() {
    const config = {
        tmnCode: process.env.VNPAY_TMN_CODE,
        hashSecret: process.env.VNPAY_HASH_SECRET,
        returnUrl: process.env.VNPAY_RETURN_URL,
        frontendUrl: process.env.VNPAY_FRONTEND_URL || 'http://localhost:5173/',
        paymentUrl: process.env.VNPAY_PAYMENT_URL || 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
    };
    if (!config.tmnCode || !config.hashSecret || !config.returnUrl) {
        throw new ApiError(503, 'Chưa cấu hình thông tin VNPay sandbox trên máy chủ.');
    }
    return config;
}

function getRequestFrontendOrigin(request) {
    const candidate = request.headers.origin || request.headers.referer;
    if (typeof candidate !== 'string') return null;
    try {
        const parsed = new URL(candidate);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            return parsed.origin;
        }
    } catch {
        return null;
    }
    return null;
}

function getVnPayHashData(parameters) {
    const values = Object.entries(parameters)
        .filter(([key, value]) => key.startsWith('vnp_') && key !== 'vnp_SecureHash' && key !== 'vnp_SecureHashType' && value !== undefined && value !== null && value !== '')
        .sort(([first], [second]) => first.localeCompare(second));
    return new URLSearchParams(values.map(([key, value]) => [key, String(value)])).toString();
}

function signVnPayData(parameters, secret) {
    return createHmac('sha512', secret).update(getVnPayHashData(parameters), 'utf8').digest('hex');
}

function isValidVnPaySignature(parameters, secret) {
    const suppliedHash = String(parameters.vnp_SecureHash || '').toLowerCase();
    const expectedHash = signVnPayData(parameters, secret);
    const supplied = Buffer.from(suppliedHash, 'hex');
    const expected = Buffer.from(expectedHash, 'hex');
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function getVnPayDate(date = new Date()) {
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(date);
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    return `${values.year}${values.month}${values.day}${values.hour}${values.minute}${values.second}`;
}

function getVnPayTransaction(parameters) {
    const config = getVnPayConfig();
    if (!isValidVnPaySignature(parameters, config.hashSecret) || parameters.vnp_TmnCode !== config.tmnCode) return null;
    const transaction = store.transactions.find((item) => item.txnRef === parameters.vnp_TxnRef);
    if (!transaction || Number(parameters.vnp_Amount) !== transaction.amount * 100) return null;
    return { config, transaction };
}

async function updateVnPayTransaction(parameters) {
    const result = getVnPayTransaction(parameters);
    if (!result) return null;
    const { transaction } = result;
    const successful = parameters.vnp_ResponseCode === '00' && parameters.vnp_TransactionStatus === '00';
    if (transaction.status !== 'paid') {
        transaction.status = successful ? 'paid' : 'failed';
        transaction.responseCode = String(parameters.vnp_ResponseCode || '');
        transaction.transactionNo = String(parameters.vnp_TransactionNo || '');
        transaction.bankCode = String(parameters.vnp_BankCode || '');
        transaction.paidAt = successful ? new Date().toISOString() : null;
        await saveStore();
    }
    return { ...result, successful: transaction.status === 'paid' };
}

async function recordVnPayReturn(parameters) {
    if (process.env.VNPAY_REQUIRE_IPN === 'true') {
        const result = getVnPayTransaction(parameters);
        if (!result) return null;
        const { transaction } = result;
        const failed = parameters.vnp_ResponseCode !== '00' || parameters.vnp_TransactionStatus !== '00';
        if (failed && transaction.status === 'pending') {
            transaction.status = 'failed';
            transaction.responseCode = String(parameters.vnp_ResponseCode || '');
            await saveStore();
        }
        return result;
    }
    return updateVnPayTransaction(parameters);
}

async function hashPassword(password, salt = randomBytes(16).toString('hex')) {
    const hash = await scrypt(password, salt, 64);
    return { salt, hash: hash.toString('hex') };
}

async function initializeStore() {
    try {
        store = JSON.parse(await readFile(storePath, 'utf8'));
        if (!Array.isArray(store.bikes) || !Array.isArray(store.users)
            || !Array.isArray(store.orders) || !store.carts || typeof store.carts !== 'object' || Array.isArray(store.carts)) {
            throw new Error('Dữ liệu server/data/store.json không đúng cấu trúc.');
        }
        if (!Array.isArray(store.transactions)) store.transactions = [];
        const seedBikes = JSON.parse(await readFile(bikesPath, 'utf8'));
        let addedBike = false;
        for (const seedBike of seedBikes) {
            if (!store.bikes.some((item) => item.id === seedBike.id)) {
                store.bikes.push(seedBike);
                addedBike = true;
            }
        }
        if (addedBike) await saveStore();
        return;
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }

    const bikes = JSON.parse(await readFile(bikesPath, 'utf8'));
    const demoAccounts = [
        { id: 'usr-default-01', name: 'Trần Lê Phúc An', email: 'an.tran@example.com', password: 'password123', role: 'Thành viên VIP' },
        { id: 'usr-default-02', name: 'Khách hàng Demo', email: 'demo@bikeshop.vn', password: 'password123', role: 'Khách hàng thân thiết' },
    ];
    const users = await Promise.all(demoAccounts.map(async (account) => {
        const { salt, hash } = await hashPassword(account.password);
        return {
            id: account.id,
            name: account.name,
            email: account.email,
            role: account.role,
            createdAt: new Date().toISOString(),
            passwordSalt: salt,
            passwordHash: hash,
        };
    }));

    store = { bikes, users, carts: {}, orders: [], transactions: [] };
    await saveStore();
}

async function saveStore() {
    await mkdir(dirname(storePath), { recursive: true });
    const tempPath = `${storePath}.tmp`;
    await writeFile(tempPath, JSON.stringify(store, null, 2), 'utf8');
    await rename(tempPath, storePath);
}

function send(response, status, data, headers = {}) {
    response.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        ...headers,
    });
    response.end(JSON.stringify(data));
}

async function readBody(request) {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
        size += chunk.length;
        if (size > 1024 * 1024) throw new ApiError(413, 'Nội dung gửi lên quá lớn.');
        chunks.push(chunk);
    }
    if (!size) return {};
    try {
        return JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
        throw new ApiError(400, 'Dữ liệu JSON gửi lên không hợp lệ.');
    }
}

function getCookie(request, name) {
    const cookieHeader = request.headers.cookie || '';
    const cookie = cookieHeader.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
    return cookie ? decodeURIComponent(cookie.slice(name.length + 1)) : '';
}

function getSessionUser(request) {
    const token = getCookie(request, sessionCookie);
    const session = sessions.get(token);
    if (!session || session.expiresAt < Date.now()) {
        if (token) sessions.delete(token);
        return null;
    }
    return store.users.find((user) => user.id === session.userId) || null;
}

function getCartOwner(request, user) {
    if (user) return `user:${user.id}`;
    const guestId = request.headers['x-guest-id'];
    if (typeof guestId !== 'string' || !/^[a-zA-Z0-9_-]{8,100}$/.test(guestId)) {
        throw new ApiError(400, 'Thiếu mã giỏ hàng khách.');
    }
    return `guest:${guestId}`;
}

function mergeGuestCart(request, user) {
    const guestId = request.headers['x-guest-id'];
    if (typeof guestId !== 'string' || !/^[a-zA-Z0-9_-]{8,100}$/.test(guestId)) return false;

    const guestOwner = `guest:${guestId}`;
    const userOwner = `user:${user.id}`;
    const guestCart = store.carts[guestOwner] || [];
    if (guestCart.length === 0) return false;

    const userCart = store.carts[userOwner] || [];
    for (const guestLine of guestCart) {
        const bike = store.bikes.find((item) => item.id === guestLine.id);
        if (!bike) continue;
        const existing = userCart.find((item) => item.id === guestLine.id);
        const quantity = Math.min(bike.stock, (existing?.quantity || 0) + guestLine.quantity);
        if (existing) existing.quantity = quantity;
        else userCart.push({ id: guestLine.id, quantity });
    }

    store.carts[userOwner] = userCart;
    delete store.carts[guestOwner];
    return true;
}

function publicUser(user) {
    return {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt,
    };
}

function getCartItems(owner) {
    const lines = store.carts[owner] || [];
    return lines.flatMap((line) => {
        const bike = store.bikes.find((item) => item.id === line.id);
        return bike ? [{ ...bike, quantity: line.quantity }] : [];
    });
}

function getOrderStatus(order, now = Date.now()) {
    if (order.status === 'Đã hủy') return 'Đã hủy';
    if (order.demoStatus) return order.demoStatus;

    const createdAt = Date.parse(order.createdAt);
    if (!Number.isFinite(createdAt)) return 'Chờ xác nhận';

    const elapsed = Math.max(0, now - createdAt);
    if (elapsed >= 24 * 60 * 60 * 1000) return 'Giao hàng thành công';
    if (elapsed >= 60 * 60 * 1000) return 'Đang vận chuyển';
    if (elapsed >= 60 * 1000) return 'Đang chuẩn bị';
    return 'Chờ xác nhận';
}

function sessionCookieHeader(token, clear = false) {
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    if (clear) return `${sessionCookie}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`;
    return `${sessionCookie}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${sessionDuration / 1000}${secure}`;
}

async function serveFrontend(request, response, requestPath) {
    let decodedPath;
    try {
        decodedPath = decodeURIComponent(requestPath);
    } catch {
        response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('Đường dẫn không hợp lệ.');
        return;
    }

    const relativePath = decodedPath.replace(/^\/+/, '');
    const candidatePath = resolve(distDirectory, relativePath || 'index.html');
    const isInsideDist = candidatePath === distDirectory || candidatePath.startsWith(`${distDirectory}${sep}`);
    if (!isInsideDist) {
        response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('Forbidden');
        return;
    }

    const sendFile = async (filePath, cacheControl) => {
        const content = await readFile(filePath);
        const contentType = MIME_TYPES[extname(filePath).toLowerCase()] || 'application/octet-stream';
        response.writeHead(200, {
            'Content-Type': contentType,
            'Cache-Control': cacheControl,
        });
        if (request.method === 'HEAD') response.end();
        else response.end(content);
    };

    try {
        const info = await stat(candidatePath);
        if (info.isFile()) {
            const cacheControl = candidatePath.endsWith(`${sep}index.html`)
                ? 'no-cache'
                : 'public, max-age=31536000, immutable';
            await sendFile(candidatePath, cacheControl);
            return;
        }
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }

    if (decodedPath.startsWith('/assets/') || extname(decodedPath)) {
        response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('Not Found');
        return;
    }

    const fallbackIndex = join(distDirectory, 'index.html');
    try {
        await sendFile(fallbackIndex, 'no-cache');
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        response.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        response.end(
            '<!doctype html><html lang="vi"><meta charset="utf-8"><title>BikeShop</title>'
            + '<body style="font-family:sans-serif;max-width:560px;margin:48px auto;padding:0 16px;">'
            + '<h2>Chưa có bản build giao diện (<code>dist/</code>)</h2>'
            + '<p>Nếu bạn đang chạy dev, hãy mở <a href="http://localhost:5173/">http://localhost:5173/</a>.</p>'
            + '<p>Hoặc chạy <code>npm run build</code> rồi tải lại trang này.</p></body></html>'
        );
    }
}

async function handleRequest(request, response) {
    const url = new URL(request.url, 'http://localhost');
    const path = url.pathname;
    const method = request.method || 'GET';

    if ((method === 'GET' || method === 'HEAD') && path !== '/api' && !path.startsWith('/api/')) {
        await serveFrontend(request, response, path);
        return;
    }

    const user = getSessionUser(request);

    if (method === 'GET' && path === '/api/health') {
        send(response, 200, { ok: true });
        return;
    }

    if (method === 'POST' && path === '/api/payments/vnpay/create') {
        const config = getVnPayConfig();
        const body = await readBody(request);
        const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
        const requestedItems = Array.isArray(body.items) ? body.items : [];
        const couponCode = typeof body.couponCode === 'string' ? body.couponCode.trim().toUpperCase() : '';
        const deliveryMethod = body.deliveryMethod;
        if (!/^[a-zA-Z0-9_-]{1,100}$/.test(orderId) || requestedItems.length === 0
            || !['standard', 'express'].includes(deliveryMethod)
            || (couponCode && !['BIKE10', 'FREESHIP'].includes(couponCode))) {
            send(response, 400, { error: 'Thông tin đơn hàng thanh toán chưa hợp lệ.' });
            return;
        }

        let subtotal = 0;
        const quantities = new Map();
        for (const item of requestedItems) {
            const bikeId = typeof item?.id === 'string' ? item.id : '';
            const quantity = item?.quantity;
            const bike = store.bikes.find((candidate) => candidate.id === bikeId);
            const totalQuantity = (quantities.get(bikeId) || 0) + quantity;
            if (!bike || !Number.isSafeInteger(quantity) || quantity < 1 || totalQuantity > bike.stock) {
                send(response, 409, { error: `Sản phẩm ${bikeId || 'đã chọn'} không còn đủ tồn kho.` });
                return;
            }
            quantities.set(bikeId, totalQuantity);
            subtotal += bike.price * quantity;
        }
        const discount = couponCode === 'BIKE10' ? Math.round(subtotal * 0.1) : 0;
        const shipping = couponCode === 'FREESHIP' ? 0 : (deliveryMethod === 'express' ? 300000 : 150000);
        const amount = Math.max(0, subtotal - discount + shipping);
        if (!Number.isSafeInteger(amount) || amount < 5000 || amount * 100 > 999999999999
            || !Number.isSafeInteger(body.displayedTotal) || body.displayedTotal !== amount) {
            send(response, 409, { error: 'Tổng tiền thanh toán không khớp với giá sản phẩm hiện tại.' });
            return;
        }

        const txnRef = `${Date.now()}${randomInt(10000, 99999)}`;
        const createdAt = new Date();
        const expiresAt = new Date(createdAt.getTime() + 15 * 60 * 1000);
        const clientOrigin = getRequestFrontendOrigin(request);
        const frontendUrl = clientOrigin ? `${clientOrigin}/` : config.frontendUrl;
        const isLocalReturn = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(config.returnUrl);
        const isLocalOrigin = Boolean(clientOrigin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(clientOrigin));
        const effectiveReturnUrl = isLocalReturn && isLocalOrigin
            ? `${clientOrigin}/api/payments/vnpay/return`
            : config.returnUrl;
        const transaction = { txnRef, orderId, amount, status: 'pending', frontendUrl, createdAt: createdAt.toISOString() };
        store.transactions.push(transaction);
        await saveStore();

        const parameters = {
            vnp_Version: '2.1.0',
            vnp_Command: 'pay',
            vnp_TmnCode: config.tmnCode,
            vnp_Amount: String(amount * 100),
            vnp_CurrCode: 'VND',
            vnp_TxnRef: txnRef,
            vnp_OrderInfo: `Thanh toan don hang ${orderId}`,
            vnp_OrderType: 'other',
            vnp_Locale: 'vn',
            vnp_ReturnUrl: effectiveReturnUrl,
            vnp_IpAddr: String(request.headers['x-forwarded-for'] || request.socket.remoteAddress || '127.0.0.1').split(',')[0].trim().replace(/^::ffff:/, ''),
            vnp_CreateDate: getVnPayDate(createdAt),
            vnp_ExpireDate: getVnPayDate(expiresAt),
        };
        const query = new URLSearchParams(Object.entries(parameters).sort(([first], [second]) => first.localeCompare(second)));
        query.set('vnp_SecureHash', signVnPayData(parameters, config.hashSecret));
        send(response, 200, { paymentUrl: `${config.paymentUrl}?${query.toString()}`, txnRef, amount });
        return;
    }

    if (method === 'GET' && path === '/api/payments/vnpay/return') {
        const parameters = Object.fromEntries(url.searchParams.entries());
        const result = await recordVnPayReturn(parameters);
        const config = result?.config || getVnPayConfig();
        const returnUrl = new URL(result?.transaction?.frontendUrl || config.frontendUrl);
        returnUrl.searchParams.set('payment_result', result ? 'vnpay' : 'error');
        if (result) returnUrl.searchParams.set('txnRef', result.transaction.txnRef);
        response.writeHead(302, { Location: returnUrl.toString(), 'Cache-Control': 'no-store' });
        response.end();
        return;
    }

    if (method === 'GET' && path === '/api/payments/vnpay/ipn') {
        const parameters = Object.fromEntries(url.searchParams.entries());
        const result = await updateVnPayTransaction(parameters);
        if (!result) {
            send(response, 200, { RspCode: '97', Message: 'Invalid signature or transaction.' });
            return;
        }
        send(response, 200, { RspCode: '00', Message: 'Confirm Success' });
        return;
    }

    if (method === 'GET' && path === '/api/payments/vnpay/status') {
        const txnRef = url.searchParams.get('txnRef');
        const transaction = store.transactions.find((item) => item.txnRef === txnRef);
        if (!transaction) {
            send(response, 404, { error: 'Không tìm thấy giao dịch VNPay.' });
            return;
        }
        send(response, 200, {
            txnRef: transaction.txnRef,
            orderId: transaction.orderId,
            amount: transaction.amount,
            status: transaction.status,
            responseCode: transaction.responseCode || null,
        });
        return;
    }

    if (method === 'GET' && path === '/api/bikes') {
        send(response, 200, { bikes: store.bikes });
        return;
    }

    if (method === 'POST' && path === '/api/bikes/stock') {
        const body = await readBody(request);
        const stocks = Array.isArray(body.stocks) ? body.stocks : null;
        if (!stocks) {
            send(response, 400, { error: 'Danh sách tồn kho không hợp lệ.' });
            return;
        }
        let changed = false;
        for (const entry of stocks) {
            const bikeId = typeof entry?.id === 'string' ? entry.id : '';
            const stock = entry?.stock;
            if (!bikeId || !Number.isSafeInteger(stock) || stock < 0) continue;
            const bike = store.bikes.find((item) => item.id === bikeId);
            if (!bike) continue;
            const status = stock <= 0 ? 'Hết hàng' : stock <= 5 ? 'Sắp hết' : 'Còn hàng';
            if (bike.stock !== stock || bike.status !== status) {
                bike.stock = stock;
                bike.status = status;
                changed = true;
            }
        }
        if (changed) await saveStore();
        send(response, 200, { ok: true, bikes: store.bikes });
        return;
    }

    if (method === 'POST' && path === '/api/bikes/sync') {
        const body = await readBody(request);
        const bikes = Array.isArray(body.bikes) ? body.bikes : null;
        if (!bikes) {
            send(response, 400, { error: 'Danh sách sản phẩm đồng bộ không hợp lệ.' });
            return;
        }
        let changed = false;
        for (const entry of bikes) {
            const id = typeof entry?.id === 'string' ? entry.id.trim() : '';
            const name = typeof entry?.name === 'string' ? entry.name.trim() : '';
            const price = entry?.price;
            const stock = entry?.stock;
            if (!id || !name || !Number.isSafeInteger(price) || price < 0 || !Number.isSafeInteger(stock) || stock < 0) {
                continue;
            }
            const status = stock <= 0 ? 'Hết hàng' : stock <= 5 ? 'Sắp hết' : 'Còn hàng';
            const existing = store.bikes.find((item) => item.id === id);
            if (existing) {
                if (
                    existing.name !== name
                    || existing.price !== price
                    || existing.stock !== stock
                    || existing.status !== status
                    || (typeof entry.brand === 'string' && existing.brand !== entry.brand)
                    || (typeof entry.category === 'string' && existing.category !== entry.category)
                ) {
                    existing.name = name;
                    existing.price = price;
                    existing.stock = stock;
                    existing.status = status;
                    if (typeof entry.brand === 'string') existing.brand = entry.brand;
                    if (typeof entry.category === 'string') existing.category = entry.category;
                    changed = true;
                }
            } else {
                store.bikes.push({
                    id,
                    name,
                    brand: typeof entry.brand === 'string' ? entry.brand : '',
                    category: typeof entry.category === 'string' ? entry.category : '',
                    image: typeof entry.image === 'string' ? entry.image : 'bike01.png',
                    price,
                    stock,
                    status,
                });
                changed = true;
            }
        }
        if (changed) await saveStore();
        send(response, 200, { ok: true, bikes: store.bikes });
        return;
    }

    const bikeMatch = path.match(/^\/api\/bikes\/([^/]+)$/);
    if (method === 'GET' && bikeMatch) {
        const bike = store.bikes.find((item) => item.id === decodeURIComponent(bikeMatch[1]));
        send(response, bike ? 200 : 404, bike ? { bike } : { error: 'Không tìm thấy xe.' });
        return;
    }

    if (method === 'GET' && path === '/api/auth/me') {
        send(response, 200, { user: user ? publicUser(user) : null });
        return;
    }

    if (method === 'POST' && path === '/api/auth/import-users') {
        const body = await readBody(request);
        if (!Array.isArray(body.users) || body.users.length > 250) {
            send(response, 400, { error: 'Danh sách tài khoản cũ không hợp lệ.' });
            return;
        }
        let imported = 0;
        for (const legacyUser of body.users) {
            const name = typeof legacyUser?.name === 'string' ? legacyUser.name.trim() : '';
            const email = typeof legacyUser?.email === 'string' ? legacyUser.email.trim().toLowerCase() : '';
            const password = typeof legacyUser?.password === 'string' ? legacyUser.password : '';
            if (name.length < 2 || name.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 6 || password.length > 256) {
                continue;
            }
            if (store.users.some((account) => account.email.toLowerCase() === email)) continue;

            const { salt, hash } = await hashPassword(password);
            if (store.users.some((account) => account.email.toLowerCase() === email)) continue;
            store.users.push({
                id: `usr-${randomBytes(10).toString('hex')}`,
                name,
                email,
                role: 'Thành viên',
                createdAt: typeof legacyUser.createdAt === 'string' ? legacyUser.createdAt : new Date().toISOString(),
                passwordSalt: salt,
                passwordHash: hash,
            });
            imported += 1;
        }
        if (imported > 0) await saveStore();
        send(response, 200, { imported });
        return;
    }

    if (method === 'POST' && path === '/api/auth/register') {
        const body = await readBody(request);
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        const password = typeof body.password === 'string' ? body.password : '';
        if (name.length < 2 || name.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 6) {
            send(response, 400, { error: 'Thông tin đăng ký chưa hợp lệ.' });
            return;
        }
        if (store.users.some((account) => account.email.toLowerCase() === email)) {
            send(response, 409, { error: 'Email này đã được đăng ký.' });
            return;
        }

        const { salt, hash } = await hashPassword(password);
        if (store.users.some((account) => account.email.toLowerCase() === email)) {
            send(response, 409, { error: 'Email này đã được đăng ký.' });
            return;
        }
        const newUser = {
            id: `usr-${randomBytes(10).toString('hex')}`,
            name,
            email,
            role: 'Thành viên mới',
            createdAt: new Date().toISOString(),
            passwordSalt: salt,
            passwordHash: hash,
        };
        store.users.push(newUser);
        mergeGuestCart(request, newUser);
        await saveStore();
        const token = randomBytes(32).toString('hex');
        sessions.set(token, { userId: newUser.id, expiresAt: Date.now() + sessionDuration });
        send(response, 201, { user: publicUser(newUser) }, { 'Set-Cookie': sessionCookieHeader(token) });
        return;
    }

    if (method === 'POST' && path === '/api/auth/login') {
        const body = await readBody(request);
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        const password = typeof body.password === 'string' ? body.password : '';
        const account = store.users.find((item) => item.email.toLowerCase() === email);
        if (!account || !password) {
            send(response, 401, { error: 'Email hoặc mật khẩu không chính xác.' });
            return;
        }
        const { hash } = await hashPassword(password, account.passwordSalt);
        const expected = Buffer.from(account.passwordHash, 'hex');
        const actual = Buffer.from(hash, 'hex');
        if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
            send(response, 401, { error: 'Email hoặc mật khẩu không chính xác.' });
            return;
        }
        const token = randomBytes(32).toString('hex');
        sessions.set(token, { userId: account.id, expiresAt: Date.now() + sessionDuration });
        if (mergeGuestCart(request, account)) await saveStore();
        send(response, 200, { user: publicUser(account) }, { 'Set-Cookie': sessionCookieHeader(token) });
        return;
    }

    if (method === 'POST' && path === '/api/auth/forgot-password') {
        const body = await readBody(request);
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            send(response, 400, { error: 'Địa chỉ email không hợp lệ.' });
            return;
        }
        const account = store.users.find((item) => item.email.toLowerCase() === email);
        if (!account) {
            send(response, 404, { error: 'Không tìm thấy tài khoản với email này.' });
            return;
        }
        const code = String(randomInt(0, 1000000)).padStart(6, '0');
        passwordResetRequests.set(email, { userId: account.id, code, expiresAt: Date.now() + 10 * 60 * 1000 });
        send(response, 200, { message: 'Mã xác nhận mô phỏng đã được tạo.', demoCode: code });
        return;
    }

    if (method === 'POST' && path === '/api/auth/reset-password') {
        const body = await readBody(request);
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        const code = typeof body.code === 'string' ? body.code.trim() : '';
        const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
        const resetRequest = passwordResetRequests.get(email);
        if (!resetRequest || resetRequest.expiresAt < Date.now() || resetRequest.code !== code) {
            passwordResetRequests.delete(email);
            send(response, 400, { error: 'Mã xác nhận không đúng hoặc đã hết hạn.' });
            return;
        }
        if (newPassword.length < 6 || newPassword.length > 256) {
            send(response, 400, { error: 'Mật khẩu mới phải có ít nhất 6 ký tự.' });
            return;
        }
        const account = store.users.find((item) => item.id === resetRequest.userId);
        if (!account) {
            passwordResetRequests.delete(email);
            send(response, 404, { error: 'Không tìm thấy tài khoản.' });
            return;
        }
        const { salt, hash } = await hashPassword(newPassword);
        account.passwordSalt = salt;
        account.passwordHash = hash;
        passwordResetRequests.delete(email);
        await saveStore();
        send(response, 200, { message: 'Đặt lại mật khẩu thành công.' });
        return;
    }

    if (method === 'POST' && path === '/api/auth/demo') {
        const account = store.users.find((item) => item.id === 'usr-default-01');
        if (!account) {
            send(response, 404, { error: 'Không tìm thấy tài khoản demo.' });
            return;
        }
        const token = randomBytes(32).toString('hex');
        sessions.set(token, { userId: account.id, expiresAt: Date.now() + sessionDuration });
        send(response, 200, { user: publicUser(account) }, { 'Set-Cookie': sessionCookieHeader(token) });
        return;
    }

    if (method === 'POST' && path === '/api/auth/logout') {
        sessions.delete(getCookie(request, sessionCookie));
        send(response, 200, { ok: true }, { 'Set-Cookie': sessionCookieHeader('', true) });
        return;
    }

    if (method === 'GET' && path === '/api/orders/me') {
        const orders = user
            ? store.orders.filter((order) => order.userId === user.id)
            : [];
        send(response, 200, { orders });
        return;
    }

    if (method === 'POST' && path === '/api/orders/import-legacy') {
        const body = await readBody(request);
        if (!Array.isArray(body.orders) || body.orders.length > 500) {
            send(response, 400, { error: 'Danh sách đơn hàng cũ không hợp lệ.' });
            return;
        }
        let imported = 0;
        let handled = 0;
        for (const legacyOrder of body.orders) {
            const email = typeof legacyOrder?.userEmail === 'string' ? legacyOrder.userEmail.toLowerCase() : '';
            const account = store.users.find((item) => item.email.toLowerCase() === email);
            if (!account || !Array.isArray(legacyOrder.items) || !legacyOrder.items.length) continue;
            if (store.orders.some((item) => item.id === legacyOrder.id)) {
                handled += 1;
                continue;
            }

            const items = legacyOrder.items.filter((item) =>
                item && typeof item.id === 'string' && typeof item.name === 'string'
                && Number.isSafeInteger(item.price) && item.price >= 0
                && Number.isSafeInteger(item.quantity) && item.quantity > 0
            ).map((item) => ({ id: item.id, name: item.name, price: item.price, quantity: item.quantity, image: item.image || '' }));
            if (items.length === 0) continue;

            const subtotal = Number.isSafeInteger(legacyOrder.subtotal)
                ? legacyOrder.subtotal
                : items.reduce((sum, item) => sum + item.price * item.quantity, 0);
            const shipping = Number.isSafeInteger(legacyOrder.shipping) ? legacyOrder.shipping : 0;
            const discount = Number.isSafeInteger(legacyOrder.discount) ? legacyOrder.discount : 0;
            const statusOptions = ['Chờ xác nhận', 'Đang chuẩn bị', 'Đang vận chuyển', 'Giao hàng thành công', 'Đã hủy'];
            store.orders.push({
                id: typeof legacyOrder.id === 'string' ? legacyOrder.id : `DH-CU-${randomBytes(5).toString('hex')}`,
                createdAt: typeof legacyOrder.createdAt === 'string' ? legacyOrder.createdAt : new Date().toISOString(),
                userId: account.id,
                userEmail: account.email,
                recipient: legacyOrder.recipient && typeof legacyOrder.recipient === 'object'
                    ? legacyOrder.recipient
                    : { name: account.name, phone: '', email: account.email, address: '' },
                items,
                subtotal,
                discount,
                shipping,
                total: Number.isSafeInteger(legacyOrder.total) ? legacyOrder.total : Math.max(0, subtotal - discount + shipping),
                couponCode: typeof legacyOrder.couponCode === 'string' ? legacyOrder.couponCode : '',
                deliveryMethod: legacyOrder.deliveryMethod === 'express' ? 'express' : 'standard',
                paymentMethod: ['cod', 'qr', 'card'].includes(legacyOrder.paymentMethod) ? legacyOrder.paymentMethod : 'cod',
                status: statusOptions.includes(legacyOrder.status) ? legacyOrder.status : 'Chờ xác nhận',
            });
            imported += 1;
            handled += 1;
        }
        if (imported > 0) await saveStore();
        send(response, 200, { imported, handled });
        return;
    }

    const orderActionMatch = path.match(/^\/api\/orders\/([^/]+)\/(cancel|advance)$/);
    if (method === 'POST' && orderActionMatch) {
        if (!user) {
            send(response, 401, { error: 'Vui lòng đăng nhập để thao tác với đơn hàng.' });
            return;
        }
        const orderId = decodeURIComponent(orderActionMatch[1]);
        const order = store.orders.find((item) => item.id === orderId && item.userId === user.id);
        if (!order) {
            send(response, 404, { error: 'Không tìm thấy đơn hàng.' });
            return;
        }

        const status = getOrderStatus(order);
        const previousStore = JSON.stringify(store);
        if (orderActionMatch[2] === 'cancel') {
            if (status !== 'Chờ xác nhận') {
                send(response, 409, { error: 'Chỉ có thể hủy đơn hàng đang chờ xác nhận.' });
                return;
            }
            for (const item of order.items) {
                const bike = store.bikes.find((candidate) => candidate.id === item.id);
                if (bike) bike.stock += item.quantity;
            }
            order.status = 'Đã hủy';
        } else {
            const nextStatus = {
                'Chờ xác nhận': 'Đang chuẩn bị',
                'Đang chuẩn bị': 'Đang vận chuyển',
                'Đang vận chuyển': 'Giao hàng thành công',
            }[status];
            if (!nextStatus) {
                send(response, 409, { error: 'Đơn hàng đã ở trạng thái cuối, không thể đẩy nhanh thêm.' });
                return;
            }
            order.demoStatus = nextStatus;
        }

        try {
            await saveStore();
        } catch (error) {
            store = JSON.parse(previousStore);
            throw error;
        }
        send(response, 200, { order });
        return;
    }

    if (path !== '/api/cart' && !path.startsWith('/api/cart/') && path !== '/api/orders') {
        send(response, 404, { error: 'Không tìm thấy API.' });
        return;
    }

    const owner = getCartOwner(request, user);
    if (method === 'GET' && path === '/api/cart') {
        send(response, 200, { items: getCartItems(owner) });
        return;
    }

    if (method === 'POST' && path === '/api/cart/items') {
        const body = await readBody(request);
        const bike = store.bikes.find((item) => item.id === body.bikeId);
        const quantity = body.quantity ?? 1;
        if (!bike || !Number.isSafeInteger(quantity) || quantity < 1) {
            send(response, 400, { error: 'Sản phẩm hoặc số lượng không hợp lệ.' });
            return;
        }
        const cart = store.carts[owner] || [];
        const current = cart.find((item) => item.id === bike.id);
        if ((current?.quantity || 0) + quantity > bike.stock) {
            send(response, 409, { error: `Sản phẩm "${bike.name}" không đủ tồn kho.` });
            return;
        }
        if (current) current.quantity += quantity;
        else cart.push({ id: bike.id, quantity });
        store.carts[owner] = cart;
        await saveStore();
        send(response, 200, { items: getCartItems(owner) });
        return;
    }

    const cartItemMatch = path.match(/^\/api\/cart\/items\/([^/]+)$/);
    if (cartItemMatch && method === 'PUT') {
        const body = await readBody(request);
        const id = decodeURIComponent(cartItemMatch[1]);
        const line = (store.carts[owner] || []).find((item) => item.id === id);
        const bike = store.bikes.find((item) => item.id === id);
        if (!line || !bike || !Number.isSafeInteger(body.quantity) || body.quantity < 1) {
            send(response, 400, { error: 'Số lượng không hợp lệ.' });
            return;
        }
        if (body.quantity > bike.stock) {
            send(response, 409, { error: `Sản phẩm "${bike.name}" không đủ tồn kho.` });
            return;
        }
        line.quantity = body.quantity;
        await saveStore();
        send(response, 200, { items: getCartItems(owner) });
        return;
    }

    if (cartItemMatch && method === 'DELETE') {
        const id = decodeURIComponent(cartItemMatch[1]);
        store.carts[owner] = (store.carts[owner] || []).filter((item) => item.id !== id);
        await saveStore();
        send(response, 200, { items: getCartItems(owner) });
        return;
    }

    if (method === 'DELETE' && path === '/api/cart') {
        store.carts[owner] = [];
        await saveStore();
        send(response, 200, { items: [] });
        return;
    }

    if (method === 'POST' && path === '/api/orders') {
        const body = await readBody(request);
        const items = Array.isArray(body.items) ? body.items : [];
        const recipient = body.recipient;
        if (!items.length || !recipient || Object.values(recipient).some((value) => typeof value !== 'string' || !value.trim())) {
            send(response, 400, { error: 'Thông tin đơn hàng hoặc người nhận chưa đầy đủ.' });
            return;
        }
        if (!['standard', 'express'].includes(body.deliveryMethod) || !['cod', 'qr', 'card'].includes(body.paymentMethod)) {
            send(response, 400, { error: 'Phương thức giao hàng hoặc thanh toán không hợp lệ.' });
            return;
        }
        const couponCode = String(body.couponCode || '').trim().toUpperCase();
        if (couponCode && !['BIKE10', 'FREESHIP'].includes(couponCode)) {
            send(response, 400, { error: 'Mã giảm giá không hợp lệ.' });
            return;
        }

        const cart = store.carts[owner] || [];
        const orderItems = [];
        for (const requested of items) {
            const line = cart.find((item) => item.id === requested.id);
            const bike = store.bikes.find((item) => item.id === requested.id);
            if (!line || !bike || !Number.isSafeInteger(requested.quantity) || requested.quantity < 1 || requested.quantity > line.quantity) {
                send(response, 400, { error: `Sản phẩm "${requested.name || requested.id}" không còn trong giỏ hàng.` });
                return;
            }
            if (requested.quantity > bike.stock) {
                send(response, 409, { error: `Sản phẩm "${bike.name}" không đủ tồn kho.` });
                return;
            }
            orderItems.push({ id: bike.id, name: bike.name, price: bike.price, quantity: requested.quantity, image: bike.image });
        }

        const subtotal = orderItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
        const discount = couponCode === 'BIKE10' ? Math.round(subtotal * 0.1) : 0;
        const shipping = couponCode === 'FREESHIP' ? 0 : (body.deliveryMethod === 'express' ? 300000 : 150000);
        const order = {
            id: `DH-${Date.now()}-${randomBytes(3).toString('hex').toUpperCase()}`,
            createdAt: new Date().toISOString(),
            userId: user?.id ?? null,
            userEmail: user?.email ?? null,
            recipient,
            items: orderItems,
            subtotal,
            discount,
            shipping,
            total: Math.max(0, subtotal - discount + shipping),
            couponCode,
            deliveryMethod: body.deliveryMethod,
            paymentMethod: body.paymentMethod,
            status: 'Chờ xác nhận',
        };

        const previousStore = JSON.stringify(store);
        for (const item of orderItems) {
            const bike = store.bikes.find((candidate) => candidate.id === item.id);
            bike.stock -= item.quantity;
            const line = cart.find((candidate) => candidate.id === item.id);
            line.quantity -= item.quantity;
        }
        store.carts[owner] = cart.filter((item) => item.quantity > 0);
        store.orders.unshift(order);
        try {
            await saveStore();
        } catch (error) {
            store = JSON.parse(previousStore);
            throw error;
        }
        send(response, 201, { order, cart: getCartItems(owner) });
        return;
    }

    send(response, 404, { error: 'Không tìm thấy API.' });
}

const server = createServer((request, response) => {
    handleRequest(request, response).catch((error) => {
        console.error(error);
        const status = error instanceof ApiError ? error.status : 500;
        send(response, status, { error: error.message || 'Có lỗi xảy ra ở máy chủ.' });
    });
});

await loadEnvironment();
await initializeStore();
const port = Number(process.env.PORT) || Number(process.env.API_PORT) || 3001;
const host = process.env.HOST || '0.0.0.0';
server.listen(port, host, () => {
    console.log(`BikeShop đang chạy tại http://127.0.0.1:${port}`);
});
