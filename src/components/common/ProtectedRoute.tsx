import React, { useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { hasPermission, type Permission } from '../../services/permissions';

interface ProtectedRouteProps {
    children: React.ReactNode;
    onRedirectHome: () => void;
    routeName?: string;
    requiredPermission?: Permission;
    allowGuest?: boolean;
}

export default function ProtectedRoute({
    children,
    onRedirectHome,
    routeName = 'trang này',
    requiredPermission,
    allowGuest = false,
}: ProtectedRouteProps) {
    const { isLoggedIn, isAuthLoading, openLoginModal, user } = useAuth();
    const { showToast } = useToast();
    const hasShownLoginToast = useRef(false);

    useEffect(() => {
        if (isLoggedIn || allowGuest) {
            hasShownLoginToast.current = false;
        } else if (!isAuthLoading && !hasShownLoginToast.current) {
            hasShownLoginToast.current = true;
            showToast(`Vui lòng đăng nhập để truy cập ${routeName}!`, 'warning');
        }
    }, [allowGuest, isAuthLoading, isLoggedIn, routeName, showToast]);

    if (isAuthLoading) return null;

    if (isLoggedIn && (!requiredPermission || hasPermission(user?.role, requiredPermission))) {
        return <>{children}</>;
    }

    if (!isLoggedIn && allowGuest) return <>{children}</>;

    if (isLoggedIn) {
        return (
            <section className="container py-5 my-4">
                <div className="alert alert-warning text-center" role="alert">
                    Tài khoản hiện tại chưa được cấp quyền truy cập {routeName}.
                    <div className="mt-3">
                        <button type="button" className="btn btn-outline-dark" onClick={onRedirectHome}>Về trang chủ</button>
                    </div>
                </div>
            </section>
        );
    }

    return (
        <section className="container py-5 my-4">
            <div className="row justify-content-center">
                <div className="col-12 col-md-8 col-lg-6">
                    <div className="card shadow-sm border-0 rounded-4 text-center p-4 p-md-5 bg-white">
                        <div
                            className="rounded-circle bg-warning bg-opacity-10 d-inline-flex align-items-center justify-content-center mx-auto mb-4"
                            style={{ width: '80px', height: '80px' }}
                        >
                            <i className="fa-solid fa-lock text-warning fs-1"></i>
                        </div>

                        <h4 className="fw-bold text-dark mb-2">Yêu Cầu Đăng Nhập</h4>
                        <p className="text-muted mb-4">
                            Vui lòng đăng nhập tài khoản để xem được nội dung {routeName}.
                        </p>

                        <div className="d-flex flex-column flex-sm-row gap-3 justify-content-center">
                            <button
                                type="button"
                                className="btn btn-primary px-4 py-2 fw-semibold rounded-3 d-flex align-items-center justify-content-center gap-2"
                                onClick={() => openLoginModal('login')}
                            >
                                <i className="fa-solid fa-right-to-bracket"></i>
                                Đăng Nhập Ngay
                            </button>

                            <button
                                type="button"
                                className="btn btn-outline-secondary px-4 py-2 fw-semibold rounded-3 d-flex align-items-center justify-content-center gap-2"
                                onClick={onRedirectHome}
                            >
                                <i className="fa-solid fa-arrow-left"></i>
                                Về Trang Chủ
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}
