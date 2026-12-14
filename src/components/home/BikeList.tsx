import { useState, useMemo, useEffect } from 'react';
import { loadBikes } from '../../services/bikeService';
import BikeCard from './BikeCard';
import '../../styles/home.css';

function getNumericId(id: string): number {
    const match = String(id || '').match(/\d+/);
    return match ? Number(match[0]) : 0;
}

export default function BikeList({ selectedCategory = 'Tất cả', searchKeyword = '', onSelectTab, onSelectBike }: {
    selectedCategory?: string | string[];
    searchKeyword?: string;
    onSelectTab?: (category: string) => void;
    onSelectBike?: (bike: any) => void;
}) {
    const [bikesData, setBikesData] = useState<any[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
    const [selectedColors, setSelectedColors] = useState<string[]>([]);
    const [selectedFrameSizes, setSelectedFrameSizes] = useState<string[]>([]);
    const [priceRange, setPriceRange] = useState<string>('all');
    const [onlyDiscount, setOnlyDiscount] = useState<boolean>(false);
    const [sortBy, setSortBy] = useState<string>('newest');
    const [brandSearch, setBrandSearch] = useState<string>('');

    useEffect(() => {
        let isActive = true;
        setIsLoading(true);
        setLoadError('');

        loadBikes()
            .then((bikes) => {
                if (isActive) setBikesData(bikes);
            })
            .catch((error: Error) => {
                if (isActive) setLoadError(error.message || 'Không thể tải danh sách xe.');
            })
            .finally(() => {
                if (isActive) setIsLoading(false);
            });

        return () => { isActive = false; };
    }, [loadAttempt]);

    const isSearchPage = Boolean(searchKeyword.trim());
    const isHomePage = selectedCategory === 'Tất cả' && !isSearchPage;

    const [visibleCount, setVisibleCount] = useState<number>(12);
    const [currentPage, setCurrentPage] = useState<number>(1);
    const itemsPerPage = 8;

    const allFrameSizes = ['S', 'M', 'L', 'XL'];

    useEffect(() => {
        setSelectedBrands([]);
        setSelectedColors([]);
        setSelectedFrameSizes([]);
        setPriceRange('all');
        setOnlyDiscount(false);
        setBrandSearch('');
        setSortBy('newest');
    }, [selectedCategory, searchKeyword]);

    useEffect(() => {
        setCurrentPage(1);
        setVisibleCount(12);
    }, [selectedCategory, searchKeyword, selectedBrands, selectedColors, selectedFrameSizes, priceRange, onlyDiscount, sortBy]);

    const availableBrands = useMemo(() => {
        const brands = Array.from(new Set(bikesData.map((b: any) => b.brand).filter(Boolean)));
        return brands as string[];
    }, [bikesData]);

    const availableColors = useMemo(() => {
        const colors = new Set<string>();
        bikesData.forEach((b: any) => {
            if (Array.isArray(b.colors)) {
                b.colors.forEach((c: any) => {
                    if (typeof c === 'string' && c.trim()) colors.add(c.trim());
                });
            } else if (typeof b.color === 'string' && b.color.trim()) {
                colors.add(b.color.trim());
            }
        });
        return Array.from(colors);
    }, [bikesData]);

    const filteredBikes = useMemo(() => {
        let result = [...bikesData];

        if (isSearchPage) {
            const kw = searchKeyword.toLowerCase().trim();
            return result.filter((b: any) =>
                b.name?.toLowerCase().includes(kw) ||
                b.brand?.toLowerCase().includes(kw) ||
                b.category?.toLowerCase().includes(kw)
            );
        }

        if (Array.isArray(selectedCategory)) {
            result = result.filter((bike: any) => selectedCategory.includes(bike.category));
        } else if (!isHomePage) {
            result = result.filter((bike: any) => bike.category === selectedCategory);
        }

        if (!isHomePage && selectedBrands.length > 0) {
            result = result.filter((bike: any) => bike.brand && selectedBrands.includes(bike.brand));
        }

        if (!isHomePage && selectedColors.length > 0) {
            result = result.filter((bike: any) => {
                const bikeColors = Array.isArray(bike.colors)
                    ? bike.colors
                    : bike.color
                        ? [bike.color]
                        : [];
                return selectedColors.some((color) => bikeColors.includes(color));
            });
        }

        if (!isHomePage && selectedFrameSizes.length > 0) {
            result = result.filter((bike: any) => {
                const bikeSizes = Array.isArray(bike.frameSize) ? bike.frameSize : [bike.frameSize];
                return selectedFrameSizes.some((size) => bikeSizes.includes(size));
            });
        }

        if (!isHomePage && priceRange !== 'all') {
            result = result.filter((bike: any) => {
                const price = bike.price || 0;
                if (priceRange === 'under-500k') return price < 500000;
                if (priceRange === '500k-5m') return price >= 500000 && price <= 5000000;
                if (priceRange === '5m-20m') return price > 5000000 && price <= 20000000;
                if (priceRange === '20m-50m') return price > 20000000 && price <= 50000000;
                if (priceRange === 'over-50m') return price > 50000000;
                return true;
            });
        }

        if (!isHomePage && onlyDiscount) {
            result = result.filter((bike: any) =>
                bike.discount || (bike.originalPrice && bike.originalPrice > bike.price)
            );
        }

        return result;
    }, [bikesData, selectedCategory, searchKeyword, selectedBrands, selectedColors, selectedFrameSizes, onlyDiscount, priceRange, isHomePage, isSearchPage]);

    const sortedBikes = useMemo(() => {
        if (isHomePage) return filteredBikes;

        return [...filteredBikes].sort((a: any, b: any) => {
            if (sortBy === 'newest') {
                if (a.createdAt || b.createdAt) {
                    const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
                    const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
                    if (timeB !== timeA) return timeB - timeA;
                }
                const newDiff = Number(Boolean(b.isNew)) - Number(Boolean(a.isNew));
                if (newDiff !== 0) return newDiff;
                return getNumericId(b.id) - getNumericId(a.id);
            }

            if (sortBy === 'best-selling') {
                const soldDiff = (b.soldCount ?? 0) - (a.soldCount ?? 0);
                if (soldDiff !== 0) return soldDiff;
                return String(a.id).localeCompare(String(b.id));
            }

            if (sortBy === 'price-asc') {
                return (a.price || 0) - (b.price || 0);
            }

            if (sortBy === 'price-desc') {
                return (b.price || 0) - (a.price || 0);
            }

            return 0;
        });
    }, [filteredBikes, sortBy, isHomePage]);

    const handleBrandToggle = (brand: string) => {
        setSelectedBrands((prev) =>
            prev.includes(brand) ? prev.filter((b) => b !== brand) : [...prev, brand]
        );
    };

    const handleColorToggle = (color: string) => {
        setSelectedColors((prev) =>
            prev.includes(color) ? prev.filter((c) => c !== color) : [...prev, color]
        );
    };

    const handleFrameSizeToggle = (size: string) => {
        setSelectedFrameSizes((prev) =>
            prev.includes(size) ? prev.filter((s) => s !== size) : [...prev, size]
        );
    };

    const handleSortChange = (value: string) => {
        setSortBy(value);
        setCurrentPage(1);
    };

    const hasActiveFilters =
        selectedBrands.length > 0 ||
        selectedColors.length > 0 ||
        selectedFrameSizes.length > 0 ||
        priceRange !== 'all' ||
        onlyDiscount;

    const handleResetFilters = () => {
        setSelectedBrands([]);
        setSelectedColors([]);
        setSelectedFrameSizes([]);
        setPriceRange('all');
        setOnlyDiscount(false);
        setBrandSearch('');
    };

    const getTitle = () => {
        if (isHomePage) return 'DANH SÁCH XE ĐẠP NỔI BẬT';
        const label = Array.isArray(selectedCategory) ? selectedCategory[0] : selectedCategory;
        const upper = label.toUpperCase();
        return upper.startsWith('XE ') ? upper : `XE ĐẠP ${upper}`;
    };

    const categoryName = Array.isArray(selectedCategory) ? selectedCategory[0] : selectedCategory;

    const filteredBrandList = availableBrands.filter((b) =>
        b.toLowerCase().includes(brandSearch.toLowerCase())
    );

    const totalPages = Math.ceil(sortedBikes.length / itemsPerPage);
    const paginatedBikes = useMemo(() => {
        if (isHomePage) return sortedBikes.slice(0, visibleCount);
        const startIndex = (currentPage - 1) * itemsPerPage;
        return sortedBikes.slice(startIndex, startIndex + itemsPerPage);
    }, [sortedBikes, isHomePage, visibleCount, currentPage, itemsPerPage]);

    const renderPagination = () => {
        if (totalPages <= 1) return null;

        const pages: (number | string)[] = [];
        const maxVisible = 5;

        if (totalPages <= 7) {
            for (let i = 1; i <= totalPages; i++) pages.push(i);
        } else {
            if (currentPage <= 4) {
                for (let i = 1; i <= maxVisible; i++) pages.push(i);
                pages.push('...');
                pages.push(totalPages);
            } else if (currentPage >= totalPages - 3) {
                pages.push(1);
                pages.push('...');
                for (let i = totalPages - 4; i <= totalPages; i++) pages.push(i);
            } else {
                pages.push(1);
                pages.push('...');
                for (let i = currentPage - 1; i <= currentPage + 1; i++) pages.push(i);
                pages.push('...');
                pages.push(totalPages);
            }
        }

        return (
            <div className="d-flex justify-content-center align-items-center gap-2 my-4">
                <button
                    className="btn btn-sm btn-light border px-2 py-1 text-dark"
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
                    style={{ minWidth: '32px', height: '32px' }}
                >
                    <i className="fa-solid fa-chevron-left"></i>
                </button>

                {pages.map((page, index) => {
                    if (page === '...') {
                        return (
                            <span key={`dots-${index}`} className="px-2 text-muted fw-bold">
                                ...
                            </span>
                        );
                    }
                    const isSelected = page === currentPage;
                    return (
                        <button
                            key={`page-${page}`}
                            onClick={() => setCurrentPage(Number(page))}
                            className={`btn btn-sm rounded-3 fw-semibold ${
                                isSelected ? 'btn-primary text-white' : 'btn-light border text-dark'
                            }`}
                            style={{
                                minWidth: '32px',
                                height: '32px',
                                backgroundColor: isSelected ? '#3b82f6' : '#fff',
                                borderColor: isSelected ? '#3b82f6' : '#dee2e6'
                            }}
                        >
                            {page}
                        </button>
                    );
                })}

                <button
                    className="btn btn-sm btn-light border px-2 py-1 text-dark"
                    disabled={currentPage === totalPages}
                    onClick={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages))}
                    style={{ minWidth: '32px', height: '32px' }}
                >
                    <i className="fa-solid fa-chevron-right"></i>
                </button>
            </div>
        );
    };

    if (isLoading) {
        return <section className="container py-5 text-center text-muted">Đang tải danh sách xe...</section>;
    }

    if (loadError) {
        return (
            <section className="container py-5 text-center">
                <p className="text-danger">{loadError}</p>
                <button className="btn btn-outline-dark" type="button" onClick={() => setLoadAttempt((value) => value + 1)}>
                    Thử tải lại
                </button>
            </section>
        );
    }

    if (isSearchPage) {
        return (
            <section className="container py-3">
                <nav aria-label="breadcrumb" className="mb-4">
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
                        <li className="breadcrumb-item active text-dark fw-bold" aria-current="page">
                            Kết quả tìm kiếm
                        </li>
                    </ol>
                </nav>

                <div className="text-center my-4">
                    <h4 className="fw-normal text-dark">
                        Có <b className="fw-bold">{sortedBikes.length}</b> kết quả tìm kiếm phù hợp
                    </h4>
                </div>

                {sortedBikes.length > 0 ? (
                    <>
                        <div className="row g-4">
                            {paginatedBikes.map((bike: any) => (
                                <BikeCard key={bike.id} bike={bike} onDetailClick={onSelectBike} />
                            ))}
                        </div>
                        {renderPagination()}
                    </>
                ) : (
                    <div className="bg-white text-center py-5 rounded border text-muted">
                        <i className="fa-solid fa-magnifying-glass fs-1 mb-2 text-secondary"></i>
                        <p className="fs-5 mb-0">Không tìm thấy sản phẩm nào phù hợp với từ khóa "{searchKeyword}".</p>
                    </div>
                )}
            </section>
        );
    }

    if (isHomePage) {
        return (
            <section id="products" className="container py-4" style={{ scrollMarginTop: '72px' }}>
                <div className="d-flex justify-content-between align-items-center mb-4">
                    <h3 className="fw-bold text-dark m-0 border-start border-4 border-dark ps-3">
                        {getTitle()}
                    </h3>
                </div>

                <div className="row g-4">
                    {paginatedBikes.map((bike: any) => (
                        <BikeCard key={bike.id} bike={bike} onDetailClick={onSelectBike} />
                    ))}
                </div>
                {visibleCount < sortedBikes.length && (
                    <div className="text-center mt-4">
                        <button
                            className="btn btn-outline-dark px-4 py-2 fw-semibold rounded-3 shadow-sm"
                            onClick={() => setVisibleCount((prev) => prev + 12)}
                        >
                            Xem thêm
                        </button>
                    </div>
                )}
            </section>
        );
    }

    return (
        <section className="container py-3">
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
                    <li className="breadcrumb-item active text-dark fw-bold" aria-current="page">
                        {categoryName}
                    </li>
                </ol>
            </nav>

            <div className="row g-4">
                <div className="col-12 col-lg-3">
                    <div className="p-3 rounded">
                        <div className="d-flex align-items-center justify-content-between mb-1">
                            <h5 className="fw-bold text-uppercase m-0">BỘ LỌC</h5>
                            {hasActiveFilters && (
                                <button
                                    type="button"
                                    className="btn btn-link btn-sm text-danger text-decoration-none p-0 fw-semibold"
                                    onClick={handleResetFilters}
                                >
                                    Xóa bộ lọc
                                </button>
                            )}
                        </div>
                        <p className="text-muted small mb-4">Giúp lọc nhanh sản phẩm bạn tìm kiếm</p>

                        <hr />

                        <div className="mb-4">
                            <h6 className="fw-bold text-dark mb-2">Thương hiệu</h6>
                            <div className="input-group input-group-sm mb-2">
                                <input
                                    type="text"
                                    className="form-control"
                                    placeholder="Tìm Thương hiệu"
                                    value={brandSearch}
                                    onChange={(e) => setBrandSearch(e.target.value)}
                                />
                                <button className="btn btn-success" type="button">
                                    <i className="fa-solid fa-magnifying-glass"></i>
                                </button>
                            </div>
                            <div className="d-flex flex-column gap-2 overflow-auto" style={{ maxHeight: '180px' }}>
                                {filteredBrandList.map((brand) => (
                                    <div key={brand} className="form-check">
                                        <input
                                            className="form-check-input"
                                            type="checkbox"
                                            id={`brand-${brand}`}
                                            checked={selectedBrands.includes(brand)}
                                            onChange={() => handleBrandToggle(brand)}
                                        />
                                        <label className="form-check-label text-secondary small" htmlFor={`brand-${brand}`}>
                                            {brand}
                                        </label>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <hr />

                        <div className="mb-4">
                            <h6 className="fw-bold text-dark mb-2">Màu sắc</h6>
                            <div className="d-flex flex-column gap-2 overflow-auto" style={{ maxHeight: '180px' }}>
                                {availableColors.map((color) => (
                                    <div key={color} className="form-check">
                                        <input
                                            className="form-check-input"
                                            type="checkbox"
                                            id={`color-${color}`}
                                            checked={selectedColors.includes(color)}
                                            onChange={() => handleColorToggle(color)}
                                        />
                                        <label className="form-check-label text-secondary small" htmlFor={`color-${color}`}>
                                            {color}
                                        </label>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <hr />

                        <div className="mb-4">
                            <h6 className="fw-bold text-dark mb-2">Kích thước khung</h6>
                            <div className="d-flex flex-wrap gap-2">
                                {allFrameSizes.map((size) => (
                                    <button
                                        key={size}
                                        type="button"
                                        className={`btn btn-sm ${
                                            selectedFrameSizes.includes(size)
                                                ? 'btn-dark'
                                                : 'btn-outline-secondary'
                                        }`}
                                        onClick={() => handleFrameSizeToggle(size)}
                                    >
                                        Size {size}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <hr />

                        <div className="mb-3">
                            <h6 className="fw-bold text-dark mb-2">Giá sản phẩm</h6>
                            <div
                                className="d-flex flex-column gap-2 pe-1 overflow-auto"
                                style={{ maxHeight: '165px' }}
                            >
                                {[
                                    { id: 'all', label: 'Tất cả mức giá' },
                                    { id: 'under-500k', label: 'Dưới 500.000đ' },
                                    { id: '500k-5m', label: '500.000đ - 5.000.000đ' },
                                    { id: '5m-20m', label: '5.000.000đ - 20.000.000đ' },
                                    { id: '20m-50m', label: '20.000.000đ - 50.000.000đ' },
                                    { id: 'over-50m', label: 'Giá trên 50.000.000đ' },
                                ].map((item) => (
                                    <div key={item.id} className="form-check">
                                        <input
                                            className="form-check-input"
                                            type="radio"
                                            name="priceRange"
                                            id={`price-${item.id}`}
                                            checked={priceRange === item.id}
                                            onChange={() => setPriceRange(item.id)}
                                        />
                                        <label className="form-check-label text-secondary small" htmlFor={`price-${item.id}`}>
                                            {item.label}
                                        </label>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <hr />

                        <div className="mb-4">
                            <h6 className="fw-bold text-dark mb-2">Khuyến mãi</h6>
                            <div className="form-check">
                                <input
                                    className="form-check-input"
                                    type="checkbox"
                                    id="filterDiscount"
                                    checked={onlyDiscount}
                                    onChange={(e) => setOnlyDiscount(e.target.checked)}
                                />
                                <label className="form-check-label small" htmlFor="filterDiscount">
                                    Giảm giá
                                </label>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="col-12 col-lg-9">
                    <div className="p-3 rounded">
                        <h4 className="fw-bold text-dark text-uppercase mb-3">{getTitle()}</h4>
                        <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 pt-2 border-top">
                            <div className="d-flex flex-wrap align-items-center gap-3">
                                <span className="fw-semibold text-secondary small">Xếp theo:</span>
                                <div className="form-check form-check-inline m-0">
                                    <input
                                        className="form-check-input"
                                        type="radio"
                                        name="sortOptions"
                                        id="sortNew"
                                        value="newest"
                                        checked={sortBy === 'newest'}
                                        onChange={(e) => handleSortChange(e.target.value)}
                                    />
                                    <label className="form-check-label small" htmlFor="sortNew">Hàng mới</label>
                                </div>
                                <div className="form-check form-check-inline m-0">
                                    <input
                                        className="form-check-input"
                                        type="radio"
                                        name="sortOptions"
                                        id="sortBestSelling"
                                        value="best-selling"
                                        checked={sortBy === 'best-selling'}
                                        onChange={(e) => handleSortChange(e.target.value)}
                                    />
                                    <label className="form-check-label small" htmlFor="sortBestSelling">Bán chạy</label>
                                </div>
                                <div className="form-check form-check-inline m-0">
                                    <input
                                        className="form-check-input"
                                        type="radio"
                                        name="sortOptions"
                                        id="sortAsc"
                                        value="price-asc"
                                        checked={sortBy === 'price-asc'}
                                        onChange={(e) => handleSortChange(e.target.value)}
                                    />
                                    <label className="form-check-label small" htmlFor="sortAsc">Giá thấp đến cao</label>
                                </div>
                                <div className="form-check form-check-inline m-0">
                                    <input
                                        className="form-check-input"
                                        type="radio"
                                        name="sortOptions"
                                        id="sortDesc"
                                        value="price-desc"
                                        checked={sortBy === 'price-desc'}
                                        onChange={(e) => handleSortChange(e.target.value)}
                                    />
                                    <label className="form-check-label small" htmlFor="sortDesc">Giá cao xuống thấp</label>
                                </div>
                            </div>
                        </div>
                    </div>

                    {sortedBikes.length > 0 ? (
                        <>
                            <div className="row g-4">
                                {paginatedBikes.map((bike: any) => (
                                    <BikeCard key={bike.id} bike={bike} onDetailClick={onSelectBike} showCategory={false} />
                                ))}
                            </div>
                            {renderPagination()}
                        </>
                    ) : (
                        <div className="bg-white text-center py-5 rounded border text-muted">
                            <i className="fa-solid fa-box-open fs-1 mb-2 text-secondary"></i>
                            <p className="fs-5 mb-0">Không tìm thấy sản phẩm nào phù hợp.</p>
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
}