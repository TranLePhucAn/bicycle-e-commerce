import { useAuth } from '../../context/AuthContext';
import { useWishlist } from '../../context/WishlistContext';
import { hasPermission } from '../../services/permissions';

export default function BikeCard({bike, onDetailClick, showCategory = true,}: { bike: any; onDetailClick?: (bike: any) => void; showCategory?: boolean; }) {
    const { user } = useAuth();
    const { isInWishlist, toggleWishlist } = useWishlist();

    const canUseCart = !user || hasPermission(user.role, 'use-cart');
    const liked = isInWishlist(bike.id);

    const getStatusBadgeClass = (status: any) => {
        switch (status) {
            case 'Sắp hết':
                return 'bg-warning text-dark';
            case 'Hết hàng':
                return 'bg-secondary';
            default:
                return 'bg-dark';
        }
    };

    const getImageSrc = (imagePath: string | undefined) => {
        if (!imagePath) return '/src/assets/images/bike01.png';
        if (/^(https?:|data:|blob:|\/assets\/|\/src\/)/i.test(imagePath)) return imagePath;
        const fileName = imagePath.split('/').pop();
        return `/src/assets/images/${fileName}`;
    };

    const wishlistButton = canUseCart && (
        <button
            type="button"
            className="btn btn-sm p-0 border-0 bg-transparent flex-shrink-0"
            title={liked ? 'Bỏ khỏi yêu thích' : 'Thêm vào yêu thích'}
            onClick={() => toggleWishlist(bike)}
        >
            <i className={`${liked ? 'fa-solid text-danger' : 'fa-regular text-secondary'} fa-heart fs-6`}></i>
        </button>
    );

    return (
        <div className="col-12 col-sm-6 col-md-4 col-lg-3">
            <div className="card product-card h-100 rounded-3 overflow-hidden bg-white shadow-sm position-relative">
                {bike.discount && (
                    <span className="position-absolute top-0 start-0 badge bg-danger m-2 z-1">
                        {bike.discount}
                    </span>
                )}

                {bike.isNew ? (
                    <span className="position-absolute top-0 end-0 badge bg-primary m-2 z-1">
                        Mới
                    </span>
                ) : (
                    bike.status && bike.status !== 'Còn hàng' && (
                        <span className={`position-absolute top-0 end-0 badge m-2 z-1 ${getStatusBadgeClass(bike.status)}`}>
                            {bike.status}
                        </span>
                    )
                )}

                <div
                    className="product-img-wrapper d-flex align-items-center justify-content-center bg-light p-2"
                    style={{ height: '180px', cursor: 'pointer' }}
                    onClick={() => onDetailClick?.(bike)}
                >
                    <img
                        src={getImageSrc(bike.image)}
                        alt={bike.name}
                        className="w-100 h-100 object-fit-contain"
                        onError={(e) => {
                            (e.target as HTMLImageElement).src =
                                'https://images.unsplash.com/photo-1485965120184-e220f721d03e?auto=format&fit=crop&w=300&q=80';
                        }}
                    />
                </div>

                <div className="card-body d-flex flex-column">
                    {showCategory ? (
                        <>
                            <div className="d-flex justify-content-between align-items-center mb-1 gap-2">
                                <small className="text-muted text-truncate">{bike.category}</small>
                                {wishlistButton}
                            </div>
                            <h5
                                className="card-title fs-6 fw-bold text-dark text-truncate mb-2"
                                title={bike.name}
                                style={{ cursor: 'pointer' }}
                                onClick={() => onDetailClick?.(bike)}
                            >
                                {bike.name}
                            </h5>
                        </>
                    ) : (
                        <div className="d-flex justify-content-between align-items-center gap-2 mb-2">
                            <h5
                                className="card-title fs-6 fw-bold text-dark text-truncate mb-0"
                                title={bike.name}
                                style={{ cursor: 'pointer' }}
                                onClick={() => onDetailClick?.(bike)}
                            >
                                {bike.name}
                            </h5>
                            {wishlistButton}
                        </div>
                    )}

                    <div className="mt-auto">
                        <div className="d-flex flex-column justify-content-start mb-2" style={{ minHeight: '48px' }}>
                            <div className="text-danger fw-bold fs-5 lh-1">
                                {bike.price?.toLocaleString('vi-VN')} đ
                            </div>
                            {bike.originalPrice && (
                                <div className="text-muted text-decoration-line-through mt-1" style={{ fontSize: '13px' }}>
                                    {bike.originalPrice?.toLocaleString('vi-VN')} đ
                                </div>
                            )}
                        </div>

                        <div className="d-flex justify-content-between align-items-center mb-3 text-muted small">
                            <span>Mã: {bike.id}</span>
                            <span>Kho: {bike.stock}</span>
                        </div>

                        {bike.stock === 0 ? (
                            <button
                                type="button"
                                className="btn w-100 btn-sm py-2 fw-semibold btn-secondary disabled"
                                disabled
                            >
                                <i className="fa-solid fa-cart-plus me-2"></i>
                                Tạm hết hàng
                            </button>
                        ) : (
                            <button
                                type="button"
                                className="btn w-100 btn-dark btn-sm py-2 fw-semibold"
                                onClick={() => onDetailClick?.(bike)}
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
}