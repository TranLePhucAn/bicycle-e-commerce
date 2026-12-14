import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth, type AuthModalMode } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { readRememberedLogin, requestPasswordReset, resetStoredPassword, saveRememberedLogin } from '../../services/authFakeService';
import { hasPermission } from '../../services/permissions';

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

export default function LoginModal() {
    const {
        isLoginModalOpen,
        closeLoginModal,
        authModalMode,
        setAuthModalMode,
        login,
        register,
    } = useAuth();
    const { showToast } = useToast();
    const navigate = useNavigate();

    const [loginEmail, setLoginEmail] = useState(() => readRememberedLogin().email);
    const [loginPassword, setLoginPassword] = useState('');
    const [rememberLogin, setRememberLogin] = useState(() => readRememberedLogin().remember);
    const [loginErrors, setLoginErrors] = useState<{ email?: string; password?: string }>({});

    const [regName, setRegName] = useState('');
    const [regEmail, setRegEmail] = useState('');
    const [regPassword, setRegPassword] = useState('');
    const [regConfirmPassword, setRegConfirmPassword] = useState('');
    const [regErrors, setRegErrors] = useState<{
        name?: string;
        email?: string;
        password?: string;
        confirmPassword?: string;
    }>({});

    const [showLoginPassword, setShowLoginPassword] = useState(false);
    const [showRegPassword, setShowRegPassword] = useState(false);
    const [showForgotPassword, setShowForgotPassword] = useState(false);
    const [resetEmail, setResetEmail] = useState('');
    const [resetCode, setResetCode] = useState('');
    const [resetPassword, setResetPassword] = useState('');
    const [issuedResetCode, setIssuedResetCode] = useState('');
    const [resetStep, setResetStep] = useState<'email' | 'code'>('email');

    useEffect(() => {
        setLoginErrors({});
        setRegErrors({});
        if (isLoginModalOpen) {
            const saved = readRememberedLogin();
            setRememberLogin(saved.remember);
            if (saved.remember && saved.email) {
                setLoginEmail((current) => current || saved.email);
            }
        }
    }, [authModalMode, isLoginModalOpen]);

    if (!isLoginModalOpen) return null;

    const validateLoginForm = (): boolean => {
        const errors: { email?: string; password?: string } = {};

        const email = loginEmail.trim();
        if (!email) {
            errors.email = 'Vui lòng nhập địa chỉ Email.';
        } else if (!EMAIL_REGEX.test(email)) {
            errors.email = 'Định dạng email không hợp lệ (ví dụ: name@example.com).';
        }

        if (!loginPassword) {
            errors.password = 'Vui lòng nhập mật khẩu.';
        }

        setLoginErrors(errors);
        return Object.keys(errors).length === 0;
    };

    const validateRegisterForm = (): boolean => {
        const errors: {
            name?: string;
            email?: string;
            password?: string;
            confirmPassword?: string;
        } = {};

        const name = regName.trim();
        if (!name) {
            errors.name = 'Vui lòng nhập họ và tên của bạn.';
        } else if (name.length < 2) {
            errors.name = 'Họ và tên phải có ít nhất 2 ký tự.';
        }

        const email = regEmail.trim();
        if (!email) {
            errors.email = 'Vui lòng nhập địa chỉ Email.';
        } else if (!EMAIL_REGEX.test(email)) {
            errors.email = 'Định dạng email không hợp lệ (ví dụ: name@example.com).';
        }

        if (!regPassword) {
            errors.password = 'Vui lòng nhập mật khẩu.';
        } else if (regPassword.length < 6) {
            errors.password = 'Mật khẩu phải chứa ít nhất 6 ký tự.';
        }

        if (!regConfirmPassword) {
            errors.confirmPassword = 'Vui lòng xác nhận lại mật khẩu.';
        } else if (regConfirmPassword !== regPassword) {
            errors.confirmPassword = 'Mật khẩu xác nhận không trùng khớp.';
        }

        setRegErrors(errors);
        return Object.keys(errors).length === 0;
    };

    const handleLoginSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!validateLoginForm()) {
            showToast('Vui lòng kiểm tra lại thông tin đăng nhập!', 'warning');
            return;
        }

        const res = await login(loginEmail, loginPassword, rememberLogin);
        if (res.success) {
            saveRememberedLogin(loginEmail, rememberLogin);
            if (!rememberLogin) {
                setLoginEmail('');
            }
            setLoginPassword('');
            showToast(res.message, 'success');
            if (hasPermission(res.role, 'manage-catalog')) {
                navigate('/manage');
            }
        } else {
            showToast(res.message, 'danger');
            setLoginErrors((prev) => ({ ...prev, password: res.message }));
        }
    };

    const handleRegisterSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!validateRegisterForm()) {
            showToast('Vui lòng hoàn thiện đúng các trường thông tin!', 'warning');
            return;
        }

        const res = await register({
            name: regName,
            email: regEmail,
            password: regPassword,
        });

        if (res.success) {
            showToast(res.message, 'success');
            setRegName('');
            setRegEmail('');
            setRegPassword('');
            setRegConfirmPassword('');
        } else {
            showToast(res.message, 'danger');
            setRegErrors((prev) => ({ ...prev, email: res.message }));
        }
    };

    const handleRequestReset = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!EMAIL_REGEX.test(resetEmail.trim())) {
            showToast('Vui lòng nhập email hợp lệ.', 'warning');
            return;
        }
        try {
            const demoCode = await requestPasswordReset(resetEmail.trim());
            setIssuedResetCode(demoCode);
            setResetStep('code');
            showToast('Mã xác nhận mô phỏng đã được tạo.', 'success');
        } catch (error) {
            showToast(error instanceof Error ? error.message : 'Không thể tạo mã xác nhận.', 'danger');
        }
    };

    const handleResetPassword = async (e: React.FormEvent) => {
        e.preventDefault();
        if (resetPassword.length < 6) {
            showToast('Mật khẩu mới cần ít nhất 6 ký tự.', 'warning');
            return;
        }
        try {
            await resetStoredPassword(resetEmail.trim(), resetCode, resetPassword);
            showToast('Đặt lại mật khẩu thành công.', 'success');
            setShowForgotPassword(false);
            setResetStep('email');
            setResetEmail('');
            setResetCode('');
            setResetPassword('');
            setLoginEmail(resetEmail.trim());
        } catch (error) {
            showToast(error instanceof Error ? error.message : 'Không thể đặt lại mật khẩu.', 'danger');
        }
    };

    const switchMode = (mode: AuthModalMode) => {
        setAuthModalMode(mode);
    };

    return (
        <div
            className="modal fade show d-block"
            tabIndex={-1}
            style={{ backgroundColor: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(3px)', zIndex: 1050 }}
            role="dialog"
            aria-modal="true"
        >
            <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: '440px' }}>
                <div className="modal-content rounded-4 border-0 shadow-lg overflow-hidden">
                    <div className="modal-header text-white py-3 px-4 position-relative border-0" style={{ backgroundColor: '#1e293b' }}>
                        <div className="d-flex align-items-center gap-2">
                            <span className="fs-4">🚲</span>
                            <div>
                                <h5 className="modal-title fw-bold m-0 lh-1">
                                    {authModalMode === 'login' ? 'Đăng Nhập' : 'Tạo Tài Khoản Mới'}
                                </h5>
                                <small className="text-light opacity-75" style={{ fontSize: '11px' }}>
                                    Hệ Thống Xe Đạp Chính Hãng BikeShop
                                </small>
                            </div>
                        </div>
                        <button
                            type="button"
                            className="btn-close btn-close-white"
                            onClick={closeLoginModal}
                            aria-label="Close"
                        ></button>
                    </div>

                    <div className="d-flex border-bottom bg-light">
                        <button
                            type="button"
                            className={`flex-grow-1 py-3 border-0 fw-bold small text-center transition-all ${
                                authModalMode === 'login'
                                    ? 'bg-white text-primary border-bottom border-primary border-3'
                                    : 'text-muted bg-light'
                            }`}
                            onClick={() => switchMode('login')}
                            style={{ cursor: 'pointer' }}
                        >
                            <i className="fa-solid fa-right-to-bracket me-2"></i>
                            ĐĂNG NHẬP
                        </button>
                        <button
                            type="button"
                            className={`flex-grow-1 py-3 border-0 fw-bold small text-center transition-all ${
                                authModalMode === 'register'
                                    ? 'bg-white text-primary border-bottom border-primary border-3'
                                    : 'text-muted bg-light'
                            }`}
                            onClick={() => switchMode('register')}
                            style={{ cursor: 'pointer' }}
                        >
                            <i className="fa-solid fa-user-plus me-2"></i>
                            ĐĂNG KÝ
                        </button>
                    </div>

                    <div className="modal-body p-4 bg-white">
                        {showForgotPassword ? (
                            <div>
                                <h6 className="fw-bold mb-2">Quên mật khẩu</h6>
                                <div className="alert alert-warning py-2 px-3 small mb-3" role="note">
                                    <strong>Lưu ý demo:</strong> Chức năng này chỉ mô phỏng cấp mã ngay trên trình duyệt, <strong>đây không phải cơ chế bảo mật thật</strong>.
                                </div>
                                <p className="small text-muted">Nhập email tài khoản để nhận mã xác nhận mô phỏng.</p>
                                {resetStep === 'email' ? (
                                    <form onSubmit={handleRequestReset}>
                                        <label className="form-label small fw-semibold" htmlFor="reset-email">Email</label>
                                        <input id="reset-email" type="email" className="form-control mb-3" value={resetEmail}
                                            onChange={(e) => setResetEmail(e.target.value)} required />
                                        <button className="btn btn-primary w-100" type="submit">Tạo mã xác nhận</button>
                                    </form>
                                ) : (
                                    <form onSubmit={handleResetPassword}>
                                        <div className="alert alert-info small">Mã demo: <strong>{issuedResetCode}</strong> (có hiệu lực 10 phút)</div>
                                        <label className="form-label small fw-semibold" htmlFor="reset-code">Mã xác nhận</label>
                                        <input id="reset-code" className="form-control mb-3" inputMode="numeric" maxLength={6}
                                            value={resetCode} onChange={(e) => setResetCode(e.target.value)} required />
                                        <label className="form-label small fw-semibold" htmlFor="reset-password">Mật khẩu mới</label>
                                        <input id="reset-password" type="password" className="form-control mb-3" minLength={6}
                                            value={resetPassword} onChange={(e) => setResetPassword(e.target.value)} required />
                                        <button className="btn btn-primary w-100" type="submit">Đặt lại mật khẩu</button>
                                    </form>
                                )}
                                <button type="button" className="btn btn-link px-0 mt-2 text-decoration-none"
                                    onClick={() => { setShowForgotPassword(false); setResetStep('email'); }}>Quay lại đăng nhập</button>
                            </div>
                        ) : <>
                        {authModalMode === 'login' && (
                            <form onSubmit={handleLoginSubmit} noValidate>
                                <div className="mb-3">
                                    <label className="form-label fw-semibold text-secondary small">
                                        Địa chỉ Email <span className="text-danger">*</span>
                                    </label>
                                    <div className="input-group">
                                        <span className="input-group-text bg-light text-muted border-end-0">
                                            <i className="fa-regular fa-envelope"></i>
                                        </span>
                                        <input
                                            type="email"
                                            autoComplete="username"
                                            className={`form-control border-start-0 ${
                                                loginErrors.email ? 'is-invalid' : ''
                                            }`}
                                            placeholder="an.tran@example.com"
                                            value={loginEmail}
                                            onChange={(e) => {
                                                setLoginEmail(e.target.value);
                                                if (loginErrors.email) {
                                                    setLoginErrors((prev) => ({ ...prev, email: undefined }));
                                                }
                                            }}
                                        />
                                        {loginErrors.email && (
                                            <div className="invalid-feedback">{loginErrors.email}</div>
                                        )}
                                    </div>
                                </div>

                                <div className="mb-3">
                                    <div className="d-flex justify-content-between align-items-center mb-1">
                                        <label className="form-label fw-semibold text-secondary small m-0">
                                            Mật khẩu <span className="text-danger">*</span>
                                        </label>
                                    </div>
                                    <div className="input-group">
                                        <span className="input-group-text bg-light text-muted border-end-0">
                                            <i className="fa-solid fa-lock"></i>
                                        </span>
                                        <input
                                            type={showLoginPassword ? 'text' : 'password'}
                                            autoComplete="current-password"
                                            className={`form-control border-start-0 border-end-0 ${
                                                loginErrors.password ? 'is-invalid' : ''
                                            }`}
                                            placeholder="••••••••"
                                            value={loginPassword}
                                            onChange={(e) => {
                                                setLoginPassword(e.target.value);
                                                if (loginErrors.password) {
                                                    setLoginErrors((prev) => ({ ...prev, password: undefined }));
                                                }
                                            }}
                                        />
                                        <button
                                            type="button"
                                            className="input-group-text bg-light text-muted border-start-0"
                                            onClick={() => setShowLoginPassword(!showLoginPassword)}
                                            tabIndex={-1}
                                        >
                                            <i className={`fa-regular ${showLoginPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                                        </button>
                                        {loginErrors.password && (
                                            <div className="invalid-feedback d-block">{loginErrors.password}</div>
                                        )}
                                    </div>
                                </div>

                                <div className="d-flex justify-content-between align-items-center mb-3">
                                    <div className="form-check m-0">
                                        <input
                                            className="form-check-input"
                                            type="checkbox"
                                            id="remember-login"
                                            checked={rememberLogin}
                                            onChange={(e) => {
                                                const checked = e.target.checked;
                                                setRememberLogin(checked);
                                                if (!checked) saveRememberedLogin('', false);
                                            }}
                                        />
                                        <label className="form-check-label small text-secondary" htmlFor="remember-login">
                                            Lưu thông tin đăng nhập
                                        </label>
                                    </div>
                                    <button type="button" className="btn btn-link p-0 small text-decoration-none"
                                        onClick={() => { setResetEmail(loginEmail); setShowForgotPassword(true); }}>
                                        Quên mật khẩu?
                                    </button>
                                </div>

                                <button
                                    type="submit"
                                    className="btn btn-primary w-100 py-2 fw-semibold rounded-3 mb-3 shadow-sm"
                                >
                                    <i className="fa-solid fa-arrow-right-to-bracket me-2"></i>
                                    Đăng Nhập
                                </button>

                                <div className="rounded-3 border bg-light p-2 px-3 mb-3 small text-secondary">
                                    <div className="fw-semibold text-dark mb-1">
                                        <i className="fa-solid fa-circle-info text-primary me-1"></i>
                                        Tài khoản dùng thử (mật khẩu: <code>password123</code>)
                                    </div>
                                    <div className="d-flex justify-content-between gap-2">
                                        <span>Khách hàng:</span>
                                        <code>an.tran@example.com</code>
                                    </div>
                                    <div className="d-flex justify-content-between gap-2">
                                        <span>Nhân viên nội dung:</span>
                                        <code>content@bikeshop.vn</code>
                                    </div>
                                    <div className="d-flex justify-content-between gap-2">
                                        <span>Khách chỉ xem:</span>
                                        <code>viewer@bikeshop.vn</code>
                                    </div>
                                </div>

                                <div className="text-center pt-2 border-top">
                                    <small className="text-muted">
                                        Chưa có tài khoản BikeShop?{' '}
                                        <button
                                            type="button"
                                            className="btn btn-link p-0 text-primary fw-semibold small text-decoration-none"
                                            onClick={() => switchMode('register')}
                                        >
                                            Đăng ký ngay
                                        </button>
                                    </small>
                                </div>
                            </form>
                        )}

                        {authModalMode === 'register' && (
                            <form onSubmit={handleRegisterSubmit} noValidate>
                                <div className="mb-3">
                                    <label className="form-label fw-semibold text-secondary small">
                                        Họ và tên <span className="text-danger">*</span>
                                    </label>
                                    <div className="input-group">
                                        <span className="input-group-text bg-light text-muted border-end-0">
                                            <i className="fa-regular fa-user"></i>
                                        </span>
                                        <input
                                            type="text"
                                            className={`form-control border-start-0 ${
                                                regErrors.name ? 'is-invalid' : ''
                                            }`}
                                            placeholder="Nguyễn Văn A"
                                            value={regName}
                                            onChange={(e) => {
                                                setRegName(e.target.value);
                                                if (regErrors.name) {
                                                    setRegErrors((prev) => ({ ...prev, name: undefined }));
                                                }
                                            }}
                                        />
                                        {regErrors.name && (
                                            <div className="invalid-feedback">{regErrors.name}</div>
                                        )}
                                    </div>
                                </div>

                                <div className="mb-3">
                                    <label className="form-label fw-semibold text-secondary small">
                                        Địa chỉ Email <span className="text-danger">*</span>
                                    </label>
                                    <div className="input-group">
                                        <span className="input-group-text bg-light text-muted border-end-0">
                                            <i className="fa-regular fa-envelope"></i>
                                        </span>
                                        <input
                                            type="email"
                                            className={`form-control border-start-0 ${
                                                regErrors.email ? 'is-invalid' : ''
                                            }`}
                                            placeholder="name@example.com"
                                            value={regEmail}
                                            onChange={(e) => {
                                                setRegEmail(e.target.value);
                                                if (regErrors.email) {
                                                    setRegErrors((prev) => ({ ...prev, email: undefined }));
                                                }
                                            }}
                                        />
                                        {regErrors.email && (
                                            <div className="invalid-feedback">{regErrors.email}</div>
                                        )}
                                    </div>
                                    <small className="text-muted" style={{ fontSize: '11px' }}>
                                        Email dùng để đăng nhập và nhận thông tin đơn hàng.
                                    </small>
                                </div>

                                <div className="mb-3">
                                    <label className="form-label fw-semibold text-secondary small">
                                        Mật khẩu <span className="text-danger">*</span>
                                    </label>
                                    <div className="input-group">
                                        <span className="input-group-text bg-light text-muted border-end-0">
                                            <i className="fa-solid fa-lock"></i>
                                        </span>
                                        <input
                                            type={showRegPassword ? 'text' : 'password'}
                                            className={`form-control border-start-0 border-end-0 ${
                                                regErrors.password ? 'is-invalid' : ''
                                            }`}
                                            placeholder="Tối thiểu 6 ký tự"
                                            value={regPassword}
                                            onChange={(e) => {
                                                setRegPassword(e.target.value);
                                                if (regErrors.password) {
                                                    setRegErrors((prev) => ({ ...prev, password: undefined }));
                                                }
                                            }}
                                        />
                                        <button
                                            type="button"
                                            className="input-group-text bg-light text-muted border-start-0"
                                            onClick={() => setShowRegPassword(!showRegPassword)}
                                            tabIndex={-1}
                                        >
                                            <i className={`fa-regular ${showRegPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                                        </button>
                                        {regErrors.password && (
                                            <div className="invalid-feedback d-block">{regErrors.password}</div>
                                        )}
                                    </div>
                                </div>

                                <div className="mb-4">
                                    <label className="form-label fw-semibold text-secondary small">
                                        Xác nhận mật khẩu <span className="text-danger">*</span>
                                    </label>
                                    <div className="input-group">
                                        <span className="input-group-text bg-light text-muted border-end-0">
                                            <i className="fa-solid fa-shield-halved"></i>
                                        </span>
                                        <input
                                            type={showRegPassword ? 'text' : 'password'}
                                            className={`form-control border-start-0 ${
                                                regErrors.confirmPassword ? 'is-invalid' : ''
                                            }`}
                                            placeholder="Nhập lại mật khẩu ở trên"
                                            value={regConfirmPassword}
                                            onChange={(e) => {
                                                setRegConfirmPassword(e.target.value);
                                                if (regErrors.confirmPassword) {
                                                    setRegErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                                                }
                                            }}
                                        />
                                        {regErrors.confirmPassword && (
                                            <div className="invalid-feedback">{regErrors.confirmPassword}</div>
                                        )}
                                    </div>
                                </div>

                                <button
                                    type="submit"
                                    className="btn btn-primary w-100 py-2 fw-semibold rounded-3 mb-3 shadow-sm"
                                >
                                    <i className="fa-solid fa-user-plus me-2"></i>
                                    Đăng Ký Tài Khoản
                                </button>

                                <div className="text-center pt-2 border-top">
                                    <small className="text-muted">
                                        Đã có tài khoản BikeShop?{' '}
                                        <button
                                            type="button"
                                            className="btn btn-link p-0 text-primary fw-semibold small text-decoration-none"
                                            onClick={() => switchMode('login')}
                                        >
                                            Đăng nhập ngay
                                        </button>
                                    </small>
                                </div>
                            </form>
                        )}
                        </>}
                    </div>
                </div>
            </div>
        </div>
    );
}
