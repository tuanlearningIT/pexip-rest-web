import { lazy, Suspense, useRef, type FC, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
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
    SlidersHorizontal,
    X,
} from 'lucide-react';
import { useOpsAuth } from '@/context/OpsBackendContext';
import { useModalA11y } from '@/hooks/useModalA11y';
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
const LazySystemConfigView = lazy(() =>
    import('@/features/admin/SystemConfigView').then((m) => ({ default: m.SystemConfigView }))
);

interface NavModuleDef {
    key: Exclude<AdminModuleKey, 'settings'>;
    icon: ReactNode;
    perm?: 'recordings.view' | 'audit.view' | 'admin';
}

const NAV_MODULES: ReadonlyArray<NavModuleDef> = [
    { key: 'recordings', icon: <Film size={14} />, perm: 'recordings.view' },
    { key: 'schedule', icon: <CalendarClock size={14} /> },
    { key: 'addressbook', icon: <BookUser size={14} /> },
    { key: 'templates', icon: <FileText size={14} /> },
    { key: 'vmr', icon: <Server size={14} />, perm: 'admin' },
    { key: 'audit', icon: <FileClock size={14} />, perm: 'audit.view' },
    { key: 'cdr', icon: <History size={14} />, perm: 'audit.view' },
    { key: 'users', icon: <Shield size={14} />, perm: 'admin' },
    { key: 'branding', icon: <Palette size={14} />, perm: 'admin' },
    { key: 'system', icon: <SlidersHorizontal size={14} />, perm: 'admin' },
];

interface AdminModalShellProps {
    moduleKey: AdminModuleKey;
    onSelectModule?: (key: AdminModuleKey) => void;
    onOpenCalendar?: () => void;
    onOpenOpsConsole?: (vmrAlias: string) => void;
    onClose: () => void;
}

export const AdminModalShell: FC<AdminModalShellProps> = ({
    moduleKey,
    onSelectModule,
    onOpenCalendar,
    onOpenOpsConsole,
    onClose,
}) => {
    const { t } = useTranslation();
    const { hasPerm } = useOpsAuth();
    const dialogRef = useRef<HTMLDivElement>(null);
    useModalA11y(dialogRef, onClose, moduleKey !== 'settings');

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
        <div
            className="ops-modal-overlay"
            style={{ zIndex: Z_INDEX.modal }}
            role="dialog"
            aria-modal="true"
            aria-label={t('admin.shellTitle')}
        >
            <div
                ref={dialogRef}
                tabIndex={-1}
                className="ops-panel ops-admin-window shadow-[var(--shadow-popover)]"
                data-testid="admin-modal"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="rmx-pane-header h-11 px-3.5 justify-between gap-2 text-xs font-bold shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                        <Settings size={14} className="shrink-0 text-[var(--text-accent)]" />
                        <span className="truncate">{t('admin.shellTitle')}</span>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="ops-btn ops-btn--xs ops-btn--ghost shrink-0"
                        title={t('admin.closeTitle')}
                        aria-label={t('common.close')}
                    >
                        <X size={14} />
                    </button>
                </div>

                <div className="ops-admin-body">
                    <aside className="ops-admin-sidebar">
                        <div className="ops-admin-nav">
                            {allowedModules.map((m) => {
                                const isSelected = m.key === activeKey;
                                return (
                                    <button
                                        key={m.key}
                                        type="button"
                                        onClick={() => onSelectModule?.(m.key)}
                                        className={`ops-menu-item flex items-center gap-2 px-2.5 py-2 border text-xs cursor-pointer text-left w-full ${
                                            isSelected
                                                ? 'bg-[var(--surface-tab-active)] border-[var(--badge-sky-border)] text-[var(--text-primary)] font-bold'
                                                : 'bg-transparent border-transparent text-[var(--text-muted)] font-medium'
                                        }`}
                                    >
                                        <span
                                            className={`inline-flex ${
                                                isSelected ? 'text-[var(--text-accent)]' : 'text-[var(--text-dim)]'
                                            }`}
                                        >
                                            {m.icon}
                                        </span>
                                        <span>{t(`admin.modules.${m.key}.label`)}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </aside>

                    <div className="flex flex-col min-w-0 min-h-0 overflow-hidden bg-[var(--surface-panel)]">
                        <div className="h-[38px] px-4 border-b border-[var(--border-subtle)] flex items-center gap-2 shrink-0 bg-[var(--surface-sub)]">
                            <span className="text-[var(--text-accent)] inline-flex shrink-0">
                                {currentDef?.icon}
                            </span>
                            <strong className="text-sm text-[var(--text-primary)] truncate">
                                {currentDef ? t(`admin.modules.${currentDef.key}.title`) : ''}
                            </strong>
                        </div>
                        <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col">
                            <Suspense fallback={null}>
                                {activeKey === 'recordings' && <LazyRecordingsView />}
                                {activeKey === 'audit' && <LazyAuditView />}
                                {activeKey === 'users' && <LazyUsersView />}
                                {activeKey === 'vmr' && (
                                    <LazyVmrManagerView
                                        onStartRoom={
                                            onOpenOpsConsole
                                                ? (alias) => {
                                                      onClose();
                                                      onOpenOpsConsole(alias);
                                                  }
                                                : undefined
                                        }
                                    />
                                )}
                                {activeKey === 'schedule' && (
                                    <LazySchedulerView
                                        onOpenCalendar={
                                            onOpenCalendar
                                                ? () => {
                                                      onClose();
                                                      onOpenCalendar();
                                                  }
                                                : undefined
                                        }
                                        onOpenOpsConsole={
                                            onOpenOpsConsole
                                                ? (alias) => {
                                                      onClose();
                                                      onOpenOpsConsole(alias);
                                                  }
                                                : undefined
                                        }
                                    />
                                )}
                                {activeKey === 'addressbook' && <LazyAddressBookAdminView />}
                                {activeKey === 'templates' && (
                                    <LazyTemplatesAdminView
                                        onOpenCalendar={
                                            onOpenCalendar
                                                ? () => {
                                                      onClose();
                                                      onOpenCalendar();
                                                  }
                                                : undefined
                                        }
                                    />
                                )}
                                {activeKey === 'cdr' && <LazyCdrHistoryView />}
                                {activeKey === 'branding' && <LazyBrandingSettingsView />}
                                {activeKey === 'system' && <LazySystemConfigView />}
                            </Suspense>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};
