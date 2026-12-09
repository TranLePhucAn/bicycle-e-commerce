import { useState, useEffect, useRef } from 'react';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { useWishlist } from '../../context/WishlistContext';
import { getProductDetail } from '../../services/bikeService';
import { hasPermission } from '../../services/permissions';
import {
    getProductRating,
    getProductReviewsWithAuthors,
    getUserReviewEligibility,
    saveProductReview,
} from '../../services/customerFakeService';
import NotFound from '../common/NotFound';
import '../../styles/bikedetail.css';

interface ReviewItem {
    id: string;
    userName: string;
    orderId: string;
    avatar?: string;
    rating: number;
    comment: string;
    date: string;
}

export default function BikeDetail({ bike, onSelectTab, onAddToCart, onBuyNow, onSelectBike }: {
    bike: any;
    onSelectTab?: (category: string) => void;
    onAddToCart?: (bike: any, quantity: number) => Promise<boolean> | boolean;
    onBuyNow?: (bike: any, quantity: number) => Promise<boolean> | boolean;
    onSelectBike?: (bike: any) => void;
}) {
    const { showToast } = useToast();
    const { user, openLoginModal } = useAuth() as any;
    const { isInWishlist, toggleWishlist } = useWishlist();
    const canUseCart = !user || hasPermission(user.role, 'use-cart');
    const canPlaceOrder = !user || hasPermission(user.role, 'place-order');

    const [currentBike, setCurrentBike] = useState<any>(bike);
    const [isDetailLoading, setIsDetailLoading] = useState<boolean>(Boolean(bike?.id && !bike?.name));
    const [notFoundError, setNotFoundError] = useState<boolean>(false);
    const [quantity, setQuantity] = useState<number>(1);
    const [activeTab, setActiveTab] = useState<'description' | 'warranty' | 'reviews'>('description');
    const [relatedBikes, setRelatedBikes] = useState<any[]>([]);
    const relatedSliderRef = useRef<HTMLDivElement>(null);

    const [reviews, setReviews] = useState<ReviewItem[]>([]);
    const [ratingSummary, setRatingSummary] = useState<{ average: number; count: number }>({ average: 0, count: 0 });
    const [reviewEligibility, setReviewEligibility] = useState<{
        eligibleOrderId: string | null;
        hasPurchased: boolean;
        hasReviewedAllDeliveredOrders: boolean;
    }>({ eligibleOrderId: null, hasPurchased: false, hasReviewedAllDeliveredOrders: false });
    const [ratingInput, setRatingInput] = useState<number>(5);
    const [commentInput, setCommentInput] = useState<string>('');

    const refreshReviews = (productId: string, userId?: string) => {
        const stored = getProductReviewsWithAuthors(productId);
        setReviews(stored.map((rev) => ({
            id: rev.id,
            userName: rev.userName,
            orderId: rev.orderId,
            rating: rev.rating,
            comment: rev.comment,
            date: new Date(rev.createdAt).toLocaleDateString('vi-VN'),
        })));
        setRatingSummary(getProductRating(productId));
        if (userId) {
            setReviewEligibility(getUserReviewEligibility(productId, userId));
        } else {
            setReviewEligibility({ eligibleOrderId: null, hasPurchased: false, hasReviewedAllDeliveredOrders: false });
        }
    };

    useEffect(() => {
        setCurrentBike(bike);
    }, [bike]);

    useEffect(() => {
        if (!currentBike?.id) {
            setReviews([]);
            setRatingSummary({ average: 0, count: 0 });
            setReviewEligibility({ eligibleOrderId: null, hasPurchased: false, hasReviewedAllDeliveredOrders: false });
            return;
        }
        refreshReviews(String(currentBike.id), user?.id);
    }, [currentBike?.id, user?.id, activeTab]);

    const galleryImages: string[] =
        Array.isArray(currentBike?.images) && currentBike.images.length > 0
            ? currentBike.images
            : currentBike?.image
                ? [currentBike.image]
                : [];

    const availableSizes: string[] =
        Array.isArray(currentBike?.frameSize) && currentBike.frameSize.length > 0
            ? currentBike.frameSize
            : ['S', 'M', 'L'];

    const availableColors: Array<{ name: string; image?: string }> =
        Array.isArray(currentBike?.colors) && currentBike.colors.length > 0
            ? currentBike.colors
                .map((c: any) => (typeof c === 'string' ? { name: c } : c))
                .filter((c: any) => Boolean(c?.name))
            : [];

    const [activeImageIndex, setActiveImageIndex] = useState<number>(0);
    const [selectedSize, setSelectedSize] = useState<string>(availableSizes[0] || '');
    const [selectedColor, setSelectedColor] = useState<string>(availableColors[0]?.name || '');

    useEffect(() => {
        setQuantity(1);
        setActiveImageIndex(0);
        setActiveTab('description');
        setSelectedSize(availableSizes[0] || '');
        setSelectedColor(availableColors[0]?.name || '');
        if (relatedSliderRef.current) {
            relatedSliderRef.current.scrollTo({ left: 0 });
        }
    }, [bike?.id]);

    // Truy vấn chi tiết xe + xe liên quan qua service Fake API thống nhất
    useEffect(() => {
        if (!bike?.id) return;
        let isActive = true;
        setNotFoundError(false);
        if (!bike?.name) setIsDetailLoading(true);

        getProductDetail(bike.id)
            .then(({ product, related }) => {
                if (!isActive) return;
                setCurrentBike(product);
                setRelatedBikes(related);
                const productSizes: string[] = Array.isArray(product?.frameSize) && product.frameSize.length > 0
                    ? product.frameSize
                    : ['S', 'M', 'L'];
                const productColors: string[] = Array.isArray(product?.colors) && product.colors.length > 0
                    ? product.colors.map((c: any) => (typeof c === 'string' ? c : c?.name)).filter(Boolean)
                    : [];
                setSelectedSize((prev) => (prev && productSizes.includes(prev) ? prev : (productSizes[0] || '')));
                setSelectedColor((prev) => (prev && productColors.includes(prev) ? prev : (productColors[0] || '')));
            })
            .catch(() => {
                if (!isActive) return;
                setRelatedBikes([]);
                if (!bike?.name) {
                    setCurrentBike(null);
                    setNotFoundError(true);
                }
            })
            .finally(() => {
                if (isActive) setIsDetailLoading(false);
            });

        return () => {
            isActive = false;
        };
    }, [bike?.id]);

    if (isDetailLoading && !currentBike?.name) {
        return <section className="container py-5 text-center text-muted">Đang tải thông tin sản phẩm...</section>;
    }

    if (notFoundError || !currentBike?.name) {
        return <NotFound onGoHome={() => onSelectTab?.('Tất cả')} />;
    }

    const maxStock = currentBike?.stock ?? 0;
    const currentImage = galleryImages[activeImageIndex] || currentBike.image;

    const handleSelectColor = (color: { name: string; image?: string }, index: number) => {
        setSelectedColor(color.name);
        if (color.image) {
            const matchedIndex = galleryImages.findIndex((img) => img === color.image);
            if (matchedIndex >= 0) {
                setActiveImageIndex(matchedIndex);
                return;
            }
        }
        if (index >= 0 && index < galleryImages.length) {
            setActiveImageIndex(index);
        }
    };

    const handleIncrease = () => {
        if (quantity < maxStock) setQuantity((prev) => prev + 1);
    };

    const handleDecrease = () => {
        if (quantity > 1) setQuantity((prev) => prev - 1);
    };

    const getImageSrc = (imagePath: string | undefined) => {
        if (!imagePath) return '/src/assets/images/bike01.png';
        if (/^(https?:|data:|blob:|\/assets\/|\/src\/)/i.test(imagePath)) return imagePath;
        const fileName = imagePath.split('/').pop();
        return `/src/assets/images/${fileName}`;
    };

    const buildCartVariantItem = () => {
        const variantSuffix = [selectedSize, selectedColor].filter(Boolean).join('-');
        return {
            ...currentBike,
            id: variantSuffix ? `${currentBike.id}-${variantSuffix}` : currentBike.id,
            originalBikeId: currentBike.id,
            image: getImageSrc(currentImage),
            selectedSize: selectedSize || undefined,
            selectedColor: selectedColor || undefined,
        };
    };

    const handleAddToCart = async () => {
        const itemToAdd = buildCartVariantItem();
        const added = await onAddToCart?.(itemToAdd, quantity);

        if (added !== false) {
            const optionText = [
                selectedSize ? `Size ${selectedSize}` : '',
                selectedColor || '',
            ].filter(Boolean).join(' - ');

            showToast(
                `Đã thêm ${quantity} x "${currentBike.name}"${optionText ? ` (${optionText})` : ''} vào giỏ hàng!`,
                'success'
            );
        }
    };

    const handleBuyNow = async () => {
        const itemToAdd = buildCartVariantItem();
        await onBuyNow?.(itemToAdd, quantity);
    };

    const handleSubmitReview = (e: React.FormEvent) => {
        e.preventDefault();
        if (!user?.id || !reviewEligibility.eligibleOrderId) {
            showToast('Chỉ khách đã mua sản phẩm trong đơn đã giao mới được đánh giá.', 'warning');
            return;
        }
        if (!commentInput.trim()) {
            showToast('Vui lòng nhập nội dung đánh giá!', 'warning');
            return;
        }

        try {
            saveProductReview({
                orderId: reviewEligibility.eligibleOrderId,
                productId: String(currentBike.id),
                userId: user.id,
                rating: ratingInput,
                comment: commentInput,
            });
            refreshReviews(String(currentBike.id), user.id);
            setCommentInput('');
            setRatingInput(5);
            showToast('Cảm ơn bạn đã gửi đánh giá sản phẩm!', 'success');
        } catch (error) {
            showToast(error instanceof Error ? error.message : 'Không thể lưu đánh giá.', 'danger');
        }
    };

    const handleSlideRelated = (direction: 'left' | 'right') => {
        const container = relatedSliderRef.current;
        if (!container) return;
        const scrollStep = container.clientWidth * 0.8;
        container.scrollBy({
            left: direction === 'left' ? -scrollStep : scrollStep,
            behavior: 'smooth',
        });
    };

    const categoryText = Array.isArray(currentBike.category)
        ? currentBike.category.join(', ')
        : (currentBike.category || 'Xe đạp');

    const specGroups: Record<string, Record<string, string>> = (() => {
        if (currentBike.specs && typeof currentBike.specs === 'object') {
            const values = Object.values(currentBike.specs);
            if (values.length > 0 && typeof values[0] === 'object' && values[0] !== null) {
                return currentBike.specs;
            }
        }
        return {};
    })();

    return (
        <section className="container py-3">
            <style>{`
                .related-slider-track {
                    display: flex;
                    gap: 12px;
                    overflow-x: auto;
                    scroll-snap-type: x mandatory;
                    scrollbar-width: none;
                    -ms-overflow-style: none;
                }
                .related-slider-track::-webkit-scrollbar {
                    display: none;
                }
                .related-slide-card {
                    flex: 0 0 calc((100% - 12px) / 2);
                    max-width: calc((100% - 12px) / 2);
                    scroll-snap-align: start;
                }
                @media (min-width: 768px) {
                    .related-slider-track {
                        gap: 16px;
                    }
                    .related-slide-card {
                        flex: 0 0 calc((100% - 64px) / 5);
                        max-width: calc((100% - 64px) / 5);
                    }
                }
            `}</style>

            <nav aria-label="breadcrumb" className="mb-3">
                <ol className="breadcrumb mb-0">
                    <li className="breadcrumb-item">
                        <a
                            href="#"
                            className="text-decoration-none text-muted"
                            onClick={(e) => {
                                e.preventDefault();
                                onSelectTab?.('Tất cả');
                            }}
                        >
                            Trang chủ
                        </a>
                    </li>
                    <li className="breadcrumb-item">
                        <a
                            href="#"
                            className="text-decoration-none text-muted"
                            onClick={(e) => {
                                e.preventDefault();
                                onSelectTab?.(categoryText);
                            }}
                        >
                            {categoryText}
                        </a>
                    </li>
                    <li className="breadcrumb-item active text-dark fw-bold" aria-current="page">
                        {bike.name}
                    </li>
                </ol>
            </nav>

            <div className="border-0 mb-4">
                <div className="row g-4 align-items-start">
                    <div className="col-12 col-md-5 text-center">
                        <div className="p-4 bg-light rounded-4 d-flex align-items-center justify-content-center mb-3" style={{ minHeight: '320px' }}>
                            <img
                                src={getImageSrc(currentImage)}
                                alt={bike.name}
                                className="img-fluid object-fit-contain"
                                style={{ maxHeight: '280px' }}
                                onError={(e) => {
                                    (e.target as HTMLImageElement).src =
                                        'https://images.unsplash.com/photo-1485965120184-e220f721d03e?auto=format&fit=crop&w=600&q=80';
                                }}
                            />
                        </div>

                        {galleryImages.length > 1 && (
                            <div className="d-flex justify-content-center gap-2 flex-wrap">
                                {galleryImages.map((imgName, idx) => (
                                    <button
                                        key={`${imgName}-${idx}`}
                                        type="button"
                                        onClick={() => setActiveImageIndex(idx)}
                                        className={`btn p-1 bg-light rounded-3 border ${
                                            activeImageIndex === idx ? 'border-dark border-2 shadow-sm' : 'border-secondary-subtle opacity-75'
                                        }`}
                                        style={{ width: '64px', height: '64px' }}
                                    >
                                        <img
                                            src={getImageSrc(imgName)}
                                            alt={`${bike.name} ${idx + 1}`}
                                            className="img-fluid h-100 w-100 object-fit-contain"
                                        />
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="col-12 col-md-7">
                        <h3 className="fw-bold text-dark mb-3">{bike.name}</h3>

                        <div className="d-flex flex-column align-items-start gap-1 mb-3">
                            <div className="d-flex align-items-center gap-2">
                                <span className="fs-2 fw-bold text-nowrap">
                                    {bike.price?.toLocaleString('vi-VN')} đ
                                </span>
                                {bike.discount && (
                                    <span className="badge bg-danger fs-6">
                                        {bike.discount}
                                    </span>
                                )}
                            </div>
                            {bike.originalPrice && (
                                <span className="text-muted text-decoration-line-through fs-6 text-nowrap">
                                    {bike.originalPrice?.toLocaleString('vi-VN')} đ
                                </span>
                            )}
                        </div>

                        <div className="mb-3">
                            <span className="text-muted me-2">Tình trạng:</span>
                            {maxStock > 0 ? (
                                <span className="text-success py-1">
                                    Còn {maxStock} sản phẩm
                                </span>
                            ) : (
                                <span className="text-danger py-1">
                                    Hết hàng
                                </span>
                            )}
                        </div>

                        {availableColors.length > 0 && (
                            <div className="mb-3">
                                <label className="form-label fw-semibold text-dark d-block mb-2">
                                    Màu sắc:
                                </label>
                                <div className="d-flex flex-wrap gap-2">
                                    {availableColors.map((color, index) => {
                                        const isSelected = selectedColor === color.name;
                                        return (
                                            <button
                                                key={color.name}
                                                type="button"
                                                onClick={() => handleSelectColor(color, index)}
                                                className={`btn btn-sm rounded-3 px-3 py-2 fw-bold ${
                                                    isSelected ? 'btn-dark text-white' : 'btn-outline-secondary'
                                                }`}
                                            >
                                                {color.name}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        <div className="mb-4">
                            <label className="form-label fw-semibold text-dark d-block mb-2">
                                Size khung:
                            </label>
                            <div className="d-flex flex-wrap gap-2">
                                {availableSizes.map((size) => {
                                    const isSelected = selectedSize === size;
                                    return (
                                        <button
                                            key={size}
                                            type="button"
                                            onClick={() => setSelectedSize(size)}
                                            className={`btn px-3 py-2 fw-bold rounded-3 ${
                                                isSelected ? 'btn-dark text-white' : 'btn-outline-secondary'
                                            }`}
                                            style={{ minWidth: '50px' }}
                                        >
                                            {size}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="mb-4">
                            <label className="form-label fw-semibold text-dark d-block">
                                Số lượng mua:
                            </label>
                            <div className="d-flex align-items-center gap-3">
                                <div className="input-group" style={{ width: '140px' }}>
                                    <button
                                        className="btn btn-outline-secondary px-3"
                                        type="button"
                                        onClick={handleDecrease}
                                        disabled={quantity <= 1 || maxStock === 0}
                                    >
                                        -
                                    </button>
                                    <input
                                        type="text"
                                        className="form-control text-center shadow-none p-0"
                                        value={quantity}
                                        readOnly
                                        style={{ textAlign: 'center', backgroundColor: '#fff' }}
                                    />
                                    <button
                                        className="btn btn-outline-secondary px-3"
                                        type="button"
                                        onClick={handleIncrease}
                                        disabled={quantity >= maxStock || maxStock === 0}
                                    >
                                        +
                                    </button>
                                </div>
                                {quantity >= maxStock && maxStock > 0 && (
                                    <small className="text-danger fw-semibold">
                                        (Đã đạt giới hạn tồn kho)
                                    </small>
                                )}
                            </div>
                        </div>

                        {maxStock === 0 ? (
                            <button
                                type="button"
                                className="btn btn-secondary px-4 py-2 rounded-3 fw-bold"
                                disabled
                            >
                                <i className="fa-solid fa-cart-plus me-2"></i>
                                Tạm hết hàng
                            </button>
                        ) : (
                            <>
                                <div className="d-flex flex-wrap gap-2">
                                    <button
                                        type="button"
                                        className="btn btn-outline-dark px-3 py-2 rounded-3 fw-semibold"
                                        onClick={handleAddToCart}
                                        disabled={!canUseCart}
                                        title={!canUseCart ? 'Tài khoản chỉ xem không thể thêm vào giỏ' : undefined}
                                    >
                                        <i className="fa-solid fa-cart-plus me-2"></i>
                                        Thêm vào giỏ hàng
                                    </button>
                                    <button
                                        type="button"
                                        className="btn btn-dark px-4 py-2 rounded-3 fw-bold"
                                        onClick={handleBuyNow}
                                        disabled={!canPlaceOrder}
                                        title={!canPlaceOrder ? 'Tài khoản chỉ xem không thể mua hàng' : undefined}
                                    >
                                        <i className="fa-solid fa-bolt me-2"></i>
                                        Mua ngay
                                    </button>
                                </div>
                                {(!canUseCart || !canPlaceOrder) && (
                                    <small className="text-muted d-block mt-2">
                                        <i className="fa-regular fa-eye me-1"></i>
                                        Tài khoản chỉ xem chỉ hỗ trợ xem thông tin sản phẩm.
                                    </small>
                                )}
                            </>
                        )}
                    </div>
                </div>

                {/* Thanh tab: mobile xếp dọc căn giữa tô nền tab chọn, laptop thanh ngang gạch chân trắng */}
                <div className="mt-5">
                    <div className="detail-tab-bar">
                        <button
                            type="button"
                            onClick={() => setActiveTab('description')}
                            className={`detail-tab-btn ${activeTab === 'description' ? 'active' : ''}`}
                        >
                            MÔ TẢ SẢN PHẨM
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('warranty')}
                            className={`detail-tab-btn ${activeTab === 'warranty' ? 'active' : ''}`}
                        >
                            BẢO HÀNH ĐỔI TRẢ
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('reviews')}
                            className={`detail-tab-btn ${activeTab === 'reviews' ? 'active' : ''}`}
                        >
                            ĐÁNH GIÁ ({reviews.length})
                        </button>
                    </div>

                    <div className="pt-4">
                        {activeTab === 'description' && (
                            <div className="text-dark">
                                {Object.entries(specGroups).map(([groupTitle, items]) => (
                                    <div key={groupTitle} className="mb-3">
                                        <h6 className="fw-bold text-dark mb-2">{groupTitle}:</h6>
                                        <ul className="mb-3 ps-4">
                                            {Object.entries(items).map(([label, value]) => (
                                                <li key={label} className="mb-2 text-secondary">
                                                    <strong className="text-dark">{label}:</strong> {value}
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                ))}

                                {bike.description && (
                                    <div className={Object.keys(specGroups).length > 0 ? 'mt-3 pt-3 border-top' : ''}>
                                        <h6 className="fw-bold text-dark mb-2">Giới thiệu thêm:</h6>
                                        <p className="text-secondary mb-0">{bike.description}</p>
                                    </div>
                                )}

                                {Object.keys(specGroups).length === 0 && !bike.description && (
                                    <p className="text-muted mb-0">Chưa có thông tin mô tả cho sản phẩm này.</p>
                                )}
                            </div>
                        )}

                        {activeTab === 'warranty' && (
                            <div className="text-secondary">
                                <h6 className="fw-bold text-dark mb-2">1. Chính sách bảo hành chính hãng:</h6>
                                <ul className="mb-3 ps-4">
                                    <li className="mb-2">
                                        <strong className="text-dark">Khung sườn xe:</strong> Bảo hành chính hãng <strong>05 năm</strong> đối với các lỗi nứt, gãy mối hàn do nhà sản xuất.
                                    </li>
                                    <li className="mb-2">
                                        <strong className="text-dark">Bộ truyền động, phuộc, phanh:</strong> Bảo hành <strong>12 tháng</strong> theo tiêu chuẩn của hãng.
                                    </li>
                                    <li className="mb-2">
                                        <strong className="text-dark">Bảo dưỡng miễn phí:</strong> Miễn phí cân chỉnh phanh, đề và tra dầu định kỳ trong <strong>12 tháng đầu</strong> tại hệ thống cửa hàng BikeShop.
                                    </li>
                                </ul>

                                <h6 className="fw-bold text-dark mb-2">2. Chính sách đổi trả sản phẩm:</h6>
                                <ul className="mb-0 ps-4">
                                    <li className="mb-2">
                                        Đổi mới <strong>1 đổi 1 trong vòng 7 ngày</strong> đầu tiên nếu phát sinh lỗi kỹ thuật từ nhà sản xuất.
                                    </li>
                                    <li className="mb-2">
                                        Sản phẩm đổi trả cần giữ nguyên tình trạng ban đầu, chưa trầy xước, đầy đủ phụ kiện và hóa đơn mua hàng.
                                    </li>
                                    <li>
                                        Không áp dụng bảo hành đối với các hao mòn tự nhiên (săm, lốp, má phanh, dây cáp) hoặc hư hỏng do tai nạn, sử dụng sai mục đích.
                                    </li>
                                </ul>
                            </div>
                        )}

                        {activeTab === 'reviews' && (
                            <div>
                                {ratingSummary.count > 0 && (
                                    <div className="d-flex align-items-center gap-2 mb-3">
                                        <span className="fw-bold fs-5 text-dark">{ratingSummary.average.toFixed(1)}/5</span>
                                        <span className="text-warning">
                                            {'★'.repeat(Math.round(ratingSummary.average))}
                                            {'☆'.repeat(5 - Math.round(ratingSummary.average))}
                                        </span>
                                        <small className="text-muted">({ratingSummary.count} đánh giá đã xác thực mua hàng)</small>
                                    </div>
                                )}

                                {user && canPlaceOrder && reviewEligibility.eligibleOrderId ? (
                                    <form onSubmit={handleSubmitReview} className="p-3 bg-light rounded-3 border mb-4">
                                        <h6 className="fw-bold text-dark mb-1">
                                            Viết đánh giá của bạn ({user.name || user.fullName || user.username || user.email})
                                        </h6>
                                        <small className="text-muted d-block mb-2">
                                            Đơn hàng đủ điều kiện: <strong>{reviewEligibility.eligibleOrderId}</strong>
                                        </small>
                                        <div className="mb-2 d-flex align-items-center gap-2">
                                            <span className="small text-muted">Chọn số sao:</span>
                                            {[1, 2, 3, 4, 5].map((star) => (
                                                <button
                                                    key={star}
                                                    type="button"
                                                    onClick={() => setRatingInput(star)}
                                                    className="btn btn-sm p-0 border-0 bg-transparent"
                                                >
                                                    <i
                                                        className={`fa-solid fa-star fs-5 ${
                                                            star <= ratingInput ? 'text-warning' : 'text-secondary opacity-25'
                                                        }`}
                                                    ></i>
                                                </button>
                                            ))}
                                        </div>
                                        <div className="mb-2">
                                            <textarea
                                                className="form-control shadow-none"
                                                rows={3}
                                                placeholder="Chia sẻ cảm nhận của bạn về chiếc xe này..."
                                                value={commentInput}
                                                onChange={(e) => setCommentInput(e.target.value)}
                                            ></textarea>
                                        </div>
                                        <button type="submit" className="btn btn-success btn-sm px-4 fw-semibold">
                                            Gửi đánh giá
                                        </button>
                                    </form>
                                ) : user && !canPlaceOrder ? (
                                    <div className="p-3 bg-light rounded-3 border mb-4 text-muted">
                                        <i className="fa-regular fa-eye me-2"></i>
                                        Tài khoản chỉ xem không hỗ trợ gửi đánh giá sản phẩm.
                                    </div>
                                ) : user && reviewEligibility.hasReviewedAllDeliveredOrders ? (
                                    <div className="p-3 bg-light rounded-3 border mb-4 text-success">
                                        <i className="fa-solid fa-circle-check me-2"></i>
                                        Bạn đã gửi đánh giá cho tất cả đơn hàng đã giao của sản phẩm này.
                                    </div>
                                ) : user ? (
                                    <div className="p-3 bg-light rounded-3 border mb-4 text-muted">
                                        <i className="fa-solid fa-bag-shopping me-2"></i>
                                        Chỉ khách đã mua và nhận hàng thành công sản phẩm này mới có thể viết đánh giá.
                                    </div>
                                ) : (
                                    <div className="p-3 bg-light rounded-3 border mb-4 d-flex flex-wrap align-items-center justify-content-between gap-2">
                                        <span className="text-muted">
                                            <i className="fa-solid fa-lock me-2"></i>
                                            Vui lòng <strong>đăng nhập</strong> để xem điều kiện và gửi đánh giá cho sản phẩm này.
                                        </span>
                                        {openLoginModal && (
                                            <button
                                                type="button"
                                                className="btn btn-outline-secondary"
                                                onClick={openLoginModal}
                                            >
                                                Đăng nhập ngay
                                            </button>
                                        )}
                                    </div>
                                )}

                                {reviews.length === 0 ? (
                                    <p className="text-muted mb-0">Chưa có đánh giá nào từ khách đã mua sản phẩm này.</p>
                                ) : (
                                    <div className="d-flex flex-column gap-3">
                                        {reviews.map((rev) => (
                                            <div key={rev.id} className="p-3 border rounded-3 bg-white">
                                                <div className="d-flex justify-content-between align-items-center mb-1">
                                                    <div className="d-flex align-items-center gap-2">
                                                        {rev.avatar ? (
                                                            <img
                                                                src={rev.avatar}
                                                                alt={rev.userName}
                                                                className="rounded-circle object-fit-cover border"
                                                                style={{ width: '32px', height: '32px' }}
                                                            />
                                                        ) : (
                                                            <div
                                                                className="rounded-circle bg-dark text-white d-flex align-items-center justify-content-center fw-bold small flex-shrink-0"
                                                                style={{ width: '32px', height: '32px' }}
                                                            >
                                                                {rev.userName.charAt(0).toUpperCase()}
                                                            </div>
                                                        )}
                                                        <div>
                                                            <strong className="text-dark">{rev.userName}</strong>
                                                            <span className="badge bg-light text-success border ms-2" style={{ fontSize: '11px' }}>
                                                                Đã mua hàng
                                                            </span>
                                                        </div>
                                                    </div>
                                                    <small className="text-muted">{rev.date}</small>
                                                </div>
                                                <div className="mb-2">
                                                    {[1, 2, 3, 4, 5].map((star) => (
                                                        <i
                                                            key={star}
                                                            className={`fa-solid fa-star small me-1 ${
                                                                star <= rev.rating ? 'text-warning' : 'text-secondary opacity-25'
                                                            }`}
                                                        ></i>
                                                    ))}
                                                </div>
                                                <p className="text-secondary small mb-0">{rev.comment}</p>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {relatedBikes.length > 0 && (
                <div className="mt-5 pt-4 border-top">
                    <h4 className="fw-bold text-dark mb-4 border-start border-4 border-dark ps-3">
                        SẢN PHẨM LIÊN QUAN
                    </h4>

                    <div className="d-flex align-items-center gap-2 gap-md-3">
                        <button
                            type="button"
                            className="btn btn-outline-dark rounded-circle d-none d-md-flex align-items-center justify-content-center flex-shrink-0 shadow-sm"
                            style={{ width: '40px', height: '40px' }}
                            onClick={() => handleSlideRelated('left')}
                            title="Sản phẩm trước"
                            aria-label="Sản phẩm trước"
                        >
                            <i className="fa-solid fa-chevron-left"></i>
                        </button>

                        <div ref={relatedSliderRef} className="related-slider-track flex-grow-1 py-1">
                            {relatedBikes.map((item) => {
                                const liked = isInWishlist(item.id);
                                return (
                                    <div key={item.id} className="related-slide-card">
                                        <div className="card product-card h-100 rounded-3 overflow-hidden bg-white shadow-sm position-relative">
                                            {item.discount && (
                                                <span className="position-absolute top-0 start-0 badge bg-danger m-2 z-1">
                                                    {item.discount}
                                                </span>
                                            )}

                                            <div
                                                className="d-flex align-items-center justify-content-center bg-light p-2"
                                                style={{ height: '150px', cursor: onSelectBike ? 'pointer' : 'default' }}
                                                onClick={() => {
                                                    if (onSelectBike) {
                                                        onSelectBike(item);
                                                        window.scrollTo({ top: 0, behavior: 'smooth' });
                                                    }
                                                }}
                                            >
                                                <img
                                                    src={getImageSrc(item.image)}
                                                    alt={item.name}
                                                    className="w-100 h-100 object-fit-contain"
                                                    onError={(e) => {
                                                        (e.target as HTMLImageElement).src =
                                                            'https://images.unsplash.com/photo-1485965120184-e220f721d03e?auto=format&fit=crop&w=300&q=80';
                                                    }}
                                                />
                                            </div>

                                            <div className="card-body d-flex flex-column p-2 p-md-3">
                                                <div className="d-flex justify-content-between align-items-center mb-1 gap-1">
                                                    <small className="text-muted text-truncate" style={{ fontSize: '11px' }}>
                                                        {item.category}
                                                    </small>
                                                    {canUseCart && (
                                                        <button
                                                            type="button"
                                                            className="btn btn-sm p-0 border-0 bg-transparent flex-shrink-0"
                                                            title={liked ? 'Bỏ khỏi yêu thích' : 'Thêm vào yêu thích'}
                                                            onClick={() => toggleWishlist(item)}
                                                        >
                                                            <i className={`${liked ? 'fa-solid text-danger' : 'fa-regular text-secondary'} fa-heart`}></i>
                                                        </button>
                                                    )}
                                                </div>

                                                <h6
                                                    className="card-title fw-bold text-dark text-truncate mb-2"
                                                    style={{ fontSize: '14px', cursor: onSelectBike ? 'pointer' : 'default' }}
                                                    title={item.name}
                                                    onClick={() => {
                                                        if (onSelectBike) {
                                                            onSelectBike(item);
                                                            window.scrollTo({ top: 0, behavior: 'smooth' });
                                                        }
                                                    }}
                                                >
                                                    {item.name}
                                                </h6>

                                                <div className="mt-auto">
                                                    <div className="mb-2" style={{ minHeight: '38px' }}>
                                                        <div className="text-danger fw-bold lh-1" style={{ fontSize: '15px' }}>
                                                            {item.price?.toLocaleString('vi-VN')} đ
                                                        </div>
                                                        {item.originalPrice && (
                                                            <div className="text-muted text-decoration-line-through mt-1" style={{ fontSize: '11px' }}>
                                                                {item.originalPrice?.toLocaleString('vi-VN')} đ
                                                            </div>
                                                        )}
                                                    </div>

                                                    {item.stock === 0 ? (
                                                        <button
                                                            type="button"
                                                            className="btn w-100 btn-sm py-2 fw-semibold btn-secondary disabled"
                                                            disabled
                                                        >
                                                            <i className="fa-solid fa-cart-plus me-1"></i>
                                                            Tạm hết hàng
                                                        </button>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            className="btn w-100 btn-dark btn-sm py-2 fw-semibold"
                                                            onClick={() => {
                                                                if (onSelectBike) {
                                                                    onSelectBike(item);
                                                                    window.scrollTo({ top: 0, behavior: 'smooth' });
                                                                }
                                                            }}
                                                        >
                                                            <i className="fa-solid fa-bolt me-1"></i>
                                                            Deal giới hạn
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        <button
                            type="button"
                            className="btn btn-outline-dark rounded-circle d-none d-md-flex align-items-center justify-content-center flex-shrink-0 shadow-sm"
                            style={{ width: '40px', height: '40px' }}
                            onClick={() => handleSlideRelated('right')}
                            title="Sản phẩm tiếp theo"
                            aria-label="Sản phẩm tiếp theo"
                        >
                            <i className="fa-solid fa-chevron-right"></i>
                        </button>
                    </div>
                </div>
            )}
        </section>
    );
}