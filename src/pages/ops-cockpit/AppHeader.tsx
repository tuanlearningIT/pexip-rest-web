import { memo, useEffect, useRef, useState, type FC } from 'react';
import {
    BookUser,
    CalendarClock,
    CalendarDays,
    ChevronDown,
    ExternalLink,
    FileClock,
    FileText,
    Film,
    HelpCircle,
    History,
    KeyRound,
    LogOut,
    Moon,
    Palette,
    Radio,
    RotateCcw,
    Server,
    Settings,
    Shield,
    SlidersHorizontal,
    Sun,
    ZoomIn,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { ENV_CONFIG } from '@/config/env';
import { useOpsAuth, useOpsInfra } from '@/context/OpsBackendContext';
import { AlertsIconTrigger } from '@/features/cluster';
import type { ThemeMode } from '@/hooks/useThemeMode';
import { useViewportTier } from '@/hooks/useViewportTier';
import { translateUserRole } from '@/i18n';
import { Z_INDEX } from '@/styles/zIndex';
import type { AdminModuleKey } from '@/types/pexip';
import { safeTrim } from '@/utils/formatters';

type MenuKey = 'view' | 'admin' | 'help' | 'user' | null;

const ZOOM_STORAGE_KEY = 'pexip_ops_ui_zoom_v1';
const ZOOM_OPTIONS = [
    '50%',
    '60%',
    '70%',
    '75%',
    '80%',
    '90%',
    '100%',
    '110%',
    '125%',
    '140%',
    '150%',
] as const;

const BRAND_ICON_BTN_CLASS =
    'w-[26px] h-[26px] border border-[var(--rmx-brandbar-btn-border)] bg-[var(--rmx-brandbar-btn-bg)] text-[var(--rmx-brandbar-fg)] inline-flex items-center justify-center cursor-pointer shrink-0';
const BRAND_DIVIDER_CLASS = 'w-px h-4 bg-[var(--rmx-brandbar-divider)] shrink-0 mx-0.5';
const DROPDOWN_CLASS =
    'ops-popover absolute left-0 top-[calc(100%+5px)] min-w-[256px] overflow-y-auto p-[5px] flex flex-col gap-0.5';
const DROPDOWN_BOUNDS_STYLE = {
    zIndex: Z_INDEX.popover + 6,
    maxWidth: 'calc(100vw / var(--ui-zoom, 1) - 16px)',
    maxHeight: 'calc(100dvh / var(--ui-zoom, 1) - 56px)',
};
const DROP_ITEM_BASE_CLASS =
    'ops-menu-item flex items-center gap-2 px-[9px] py-1.5 border-0 bg-transparent text-[12px] font-medium cursor-pointer text-left w-full whitespace-nowrap';
const DROP_ITEM_CLASS = `${DROP_ITEM_BASE_CLASS} text-[var(--text-primary)]`;
const DROP_ITEM_ACCENT_CLASS = `${DROP_ITEM_BASE_CLASS} text-[var(--text-accent)] no-underline`;
const DROP_ITEM_DANGER_CLASS = `${DROP_ITEM_BASE_CLASS} text-[var(--badge-red-text)]`;
const DIVIDER_CLASS = 'h-px bg-[var(--border-subtle)] my-1 mx-[5px]';
const SHORTCUT_ROW_CLASS = 'flex items-center justify-between gap-2.5';
const KBD_CLASS =
    'font-[var(--font-mono)] text-[10.5px] px-[5px] py-[1px] bg-[var(--surface-sub)] border border-[var(--border-default)] text-[var(--text-primary)]';

function loadSavedZoom(): string {
    try {
        const val = window.localStorage.getItem(ZOOM_STORAGE_KEY);
        if (val && (ZOOM_OPTIONS as readonly string[]).includes(val)) return val;
    } catch {
        // ignore
    }
    return '100%';
}

interface AppHeaderProps {
    theme: ThemeMode;
    onToggleTheme: () => void;
    onOpenModule?: (key: AdminModuleKey) => void;
    onOpenChangePassword?: () => void;
    onOpenCalendar?: () => void;
    onJumpToConference?: (conferenceId: string) => void;
}

const AppHeaderComponent: FC<AppHeaderProps> = ({
    theme,
    onToggleTheme,
    onOpenModule,
    onOpenChangePassword,
    onOpenCalendar,
    onJumpToConference,
}) => {
    const { t } = useTranslation();
    const { backendOnline, authDisabled, recorderEnabled, branding, user, hasPerm, logout } = useOpsAuth();
    const { platforms } = useOpsInfra();
    const { isNarrowViewport, isCompactViewport } = useViewportTier();
    const mgmtNodeHost = safeTrim(platforms[0]?.managementNode) || safeTrim(ENV_CONFIG.mgmtIp);
    const mgmtAdminUrl = mgmtNodeHost
        ? /^https?:\/\//i.test(mgmtNodeHost)
            ? mgmtNodeHost
            : `https://${mgmtNodeHost}`
        : '';
    const [openMenu, setOpenMenu] = useState<MenuKey>(null);
    const [alertsPopoverOpen, setAlertsPopoverOpen] = useState(false);
    const [uiZoom, setUiZoom] = useState<string>(loadSavedZoom);
    const headerRef = useRef<HTMLElement | null>(null);

    useEffect(() => {
        const numericZoom = (Number.parseFloat(uiZoom) || 100) / 100;
        document.documentElement.style.setProperty('zoom', uiZoom);
        document.documentElement.style.setProperty('--ui-zoom', String(numericZoom));
        try {
            window.localStorage.setItem(ZOOM_STORAGE_KEY, uiZoom);
        } catch {
            // ignore
        }
    }, [uiZoom]);

    useEffect(
        () => () => {
            document.documentElement.style.removeProperty('zoom');
            document.documentElement.style.removeProperty('--ui-zoom');
        },
        []
    );

    const handleResetDisplayDefaults = () => {
        setUiZoom('100%');
        window.dispatchEvent(new CustomEvent('ops:reset-display-defaults'));
        setOpenMenu(null);
    };

    useEffect(() => {
        if (!openMenu) return;
        const onDocClick = (e: MouseEvent) => {
            if (
                headerRef.current &&
                e.target instanceof Node &&
                !headerRef.current.contains(e.target)
            ) {
                setOpenMenu(null);
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setOpenMenu(null);
        };
        document.addEventListener('mousedown', onDocClick);
        window.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDocClick);
            window.removeEventListener('keydown', onKey);
        };
    }, [openMenu]);

    const openMod = (key: AdminModuleKey) => {
        setOpenMenu(null);
        onOpenModule?.(key);
    };

    const toggleMenu = (menu: Exclude<MenuKey, null>) => {
        setOpenMenu((prev) => (prev === menu ? null : menu));
    };

    const initials = (user?.displayName || user?.username || 'OP')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() ?? '')
        .join('');

    const roleLabel = user ? translateUserRole(user.role, user.role) : '';
    const appName = branding.appName || t('app.defaultName');

    const brandEl = (
        <div className="flex items-center gap-[7px] shrink-0 min-w-0">
            {branding.logoUrl ? (
                <img
                    src={branding.logoUrl}
                    alt={appName}
                    className="w-[22px] h-[22px] object-contain bg-white/92 p-0.5 shrink-0"
                />
            ) : (
                <div className="w-[22px] h-[22px] bg-[var(--rmx-brandbar-emblem-bg)] border border-[var(--rmx-brandbar-emblem-border)] inline-flex items-center justify-center shrink-0">
                    <Radio size={12} className="text-[var(--rmx-brandbar-emblem-fg)]" />
                </div>
            )}

            <strong
                className="text-xs font-extrabold tracking-[-0.02em] text-[var(--rmx-brandbar-fg)] whitespace-nowrap overflow-hidden text-ellipsis max-w-[200px]"
                title={branding.subtitle ? `${appName} — ${branding.subtitle}` : appName}
            >
                {appName}
            </strong>
        </div>
    );

    const viewMenuEl = (
        <div className="relative">
            <button
                type="button"
                onClick={() => toggleMenu('view')}
                className={`rmx-menu-trigger${openMenu === 'view' ? ' rmx-menu-trigger--open' : ''}`}
            >
                {t('header.viewMenu')}
            </button>
            {openMenu === 'view' && (
                <div className={DROPDOWN_CLASS} style={DROPDOWN_BOUNDS_STYLE}>
                    <div className="flex items-center justify-between gap-2 px-[9px] py-[5px] text-[12px] font-medium text-[var(--text-primary)]">
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                            <ZoomIn size={13} className="text-[var(--text-accent)]" />
                            {t('header.zoomScale')}
                        </span>
                        <select
                            className="ops-select ops-select--sm w-[82px] h-6"
                            aria-label={t('header.zoomScale')}
                            value={uiZoom}
                            onChange={(e) => setUiZoom(e.target.value)}
                        >
                            {ZOOM_OPTIONS.map((z) => (
                                <option key={z} value={z}>
                                    {z}
                                </option>
                            ))}
                        </select>
                    </div>
                    <div className={DIVIDER_CLASS} />
                    <button
                        type="button"
                        onClick={handleResetDisplayDefaults}
                        className={DROP_ITEM_CLASS}
                    >
                        <RotateCcw size={13} className="text-[var(--badge-amber-text)]" /> {t('header.resetViewLayout')}
                    </button>
                </div>
            )}
        </div>
    );

    const adminMenuEl = (
        <div className="relative">
            <button
                type="button"
                onClick={() => toggleMenu('admin')}
                className={`rmx-menu-trigger${openMenu === 'admin' ? ' rmx-menu-trigger--open' : ''}`}
            >
                {t('header.adminMenu')}
            </button>
            {openMenu === 'admin' && (
                <div className={DROPDOWN_CLASS} style={DROPDOWN_BOUNDS_STYLE}>
                    {backendOnline && onOpenModule && (
                        <>
                            <button
                                type="button"
                                onClick={() => openMod('schedule')}
                                className={DROP_ITEM_CLASS}
                            >
                                <CalendarClock size={13} className="text-[var(--text-accent)]" /> {t('header.adminItems.schedule')}
                            </button>
                            <button
                                type="button"
                                onClick={() => openMod('addressbook')}
                                className={DROP_ITEM_CLASS}
                            >
                                <BookUser size={13} className="text-[var(--text-accent)]" /> {t('header.adminItems.addressbook')}
                            </button>
                            <button
                                type="button"
                                onClick={() => openMod('templates')}
                                className={DROP_ITEM_CLASS}
                            >
                                <FileText size={13} className="text-[var(--text-accent)]" /> {t('header.adminItems.templates')}
                            </button>
                            {hasPerm('admin') && (
                                <button
                                    type="button"
                                    onClick={() => openMod('vmr')}
                                    className={DROP_ITEM_CLASS}
                                >
                                    <Server size={13} className="text-[var(--text-accent)]" /> {t('header.adminItems.vmr')}
                                </button>
                            )}
                            {recorderEnabled && hasPerm('recordings.view') && (
                                <button
                                    type="button"
                                    onClick={() => openMod('recordings')}
                                    className={DROP_ITEM_CLASS}
                                >
                                    <Film size={13} className="text-[var(--text-accent)]" /> {t('header.adminItems.recordings')}
                                </button>
                            )}
                            {hasPerm('audit.view') && (
                                <>
                                    <div className={DIVIDER_CLASS} />
                                    <button
                                        type="button"
                                        onClick={() => openMod('audit')}
                                        className={DROP_ITEM_CLASS}
                                    >
                                        <FileClock size={13} className="text-[var(--badge-emerald-text)]" /> {t('header.adminItems.audit')}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => openMod('cdr')}
                                        className={DROP_ITEM_CLASS}
                                    >
                                        <History size={13} className="text-[var(--text-accent)]" /> {t('header.adminItems.cdr')}
                                    </button>
                                </>
                            )}
                            {hasPerm('admin') && (
                                <>
                                    <div className={DIVIDER_CLASS} />
                                    <button
                                        type="button"
                                        onClick={() => openMod('users')}
                                        className={DROP_ITEM_CLASS}
                                    >
                                        <Shield size={13} className="text-[var(--badge-amber-text)]" /> {t('header.adminItems.users')}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => openMod('branding')}
                                        className={DROP_ITEM_CLASS}
                                    >
                                        <Palette size={13} className="text-[var(--status-pinned)]" /> {t('header.adminItems.branding')}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => openMod('system')}
                                        className={DROP_ITEM_CLASS}
                                    >
                                        <SlidersHorizontal size={13} className="text-[var(--text-accent)]" /> {t('header.adminItems.config')}
                                    </button>
                                </>
                            )}
                            <div className={DIVIDER_CLASS} />
                            <button
                                type="button"
                                onClick={() => openMod('settings')}
                                className={DROP_ITEM_CLASS}
                            >
                                <Settings size={13} className="text-[var(--badge-sky-text)]" /> {t('room.connectionFormHeader')}
                            </button>
                            {mgmtAdminUrl && (
                                <>
                                    <div className={DIVIDER_CLASS} />
                                    <a
                                        href={mgmtAdminUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={() => setOpenMenu(null)}
                                        className={DROP_ITEM_ACCENT_CLASS}
                                    >
                                        <Server size={13} className="text-[var(--text-accent)]" />
                                        <span className="flex-1">Mở trang quản trị Pexip</span>
                                        <ExternalLink size={11} className="text-[var(--text-accent)] shrink-0" />
                                    </a>
                                </>
                            )}
                        </>
                    )}
                </div>
            )}
        </div>
    );

    const helpMenuEl = (
        <div className="relative">
            <button
                type="button"
                onClick={() => toggleMenu('help')}
                className={`rmx-menu-trigger${openMenu === 'help' ? ' rmx-menu-trigger--open' : ''}`}
            >
                {t('header.helpMenu')}
            </button>
            {openMenu === 'help' && (
                <div
                    className={`${DROPDOWN_CLASS} min-w-[275px] p-2.5`}
                    style={DROPDOWN_BOUNDS_STYLE}
                >
                    <div className="flex items-center gap-1.5 text-[12px] font-bold text-[var(--text-primary)] pb-1.5 mb-1.5 border-b border-[var(--border-subtle)]">
                        <HelpCircle size={13} className="text-[var(--text-accent)]" />
                        <span>{t('header.shortcutsTitle')}</span>
                    </div>
                    <div className="flex flex-col gap-[5px] text-[11.5px] text-[var(--text-secondary)]">
                        <div className={SHORTCUT_ROW_CLASS}>
                            <span>{t('header.shortcuts.quickInvite')}</span>
                            <kbd className={KBD_CLASS}>Ctrl+I</kbd>
                        </div>
                        <div className={SHORTCUT_ROW_CLASS}>
                            <span>{t('header.shortcuts.searchParticipants')}</span>
                            <kbd className={KBD_CLASS}>Ctrl+F</kbd>
                        </div>
                        <div className={SHORTCUT_ROW_CLASS}>
                            <span>{t('header.shortcuts.redialOffline')}</span>
                            <kbd className={KBD_CLASS}>F5</kbd>
                        </div>
                        <div className={SHORTCUT_ROW_CLASS}>
                            <span>{t('header.shortcuts.pinToSlot')}</span>
                            <kbd className={KBD_CLASS}>{t('header.shortcuts.pinToSlotKey')}</kbd>
                        </div>
                        <div className={SHORTCUT_ROW_CLASS}>
                            <span>{t('header.shortcuts.swapSlots')}</span>
                            <kbd className={KBD_CLASS}>{t('header.shortcuts.swapSlotsKey')}</kbd>
                        </div>
                        <div className={SHORTCUT_ROW_CLASS}>
                            <span>{t('header.shortcuts.closeDialog')}</span>
                            <kbd className={KBD_CLASS}>Esc</kbd>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );

    const utilityZoneEl = (
        <div className="flex items-center gap-1.5 shrink-0">
            <div className="inline-flex items-center gap-1">
                <AlertsIconTrigger
                    onJumpToConference={onJumpToConference}
                    onAlertsOpenChange={setAlertsPopoverOpen}
                />
                {backendOnline && recorderEnabled && onOpenModule && hasPerm('recordings.view') && (
                    <button
                        type="button"
                        onClick={() => openMod('recordings')}
                        className={BRAND_ICON_BTN_CLASS}
                        title={t('header.adminItems.recordings')}
                        aria-label={t('header.adminItems.recordings')}
                    >
                        <Film size={13} className="text-[var(--rmx-brandbar-emblem-fg)] shrink-0" />
                    </button>
                )}
                {onOpenCalendar && (
                    <button
                        type="button"
                        onClick={onOpenCalendar}
                        className={BRAND_ICON_BTN_CLASS}
                        title={t('header.openCalendarTitle')}
                        aria-label={t('header.openCalendarTitle')}
                    >
                        <CalendarDays size={13} className="text-[var(--rmx-brandbar-emblem-fg)] shrink-0" />
                    </button>
                )}
            </div>

            {!isNarrowViewport && <span className={BRAND_DIVIDER_CLASS} />}

            <LanguageSwitcher variant="brandbar" compact={isCompactViewport} />

            <button
                type="button"
                onClick={onToggleTheme}
                className={BRAND_ICON_BTN_CLASS}
                title={theme === 'dark' ? t('header.switchToLight') : t('header.switchToDark')}
                aria-label={theme === 'dark' ? t('header.switchToLight') : t('header.switchToDark')}
            >
                {theme === 'dark' ? (
                    <Sun size={14} className="text-[var(--icon-sun)] shrink-0" aria-hidden="true" />
                ) : (
                    <Moon size={14} className="text-[var(--icon-moon)] shrink-0" aria-hidden="true" />
                )}
            </button>

            {backendOnline && user && (
                <div className="relative">
                    <button
                        type="button"
                        onClick={() => toggleMenu('user')}
                        aria-haspopup="menu"
                        aria-expanded={openMenu === 'user'}
                        className={`inline-flex items-center h-[26px] border border-[var(--rmx-brandbar-btn-border)] bg-[var(--rmx-brandbar-btn-bg)] text-[var(--rmx-brandbar-fg)] cursor-pointer ${
                            isNarrowViewport ? 'pl-1 pr-[5px] gap-1' : 'pl-1 pr-[7px] gap-1.5'
                        }`}
                        title={`${user.displayName} (${roleLabel})`}
                    >
                        <span className="w-[18px] h-[18px] bg-[var(--rmx-brandbar-avatar-bg)] border border-[var(--rmx-brandbar-avatar-border)] text-[var(--rmx-brandbar-avatar-fg)] text-[9.5px] font-extrabold inline-flex items-center justify-center">
                            {initials}
                        </span>
                        {!isNarrowViewport && (
                            <span
                                className="text-[11.5px] font-semibold whitespace-nowrap overflow-hidden text-ellipsis"
                                style={{ maxWidth: isCompactViewport ? 80 : 140 }}
                            >
                                {user.displayName}
                            </span>
                        )}
                        <ChevronDown size={12} className="text-[var(--rmx-brandbar-muted)]" />
                    </button>
                    {openMenu === 'user' && (
                        <div
                            className={`${DROPDOWN_CLASS} right-0 left-auto min-w-[215px]`}
                            style={DROPDOWN_BOUNDS_STYLE}
                        >
                            <div className="px-[9px] pt-[7px] pb-2 border-b border-[var(--border-subtle)] mb-1">
                                <strong className="text-[12.5px] text-[var(--text-primary)]">
                                    {user.displayName}
                                </strong>
                                <div className="flex items-center gap-1.5 mt-[3px]">
                                    <span className="ops-mono text-[11px] text-[var(--text-dim)]">
                                        @{user.username}
                                    </span>
                                    <span className="ops-badge ops-badge--sky">
                                        {roleLabel}
                                    </span>
                                </div>
                            </div>
                            {!authDisabled && onOpenChangePassword && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setOpenMenu(null);
                                        onOpenChangePassword();
                                    }}
                                    className={DROP_ITEM_CLASS}
                                >
                                    <KeyRound size={13} className="text-[var(--badge-amber-text)] shrink-0" /> {t('header.changePassword')}
                                </button>
                            )}
                            {!authDisabled && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setOpenMenu(null);
                                        void logout();
                                    }}
                                    className={DROP_ITEM_DANGER_CLASS}
                                >
                                    <LogOut size={13} className="text-[var(--badge-red-text)] shrink-0" /> {t('header.logout')}
                                </button>
                            )}
                        </div>
                    )}
                </div>
            )}
        </div>
    );

    const headerStyle = {
        background: 'var(--rmx-brandbar-bg)',
        zIndex: openMenu || alertsPopoverOpen ? Z_INDEX.popover + 5 : Z_INDEX.topbar,
    };

    if (isNarrowViewport) {
        return (
            <header
                ref={headerRef}
                className="text-[var(--rmx-brandbar-fg)] border-b border-[var(--rmx-brandbar-border)] flex flex-col relative shrink-0 select-none"
                style={headerStyle}
            >
                <div className="min-h-[var(--topbar-h)] py-1 px-2 flex items-center justify-between gap-2 relative">
                    {brandEl}
                    {utilityZoneEl}
                </div>
                <nav
                    aria-label={t('header.adminMenu')}
                    className="h-7 px-1.5 border-t border-[var(--rmx-brandbar-border)] flex items-center gap-1 relative"
                >
                    {viewMenuEl}
                    {adminMenuEl}
                    {helpMenuEl}
                </nav>
            </header>
        );
    }

    return (
        <header
            ref={headerRef}
            className="h-[var(--topbar-h)] px-2 text-[var(--rmx-brandbar-fg)] border-b border-[var(--rmx-brandbar-border)] flex items-center justify-between gap-2 min-w-0 shrink-0 relative select-none"
            style={headerStyle}
        >
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
                {brandEl}
                <span className={BRAND_DIVIDER_CLASS} />
                <nav aria-label={appName} className="flex items-center gap-0.5 shrink-0">
                    {viewMenuEl}
                    {adminMenuEl}
                    {helpMenuEl}
                </nav>
            </div>
            {utilityZoneEl}
        </header>
    );
};

export const AppHeader = memo(AppHeaderComponent);
