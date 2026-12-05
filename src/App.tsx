import { lazy, Suspense, useEffect, useState } from 'react';
import './App.css';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider } from './context/AuthContext';
import { CartProvider, useCart } from './context/CartContext';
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
import { createOrder, type CheckoutItem, type OrderRecord } from './services/checkoutService';
import { addNotification } from './services/customerFakeService';
import { waitForVnpayPaymentStatus, VNPAY_PENDING_CHECKOUT_KEY } from './services/vnpayClient';

const OrderHistory = lazy(() => import('./components/history/OrderHistory'));
let paymentReturnTask: Promise<void> | null = null;

function MainLayout() {
    const [currentTab, setCurrentTab] = useState('home');
    const [selectedCategory, setSelectedCategory] = useState<string | string[]>('Tất cả');
    const [searchKeyword, setSearchKeyword] = useState('');
    const [selectedBike, setSelectedBike] = useState<any>(null);
    const [createdOrder, setCreatedOrder] = useState<OrderRecord | null>(null);
    const [checkoutItems, setCheckoutItems] = useState<CheckoutItem[]>([]);
    const [checkoutCoupon, setCheckoutCoupon] = useState('');
    const [isCartDrawerOpen, setIsCartDrawerOpen] = useState(false);
    const [paymentReturnMessage, setPaymentReturnMessage] = useState('Đang xác nhận kết quả thanh toán...');
    const [paymentReturnPending, setPaymentReturnPending] = useState(false);
    const [paymentTxnRef, setPaymentTxnRef] = useState('');
    const { addToCart, refreshCart } = useCart();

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

        setCurrentTab('payment-result');
        window.history.replaceState({}, '', window.location.pathname);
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
                    setCreatedOrder(order);
                    setPaymentReturnMessage('Thanh toán thành công.');
                    setCurrentTab('order-success');
                } catch (error) {
                    setPaymentReturnPending(true);
                    setPaymentReturnMessage(error instanceof Error ? error.message : 'Không thể xác nhận giao dịch VNPay.');
                }
            })().finally(() => {
                paymentReturnTask = null;
            });
        }
    }, [refreshCart]);

    const handleSelectTab = (tabOrCategory: string | string[]) => {
        setSearchKeyword('');
        setSelectedBike(null);
        setIsCartDrawerOpen(false);
        if (typeof tabOrCategory === 'string' && ['home', 'cart', 'history', 'wishlist', 'account', 'about', 'not-found'].includes(tabOrCategory)) {
            setCurrentTab(tabOrCategory);
            if (tabOrCategory === 'home') setSelectedCategory('Tất cả');
        } else {
            setCurrentTab('home');
            setSelectedCategory(tabOrCategory);
        }
    };

    const handleSearch = (keyword: string) => {
        setCurrentTab('home');
        setSelectedCategory('Tất cả');
        setSearchKeyword(keyword);
        setSelectedBike(null);
        setIsCartDrawerOpen(false);
    };

    return (
        <div className="d-flex flex-column min-vh-100 bg-light">
            <Navbar
                currentTab={currentTab}
                selectedCategory={selectedCategory}
                onSelectTab={handleSelectTab}
                onSearch={handleSearch}
                onOpenCartDrawer={() => setIsCartDrawerOpen(true)}
            />

            <main className="flex-grow-1">
                {currentTab === 'home' && (
                    <>
                        {selectedBike ? (
                            <BikeDetail
                                bike={selectedBike}
                                onSelectTab={handleSelectTab}
                                onSelectBike={(bike) => {
                                    setSelectedBike(bike);
                                    window.scrollTo({ top: 0, behavior: 'smooth' });
                                }}
                                onAddToCart={(bike, quantity) => {
                                    const result = addToCart(bike, quantity);
                                    setIsCartDrawerOpen(true);
                                    return result;
                                }}
                            />
                        ) : (
                            <>
                                {selectedCategory === 'Tất cả' && !searchKeyword && (
                                    <div className="app-container">
                                        <Hero />
                                    </div>
                                )}
                                <BikeList
                                    selectedCategory={selectedCategory}
                                    searchKeyword={searchKeyword}
                                    onSelectTab={handleSelectTab}
                                    onSelectBike={(bike) => {
                                        setSelectedBike(bike);
                                        window.scrollTo({ top: 0, behavior: 'smooth' });
                                    }}
                                />
                            </>
                        )}
                    </>
                )}

                {currentTab === 'cart' && (
                    <Cart
                        onContinueShopping={() => setCurrentTab('home')}
                        onCheckout={(items) => {
                            setCheckoutItems(items);
                            setCheckoutCoupon('');
                            setCurrentTab('checkout');
                        }}
                    />
                )}

                {currentTab === 'wishlist' && (
                    <ProtectedRoute
                        onRedirectHome={() => setCurrentTab('home')}
                        routeName="Sản phẩm yêu thích"
                        requiredPermission="use-cart"
                    >
                        <WishlistPage
                            onContinueShopping={() => setCurrentTab('home')}
                            onSelectBike={(bike) => {
                                setSelectedBike(bike);
                                setCurrentTab('home');
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            onMoveToCart={(bike) => {
                                const result = addToCart(bike, 1);
                                setIsCartDrawerOpen(true);
                                return result;
                            }}
                        />
                    </ProtectedRoute>
                )}

                {currentTab === 'checkout' && (
                    <ProtectedRoute
                        onRedirectHome={() => setCurrentTab('home')}
                        routeName="Thanh toán"
                        requiredPermission="place-order"
                        allowGuest
                    >
                        <Checkout
                            items={checkoutItems}
                            initialCoupon={checkoutCoupon}
                            onCancel={() => setCurrentTab('cart')}
                            onOrderCreated={(order) => {
                                if (order.userId) {
                                    addNotification(order.userId, 'Đặt hàng thành công', `Đơn ${order.id} đã được ghi nhận.`, 'order');
                                }
                                refreshCart().catch((error) => console.error('Không thể tải lại giỏ hàng:', error));
                                setCreatedOrder(order);
                                setCurrentTab('order-success');
                            }}
                        />
                    </ProtectedRoute>
                )}

                {currentTab === 'order-success' && createdOrder && (
                    <OrderSuccess
                        order={createdOrder}
                        onContinueShopping={() => setCurrentTab('home')}
                    />
                )}

                {currentTab === 'payment-result' && (
                    <section className="container py-5">
                        <div className="card border-0 shadow-sm mx-auto text-center p-4" style={{ maxWidth: 560 }}>
                            <h3 className="fw-bold">Kết quả thanh toán</h3>
                            <p className="mb-4" role="status">{paymentReturnMessage}</p>
                            <div className="d-flex justify-content-center gap-2">
                                {paymentReturnPending && (
                                    <button type="button" className="btn btn-warning" onClick={() => {
                                        const retry = new URLSearchParams({ payment_result: 'vnpay', txnRef: paymentTxnRef });
                                        window.location.assign(`${window.location.pathname}?${retry.toString()}`);
                                    }}>Kiểm tra lại</button>
                                )}
                                <button type="button" className="btn btn-primary" onClick={() => setCurrentTab('cart')}>Về giỏ hàng</button>
                                <button type="button" className="btn btn-outline-secondary" onClick={() => setCurrentTab('home')}>Trang chủ</button>
                            </div>
                        </div>
                    </section>
                )}

                {currentTab === 'account' && (
                    <ProtectedRoute
                        onRedirectHome={() => setCurrentTab('home')}
                        routeName="Quản lý tài khoản"
                        requiredPermission="use-cart"
                    >
                        <AccountPage onGoHome={() => handleSelectTab('home')} />
                    </ProtectedRoute>
                )}

                {currentTab === 'history' && (
                    <ProtectedRoute
                        onRedirectHome={() => setCurrentTab('home')}
                        routeName="Lịch sử đơn hàng"
                        requiredPermission="place-order"
                    >
                        <Suspense fallback={<div className="container py-5 text-center" role="status">Đang tải lịch sử đơn hàng...</div>}>
                            <OrderHistory
                                onContinueShopping={() => setCurrentTab('home')}
                                onViewCart={() => setCurrentTab('cart')}
                            />
                        </Suspense>
                    </ProtectedRoute>
                )}

                {currentTab === 'about' && (
                    <AboutPage onGoHome={() => handleSelectTab('home')} />
                )}

                {currentTab !== 'home' &&
                    currentTab !== 'cart' &&
                    currentTab !== 'wishlist' &&
                    currentTab !== 'history' &&
                    currentTab !== 'account' &&
                    currentTab !== 'checkout' &&
                    currentTab !== 'about' &&
                    currentTab !== 'order-success' &&
                    currentTab !== 'payment-result' && (
                        <NotFound
                            onGoHome={() => setCurrentTab('home')}
                            onGoCart={() => setCurrentTab('cart')}
                        />
                    )}
            </main>

            <CartDrawer
                isOpen={isCartDrawerOpen}
                onClose={() => setIsCartDrawerOpen(false)}
                onViewCart={() => {
                    setIsCartDrawerOpen(false);
                    setCurrentTab('cart');
                }}
                onCheckout={(items, couponCode) => {
                    setCheckoutItems(items);
                    setCheckoutCoupon(couponCode);
                    setIsCartDrawerOpen(false);
                    setCurrentTab('checkout');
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
