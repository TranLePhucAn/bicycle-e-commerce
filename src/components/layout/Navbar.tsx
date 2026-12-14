import React, { useState, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getRoleLabel, hasPermission } from '../../services/permissions';
import { useToast } from '../../context/ToastContext';
import { useCart } from '../../context/CartContext';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { toggleTheme } from '../../store/themeSlice';
import NotificationMenu from './NotificationMenu';

interface NavbarProps {
    currentTab?: string;
    selectedCategory?: string | string[];
    onSelectTab?: (tab: string | string[]) => void;
    onSearch?: (keyword: string) => void;
    onOpenCartDrawer?: () => void;
}

export default function Navbar({currentTab = 'home', selectedCategory = 'Tất cả', onSelectTab, onSearch, onOpenCartDrawer,}: NavbarProps) {
    const dispatch = useAppDispatch();
    const themeMode = useAppSelector((state) => state.theme.mode);
    const { user, isLoggedIn, logout, openLoginModal } = useAuth();
    const { showToast } = useToast();
    const { totalCount } = useCart();
    const canUseCart = !user || hasPermission(user.role, 'use-cart');
    const canPlaceOrder = !user || hasPermission(user.role, 'place-order');
    const canManageCatalog = Boolean(user && hasPermission(user.role, 'manage-catalog'));
    const location = useLocation();
    const [searchTerm, setSearchTerm] = useState('');
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (location.pathname === '/search') {
            const q = new URLSearchParams(location.search).get('q') || '';
            setSearchTerm(q);
        } else {
            setSearchTerm('');
        }
    }, [location.pathname, location.search]);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    useEffect(() => {
        setIsDropdownOpen(false);
    }, [isLoggedIn]);

    const handleTabClick = (e: React.MouseEvent, tab: string) => {
        e.preventDefault();
        setIsDropdownOpen(false);
        if (onSelectTab) {
            onSelectTab(tab);
        }
    };

    const handleLogout = async () => {
        setIsDropdownOpen(false);
        try {
            await logout();
            showToast('Đã đăng xuất thành công.', 'info');
            if ((currentTab === 'history' || currentTab === 'wishlist' || currentTab === 'account' || currentTab === 'manage') && onSelectTab) {
                onSelectTab('home');
            }
        } catch (error) {
            showToast(error instanceof Error ? error.message : 'Không thể đăng xuất.', 'danger');
        }
    };

    const isCategoryActive = (categoryName: string) => {
        if (currentTab !== 'home') return false;
        if (Array.isArray(selectedCategory)) {
            return selectedCategory.includes(categoryName);
        }
        return selectedCategory === categoryName;
    };

    const handleSearchSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const text = searchTerm.trim();
        if (!text) {
            showToast('Vui lòng nhập từ khóa tìm kiếm!', 'warning');
            return;
        }
        onSearch?.(text);
    };

    return (
        <>
            <header className="shadow-sm bg-white border-bottom position-relative" style={{ zIndex: 1050 }}>
                <div className="container py-3">
                    <div className="d-flex flex-wrap flex-xl-nowrap align-items-center justify-content-between gap-3">
                        <div className="text-center text-md-start flex-shrink-0">
                            <a
                                href="#"
                                onClick={(e) => handleTabClick(e, canManageCatalog ? 'manage' : 'home')}
                                className="text-decoration-none d-inline-block"
                            >
                                <div className="d-flex align-items-center">
                                    <span
                                        className="text-white rounded-circle d-flex align-items-center justify-content-center fw-bold fs-3 me-2 flex-shrink-0"
                                        style={{ width: '45px', height: '45px', backgroundColor: '#1e293b' }}
                                    >
                                        🚲
                                    </span>
                                    <div className="lh-1 text-start">
                                        <div className="fw-bold fs-4 tracking-wider bikeshop-brand-title">
                                            BIKESHOP
                                        </div>
                                        <small className="text-muted text-nowrap" style={{ fontSize: '10px' }}>
                                            {canManageCatalog ? 'QUẢN TRỊ NỘI DUNG & SẢN PHẨM' : 'PHÂN PHỐI XE ĐẠP CHÍNH HÃNG'}
                                        </small>
                                    </div>
                                </div>
                            </a>
                        </div>

                        {!canManageCatalog && (
                            <div className="flex-grow-1" style={{ minWidth: '220px' }}>
                                <form className="d-flex" onSubmit={handleSearchSubmit}>
                                    <div className="input-group rounded-3 overflow-hidden bikeshop-search-group">
                                        <input
                                            type="text"
                                            className="form-control border-0 shadow-none px-3"
                                            placeholder="Tìm kiếm dòng xe, thương hiệu..."
                                            aria-label="Search"
                                            value={searchTerm}
                                            onChange={(e) => setSearchTerm(e.target.value)}
                                        />
                                        <button className="btn text-white px-3" type="submit" style={{ backgroundColor: '#1e293b' }}>
                                            <i className="fa-solid fa-magnifying-glass"></i>
                                        </button>
                                    </div>
                                </form>
                            </div>
                        )}

                        <div className="col-12 col-md-6 d-flex justify-content-center justify-content-md-end align-items-center gap-2 flex-wrap">
                            {canManageCatalog && (
                                <button
                                    type="button"
                                    onClick={(e) => handleTabClick(e, 'manage')}
                                    className={`btn rounded-3 d-flex align-items-center gap-2 px-2 px-xxl-3 py-2 text-nowrap ${
                                        currentTab === 'manage' ? 'btn-success text-white' : 'btn-outline-success'
                                    }`}
                                    title="Mở trang quản lý sản phẩm"
                                >
                                    <i className="fa-solid fa-boxes-stacked"></i>
                                    <span className="fw-semibold small">Quản lý SP</span>
                                </button>
                            )}
                            {canPlaceOrder && <NotificationMenu />}
                            {canPlaceOrder && (
                                <button
                                    type="button"
                                    onClick={(e) => handleTabClick(e, 'history')}
                                    className={`btn rounded-3 d-flex align-items-center gap-2 px-2 px-xxl-3 py-2 text-nowrap ${
                                        currentTab === 'history' ? 'btn-primary text-white' : 'btn-outline-secondary'
                                    }`}
                                    title="Xem lịch sử đơn hàng"
                                >
                                    <i className="fa-solid fa-clock-rotate-left"></i>
                                    <span className="fw-semibold small">Lịch sử đơn</span>
                                </button>
                            )}

                            {canUseCart && (
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        if (onOpenCartDrawer) onOpenCartDrawer();
                                        else handleTabClick(e, 'cart');
                                    }}
                                    className={`btn rounded-3 d-flex align-items-center gap-2 px-2 px-xxl-3 py-2 text-nowrap ${
                                        currentTab === 'cart' ? 'btn-primary text-white' : 'btn-outline-secondary'
                                    }`}
                                    title="Mở giỏ hàng"
                                >
                                    <i className="fa-solid fa-bag-shopping"></i>
                                    <span className="fw-semibold small">Giỏ hàng</span>
                                    <span
                                        className="badge fw-bold px-2 py-1 rounded-pill bg-danger text-white"
                                    >
                                        {totalCount}
                                    </span>
                                </button>
                            )}

                            {isLoggedIn ? (
                                <div className="dropdown position-relative" ref={dropdownRef}>
                                    <button
                                        type="button"
                                        className="btn btn-light rounded-3 d-flex align-items-center gap-2 p-1 pe-3 border dropdown-toggle shadow-none"
                                        aria-expanded={isDropdownOpen}
                                        onClick={() => setIsDropdownOpen((prev) => !prev)}
                                    >
                                        <span
                                            className="rounded-circle bg-primary text-white d-flex align-items-center justify-content-center fw-bold"
                                            style={{ width: '32px', height: '32px', fontSize: '13px' }}
                                        >
                                            {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
                                        </span>
                                        <div className="d-none d-xl-flex flex-column text-start" style={{ lineHeight: 1.1 }}>
                                            <span className="fw-semibold text-dark small">
                                                {user?.name}
                                            </span>
                                            <span className="text-muted" style={{ fontSize: '10px' }}>
                                                {getRoleLabel(user?.role)}
                                            </span>
                                        </div>
                                    </button>
                                    <ul
                                        className={`dropdown-menu dropdown-menu-end shadow border-0 mt-2 py-2 ${isDropdownOpen ? 'show' : ''}`}
                                        style={{ zIndex: 1055, right: 0, left: 'auto' }}
                                    >
                                        {canUseCart && (
                                            <>
                                                <li>
                                                    <a
                                                        className={`dropdown-item py-2 d-flex align-items-center gap-2 ${currentTab === 'account' ? 'active bg-primary text-white' : ''}`}
                                                        href="#"
                                                        onClick={(e) => handleTabClick(e, 'account')}
                                                    >
                                                        <i className={`fa-solid fa-user ${currentTab === 'account' ? 'text-white' : 'text-primary'}`}></i>
                                                        <span>Hồ sơ & Sổ địa chỉ</span>
                                                    </a>
                                                </li>
                                                <li>
                                                    <a
                                                        className={`dropdown-item py-2 d-flex align-items-center gap-2 ${currentTab === 'wishlist' ? 'active bg-primary text-white' : ''}`}
                                                        href="#"
                                                        onClick={(e) => handleTabClick(e, 'wishlist')}
                                                    >
                                                        <i className={`fa-solid fa-heart ${currentTab === 'wishlist' ? 'text-white' : 'text-danger'}`}></i>
                                                        <span>Sản phẩm yêu thích</span>
                                                    </a>
                                                </li>
                                            </>
                                        )}
                                        {canPlaceOrder && (
                                            <li>
                                                <a
                                                    className={`dropdown-item py-2 d-flex align-items-center gap-2 ${currentTab === 'history' ? 'active bg-primary text-white' : ''}`}
                                                    href="#"
                                                    onClick={(e) => handleTabClick(e, 'history')}
                                                >
                                                    <i className={`fa-solid fa-clock-rotate-left ${currentTab === 'history' ? 'text-white' : 'text-secondary'}`}></i>
                                                    <span>Lịch sử đơn hàng</span>
                                                </a>
                                            </li>
                                        )}
                                        {canManageCatalog && (
                                            <li>
                                                <a
                                                    className={`dropdown-item py-2 d-flex align-items-center gap-2 ${currentTab === 'manage' ? 'active bg-primary text-white' : ''}`}
                                                    href="#"
                                                    onClick={(e) => handleTabClick(e, 'manage')}
                                                >
                                                    <i className={`fa-solid fa-boxes-stacked ${currentTab === 'manage' ? 'text-white' : 'text-success'}`}></i>
                                                    <span>Quản lý sản phẩm</span>
                                                </a>
                                            </li>
                                        )}
                                        {!canUseCart && !canManageCatalog && (
                                            <li className="px-3 py-2 text-muted small">
                                                <i className="fa-regular fa-eye me-2"></i>Tài khoản chỉ xem
                                            </li>
                                        )}
                                        <li><hr className="dropdown-divider my-1" /></li>
                                        <li>
                                            <button
                                                type="button"
                                                className="dropdown-item py-2 text-danger d-flex align-items-center gap-2"
                                                onClick={handleLogout}
                                            >
                                                <i className="fa-solid fa-arrow-right-from-bracket"></i>
                                                <span>Đăng xuất</span>
                                            </button>
                                        </li>
                                    </ul>
                                </div>
                            ) : (
                                <div className="d-flex align-items-center gap-2 flex-nowrap">
                                    <button
                                        type="button"
                                        className="btn btn-outline-dark rounded-3 d-flex align-items-center gap-2 px-2 px-xxl-3 py-2 text-nowrap"
                                        onClick={() => openLoginModal('login')}
                                        title="Đăng nhập tài khoản"
                                    >
                                        <i className="fa-regular fa-user"></i>
                                        <span className="fw-semibold small">Đăng nhập</span>
                                    </button>
                                    <button
                                        type="button"
                                        className="btn btn-dark rounded-3 d-flex align-items-center gap-2 px-2 px-xxl-3 py-2 text-nowrap"
                                        onClick={() => openLoginModal('register')}
                                        title="Đăng ký tài khoản mới"
                                    >
                                        <i className="fa-solid fa-user-plus"></i>
                                        <span className="fw-semibold small">Đăng ký</span>
                                    </button>
                                </div>
                            )}
                            {canManageCatalog && (
                                <button
                                    type="button"
                                    onClick={() => dispatch(toggleTheme())}
                                    className="btn btn-outline-secondary rounded-circle d-flex align-items-center justify-content-center p-0 flex-shrink-0 theme-toggle-btn"
                                    style={{ width: '38px', height: '38px' }}
                                    title={themeMode === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
                                    aria-label={themeMode === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
                                    aria-pressed={themeMode === 'dark'}
                                >
                                    <i className={`fa-solid ${themeMode === 'dark' ? 'fa-sun text-warning' : 'fa-moon'}`}></i>
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            </header>

            {!canManageCatalog && (
                <nav className="navbar navbar-expand-lg sticky-top navbar-dark p-0 m-0 border-0" style={{ backgroundColor: '#1e293b' }}>
                <div className="container">
                    <button
                        className="navbar-toggler my-2 ms-auto"
                        type="button"
                        data-bs-toggle="collapse"
                        data-bs-target="#mainMenu"
                        aria-controls="mainMenu"
                        aria-expanded="false"
                        aria-label="Toggle navigation"
                    >
                        <span className="navbar-toggler-icon"></span>
                    </button>

                    <div className="collapse navbar-collapse" id="mainMenu">
                        <ul className="navbar-nav w-100 justify-content-center align-items-lg-center text-uppercase fw-bold" style={{ fontSize: '14px' }}>
                            <li className="nav-item" style={(currentTab === 'home' && selectedCategory === 'Tất cả') ? { backgroundColor: '#3b82f6' } : {}}>
                                <a
                                    className={`nav-link px-3 py-3 text-white ${(currentTab === 'home' && selectedCategory === 'Tất cả') ? 'active' : ''}`}
                                    href="#"
                                    onClick={(e) => handleTabClick(e, 'home')}
                                >
                                    <i className="fa-solid fa-house me-1"></i> TRANG CHỦ
                                </a>
                            </li>
                            <li className="nav-item" style={isCategoryActive('Xe địa hình (MTB)') ? { backgroundColor: '#3b82f6' } : {}}>
                                <a
                                    className="nav-link px-3 py-3 text-white"
                                    href="#"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        if (onSelectTab) onSelectTab('Xe địa hình (MTB)');
                                    }}
                                >
                                    XE ĐỊA HÌNH (MTB)
                                </a>
                            </li>
                            <li className="nav-item" style={isCategoryActive('Xe đạp đua') ? { backgroundColor: '#3b82f6' } : {}}>
                                <a
                                    className="nav-link px-3 py-3 text-white"
                                    href="#"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        if (onSelectTab) onSelectTab('Xe đạp đua');
                                    }}
                                >
                                    XE ĐẠP ĐUA (ROAD)
                                </a>
                            </li>
                            <li className="nav-item" style={isCategoryActive('Xe đường phố (Touring)') ? { backgroundColor: '#3b82f6' } : {}}>
                                <a
                                    className="nav-link px-3 py-3 text-white"
                                    href="#"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        if (onSelectTab) onSelectTab('Xe đường phố (Touring)');
                                    }}
                                >
                                    XE ĐƯỜNG PHỐ (TOURING)
                                </a>
                            </li>
                            <li className="nav-item" style={(currentTab === 'home' && Array.isArray(selectedCategory) && selectedCategory.includes('Xe đạp điện')) ? { backgroundColor: '#3b82f6' } : {}}>
                                <a
                                    className="nav-link px-3 py-3 text-white"
                                    href="#"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        if (onSelectTab) onSelectTab(['Xe đạp điện', 'Xe đạp gấp']);
                                    }}
                                >
                                    XE ĐIỆN & GẤP
                                </a>
                            </li>
                            <li className="nav-item" style={currentTab === 'about' ? { backgroundColor: '#3b82f6' } : {}}>
                                <a
                                    className={`nav-link px-3 py-3 text-white ${currentTab === 'about' ? 'active' : ''}`}
                                    href="#"
                                    onClick={(e) => handleTabClick(e, 'about')}
                                >
                                    VỀ CHÚNG TÔI
                                </a>
                            </li>
                            <li className="nav-item">
                                <a
                                    className="nav-link px-3 py-3 text-white"
                                    href="#"
                                    onClick={(e) => handleTabClick(e, 'not-found')}
                                    title="Kiểm tra trang 404"
                                >
                                    BẢO HÀNH (404)
                                </a>
                            </li>
                            <li className="nav-item d-flex align-items-center px-3 py-2 py-lg-0">
                                <button
                                    type="button"
                                    onClick={() => dispatch(toggleTheme())}
                                    className="btn btn-outline-light rounded-circle d-flex align-items-center justify-content-center p-0 flex-shrink-0 theme-toggle-btn"
                                    style={{ width: '34px', height: '34px', borderColor: 'rgba(255, 255, 255, 0.35)' }}
                                    title={themeMode === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
                                    aria-label={themeMode === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
                                    aria-pressed={themeMode === 'dark'}
                                >
                                    <i className={`fa-solid ${themeMode === 'dark' ? 'fa-sun text-warning' : 'fa-moon text-white'}`}></i>
                                </button>
                            </li>
                        </ul>
                    </div>
                </div>
                </nav>
            )}
        </>
    );
}
