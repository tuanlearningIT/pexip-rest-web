import { useState, type FC, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, LogIn, Moon, Radio, ShieldCheck, Sun, User } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { useOpsAuth } from '@/context/OpsBackendContext';
import type { ThemeMode } from '@/hooks/useThemeMode';
import { getErrorMessage, safeTrim } from '@/utils/formatters';

interface LoginScreenProps {
    theme?: ThemeMode;
    onToggleTheme?: () => void;
}

export const LoginScreen: FC<LoginScreenProps> = ({ theme = 'light', onToggleTheme }) => {
    const { t } = useTranslation();
    const { branding, login } = useOpsAuth();
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const appName = branding.appName || t('app.defaultName');
    const subtitle = branding.orgName || branding.subtitle || t('app.defaultSubtitle');
    const customBg = safeTrim(branding.backgroundUrl);

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        const cleanUsername = safeTrim(username);
        if (!cleanUsername || !password) {
            setError(t('auth.credentialsRequired'));
            return;
        }
        setBusy(true);
        setError(null);
        try {
            await login(cleanUsername, password);
        } catch (err) {
            setError(getErrorMessage(err) || t('auth.loginFailed'));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div
            className={`relative w-full h-full flex items-center justify-center p-4 overflow-auto ${
                theme === 'dark' ? 'bg-[#0b1220]' : 'bg-[var(--bg-canvas)]'
            }`}
            style={
                customBg
                    ? {
                          backgroundImage: `url("${customBg}")`,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
                          backgroundRepeat: 'no-repeat',
                      }
                    : theme === 'dark'
                        ? {
                              backgroundImage:
                                  'radial-gradient(circle at 20% 20%, rgba(14, 165, 233, 0.12), transparent 50%), radial-gradient(circle at 80% 80%, rgba(37, 99, 235, 0.12), transparent 50%)',
                          }
                        : {
                              backgroundImage:
                                  'radial-gradient(circle at 18% 18%, rgba(2, 132, 199, 0.06), transparent 52%), radial-gradient(circle at 82% 82%, rgba(56, 189, 248, 0.05), transparent 52%)',
                          }
            }
        >
            {customBg && (
                <div
                    aria-hidden="true"
                    className={
                        theme === 'dark'
                            ? 'absolute inset-0 pointer-events-none bg-[linear-gradient(135deg,rgba(7,12,24,0.68)_0%,rgba(11,18,32,0.78)_100%)]'
                            : 'absolute inset-0 pointer-events-none bg-[linear-gradient(135deg,rgba(11,18,32,0.14)_0%,rgba(15,23,42,0.24)_100%)]'
                    }
                />
            )}

            <div className="ops-login-card">
                <header className="ops-login-brand">
                    <div className="flex items-center gap-[11px] min-w-0 flex-1">
                        {branding.logoUrl ? (
                            <img
                                src={branding.logoUrl}
                                alt={appName}
                                referrerPolicy="no-referrer"
                                className="w-[38px] h-[38px] object-contain rounded-[8px] bg-[var(--surface-panel)] border border-[var(--border-subtle)] p-[3px] shrink-0"
                            />
                        ) : (
                            <div className="w-[38px] h-[38px] rounded-[8px] bg-[var(--badge-sky-bg)] border border-[var(--badge-sky-border)] flex items-center justify-center shrink-0">
                                <Radio size={18} color="var(--brand-accent, var(--accent-primary))" />
                            </div>
                        )}
                        <div className="flex flex-col gap-0.5 min-w-0">
                            <h1 className="m-0 text-base font-extrabold tracking-[-0.02em] leading-[1.2] text-[var(--text-primary)] truncate">
                                {appName}
                            </h1>
                            <p className="m-0 text-[11.5px] text-[var(--text-muted)] leading-[1.35] truncate">
                                {subtitle}
                            </p>
                        </div>
                    </div>
                    <div className="inline-flex items-center gap-1.5 shrink-0">
                        <LanguageSwitcher variant="surface" compact />
                        {onToggleTheme && (
                            <button
                                type="button"
                                onClick={onToggleTheme}
                                className="ops-icon-btn w-[28px] h-[28px] rounded-[6px]"
                                title={theme === 'dark' ? t('header.switchToLight') : t('header.switchToDark')}
                                aria-label={theme === 'dark' ? t('header.switchToLight') : t('header.switchToDark')}
                            >
                                {theme === 'dark' ? (
                                    <Sun size={14} className="text-[var(--icon-sun)] shrink-0" aria-hidden="true" />
                                ) : (
                                    <Moon size={14} className="text-[var(--text-secondary)] shrink-0" aria-hidden="true" />
                                )}
                            </button>
                        )}
                    </div>
                </header>

                <form onSubmit={(e) => void handleSubmit(e)} className="ops-login-form" noValidate>
                    <div className="flex flex-col gap-[11px]">
                        <div className="flex flex-col gap-[5px]">
                            <label
                                htmlFor="ops-login-user"
                                className="text-[11.5px] font-semibold text-[var(--text-secondary)]"
                            >
                                {t('auth.usernameLabel')}
                            </label>
                            <div className="ops-input-group !h-9 !px-2.5 !gap-2 !rounded-[8px]">
                                <User size={14} color="var(--text-dim)" className="shrink-0" />
                                <input
                                    id="ops-login-user"
                                    className="ops-bare-input ops-login-input flex-1 border-0 outline-none bg-transparent text-[var(--text-primary)] text-[12.5px] min-w-0"
                                    value={username}
                                    onChange={(e) => {
                                        setUsername(e.target.value);
                                        if (error) setError(null);
                                    }}
                                    autoComplete="username"
                                    autoFocus
                                    placeholder={t('auth.usernamePlaceholder')}
                                />
                            </div>
                        </div>

                        <div className="flex flex-col gap-[5px]">
                            <label
                                htmlFor="ops-login-pass"
                                className="text-[11.5px] font-semibold text-[var(--text-secondary)]"
                            >
                                {t('auth.passwordLabel')}
                            </label>
                            <div className="ops-input-group !h-9 !px-2.5 !gap-2 !rounded-[8px]">
                                <Lock size={14} color="var(--text-dim)" className="shrink-0" />
                                <input
                                    id="ops-login-pass"
                                    className="ops-bare-input ops-login-input flex-1 border-0 outline-none bg-transparent text-[var(--text-primary)] text-[12.5px] min-w-0"
                                    type={showPassword ? 'text' : 'password'}
                                    value={password}
                                    onChange={(e) => {
                                        setPassword(e.target.value);
                                        if (error) setError(null);
                                    }}
                                    autoComplete="current-password"
                                    placeholder={t('auth.passwordPlaceholder')}
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword((v) => !v)}
                                    className="border-0 rounded-[6px] bg-transparent text-[var(--text-dim)] p-1 inline-flex items-center justify-center cursor-pointer"
                                    tabIndex={-1}
                                    title={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                                    aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                                >
                                    {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                                </button>
                            </div>
                        </div>
                    </div>

                    {error && (
                        <div
                            role="alert"
                            className="px-2.5 py-2 rounded-[8px] bg-[var(--badge-red-bg)] border border-[var(--badge-red-border)] text-[var(--badge-red-text)] text-[11.5px] leading-[1.4]"
                        >
                            {error}
                        </div>
                    )}

                    <button
                        type="submit"
                        disabled={busy}
                        className="ops-btn ops-btn--primary ops-login-submit !w-full !h-[38px] !rounded-[8px] !text-[13px] !font-bold !justify-center !gap-[7px]"
                    >
                        <LogIn size={14} />
                        <span>{busy ? t('auth.signingIn') : t('auth.signIn')}</span>
                    </button>

                    <div className="flex items-center justify-center gap-1.5 pt-2.5 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                        <ShieldCheck size={13} color="var(--brand-accent, var(--accent-primary))" className="shrink-0" />
                        <span>{t('auth.rbacBadge')}</span>
                    </div>
                </form>
            </div>
        </div>
    );
};
