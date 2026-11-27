import { lazy, Suspense, useEffect, type CSSProperties, type FC, type ReactNode } from 'react';
import {
    BookUser,
    CalendarClock,
    FileClock,
    FileText,
    Film,
    History,
    Palette,
    Server,
    Settings,
    Shield,
    X,
} from 'lucide-react';
import { useOpsAuth } from '@/context/OpsBackendContext';
import { Z_INDEX } from '@/styles/zIndex';
import type { AdminModuleKey } from '@/types/pexip';

const LazyAddressBookAdminView = lazy(() =>
    import('@/features/admin/AddressBookAdminView').then((m) => ({ default: m.AddressBookAdminView }))
);
const LazyAuditView = lazy(() =>
    import('@/features/admin/AuditView').then((m) => ({ default: m.AuditView }))
);
const LazyBrandingSettingsView = lazy(() =>
    import('@/features/admin/BrandingSettingsView').then((m) => ({ default: m.BrandingSettingsView }))
);
const LazyCdrHistoryView = lazy(() =>
    import('@/features/admin/CdrHistoryView').then((m) => ({ default: m.CdrHistoryView }))
);
const LazySchedulerView = lazy(() =>
    import('@/features/admin/SchedulerView').then((m) => ({ default: m.SchedulerView }))
);
const LazySettingsModal = lazy(() =>
    import('@/features/admin/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const LazyTemplatesAdminView = lazy(() =>
    import('@/features/admin/TemplatesAdminView').then((m) => ({ default: m.TemplatesAdminView }))
);
const LazyUsersView = lazy(() =>
    import('@/features/admin/UsersView').then((m) => ({ default: m.UsersView }))
);
const LazyVmrManagerView = lazy(() =>
    import('@/features/admin/VmrManagerView').then((m) => ({ default: m.VmrManagerView }))
);
const LazyRecordingsView = lazy(() =>
    import('@/features/recordings').then((m) => ({ default: m.RecordingsView }))
);

interface NavModuleDef {
    key: AdminModuleKey;
    label: string;
    title: string;
    icon: ReactNode;
    perm?: 'recordings.view' | 'audit.view' | 'admin';
}

const NAV_MODULES: ReadonlyArray<NavModuleDef> = [
    {
        key: 'recordings',
        label: 'Bản ghi hình',
        title: 'Thư viện Bản ghi hình Dual-Stream & Phát lại đồng bộ',
        icon: <Film size={14} />,
        perm: 'recordings.view',
    },
    {
        key: 'schedule',
        label: 'Lịch họp tự động',
        title: 'Đăng ký Lịch họp & Tự động Mở phòng (Scheduler)',
        icon: <CalendarClock size={14} />,
    },
    {
        key: 'addressbook',
        label: 'Danh bạ dùng chung',
        title: 'Quản trị Danh bạ Điểm cầu Dùng chung',
        icon: <BookUser size={14} />,
    },
    {
        key: 'templates',
        label: 'Mẫu cuộc họp',
        title: 'Quản trị Mẫu cuộc họp Dùng chung',
        icon: <FileText size={14} />,
    },
    {
        key: 'vmr',
        label: 'Phòng họp (VMR)',
        title: 'Quản trị Phòng họp VMR (Pexip Configuration)',
        icon: <Server size={14} />,
        perm: 'admin',
    },
    {
        key: 'audit',
        label: 'Nhật ký kiểm toán',
        title: 'Nhật ký Kiểm toán Hoạt động (Audit Log)',
        icon: <FileClock size={14} />,
        perm: 'audit.view',
    },
    {
        key: 'cdr',
        label: 'Lịch sử CDR',
        title: 'Lịch sử Cuộc họp & Báo cáo CDR',
        icon: <History size={14} />,
        perm: 'audit.view',
    },
    {
        key: 'users',
        label: 'Người dùng & RBAC',
        title: 'Quản lý Người dùng & Phân quyền (RBAC)',
        icon: <Shield size={14} />,
        perm: 'admin',
    },
    {
        key: 'branding',
        label: 'Nhận diện thương hiệu',
        title: 'Nhận diện Thương hiệu Khách hàng (Branding)',
        icon: <Palette size={14} />,
        perm: 'admin',
    },
];

interface AdminModalShellProps {
    moduleKey: AdminModuleKey;
    onSelectModule?: (key: AdminModuleKey) => void;
    onClose: () => void;
}

export const AdminModalShell: FC<AdminModalShellProps> = ({
    moduleKey,
    onSelectModule,
    onClose,
}) => {
    const { hasPerm } = useOpsAuth();

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    if (moduleKey === 'settings') {
        return (
            <Suspense fallback={null}>
                <LazySettingsModal onClose={onClose} />
            </Suspense>
        );
    }

    const allowedModules = NAV_MODULES.filter((m) => !m.perm || hasPerm(m.perm));
    const currentDef = allowedModules.find((m) => m.key === moduleKey) ?? allowedModules[0];
    const activeKey = currentDef?.key ?? moduleKey;

    return (
        <div style={styles.overlay} onClick={onClose}>
            <div
                className="ops-panel"
                data-testid="admin-modal"
                style={styles.window}
                onClick={(e) => e.stopPropagation()}
            >
                <aside style={styles.sidebar}>
                    <div className="rmx-pane-header rmx-pane-header--crimson" style={styles.sidebarHead}>
                        <Settings size={13} />
                        <span>Trung tâm Quản trị</span>
                    </div>
                    <div style={styles.navList}>
                        {allowedModules.map((m) => {
                            const isSelected = m.key === activeKey;
                            return (
                                <button
                                    key={m.key}
                                    type="button"
                                    onClick={() => onSelectModule?.(m.key)}
                                    className="ops-menu-item"
                                    style={{
                                        ...styles.navItem,
                                        backgroundColor: isSelected ? 'var(--surface-tab-active)' : undefined,
                                        borderColor: isSelected ? 'var(--badge-sky-border)' : 'transparent',
                                        color: isSelected ? 'var(--text-primary)' : 'var(--text-muted)',
                                        fontWeight: isSelected ? 700 : 500,
                                    }}
                                >
                                    <span style={{ color: isSelected ? 'var(--text-accent)' : 'var(--text-dim)', display: 'inline-flex' }}>
                                        {m.icon}
                                    </span>
                                    <span>{m.label}</span>
                                </button>
                            );
                        })}
                    </div>
                </aside>

                <div style={styles.mainPane}>
                    <div style={styles.header}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ color: 'var(--text-accent)', display: 'inline-flex' }}>
                                {currentDef?.icon}
                            </span>
                            <strong style={{ fontSize: 14, color: 'var(--text-primary)' }}>
                                {currentDef?.title}
                            </strong>
                        </div>
                        <button type="button" onClick={onClose} className="ops-btn ops-btn--xs">
                            <X size={13} /> Esc
                        </button>
                    </div>
                    <div style={styles.body}>
                        <Suspense fallback={null}>
                            {activeKey === 'recordings' && <LazyRecordingsView />}
                            {activeKey === 'audit' && <LazyAuditView />}
                            {activeKey === 'users' && <LazyUsersView />}
                            {activeKey === 'vmr' && <LazyVmrManagerView />}
                            {activeKey === 'schedule' && <LazySchedulerView />}
                            {activeKey === 'addressbook' && <LazyAddressBookAdminView />}
                            {activeKey === 'templates' && <LazyTemplatesAdminView />}
                            {activeKey === 'cdr' && <LazyCdrHistoryView />}
                            {activeKey === 'branding' && <LazyBrandingSettingsView />}
                        </Suspense>
                    </div>
                </div>
            </div>
        </div>
    );
};

const styles: Record<string, CSSProperties> = {
    overlay: {
        position: 'fixed',
        inset: 0,
        zIndex: Z_INDEX.modal,
        backgroundColor: 'var(--surface-overlay)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'var(--space-4)',
    },
    window: {
        width: '100%',
        maxWidth: 1260,
        height: 'calc(88vh / var(--ui-zoom, 1))',
        display: 'grid',
        gridTemplateColumns: '216px minmax(0, 1fr)',
        overflow: 'hidden',
        boxShadow: 'var(--shadow-popover)',
    },
    sidebar: {
        backgroundColor: 'var(--surface-rail)',
        borderRight: '1px solid var(--border-subtle)',
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
    },
    sidebarHead: {
        height: 44,
        padding: '0 14px',
        justifyContent: 'flex-start',
        gap: 7,
        fontSize: 12,
        fontWeight: 700,
    },
    navList: {
        padding: 8,
        display: 'flex',
        flexDirection: 'column',
        gap: 3,
        overflowY: 'auto',
    },
    navItem: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '8px 10px',
        borderRadius: 'var(--radius-md)',
        border: '1px solid transparent',
        fontSize: 12,
        cursor: 'pointer',
        textAlign: 'left',
        width: '100%',
    },
    mainPane: {
        display: 'flex',
        flexDirection: 'column',
        minWidth: 0,
        minHeight: 0,
    },
    header: {
        height: 44,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 16px',
        borderBottom: '1px solid var(--border-subtle)',
        backgroundColor: 'var(--surface-sub)',
        flexShrink: 0,
    },
    body: {
        padding: 16,
        overflowY: 'auto',
        flex: 1,
    },
};
