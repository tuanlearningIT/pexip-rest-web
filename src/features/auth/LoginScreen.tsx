import { useState, type CSSProperties, type FC, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, LogIn, Radio, ShieldCheck, User } from 'lucide-react';
import loginBgUrl from '@/assets/login-bg.jpg';
import { useOpsAuth } from '@/context/OpsBackendContext';
import { getErrorMessage } from '@/utils/formatters';

export const LoginScreen: FC = () => {
    const { branding, login } = useOpsAuth();
    const [username, setUsername] = useState('admin');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        if (!username.trim() || !password) return;
        setBusy(true);
        setError(null);
        try {
            await login(username.trim(), password);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div style={styles.backdrop}>
            <div style={styles.scrim} aria-hidden="true" />
            <form onSubmit={(e) => void handleSubmit(e)} className="ops-panel" style={styles.card}>
                <div style={styles.brandBlock}>
                    {branding.logoUrl ? (
                        <img src={branding.logoUrl} alt={branding.appName} style={styles.logoImg} />
                    ) : (
                        <div style={styles.emblem}>
                            <Radio size={18} color="var(--text-accent)" />
                        </div>
                    )}
                    <h1 style={styles.title}>{branding.appName}</h1>
                    <div style={styles.subtitle}>
                        {branding.orgName || branding.subtitle || 'Trung tâm Điều hành Hội nghị Truyền hình'}
                    </div>
                </div>

                <div style={styles.fieldsStack}>
                    <div style={styles.field}>
                        <label htmlFor="ops-login-user" style={styles.label}>
                            Tên đăng nhập
                        </label>
                        <div className="ops-input-group" style={styles.inputWrap}>
                            <User size={13} color="var(--text-dim)" style={{ flexShrink: 0 }} />
                            <input
                                id="ops-login-user"
                                className="ops-bare-input ops-login-input"
                                style={styles.bareInput}
                                value={username}
                                onChange={(e) => setUsername(e.target.value)}
                                autoComplete="username"
                                autoFocus
                                placeholder="admin"
                            />
                        </div>
                    </div>

                    <div style={styles.field}>
                        <label htmlFor="ops-login-pass" style={styles.label}>
                            Mật khẩu
                        </label>
                        <div className="ops-input-group" style={styles.inputWrap}>
                            <Lock size={13} color="var(--text-dim)" style={{ flexShrink: 0 }} />
                            <input
                                id="ops-login-pass"
                                className="ops-bare-input ops-login-input"
                                style={styles.bareInput}
                                type={showPassword ? 'text' : 'password'}
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                autoComplete="current-password"
                                placeholder="Nhập mật khẩu..."
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword((v) => !v)}
                                style={styles.eyeBtn}
                                tabIndex={-1}
                                title={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                            >
                                {showPassword ? <EyeOff size={13} /> : <Eye size={13} />}
                            </button>
                        </div>
                    </div>
                </div>

                {error && <div style={styles.errorBox}>{error}</div>}

                <button
                    type="submit"
                    disabled={busy || !username.trim() || !password}
                    className="ops-btn ops-btn--primary ops-login-submit"
                    style={styles.submitBtn}
                >
                    <LogIn size={13} />
                    {busy ? 'Đang xác thực...' : 'Đăng nhập hệ thống'}
                </button>

                <div style={styles.footerBadge}>
                    <ShieldCheck size={12} color="var(--text-success)" />
                    <span>Pexip Infinity v42 · Phiên bảo mật RBAC</span>
                </div>
            </form>
        </div>
    );
};

const styles: Record<string, CSSProperties> = {
    backdrop: {
        position: 'relative',
        minHeight: '100%',
        height: '100%',
        overflowY: 'auto',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        backgroundColor: 'var(--bg-canvas)',
        backgroundImage: `url(${loginBgUrl})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
    },
    scrim: {
        position: 'absolute',
        inset: 0,
        background:
            'radial-gradient(circle at center, var(--login-scrim-inner) 0%, var(--login-scrim-outer) 100%)',
        pointerEvents: 'none',
    },
    card: {
        position: 'relative',
        width: '100%',
        maxWidth: 392,
        padding: '28px 28px 22px',
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        backgroundColor: 'color-mix(in srgb, var(--surface-panel) 95%, transparent)',
        backdropFilter: 'blur(12px)',
        boxShadow: 'var(--shadow-popover)',
        borderRadius: 'var(--radius-xl)',
    },
    brandBlock: {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
        gap: 6,
    },
    emblem: {
        width: 44,
        height: 44,
        borderRadius: 'var(--radius-lg)',
        backgroundColor: 'var(--badge-sky-bg)',
        border: '1px solid var(--badge-sky-border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 4,
    },
    logoImg: {
        width: 44,
        height: 44,
        borderRadius: 'var(--radius-lg)',
        objectFit: 'contain',
        backgroundColor: 'var(--surface-sub)',
        padding: 5,
        border: '1px solid var(--border-subtle)',
        marginBottom: 4,
    },
    title: {
        margin: 0,
        fontSize: 18,
        fontWeight: 800,
        letterSpacing: '-0.02em',
        color: 'var(--text-primary)',
    },
    subtitle: {
        fontSize: 12.5,
        color: 'var(--text-muted)',
        lineHeight: 1.4,
    },
    fieldsStack: {
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
    },
    field: {
        display: 'flex',
        flexDirection: 'column',
        gap: 5,
    },
    label: {
        fontSize: 12,
        fontWeight: 600,
        color: 'var(--text-secondary)',
    },
    inputWrap: {
        height: 'var(--ctrl-lg)',
        padding: '0 11px',
        gap: 8,
    },
    bareInput: {
        flex: 1,
        border: 'none',
        outline: 'none',
        background: 'transparent',
        color: 'var(--text-primary)',
        fontSize: 13.5,
        minWidth: 0,
    },
    eyeBtn: {
        border: 'none',
        background: 'transparent',
        color: 'var(--text-dim)',
        padding: 4,
        display: 'inline-flex',
        cursor: 'pointer',
    },
    errorBox: {
        padding: '8px 11px',
        borderRadius: 'var(--radius-md)',
        backgroundColor: 'var(--badge-red-bg)',
        border: '1px solid var(--badge-red-border)',
        color: 'var(--badge-red-text)',
        fontSize: 12,
    },
    submitBtn: {
        width: '100%',
        height: 40,
        fontSize: 13.5,
        fontWeight: 700,
        justifyContent: 'center',
    },
    footerBadge: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingTop: 10,
        borderTop: '1px solid var(--border-subtle)',
        fontSize: 11.5,
        color: 'var(--text-dim)',
    },
};
