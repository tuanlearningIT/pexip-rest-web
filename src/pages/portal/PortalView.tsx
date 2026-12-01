import { lazy, Suspense, useState, type CSSProperties, type FC } from 'react';
import { FileClock, Film, History, KeyRound, LogOut, Moon, Radio, Sun } from 'lucide-react';
import { ROLE_LABELS } from '@contracts/recording';
import { useOpsAuth } from '@/context/OpsBackendContext';
import type { ThemeMode } from '@/hooks/useThemeMode';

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
    const { branding, user, hasPerm, logout } = useOpsAuth();
    const [tab, setTab] = useState<PortalTab>('recordings');
    const [showChangePw, setShowChangePw] = useState(false);

    const canAudit = hasPerm('audit.view');
    const toggleTheme = () => onSelectTheme(theme === 'dark' ? 'light' : 'dark');

    return (
        <div style={styles.portalShell}>
            <header style={styles.topBar}>
                <div style={styles.brandLeft}>
                    {branding.logoUrl ? (
                        <img src={branding.logoUrl} alt={branding.appName} style={styles.logo} />
                    ) : (
                        <div style={styles.emblem}>
                            <Radio size={15} color="var(--text-accent)" />
                        </div>
                    )}
                    <strong style={{ fontSize: 13.5, color: 'var(--text-primary)' }}>
                        {branding.appName}
                    </strong>
                    <span className="ops-badge ops-badge--sky">Cổng Tra cứu</span>
                </div>

                <nav style={styles.navTabs} role="tablist">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === 'recordings'}
                        onClick={() => setTab('recordings')}
                        className={`ops-workbench-tab${tab === 'recordings' ? ' ops-workbench-tab--active' : ''}`}
                        style={{ height: '100%' }}
                    >
                        <Film size={13} /> Bản ghi hình
                    </button>
                    {canAudit && (
                        <>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={tab === 'audit'}
                                onClick={() => setTab('audit')}
                                className={`ops-workbench-tab${tab === 'audit' ? ' ops-workbench-tab--active' : ''}`}
                                style={{ height: '100%' }}
                            >
                                <FileClock size={13} /> Nhật ký kiểm toán
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={tab === 'cdr'}
                                onClick={() => setTab('cdr')}
                                className={`ops-workbench-tab${tab === 'cdr' ? ' ops-workbench-tab--active' : ''}`}
                                style={{ height: '100%' }}
                            >
                                <History size={13} /> Lịch sử CDR
                            </button>
                        </>
                    )}
                </nav>

                <div style={styles.rightActions}>
                    <button
                        type="button"
                        onClick={toggleTheme}
                        className="ops-icon-btn"
                        title={theme === 'dark' ? 'Giao diện Sáng' : 'Giao diện Tối'}
                    >
                        {theme === 'dark' ? (
                            <Sun size={14} color="var(--icon-sun)" />
                        ) : (
                            <Moon size={14} color="var(--icon-moon)" />
                        )}
                    </button>

                    {user && (
                        <div style={styles.userBox} title={ROLE_LABELS[user.role]}>
                            <strong style={{ fontSize: 12, color: 'var(--text-primary)' }}>
                                {user.displayName}
                            </strong>
                            <button
                                type="button"
                                onClick={() => setShowChangePw(true)}
                                className="ops-icon-btn"
                                style={{ width: 24, height: 24 }}
                                title="Đổi mật khẩu"
                            >
                                <KeyRound size={12} />
                            </button>
                            <button
                                type="button"
                                onClick={() => void logout()}
                                className="ops-icon-btn"
                                style={{ width: 24, height: 24, color: 'var(--badge-red-text)' }}
                                title="Đăng xuất"
                            >
                                <LogOut size={12} />
                            </button>
                        </div>
                    )}
                </div>
            </header>

            <main style={styles.mainWrap}>
                <div className="ops-panel" style={styles.contentCard}>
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

const styles: Record<string, CSSProperties> = {
    portalShell: {
        height: '100%',
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: 'var(--bg-canvas)',
    },
    topBar: {
        height: 'var(--topbar-h)',
        padding: '0 var(--space-4)',
        backgroundColor: 'var(--surface-topbar)',
        borderBottom: '1px solid var(--border-subtle)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 14,
    },
    brandLeft: { display: 'flex', alignItems: 'center', gap: 'var(--space-2)' },
    navTabs: { display: 'flex', alignItems: 'center', height: '100%', gap: 'var(--space-1)' },
    rightActions: { display: 'flex', alignItems: 'center', gap: 'var(--space-2)' },
    emblem: {
        width: 28,
        height: 28,
        borderRadius: 'var(--radius-sm)',
        backgroundColor: 'var(--badge-sky-bg)',
        border: '1px solid var(--badge-sky-border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
    },
    logo: { width: 28, height: 28, borderRadius: 'var(--radius-sm)', objectFit: 'contain' },
    userBox: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '2px 6px 2px 10px',
        borderRadius: 'var(--radius-full)',
        backgroundColor: 'var(--surface-sub)',
        border: '1px solid var(--border-subtle)',
    },
    mainWrap: {
        flex: 1,
        width: '100%',
        maxWidth: 1440,
        margin: '0 auto',
        padding: '16px 20px 28px',
    },
    contentCard: {
        padding: 16,
    },
};
