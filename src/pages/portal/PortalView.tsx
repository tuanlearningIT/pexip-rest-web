import { lazy, Suspense, useState, type FC } from 'react';
import { FileClock, Film, History, KeyRound, Loader2, LogOut, Moon, Radio, Sun } from 'lucide-react';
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
    const { branding, user, recorderEnabled, hasPerm, logout } = useOpsAuth();
    const canRecordings = recorderEnabled && hasPerm('recordings.view');
    const canAudit = hasPerm('audit.view');
    const [tab, setTab] = useState<PortalTab>(() => (canRecordings ? 'recordings' : 'audit'));
    const [showChangePw, setShowChangePw] = useState(false);

    const activeTab: PortalTab =
        tab === 'recordings' && !canRecordings
            ? 'audit'
            : (tab === 'audit' || tab === 'cdr') && !canAudit && canRecordings
                ? 'recordings'
                : tab;

    const appName = branding.appName || t('app.defaultName');
    const toggleTheme = () => onSelectTheme(theme === 'dark' ? 'light' : 'dark');

    return (
        <div className="ops-cockpit-shell !flex !flex-col h-full overflow-hidden bg-[var(--bg-canvas)]">
            <header
                className="h-[44px] px-4 border-b border-[var(--rmx-brandbar-border)] flex items-center justify-between gap-3 shrink-0"
                style={{ background: 'var(--rmx-brandbar-bg)' }}
            >
                <div className="flex items-center gap-2 min-w-0">
                    {branding.logoUrl ? (
                        <img
                            src={branding.logoUrl}
                            alt={appName}
                            className="w-6 h-6 object-contain shrink-0"
                        />
                    ) : (
                        <Radio size={16} color="var(--rmx-brandbar-emblem-fg)" className="shrink-0" />
                    )}
                    <span className="font-extrabold text-[13.5px] text-[var(--rmx-brandbar-fg)] truncate">
                        {appName}
                    </span>
                    {user && (
                        <span className="ops-badge ops-badge--sky shrink-0">
                            {translateUserRole(user.role, user.role)}
                        </span>
                    )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                    <LanguageSwitcher variant="brandbar" />
                    <button
                        type="button"
                        onClick={toggleTheme}
                        className="ops-btn ops-btn--xs"
                        title={t('portal.toggleTheme')}
                        aria-label={t('portal.toggleTheme')}
                    >
                        {theme === 'dark' ? (
                            <Sun size={13} color="var(--icon-sun)" aria-hidden="true" />
                        ) : (
                            <Moon size={13} color="var(--icon-moon)" aria-hidden="true" />
                        )}
                    </button>
                    {user && (
                        <>
                            <button
                                type="button"
                                onClick={() => setShowChangePw(true)}
                                className="ops-btn ops-btn--xs"
                                title={t('header.changePassword')}
                            >
                                <KeyRound size={12} />
                                <span className="ops-hide-mobile">{t('header.changePassword')}</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => void logout()}
                                className="ops-btn ops-btn--xs ops-btn--red-soft"
                                title={t('header.logout')}
                            >
                                <LogOut size={12} />
                                <span className="ops-hide-mobile">{t('header.logout')}</span>
                            </button>
                        </>
                    )}
                </div>
            </header>

            <main className="flex-1 min-h-0 max-w-[1200px] w-full mx-auto p-4 flex flex-col gap-3 overflow-hidden">
                <div className="ops-panel flex-1 min-h-0 flex flex-col overflow-hidden">
                    <div
                        className="ops-workbench-tabs shrink-0"
                        role="tablist"
                        aria-label={t('portal.tabsAria')}
                    >
                        {canRecordings && (
                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeTab === 'recordings'}
                                onClick={() => setTab('recordings')}
                                className={`ops-workbench-tab${activeTab === 'recordings' ? ' ops-workbench-tab--active' : ''}`}
                            >
                                <Film size={13} /> {t('portal.recordingsTab')}
                            </button>
                        )}
                        {canAudit && (
                            <>
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={activeTab === 'audit'}
                                    onClick={() => setTab('audit')}
                                    className={`ops-workbench-tab${activeTab === 'audit' ? ' ops-workbench-tab--active' : ''}`}
                                >
                                    <FileClock size={13} /> {t('portal.auditTab')}
                                </button>
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={activeTab === 'cdr'}
                                    onClick={() => setTab('cdr')}
                                    className={`ops-workbench-tab${activeTab === 'cdr' ? ' ops-workbench-tab--active' : ''}`}
                                >
                                    <History size={13} /> {t('portal.cdrTab')}
                                </button>
                            </>
                        )}
                    </div>

                    <div className="ops-admin-body flex-1 min-h-0 overflow-y-auto p-[18px]">
                        <Suspense
                            fallback={
                                <div className="p-6 text-center text-[var(--text-muted)] text-xs flex items-center justify-center gap-2">
                                    <Loader2 size={15} className="ops-spin" /> {t('common.loading')}
                                </div>
                            }
                        >
                            {activeTab === 'recordings' && canRecordings && <LazyRecordingsView />}
                            {activeTab === 'audit' && canAudit && <LazyAuditView />}
                            {activeTab === 'cdr' && canAudit && <LazyCdrHistoryView />}
                        </Suspense>
                    </div>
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
