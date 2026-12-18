import { lazy, Suspense, useState, type FC } from 'react';
import { FileClock, Film, History, KeyRound, LogOut, Moon, Radio, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { useOpsAuth } from '@/context/OpsBackendContext';
import type { ThemeMode } from '@/hooks/useThemeMode';
import { translateUserRole } from '@/i18n';

const LazyAuditView = lazy(() =>
    import('@/features/admin/AuditView').then((m) => ({ default: m.AuditView }))
);
const LazyCdrHistoryView = lazy(() =>
    import('@/features/admin/CdrHistoryView').then((m) => ({ default: m.CdrHistoryView }))
);
const LazyChangePasswordModal = lazy(() =>
    import('@/features/auth/ChangePasswordModal').then((m) => ({ default: m.ChangePasswordModal }))
);
const LazyRecordingsView = lazy(() =>
    import('@/features/recordings').then((m) => ({ default: m.RecordingsView }))
);

interface PortalViewProps {
    theme: ThemeMode;
    onSelectTheme: (mode: ThemeMode) => void;
}

type PortalTab = 'recordings' | 'audit' | 'cdr';

export const PortalView: FC<PortalViewProps> = ({ theme, onSelectTheme }) => {
    const { t } = useTranslation();
    const { branding, user, hasPerm, logout } = useOpsAuth();
    const [tab, setTab] = useState<PortalTab>('recordings');
    const [showChangePw, setShowChangePw] = useState(false);

    const canAudit = hasPerm('audit.view');
    const toggleTheme = () => onSelectTheme(theme === 'dark' ? 'light' : 'dark');

    return (
        <div className="ops-cockpit-shell h-full overflow-hidden flex flex-col bg-[var(--bg-canvas)]">
            <header className="ops-portal-topbar">
                <div className="flex items-center gap-2">
                    {branding.logoUrl ? (
                        <img
                            src={branding.logoUrl}
                            alt={branding.appName}
                            className="w-7 h-7 object-contain"
                        />
                    ) : (
                        <div className="w-7 h-7 bg-[var(--badge-sky-bg)] border border-[var(--badge-sky-border)] flex items-center justify-center">
                            <Radio size={15} color="var(--text-accent)" />
                        </div>
                    )}
                    <strong className="text-[13.5px] text-[var(--text-primary)]">
                        {branding.appName || t('app.defaultName')}
                    </strong>
                    <span className="ops-badge ops-badge--sky">{t('app.defaultSubtitle')}</span>
                </div>

                <nav
                    className="flex items-center h-full gap-1 overflow-x-auto max-w-full"
                    role="tablist"
                    aria-label={t('portal.tabsAria')}
                >
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === 'recordings'}
                        onClick={() => setTab('recordings')}
                        className={`ops-workbench-tab h-full${tab === 'recordings' ? ' ops-workbench-tab--active' : ''}`}
                    >
                        <Film size={13} /> {t('portal.recordingsTab')}
                    </button>
                    {canAudit && (
                        <>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={tab === 'audit'}
                                onClick={() => setTab('audit')}
                                className={`ops-workbench-tab h-full${tab === 'audit' ? ' ops-workbench-tab--active' : ''}`}
                            >
                                <FileClock size={13} /> {t('portal.auditTab')}
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={tab === 'cdr'}
                                onClick={() => setTab('cdr')}
                                className={`ops-workbench-tab h-full${tab === 'cdr' ? ' ops-workbench-tab--active' : ''}`}
                            >
                                <History size={13} /> {t('portal.cdrTab')}
                            </button>
                        </>
                    )}
                </nav>

                <div className="flex items-center gap-2">
                    <LanguageSwitcher variant="surface" />
                    <button
                        type="button"
                        onClick={toggleTheme}
                        className="ops-icon-btn"
                        title={t('portal.toggleTheme')}
                        aria-label={t('portal.toggleTheme')}
                    >
                        {theme === 'dark' ? (
                            <Sun size={14} color="var(--icon-sun)" aria-hidden="true" />
                        ) : (
                            <Moon size={14} color="var(--icon-moon)" aria-hidden="true" />
                        )}
                    </button>

                    {user && (
                        <div
                            className="inline-flex items-center gap-1.5 py-0.5 pr-1.5 pl-2.5 bg-[var(--surface-sub)] border border-[var(--border-subtle)]"
                            title={translateUserRole(user.role, user.role)}
                        >
                            <strong className="text-xs text-[var(--text-primary)]">
                                {user.displayName}
                            </strong>
                            <button
                                type="button"
                                onClick={() => setShowChangePw(true)}
                                className="ops-icon-btn"
                                title={t('header.changePassword')}
                                aria-label={t('header.changePassword')}
                            >
                                <KeyRound size={14} />
                            </button>
                            <button
                                type="button"
                                onClick={() => void logout()}
                                className="ops-icon-btn text-[var(--badge-red-text)]"
                                title={t('header.logout')}
                                aria-label={t('header.logout')}
                            >
                                <LogOut size={14} />
                            </button>
                        </div>
                    )}
                </div>
            </header>

            <main className="flex-1 min-h-0 p-4 flex justify-center overflow-hidden">
                <div className="ops-panel w-full max-w-[1320px] p-4 h-full min-h-0 flex flex-col overflow-y-auto">
                    <Suspense fallback={null}>
                        {tab === 'recordings' && <LazyRecordingsView />}
                        {tab === 'audit' && canAudit && <LazyAuditView />}
                        {tab === 'cdr' && canAudit && <LazyCdrHistoryView />}
                    </Suspense>
                </div>
            </main>

            {showChangePw && (
                <Suspense fallback={null}>
                    <LazyChangePasswordModal onClose={() => setShowChangePw(false)} />
                </Suspense>
            )}
        </div>
    );
};
