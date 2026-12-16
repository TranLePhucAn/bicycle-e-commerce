import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
    addProduct,
    editProduct,
    getAllProducts,
    getProductsSnapshot,
    removeProduct,
    type BikeProduct,
} from '../../services/productService';
import { syncServerCatalog } from '../../services/vnpayClient';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { hasPermission } from '../../services/permissions';

interface CatalogManagerPageProps {
    onGoHome?: () => void;
}

const DEFAULT_CATEGORIES = [
    'Xe địa hình - MTB',
    'Xe đạp đua - Road',
    'Xe đường phố - Touring',
    'Xe đạp gấp',
];

const ALL_FRAME_SIZES = ['S', 'M', 'L', 'XL'];

const bikeImages = import.meta.glob('../../assets/images/*.png', {
    eager: true,
    import: 'default',
    query: '?url',
});

function resolvePreviewImage(imagePath: string | undefined): string {
    if (!imagePath) return (bikeImages['../../assets/images/bike01.png'] as string | undefined) || '';
    if (/^(https?:|data:|blob:|\/assets\/|\/src\/)/i.test(imagePath)) return imagePath;
    const fileName = imagePath.split('/').pop();
    return (bikeImages[`../../assets/images/${fileName}`] as string | undefined) || imagePath;
}

function getProductStatusLabel(product: BikeProduct): string {
    return product.status || ((product.stock ?? 0) === 0 ? 'Hết hàng' : (product.stock ?? 0) <= 5 ? 'Sắp hết' : 'Còn hàng');
}

function parseVndPrice(raw: string): number {
    const cleaned = raw.trim().replace(/[.\s,]/g, '').replace(/(đ|vnd)$/i, '');
    if (!cleaned || !/^\d+$/.test(cleaned)) return NaN;
    return Number(cleaned);
}

function formatVndInput(raw: string): string {
    const parsed = parseVndPrice(raw);
    return Number.isFinite(parsed) ? parsed.toLocaleString('vi-VN') : raw;
}

export default function CatalogManagerPage(_props: CatalogManagerPageProps) {
    const { showToast } = useToast();
    const { user } = useAuth();
    const canManageContent = hasPermission(user?.role, 'manage-content');

    const [products, setProducts] = useState<BikeProduct[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [showModal, setShowModal] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [deletingProduct, setDeletingProduct] = useState<BikeProduct | null>(null);

    const [form, setForm] = useState({
        name: '',
        brand: '',
        category: DEFAULT_CATEGORIES[0],
        price: '',
        originalPrice: '',
        discount: '',
        stock: '10',
        image: 'bike01.png',
        frameSize: ['S', 'M', 'L'] as string[],
        colorsText: '',
        description: '',
    });

    const loadProducts = async () => {
        setLoading(true);
        try {
            const list = await getAllProducts();
            setProducts(list);
        } catch (error) {
            showToast(error instanceof Error ? error.message : 'Không thể tải danh sách sản phẩm.', 'danger');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadProducts();
    }, []);

    const searchedProducts = useMemo(() => {
        const kw = search.trim().toLowerCase();
        if (!kw) return products;
        return products.filter((item) =>
            item.id.toLowerCase().includes(kw) ||
            item.name.toLowerCase().includes(kw) ||
            item.brand.toLowerCase().includes(kw) ||
            item.category.toLowerCase().includes(kw)
        );
    }, [products, search]);

    const summary = useMemo(() => {
        const counts = {
            total: 0,
            totalUnits: 0,
            inStock: 0,
            inStockUnits: 0,
            lowStock: 0,
            lowStockUnits: 0,
            outOfStock: 0,
            outOfStockUnits: 0,
        };
        for (const item of searchedProducts) {
            const stock = Number(item.stock ?? 0);
            const label = getProductStatusLabel(item);
            counts.total += 1;
            counts.totalUnits += stock;
            if (label === 'Còn hàng') {
                counts.inStock += 1;
                counts.inStockUnits += stock;
            } else if (label === 'Sắp hết') {
                counts.lowStock += 1;
                counts.lowStockUnits += stock;
            } else if (label === 'Hết hàng') {
                counts.outOfStock += 1;
                counts.outOfStockUnits += stock;
            }
        }
        return counts;
    }, [searchedProducts]);

    const filterCards = [
        {
            value: '',
            label: 'Tất cả sản phẩm',
            count: summary.total,
            subtext: `Tồn kho: ${summary.totalUnits}`,
            textClass: 'text-primary',
            activeBorder: 'border-primary',
        },
        {
            value: 'Còn hàng',
            label: 'Còn hàng',
            count: summary.inStock,
            subtext: `Tồn kho: ${summary.inStockUnits}`,
            textClass: 'text-success',
            activeBorder: 'border-success',
        },
        {
            value: 'Sắp hết',
            label: 'Sắp hết',
            count: summary.lowStock,
            subtext: `Tồn kho: ${summary.lowStockUnits}`,
            textClass: 'text-warning',
            activeBorder: 'border-warning',
        },
        {
            value: 'Hết hàng',
            label: 'Hết hàng',
            count: summary.outOfStock,
            subtext: `Tồn kho: ${summary.outOfStockUnits}`,
            textClass: 'text-secondary',
            activeBorder: 'border-secondary',
        },
    ];

    const filteredProducts = useMemo(() => {
        if (!statusFilter) return searchedProducts;
        return searchedProducts.filter((item) => getProductStatusLabel(item) === statusFilter);
    }, [searchedProducts, statusFilter]);

    const filteredStockTotal = useMemo(
        () => filteredProducts.reduce((sum, item) => sum + Number(item.stock ?? 0), 0),
        [filteredProducts]
    );

    const openCreateModal = () => {
        setEditingId(null);
        setForm({
            name: '',
            brand: '',
            category: DEFAULT_CATEGORIES[0],
            price: '',
            originalPrice: '',
            discount: '',
            stock: '10',
            image: 'bike01.png',
            frameSize: ['S', 'M', 'L'],
            colorsText: '',
            description: '',
        });
        setShowModal(true);
    };

    const openEditModal = (product: BikeProduct) => {
        setEditingId(product.id);
        setForm({
            name: product.name || '',
            brand: product.brand || '',
            category: product.category || DEFAULT_CATEGORIES[0],
            price: product.price !== undefined ? Number(product.price).toLocaleString('vi-VN') : '',
            originalPrice: product.originalPrice ? Number(product.originalPrice).toLocaleString('vi-VN') : '',
            discount: product.discount || '',
            stock: String(product.stock ?? 0),
            image: product.image || 'bike01.png',
            frameSize: Array.isArray(product.frameSize) && product.frameSize.length > 0 ? product.frameSize : ['S', 'M', 'L'],
            colorsText: Array.isArray(product.colors)
                ? product.colors.map((c: any) => (typeof c === 'string' ? c : c?.name)).filter(Boolean).join(', ')
                : '',
            description: typeof product.description === 'string' ? product.description : '',
        });
        setShowModal(true);
    };

    const toggleFrameSize = (size: string) => {
        setForm((prev) => ({
            ...prev,
            frameSize: prev.frameSize.includes(size)
                ? prev.frameSize.filter((s) => s !== size)
                : [...prev.frameSize, size],
        }));
    };

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        const name = form.name.trim();
        const brand = form.brand.trim();
        const category = form.category.trim();
        const price = parseVndPrice(form.price);
        const stock = Number(form.stock);
        const originalPrice = form.originalPrice.trim() ? parseVndPrice(form.originalPrice) : undefined;

        if (!name || !brand || !category) {
            showToast('Vui lòng nhập đầy đủ tên xe, thương hiệu và danh mục.', 'warning');
            return;
        }
        if (!Number.isFinite(price) || price < 0) {
            showToast('Giá bán không hợp lệ (chỉ nhập số hoặc dấu chấm phân cách nghìn).', 'warning');
            return;
        }
        if (!Number.isInteger(stock) || stock < 0) {
            showToast('Số lượng tồn kho phải là số nguyên không âm.', 'warning');
            return;
        }
        if (originalPrice !== undefined && (!Number.isFinite(originalPrice) || originalPrice < price)) {
            showToast('Giá gốc phải lớn hơn hoặc bằng giá bán.', 'warning');
            return;
        }

        const colors = form.colorsText
            .split(',')
            .map((c) => c.trim())
            .filter(Boolean);

        const payload: Partial<BikeProduct> = {
            name,
            brand,
            category,
            price: Math.round(price),
            originalPrice: originalPrice ? Math.round(originalPrice) : undefined,
            discount: form.discount.trim() || undefined,
            stock,
            image: form.image.trim() || 'bike01.png',
            frameSize: form.frameSize.length > 0 ? form.frameSize : ['M'],
            colors: colors.length > 0 ? colors : undefined,
            ...(canManageContent ? { description: form.description.trim() || undefined } : {}),
        };

        setSaving(true);
        try {
            if (editingId) {
                const updated = await editProduct(editingId, payload);
                setProducts((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
                showToast(`Đã cập nhật "${updated.name}".`, 'success');
            } else {
                const created = await addProduct(payload as Omit<BikeProduct, 'id'>);
                setProducts((prev) => [created, ...prev]);
                showToast(`Đã thêm sản phẩm "${created.name}".`, 'success');
            }
            void syncServerCatalog(getProductsSnapshot(), true);
            setShowModal(false);
        } catch (error) {
            showToast(error instanceof Error ? error.message : 'Không thể lưu sản phẩm.', 'danger');
        } finally {
            setSaving(false);
        }
    };

    const confirmDelete = async () => {
        if (!deletingProduct) return;
        try {
            await removeProduct(deletingProduct.id);
            setProducts((prev) => prev.filter((item) => item.id !== deletingProduct.id));
            void syncServerCatalog(getProductsSnapshot(), true);
            showToast(`Đã xóa "${deletingProduct.name}".`, 'info');
        } catch (error) {
            showToast(error instanceof Error ? error.message : 'Không thể xóa sản phẩm.', 'danger');
        } finally {
            setDeletingProduct(null);
        }
    };

    return (
        <section className="container py-5">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4 border-bottom pb-3">
                <div>
                    <h3 className="fw-bold text-dark m-0">
                        <i className="fa-solid fa-boxes-stacked me-2 text-primary"></i>
                        Quản Lý Sản Phẩm &amp; Nội Dung
                    </h3>
                    <small className="text-muted">
                        Dành cho vai trò <strong className="text-dark">Nhân viên nội dung</strong> ({products.length} sản phẩm trong Fake API)
                    </small>
                </div>
                <div className="d-flex flex-wrap gap-2">
                    <button type="button" className="btn btn-primary btn-sm fw-semibold" onClick={openCreateModal}>
                        <i className="fa-solid fa-plus me-1"></i> Thêm sản phẩm
                    </button>
                </div>
            </div>

            <div className="row g-3 mb-4">
                {filterCards.map((card) => {
                    const isActive = statusFilter === card.value;
                    return (
                        <div className="col-6 col-md-3" key={card.label}>
                            <button
                                type="button"
                                onClick={() => setStatusFilter((current) => (card.value && current === card.value ? '' : card.value))}
                                className={`card w-100 text-start rounded-3 h-100 shadow-sm ${
                                    isActive ? `border-2 ${card.activeBorder}` : 'border border-light-subtle'
                                }`}
                                aria-pressed={isActive}
                            >
                                <div className="card-body">
                                    <div className="d-flex justify-content-between align-items-center mb-1">
                                        <span className="small text-muted">{card.label}</span>
                                        {isActive && <i className={`fa-solid fa-filter small ${card.textClass}`}></i>}
                                    </div>
                                    <div className={`fs-4 fw-bold ${card.textClass}`}>{card.count} mẫu</div>
                                    <div className="text-muted" style={{ fontSize: '12px' }}>{card.subtext}</div>
                                </div>
                            </button>
                        </div>
                    );
                })}
            </div>

            <div className="mb-4">
                <div className="input-group input-group-lg shadow-sm rounded-3 overflow-hidden">
                    <span className="input-group-text bg-white border-end-0 text-muted px-3">
                        <i className="fa-solid fa-magnifying-glass"></i>
                    </span>
                    <input
                        type="text"
                        className="form-control border-start-0 shadow-none"
                        placeholder="Tìm kiếm sản phẩm theo mã (BK-...), tên xe, thương hiệu hoặc danh mục..."
                        aria-label="Tìm kiếm sản phẩm"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                    {search && (
                        <button
                            type="button"
                            className="btn btn-outline-secondary border-start-0"
                            onClick={() => setSearch('')}
                            title="Xóa từ khóa tìm kiếm"
                            aria-label="Xóa từ khóa tìm kiếm"
                        >
                            <i className="fa-solid fa-xmark"></i>
                        </button>
                    )}
                </div>
            </div>

            <div className="card border-0 shadow-sm rounded-3 overflow-hidden">
                <div className="card-header bg-white py-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
                    <span className="fw-semibold text-dark">
                        Danh sách sản phẩm ({filteredProducts.length} mẫu • Tồn kho: {filteredStockTotal})
                        {statusFilter && <span className="badge bg-primary-subtle text-primary ms-2">{statusFilter}</span>}
                    </span>
                </div>

                {loading ? (
                    <div className="p-5 text-center text-muted">Đang tải danh sách sản phẩm...</div>
                ) : (
                    <div className="table-responsive">
                        <table className="table table-hover align-middle mb-0">
                            <thead className="table-light">
                            <tr>
                                <th>Mã</th>
                                <th>Sản phẩm</th>
                                <th>Danh mục</th>
                                <th className="text-end">Giá bán</th>
                                <th className="text-center">Tồn kho</th>
                                <th className="text-center">Trạng thái</th>
                                <th className="text-end">Thao tác</th>
                            </tr>
                            </thead>
                            <tbody>
                            {filteredProducts.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="text-center text-muted py-4">
                                        Không tìm thấy sản phẩm phù hợp.
                                    </td>
                                </tr>
                            ) : (
                                filteredProducts.map((item) => (
                                    <tr key={item.id}>
                                        <td className="fw-semibold text-nowrap">{item.id}</td>
                                        <td>
                                            <div className="d-flex align-items-center gap-2">
                                                <img
                                                    src={resolvePreviewImage(item.image)}
                                                    alt={item.name}
                                                    className="rounded border bg-light object-fit-contain p-1 flex-shrink-0"
                                                    style={{ width: '44px', height: '44px' }}
                                                />
                                                <div>
                                                    <div className="fw-semibold text-dark">{item.name}</div>
                                                    <small className="text-muted">{item.brand}</small>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="small text-secondary">{item.category}</td>
                                        <td className="text-end text-nowrap">
                                            <div className="fw-bold text-danger">{item.price?.toLocaleString('vi-VN')} đ</div>
                                            {item.originalPrice && (
                                                <small className="text-muted text-decoration-line-through">
                                                    {item.originalPrice.toLocaleString('vi-VN')} đ
                                                </small>
                                            )}
                                        </td>
                                        <td className="text-center fw-semibold">{item.stock}</td>
                                        <td className="text-center">
                                            {(() => {
                                                const statusLabel = getProductStatusLabel(item);
                                                return (
                                                    <span
                                                        className={`badge ${
                                                            statusLabel === 'Hết hàng'
                                                                ? 'bg-secondary'
                                                                : statusLabel === 'Sắp hết'
                                                                    ? 'bg-warning text-dark'
                                                                    : 'bg-success'
                                                        }`}
                                                    >
                                                        {statusLabel}
                                                    </span>
                                                );
                                            })()}
                                        </td>
                                        <td className="text-end text-nowrap">
                                            <div className="d-inline-flex gap-1">
                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-outline-primary"
                                                    onClick={() => openEditModal(item)}
                                                >
                                                    Sửa
                                                </button>
                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-outline-danger"
                                                    onClick={() => setDeletingProduct(item)}
                                                >
                                                    Xóa
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {showModal && (
                <div
                    className="modal fade show d-block"
                    role="dialog"
                    aria-modal="true"
                    style={{ backgroundColor: 'rgba(15, 23, 42, 0.6)', zIndex: 1080 }}
                    onMouseDown={(e) => {
                        if (e.target === e.currentTarget && !saving) setShowModal(false);
                    }}
                >
                    <div
                        className="modal-dialog modal-lg modal-dialog-centered"
                        style={{ maxHeight: 'calc(100vh - 2rem)', margin: '1rem auto' }}
                    >
                        <div
                            className="modal-content border-0 rounded-4 shadow-lg overflow-hidden d-flex flex-column"
                            style={{ maxHeight: 'calc(100vh - 2rem)' }}
                        >
                            <div className="modal-header bg-dark text-white flex-shrink-0">
                                <h5 className="modal-title fw-bold">
                                    {editingId ? `Cập nhật sản phẩm (${editingId})` : 'Thêm sản phẩm mới'}
                                </h5>
                                <button
                                    type="button"
                                    className="btn-close btn-close-white"
                                    disabled={saving}
                                    onClick={() => setShowModal(false)}
                                />
                            </div>

                            <div className="modal-body p-4" style={{ overflowY: 'auto' }}>
                                <form id="catalog-product-form" onSubmit={handleSubmit}>
                                    <div className="row g-3">
                                        <div className="col-12 col-md-6">
                                            <label className="form-label small fw-semibold">Tên xe *</label>
                                            <input
                                                type="text"
                                                className="form-control"
                                                value={form.name}
                                                onChange={(e) => setForm({ ...form, name: e.target.value })}
                                                required
                                            />
                                        </div>
                                        <div className="col-12 col-md-6">
                                            <label className="form-label small fw-semibold">Thương hiệu *</label>
                                            <input
                                                type="text"
                                                className="form-control"
                                                value={form.brand}
                                                onChange={(e) => setForm({ ...form, brand: e.target.value })}
                                                required
                                            />
                                        </div>
                                        <div className="col-12 col-md-6">
                                            <label className="form-label small fw-semibold">Danh mục *</label>
                                            <select
                                                className="form-select"
                                                value={form.category}
                                                onChange={(e) => setForm({ ...form, category: e.target.value })}
                                            >
                                                {DEFAULT_CATEGORIES.map((cat) => (
                                                    <option key={cat} value={cat}>{cat}</option>
                                                ))}
                                            </select>
                                        </div>
                                        <div className="col-12 col-md-6">
                                            <label className="form-label small fw-semibold">Ảnh đại diện (ví dụ: bike01.png hoặc URL)</label>
                                            <div className="d-flex align-items-center gap-2">
                                                <input
                                                    type="text"
                                                    className="form-control"
                                                    value={form.image}
                                                    onChange={(e) => setForm({ ...form, image: e.target.value })}
                                                />
                                                <img
                                                    src={resolvePreviewImage(form.image)}
                                                    alt="Preview"
                                                    className="rounded border bg-light object-fit-contain p-1 flex-shrink-0"
                                                    style={{ width: '38px', height: '38px' }}
                                                />
                                            </div>
                                        </div>
                                        <div className="col-12 col-md-4">
                                            <label className="form-label small fw-semibold">Giá bán (đ) *</label>
                                            <input
                                                type="text"
                                                inputMode="numeric"
                                                placeholder="8.590.000"
                                                className="form-control"
                                                value={form.price}
                                                onChange={(e) => setForm({ ...form, price: e.target.value })}
                                                onBlur={() => setForm((prev) => ({ ...prev, price: formatVndInput(prev.price) }))}
                                                required
                                            />
                                        </div>
                                        <div className="col-12 col-md-4">
                                            <label className="form-label small fw-semibold">Giá gốc (đ)</label>
                                            <input
                                                type="text"
                                                inputMode="numeric"
                                                placeholder="10.590.000"
                                                className="form-control"
                                                value={form.originalPrice}
                                                onChange={(e) => setForm({ ...form, originalPrice: e.target.value })}
                                                onBlur={() => setForm((prev) => ({ ...prev, originalPrice: prev.originalPrice.trim() ? formatVndInput(prev.originalPrice) : '' }))}
                                            />
                                        </div>
                                        <div className="col-12 col-md-4">
                                            <label className="form-label small fw-semibold">Tồn kho *</label>
                                            <input
                                                type="number"
                                                min={0}
                                                className="form-control"
                                                value={form.stock}
                                                onChange={(e) => setForm({ ...form, stock: e.target.value })}
                                                required
                                            />
                                        </div>
                                        <div className="col-12 col-md-6">
                                            <label className="form-label small fw-semibold">Nhãn giảm giá (VD: Giảm 10%)</label>
                                            <input
                                                type="text"
                                                className="form-control"
                                                value={form.discount}
                                                onChange={(e) => setForm({ ...form, discount: e.target.value })}
                                            />
                                        </div>
                                        <div className="col-12 col-md-6">
                                            <label className="form-label small fw-semibold">Màu sắc (phân cách bằng dấu phẩy)</label>
                                            <input
                                                type="text"
                                                className="form-control"
                                                placeholder="Đen nhám, Xanh rêu, Bạc Titan"
                                                value={form.colorsText}
                                                onChange={(e) => setForm({ ...form, colorsText: e.target.value })}
                                            />
                                        </div>
                                        <div className="col-12">
                                            <label className="form-label small fw-semibold d-block">Size khung</label>
                                            <div className="d-flex flex-wrap gap-2">
                                                {ALL_FRAME_SIZES.map((size) => (
                                                    <button
                                                        key={size}
                                                        type="button"
                                                        onClick={() => toggleFrameSize(size)}
                                                        className={`btn btn-sm ${form.frameSize.includes(size) ? 'btn-dark' : 'btn-outline-secondary'}`}
                                                    >
                                                        {size}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                        {canManageContent && (
                                            <div className="col-12">
                                                <label className="form-label small fw-semibold">Mô tả sản phẩm (Nội dung)</label>
                                                <textarea
                                                    className="form-control"
                                                    rows={3}
                                                    placeholder="Nhập bài giới thiệu / mô tả sản phẩm..."
                                                    value={form.description}
                                                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                                                />
                                            </div>
                                        )}
                                    </div>
                                </form>
                            </div>

                            <div className="modal-footer bg-light flex-shrink-0 py-3 px-4 d-flex justify-content-end gap-2">
                                <button
                                    type="button"
                                    className="btn btn-outline-secondary px-3"
                                    disabled={saving}
                                    onClick={() => setShowModal(false)}
                                >
                                    Hủy
                                </button>
                                <button
                                    type="submit"
                                    form="catalog-product-form"
                                    className="btn btn-primary px-4 fw-semibold"
                                    disabled={saving}
                                >
                                    {saving ? 'Đang lưu...' : editingId ? 'Lưu cập nhật' : 'Thêm sản phẩm'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {deletingProduct && (
                <div
                    className="modal fade show d-block"
                    role="dialog"
                    aria-modal="true"
                    style={{ backgroundColor: 'rgba(15, 23, 42, 0.6)', zIndex: 1080 }}
                    onMouseDown={(e) => {
                        if (e.target === e.currentTarget) setDeletingProduct(null);
                    }}
                >
                    <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: '420px' }}>
                        <div className="modal-content border-0 rounded-4 shadow-lg p-4 text-center">
                            <h5 className="fw-bold mb-2">Xác nhận xóa sản phẩm</h5>
                            <p className="text-muted small mb-4">
                                Bạn có chắc muốn xóa <strong className="text-dark">{deletingProduct.name}</strong> ({deletingProduct.id}) khỏi danh mục?
                            </p>
                            <div className="d-flex justify-content-center gap-2">
                                <button type="button" className="btn btn-light border btn-sm px-3" onClick={() => setDeletingProduct(null)}>
                                    Hủy
                                </button>
                                <button type="button" className="btn btn-danger btn-sm px-3" onClick={confirmDelete}>
                                    Xóa sản phẩm
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </section>
    );
}