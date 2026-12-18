import { lazy, Suspense, useRef, useState, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import {
    BookUser,
    CalendarClock,
    ChevronRight,
    FileClock,
    FileText,
    Film,
    History,
    Loader2,
    Menu,
    Palette,
    Server,
    Settings,
    Shield,
    SlidersHorizontal,
    X,
    type LucideIcon,
} from 'lucide-react';
import { useOpsAuth } from '@/context/OpsBackendContext';
import { useModalA11y } from '@/hooks/useModalA11y';
import { useViewportTier } from '@/hooks/useViewportTier';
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
    Icon: LucideIcon;
    iconColorClass: string;
    group: 'mcu' | 'console';
    perm?: 'recordings.view' | 'audit.view' | 'admin';
    requiresRecorder?: boolean;
}

const NAV_MODULES: ReadonlyArray<NavModuleDef> = [
    { key: 'schedule', Icon: CalendarClock, iconColorClass: 'text-[var(--text-accent)]', group: 'mcu' },
    { key: 'addressbook', Icon: BookUser, iconColorClass: 'text-[var(--text-accent)]', group: 'mcu' },
    { key: 'templates', Icon: FileText, iconColorClass: 'text-[var(--text-accent)]', group: 'mcu' },
    { key: 'vmr', Icon: Server, iconColorClass: 'text-[var(--text-accent)]', group: 'mcu', perm: 'admin' },
    { key: 'recordings', Icon: Film, iconColorClass: 'text-[var(--text-accent)]', group: 'mcu', perm: 'recordings.view', requiresRecorder: true },
    { key: 'audit', Icon: FileClock, iconColorClass: 'text-[var(--text-secondary)]', group: 'console', perm: 'audit.view' },
    { key: 'cdr', Icon: History, iconColorClass: 'text-[var(--text-secondary)]', group: 'console', perm: 'audit.view' },
    { key: 'users', Icon: Shield, iconColorClass: 'text-[var(--badge-amber-text)]', group: 'console', perm: 'admin' },
    { key: 'branding', Icon: Palette, iconColorClass: 'text-[var(--status-pinned)]', group: 'console', perm: 'admin' },
    { key: 'system', Icon: SlidersHorizontal, iconColorClass: 'text-[var(--text-accent)]', group: 'console', perm: 'admin' },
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
    const { hasPerm, recorderEnabled } = useOpsAuth();
    const { isNarrowViewport } = useViewportTier();
    const [mobileNavOpen, setMobileNavOpen] = useState(false);
    const dialogRef = useRef<HTMLDivElement>(null);

    const isMobileNavOpen = isNarrowViewport && mobileNavOpen;

    useModalA11y(
        dialogRef,
        () => {
            if (isMobileNavOpen) {
                setMobileNavOpen(false);
            } else {
                onClose();
            }
        },
        moduleKey !== 'settings'
    );

    if (moduleKey === 'settings') {
        return (
            <Suspense fallback={null}>
                <LazySettingsModal onClose={onClose} />
            </Suspense>
        );
    }

    const allowedModules = NAV_MODULES.filter(
        (m) => (!m.perm || hasPerm(m.perm)) && (!m.requiresRecorder || recorderEnabled)
    );
    const currentDef = allowedModules.find((m) => m.key === moduleKey) ?? allowedModules[0];
    const activeKey = currentDef?.key ?? moduleKey;

    const mcuNav = allowedModules.filter((m) => m.group === 'mcu');
    const consoleNav = allowedModules.filter((m) => m.group === 'console');

    const currentTitle = currentDef ? t(`admin.modules.${currentDef.key}.title`) : '';
    const fullHeaderTitle = currentTitle
        ? `${t('admin.shellTitle')} — ${currentTitle}`
        : t('admin.shellTitle');

    const fallback = (
        <div className="p-7 flex items-center justify-center gap-2 text-[var(--text-muted)] text-xs">
            <Loader2 size={15} className="ops-spin" /> {t('common.loading')}
        </div>
    );

    const renderNavBtn = ({ key, Icon, iconColorClass }: NavModuleDef) => {
        const isSelected = key === activeKey;
        const label = t(`admin.modules.${key}.label`);
        return (
            <button
                key={key}
                type="button"
                onClick={() => {
                    onSelectModule?.(key);
                    setMobileNavOpen(false);
                }}
                title={label}
                className={`flex items-center gap-2 px-2.5 py-[7px] border text-xs cursor-pointer text-left w-full ${
                    isSelected
                        ? 'bg-[var(--surface-tab-active)] border-[var(--badge-sky-border)] text-[var(--text-primary)] font-bold'
                        : 'bg-transparent border-transparent text-[var(--text-secondary)] font-medium hover:bg-[var(--surface-tab-hover)]'
                }`}
            >
                <Icon
                    size={14}
                    className={`shrink-0 ${iconColorClass}`}
                />
                <span className="truncate">{label}</span>
            </button>
        );
    };

    const navContent = (
        <nav className="p-2 flex flex-col gap-0.5 overflow-y-auto">
            {mcuNav.length > 0 && (
                <>
                    <div className="text-[10px] font-extrabold uppercase tracking-[0.06em] text-[var(--text-dim)] px-2.5 pt-1 pb-[3px]">
                        {t('admin.groupMcu')}
                    </div>
                    {mcuNav.map(renderNavBtn)}
                </>
            )}
            {consoleNav.length > 0 && (
                <>
                    <div
                        className={`text-[10px] font-extrabold uppercase tracking-[0.06em] text-[var(--text-dim)] px-2.5 pt-1 pb-[3px] ${
                            mcuNav.length > 0 ? 'mt-2.5' : ''
                        }`}
                    >
                        {t('admin.groupConsole')}
                    </div>
                    {consoleNav.map(renderNavBtn)}
                </>
            )}
        </nav>
    );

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
                <div
                    className="rmx-pane-header rmx-modal-header justify-between gap-2 min-w-0 shrink-0"
                    data-modal-drag-handle="true"
                >
                    <div className="flex items-center gap-1.5 flex-1 min-w-0 overflow-hidden font-bold text-[12.5px]">
                        {isNarrowViewport && (
                            <button
                                type="button"
                                className="ops-btn ops-btn--xs shrink-0"
                                aria-expanded={isMobileNavOpen}
                                aria-label={
                                    currentDef
                                        ? t(`admin.modules.${currentDef.key}.label`)
                                        : t('admin.shellTitle')
                                }
                                title={
                                    currentDef
                                        ? t(`admin.modules.${currentDef.key}.label`)
                                        : t('admin.shellTitle')
                                }
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setMobileNavOpen((v) => !v);
                                }}
                            >
                                <Menu size={14} />
                            </button>
                        )}
                        <Settings size={14} className="shrink-0" />
                        <span className="truncate min-w-0" title={fullHeaderTitle}>
                            {fullHeaderTitle}
                        </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                        <button
                            type="button"
                            onClick={onClose}
                            className="ops-btn ops-btn--xs"
                            title={t('admin.closeTitle')}
                            aria-label={t('common.close')}
                        >
                            <X size={13} />
                        </button>
                    </div>
                </div>

                {isNarrowViewport && currentDef && (
                    <div className="flex items-center py-1 px-2 bg-[var(--surface-sub)] border-b border-[var(--border-default)] shrink-0">
                        <button
                            type="button"
                            className="ops-btn ops-btn--xs ops-btn--ghost flex-1 min-w-0 justify-between px-1.5 h-[26px] text-[var(--text-primary)] font-bold"
                            onClick={() => setMobileNavOpen((v) => !v)}
                            title={t(`admin.modules.${currentDef.key}.label`)}
                        >
                            <span className="inline-flex items-center gap-1.5 min-w-0 overflow-hidden">
                                <currentDef.Icon size={13} className="text-[var(--text-accent)] shrink-0" />
                                <span className="truncate">{t(`admin.modules.${currentDef.key}.label`)}</span>
                            </span>
                            <ChevronRight
                                size={13}
                                className="text-[var(--text-muted)] shrink-0 transition-transform duration-150"
                                style={{ transform: isMobileNavOpen ? 'rotate(90deg)' : undefined }}
                            />
                        </button>
                    </div>
                )}

                <div
                    className={`flex-1 min-h-0 grid overflow-hidden ${
                        isNarrowViewport
                            ? 'grid-cols-[minmax(0,1fr)] relative'
                            : 'grid-cols-[236px_minmax(0,1fr)]'
                    }`}
                >
                    {!isNarrowViewport && (
                        <aside className="bg-[var(--surface-rail)] border-r border-[var(--border-default)] flex flex-col min-h-0">
                            {navContent}
                        </aside>
                    )}

                    {isMobileNavOpen && (
                        <>
                            <div
                                aria-hidden="true"
                                className="absolute inset-0 z-20"
                                onClick={() => setMobileNavOpen(false)}
                            />
                            <aside className="absolute inset-y-0 left-0 w-[min(268px,86%)] bg-[var(--surface-rail)] border-r border-[var(--border-strong)] shadow-[var(--shadow-popover)] flex flex-col min-h-0 z-[25]">
                                {navContent}
                            </aside>
                        </>
                    )}

                    <div className="flex flex-col min-w-0 min-h-0 bg-[var(--surface-panel)]">
                        <div
                            className={`ops-admin-body flex-1 min-h-0 min-w-0 overflow-y-auto flex flex-col ${
                                isNarrowViewport ? 'p-2.5' : 'p-4'
                            }`}
                        >
                            <Suspense fallback={fallback}>
                                {activeKey === 'recordings' && recorderEnabled && <LazyRecordingsView />}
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
