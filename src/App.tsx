import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import './App.css';
import { ToastProvider, useToast } from './context/ToastContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CartProvider, useCart } from './context/CartContext';
import { hasPermission } from './services/permissions';
import { WishlistProvider } from './context/WishlistContext';
import Navbar from './components/layout/Navbar';
import Footer from './components/layout/Footer';
import Hero from './components/layout/Hero';
import BikeList from './components/home/BikeList';
import BikeDetail from './components/home/BikeDetail';
import Cart from './components/cart/Cart';
import CartDrawer from './components/cart/CartDrawer';
import ProtectedRoute from './components/common/ProtectedRoute';
import NotFound from './components/common/NotFound';
import LoginModal from './components/auth/LoginModal';
import Checkout from './components/checkout/Checkout';
import OrderSuccess from './components/checkout/OrderSuccess';
import WishlistPage from './components/wishlist/WishlistPage';
import AccountPage from './components/account/AccountPage';
import AboutPage from './components/about/AboutPage';
import CatalogManagerPage from './components/admin/CatalogManagerPage';
import { createOrder, type CheckoutItem, type OrderRecord } from './services/checkoutService';
import { addNotification } from './services/customerFakeService';
import { waitForVnpayPaymentStatus, VNPAY_PENDING_CHECKOUT_KEY } from './services/vnpayClient';

const OrderHistory = lazy(() => import('./components/history/OrderHistory'));
const CHECKOUT_DRAFT_KEY = 'bikeshop_checkout_draft';
const LAST_ORDER_KEY = 'bikeshop_last_order';
let paymentReturnTask: Promise<void> | null = null;

const CATEGORY_SLUG_MAP: Record<string, string | string[]> = {
    mtb: 'Xe địa hình (MTB)',
    road: 'Xe đạp đua',
    touring: 'Xe đường phố (Touring)',
    'electric-folding': ['Xe đạp điện', 'Xe đạp gấp'],
};

function getCategoryPath(category: string | string[]): string {
    if (Array.isArray(category)) return '/category/electric-folding';
    if (category === 'Tất cả') return '/';
    const matchedEntry = Object.entries(CATEGORY_SLUG_MAP).find(([, value]) => value === category);
    if (matchedEntry) return `/category/${matchedEntry[0]}`;
    return `/category/${encodeURIComponent(category)}`;
}

function resolveCategorySlug(slug: string | undefined): string | string[] {
    if (!slug) return 'Tất cả';
    if (CATEGORY_SLUG_MAP[slug]) return CATEGORY_SLUG_MAP[slug];
    try {
        return decodeURIComponent(slug);
    } catch {
        return slug;
    }
}

function readSessionJson<T>(key: string, fallback: T): T {
    try {
        const raw = sessionStorage.getItem(key);
        return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
        return fallback;
    }
}

function CategoryRoute({
    onSelectTab,
    onSelectBike,
}: {
    onSelectTab: (tabOrCategory: string | string[]) => void;
    onSelectBike: (bike: any) => void;
}) {
    const { slug } = useParams<{ slug: string }>();
    const category = resolveCategorySlug(slug);
    return (
        <BikeList
            selectedCategory={category}
            searchKeyword=""
            onSelectTab={onSelectTab}
            onSelectBike={onSelectBike}
        />
    );
}

function SearchRoute({
    onSelectTab,
    onSelectBike,
}: {
    onSelectTab: (tabOrCategory: string | string[]) => void;
    onSelectBike: (bike: any) => void;
}) {
    const [searchParams] = useSearchParams();
    const keyword = searchParams.get('q') || '';
    return (
        <BikeList
            selectedCategory="Tất cả"
            searchKeyword={keyword}
            onSelectTab={onSelectTab}
            onSelectBike={onSelectBike}
        />
    );
}

function BikeDetailRoute({
    onSelectTab,
    onSelectBike,
    onAddToCart,
    onBuyNow,
}: {
    onSelectTab: (tabOrCategory: string | string[]) => void;
    onSelectBike: (bike: any) => void;
    onAddToCart: (bike: any, quantity: number) => Promise<boolean> | boolean;
    onBuyNow: (bike: any, quantity: number) => Promise<boolean> | boolean;
}) {
    const { id } = useParams<{ id: string }>();
    const location = useLocation();
    const stateBike = (location.state as { bike?: any } | null)?.bike;
    const initialBike = useMemo(() => {
        if (stateBike && String(stateBike.id) === String(id)) return stateBike;
        return id ? { id } : null;
    }, [id, stateBike]);

    if (!initialBike) {
        return <NotFound onGoHome={() => onSelectTab('home')} onGoCart={() => onSelectTab('cart')} />;
    }

    return (
        <BikeDetail
            key={id}
            bike={initialBike}
            onSelectTab={onSelectTab}
            onSelectBike={onSelectBike}
            onAddToCart={onAddToCart}
            onBuyNow={onBuyNow}
        />
    );
}

function MainLayout() {
    const location = useLocation();
    const navigate = useNavigate();

    const [createdOrder, setCreatedOrder] = useState<OrderRecord | null>(() =>
        readSessionJson<OrderRecord | null>(LAST_ORDER_KEY, null)
    );
    const [checkoutDraft, setCheckoutDraft] = useState<{ items: CheckoutItem[]; coupon: string }>(() =>
        readSessionJson<{ items: CheckoutItem[]; coupon: string }>(CHECKOUT_DRAFT_KEY, { items: [], coupon: '' })
    );
    const [isCartDrawerOpen, setIsCartDrawerOpen] = useState(false);
    const [paymentReturnMessage, setPaymentReturnMessage] = useState('Đang xác nhận kết quả thanh toán...');
    const [paymentReturnPending, setPaymentReturnPending] = useState(false);
    const [paymentTxnRef, setPaymentTxnRef] = useState('');
    const { addToCart, refreshCart } = useCart();
    const { user } = useAuth();
    const { showToast } = useToast();

    const updateCheckoutDraft = (items: CheckoutItem[], coupon = '') => {
        const next = { items, coupon };
        setCheckoutDraft(next);
        try {
            if (items.length > 0) sessionStorage.setItem(CHECKOUT_DRAFT_KEY, JSON.stringify(next));
            else sessionStorage.removeItem(CHECKOUT_DRAFT_KEY);
        } catch {
            // Ignore storage quota errors for transient draft state.
        }
    };

    const saveLastOrder = (order: OrderRecord) => {
        setCreatedOrder(order);
        try {
            sessionStorage.setItem(LAST_ORDER_KEY, JSON.stringify(order));
        } catch {
            // Ignore storage quota errors for transient receipt state.
        }
    };

    const { currentTab, selectedCategory } = useMemo(() => {
        const path = location.pathname;
        if (path === '/') return { currentTab: 'home', selectedCategory: 'Tất cả' as string | string[] };
        if (path.startsWith('/category/')) {
            const slug = path.slice('/category/'.length);
            return { currentTab: 'home', selectedCategory: resolveCategorySlug(slug) };
        }
        if (path === '/search') return { currentTab: 'home', selectedCategory: 'Tất cả' as string | string[] };
        if (path.startsWith('/product/')) return { currentTab: 'home', selectedCategory: '' as string | string[] };
        if (path === '/cart') return { currentTab: 'cart', selectedCategory: 'Tất cả' };
        if (path === '/wishlist') return { currentTab: 'wishlist', selectedCategory: 'Tất cả' };
        if (path === '/checkout') return { currentTab: 'checkout', selectedCategory: 'Tất cả' };
        if (path === '/order-success') return { currentTab: 'order-success', selectedCategory: 'Tất cả' };
        if (path === '/payment-result') return { currentTab: 'payment-result', selectedCategory: 'Tất cả' };
        if (path === '/account') return { currentTab: 'account', selectedCategory: 'Tất cả' };
        if (path === '/history') return { currentTab: 'history', selectedCategory: 'Tất cả' };
        if (path === '/manage') return { currentTab: 'manage', selectedCategory: 'Tất cả' };
        if (path === '/about') return { currentTab: 'about', selectedCategory: 'Tất cả' };
        return { currentTab: 'not-found', selectedCategory: 'Tất cả' };
    }, [location.pathname]);

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const savedPayment = localStorage.getItem(VNPAY_PENDING_CHECKOUT_KEY);
        let savedTxnRef = '';
        if (savedPayment) {
            try {
                savedTxnRef = JSON.parse(savedPayment)?.txnRef || '';
            } catch {
                localStorage.removeItem(VNPAY_PENDING_CHECKOUT_KEY);
            }
        }
        const result = params.get('payment_result') || (savedTxnRef ? 'vnpay' : null);
        const txnRef = params.get('txnRef') || savedTxnRef;
        if (!result) return;

        navigate('/payment-result', { replace: true });
        if (!paymentReturnTask) {
            paymentReturnTask = (async () => {
                if (result !== 'vnpay') {
                    localStorage.removeItem(VNPAY_PENDING_CHECKOUT_KEY);
                    setPaymentReturnMessage('Không thể xác minh phản hồi thanh toán từ VNPay. Đơn hàng chưa được tạo.');
                    return;
                }

                if (!txnRef) {
                    localStorage.removeItem(VNPAY_PENDING_CHECKOUT_KEY);
                    setPaymentReturnMessage('Thiếu mã giao dịch VNPay. Đơn hàng chưa được tạo.');
                    return;
                }
                setPaymentTxnRef(txnRef);

                try {
                    const [status, pendingRaw] = await Promise.all([
                        waitForVnpayPaymentStatus(txnRef),
                        Promise.resolve(localStorage.getItem(VNPAY_PENDING_CHECKOUT_KEY)),
                    ]);
                    const pending = pendingRaw ? JSON.parse(pendingRaw) : null;
                    if (status.status === 'pending') {
                        setPaymentReturnPending(true);
                        setPaymentReturnMessage('Đang chờ IPN từ VNPay xác nhận. Nếu trang chưa cập nhật, bạn có thể kiểm tra lại sau.');
                        return;
                    }
                    if (status.status !== 'paid') {
                        localStorage.removeItem(VNPAY_PENDING_CHECKOUT_KEY);
                        setPaymentReturnMessage('Giao dịch chưa thanh toán thành công. Giỏ hàng vẫn được giữ lại để bạn thử lại.');
                        return;
                    }
                    if (!pending || pending.txnRef !== txnRef || pending.orderId !== status.orderId || pending.amount !== status.amount) {
                        throw new Error('Không khớp thông tin đơn hàng với giao dịch VNPay.');
                    }

                    const order = await createOrder({
                        items: pending.items as CheckoutItem[],
                        recipient: pending.recipient,
                        couponCode: pending.couponCode,
                        deliveryMethod: pending.deliveryMethod,
                        paymentMethod: 'vnpay',
                        orderId: pending.orderId,
                        expectedTotal: status.amount,
                        paymentTxnRef: txnRef,
                    });
                    localStorage.removeItem(VNPAY_PENDING_CHECKOUT_KEY);
                    if (order.userId) addNotification(order.userId, 'Thanh toán VNPay thành công', `Đơn ${order.id} đã được thanh toán.`, 'order', order.id);
                    refreshCart().catch((error) => console.error('Không thể tải lại giỏ hàng:', error));
                    updateCheckoutDraft([], '');
                    saveLastOrder(order);
                    setPaymentReturnMessage('Thanh toán thành công.');
                    navigate('/order-success', { replace: true });
                } catch (error) {
                    setPaymentReturnPending(true);
                    setPaymentReturnMessage(error instanceof Error ? error.message : 'Không thể xác nhận giao dịch VNPay.');
                }
            })().finally(() => {
                paymentReturnTask = null;
            });
        }
    }, [navigate, refreshCart]);

    const handleSelectTab = (tabOrCategory: string | string[]) => {
        setIsCartDrawerOpen(false);
        if (typeof tabOrCategory === 'string') {
            if (tabOrCategory === 'home' || tabOrCategory === 'Tất cả') {
                navigate('/');
                return;
            }
            if (['cart', 'history', 'wishlist', 'account', 'manage', 'about', 'not-found'].includes(tabOrCategory)) {
                navigate(`/${tabOrCategory}`);
                return;
            }
        }
        navigate(getCategoryPath(tabOrCategory));
    };

    const handleSearch = (keyword: string) => {
        setIsCartDrawerOpen(false);
        navigate(`/search?q=${encodeURIComponent(keyword)}`);
    };

    const handleSelectBike = (bike: any) => {
        setIsCartDrawerOpen(false);
        navigate(`/product/${encodeURIComponent(bike.id)}`, { state: { bike } });
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handleAddToCartFromDetail = async (bike: any, quantity: number) => {
        const result = await addToCart(bike, quantity);
        if (result) setIsCartDrawerOpen(true);
        return result;
    };

    const handleBuyNowFromDetail = async (bike: any, quantity: number) => {
        if (user && !hasPermission(user.role, 'place-order')) {
            showToast('Tài khoản chỉ xem không thể mua hàng.', 'warning');
            return false;
        }
        const added = await addToCart(bike, quantity);
        if (!added) return false;
        updateCheckoutDraft([{
            id: bike.id,
            originalBikeId: bike.originalBikeId || bike.id,
            name: bike.name,
            price: bike.price,
            quantity,
            image: bike.image,
            selectedSize: bike.selectedSize,
            selectedColor: bike.selectedColor,
        }], '');
        setIsCartDrawerOpen(false);
        navigate('/checkout');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return true;
    };

    return (
        <div className="d-flex flex-column min-vh-100 bg-light">
            <Navbar
                currentTab={currentTab}
                selectedCategory={selectedCategory}
                onSelectTab={handleSelectTab}
                onSearch={handleSearch}
                onOpenCartDrawer={() => {
                    if (user && !hasPermission(user.role, 'use-cart')) {
                        showToast('Tài khoản chỉ xem không thể sử dụng giỏ hàng.', 'warning');
                        return;
                    }
                    setIsCartDrawerOpen(true);
                }}
            />

            <main className="flex-grow-1">
                <Routes>
                    <Route
                        path="/"
                        element={
                            <>
                                <div className="app-container">
                                    <Hero />
                                </div>
                                <BikeList
                                    selectedCategory="Tất cả"
                                    searchKeyword=""
                                    onSelectTab={handleSelectTab}
                                    onSelectBike={handleSelectBike}
                                />
                            </>
                        }
                    />
                    <Route
                        path="/category/:slug"
                        element={
                            <CategoryRoute
                                onSelectTab={handleSelectTab}
                                onSelectBike={handleSelectBike}
                            />
                        }
                    />
                    <Route
                        path="/search"
                        element={
                            <SearchRoute
                                onSelectTab={handleSelectTab}
                                onSelectBike={handleSelectBike}
                            />
                        }
                    />
                    <Route
                        path="/product/:id"
                        element={
                            <BikeDetailRoute
                                onSelectTab={handleSelectTab}
                                onSelectBike={handleSelectBike}
                                onAddToCart={handleAddToCartFromDetail}
                                onBuyNow={handleBuyNowFromDetail}
                            />
                        }
                    />
                    <Route
                        path="/cart"
                        element={
                            <ProtectedRoute
                                onRedirectHome={() => navigate('/')}
                                routeName="Giỏ hàng"
                                requiredPermission="use-cart"
                                allowGuest
                            >
                                <Cart
                                    onContinueShopping={() => navigate('/')}
                                    onCheckout={(items, couponCode) => {
                                        updateCheckoutDraft(items, couponCode || '');
                                        navigate('/checkout');
                                    }}
                                />
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="/wishlist"
                        element={
                            <ProtectedRoute
                                onRedirectHome={() => navigate('/')}
                                routeName="Sản phẩm yêu thích"
                                requiredPermission="use-cart"
                            >
                                <WishlistPage
                                    onContinueShopping={() => navigate('/')}
                                    onSelectBike={handleSelectBike}
                                    onMoveToCart={async (bike) => {
                                        const result = await addToCart(bike, 1);
                                        if (result) setIsCartDrawerOpen(true);
                                        return result;
                                    }}
                                />
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="/checkout"
                        element={
                            <ProtectedRoute
                                onRedirectHome={() => navigate('/')}
                                routeName="Thanh toán"
                                requiredPermission="place-order"
                                allowGuest
                            >
                                {checkoutDraft.items.length > 0 ? (
                                    <Checkout
                                        items={checkoutDraft.items}
                                        initialCoupon={checkoutDraft.coupon}
                                        onCancel={() => navigate('/cart')}
                                        onOrderCreated={(order) => {
                                            if (order.userId) {
                                                addNotification(order.userId, 'Đặt hàng thành công', `Đơn ${order.id} đã được ghi nhận.`, 'order');
                                            }
                                            refreshCart().catch((error) => console.error('Không thể tải lại giỏ hàng:', error));
                                            updateCheckoutDraft([], '');
                                            saveLastOrder(order);
                                            navigate('/order-success');
                                        }}
                                    />
                                ) : (
                                    <Navigate to="/cart" replace />
                                )}
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="/order-success"
                        element={
                            createdOrder ? (
                                <OrderSuccess
                                    order={createdOrder}
                                    onContinueShopping={() => navigate('/')}
                                />
                            ) : (
                                <Navigate to="/" replace />
                            )
                        }
                    />
                    <Route
                        path="/payment-result"
                        element={
                            <section className="container py-5">
                                <div className="card border-0 shadow-sm mx-auto text-center p-4" style={{ maxWidth: 560 }}>
                                    <h3 className="fw-bold">Kết quả thanh toán</h3>
                                    <p className="mb-4" role="status">{paymentReturnMessage}</p>
                                    <div className="d-flex justify-content-center gap-2">
                                        {paymentReturnPending && (
                                            <button type="button" className="btn btn-warning" onClick={() => {
                                                const retry = new URLSearchParams({ payment_result: 'vnpay', txnRef: paymentTxnRef });
                                                window.location.assign(`/payment-result?${retry.toString()}`);
                                            }}>Kiểm tra lại</button>
                                        )}
                                        <button type="button" className="btn btn-primary" onClick={() => navigate('/cart')}>Về giỏ hàng</button>
                                        <button type="button" className="btn btn-outline-secondary" onClick={() => navigate('/')}>Trang chủ</button>
                                    </div>
                                </div>
                            </section>
                        }
                    />
                    <Route
                        path="/account"
                        element={
                            <ProtectedRoute
                                onRedirectHome={() => navigate('/')}
                                routeName="Quản lý tài khoản"
                                requiredPermission="use-cart"
                            >
                                <AccountPage onGoHome={() => navigate('/')} />
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="/history"
                        element={
                            <ProtectedRoute
                                onRedirectHome={() => navigate('/')}
                                routeName="Lịch sử đơn hàng"
                                requiredPermission="place-order"
                            >
                                <Suspense fallback={<div className="container py-5 text-center" role="status">Đang tải lịch sử đơn hàng...</div>}>
                                    <OrderHistory
                                        onContinueShopping={() => navigate('/')}
                                        onViewCart={() => navigate('/cart')}
                                    />
                                </Suspense>
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="/manage"
                        element={
                            <ProtectedRoute
                                onRedirectHome={() => navigate('/')}
                                routeName="Quản lý sản phẩm"
                                requiredPermission="manage-catalog"
                            >
                                <CatalogManagerPage onGoHome={() => navigate('/')} />
                            </ProtectedRoute>
                        }
                    />
                    <Route path="/about" element={<AboutPage onGoHome={() => navigate('/')} />} />
                    <Route path="/not-found" element={<NotFound onGoHome={() => navigate('/')} onGoCart={() => navigate('/cart')} />} />
                    <Route path="*" element={<NotFound onGoHome={() => navigate('/')} onGoCart={() => navigate('/cart')} />} />
                </Routes>
            </main>

            <CartDrawer
                isOpen={isCartDrawerOpen}
                onClose={() => setIsCartDrawerOpen(false)}
                onViewCart={() => {
                    setIsCartDrawerOpen(false);
                    navigate('/cart');
                }}
                onCheckout={(items, couponCode) => {
                    updateCheckoutDraft(items, couponCode);
                    setIsCartDrawerOpen(false);
                    navigate('/checkout');
                }}
            />
            <LoginModal />
            <Footer />
        </div>
    );
}

export default function App() {
    return (
        <ToastProvider>
            <AuthProvider>
                <WishlistProvider>
                    <CartProvider>
                        <MainLayout />
                    </CartProvider>
                </WishlistProvider>
            </AuthProvider>
        </ToastProvider>
    );
}
