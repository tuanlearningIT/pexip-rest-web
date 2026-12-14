import { useState, type FC, type FormEvent } from 'react';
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
        <div
            className="relative h-full min-h-full overflow-y-auto flex items-center justify-center p-4 bg-[var(--bg-canvas)] bg-cover bg-center bg-no-repeat"
            style={{ backgroundImage: `url(${branding.backgroundUrl || loginBgUrl})` }}
        >
            <div
                aria-hidden="true"
                className="absolute inset-0 pointer-events-none"
                style={{
                    background:
                        'radial-gradient(circle at center, var(--login-scrim-inner) 0%, var(--login-scrim-outer) 100%)',
                }}
            />

            <form
                onSubmit={(e) => void handleSubmit(e)}
                className="ops-panel relative w-full max-w-[328px] p-5 pb-4 flex flex-col gap-3 backdrop-blur-md rounded-[var(--radius-xl)] shadow-[var(--shadow-popover)]"
                style={{
                    backgroundColor: 'color-mix(in srgb, var(--surface-panel) 95%, transparent)',
                }}
            >
                <div className="flex flex-col items-center text-center gap-1">
                    {branding.logoUrl ? (
                        <img
                            src={branding.logoUrl}
                            alt={branding.appName}
                            className="w-9 h-9 rounded-[var(--radius-lg)] object-contain bg-[var(--surface-sub)] p-1 border border-[var(--border-subtle)] mb-0.5"
                        />
                    ) : (
                        <div className="w-9 h-9 rounded-[var(--radius-lg)] bg-[var(--badge-sky-bg)] border border-[var(--badge-sky-border)] flex items-center justify-center mb-0.5">
                            <Radio size={15} color="var(--text-accent)" />
                        </div>
                    )}
                    <h1 className="m-0 text-[15px] font-extrabold tracking-tight text-[var(--text-primary)]">
                        {branding.appName}
                    </h1>
                    <div className="text-[11.5px] text-[var(--text-muted)] leading-snug">
                        {branding.orgName || branding.subtitle || 'Trung tâm Điều hành Hội nghị Truyền hình'}
                    </div>
                </div>

                <div className="flex flex-col gap-2.5">
                    <div className="flex flex-col gap-1">
                        <label
                            htmlFor="ops-login-user"
                            className="text-[11.5px] font-semibold text-[var(--text-secondary)]"
                        >
                            Tên đăng nhập
                        </label>
                        <div className="ops-input-group h-[34px] px-2.5 gap-2">
                            <User size={13} color="var(--text-dim)" className="shrink-0" />
                            <input
                                id="ops-login-user"
                                className="ops-bare-input ops-login-input flex-1 min-w-0 bg-transparent text-[var(--text-primary)] text-[12.5px]"
                                value={username}
                                onChange={(e) => setUsername(e.target.value)}
                                autoComplete="username"
                                autoFocus
                                placeholder="admin"
                            />
                        </div>
                    </div>

                    <div className="flex flex-col gap-1">
                        <label
                            htmlFor="ops-login-pass"
                            className="text-[11.5px] font-semibold text-[var(--text-secondary)]"
                        >
                            Mật khẩu
                        </label>
                        <div className="ops-input-group h-[34px] px-2.5 gap-2">
                            <Lock size={13} color="var(--text-dim)" className="shrink-0" />
                            <input
                                id="ops-login-pass"
                                className="ops-bare-input ops-login-input flex-1 min-w-0 bg-transparent text-[var(--text-primary)] text-[12.5px]"
                                type={showPassword ? 'text' : 'password'}
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                autoComplete="current-password"
                                placeholder="Nhập mật khẩu..."
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword((v) => !v)}
                                className="border-0 bg-transparent text-[var(--text-dim)] p-1 inline-flex cursor-pointer"
                                tabIndex={-1}
                                title={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                            >
                                {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                            </button>
                        </div>
                    </div>
                </div>

                {error && (
                    <div className="px-3 py-2 rounded-[var(--radius-md)] bg-[var(--badge-red-bg)] border border-[var(--badge-red-border)] text-[var(--badge-red-text)] text-xs">
                        {error}
                    </div>
                )}

                <button
                    type="submit"
                    disabled={busy || !username.trim() || !password}
                    className="ops-btn ops-btn--primary ops-login-submit w-full h-9 text-[12.5px] font-bold justify-center"
                >
                    <LogIn size={13} />
                    {busy ? 'Đang xác thực...' : 'Đăng nhập hệ thống'}
                </button>

                <div className="flex items-center justify-center gap-1.5 pt-2 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-dim)]">
                    <ShieldCheck size={12} color="var(--text-success)" />
                    <span>Pexip Infinity v42 · Phiên bảo mật RBAC</span>
                </div>
            </form>
        </div>
    );
};
