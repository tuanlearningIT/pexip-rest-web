import { memo, useEffect, useRef, useState, type FC } from 'react';
import {
    Activity,
    BookUser,
    CalendarClock,
    CalendarDays,
    ChevronDown,
    Code2,
    FileClock,
    FileText,
    Film,
    HelpCircle,
    History,
    KeyRound,
    LogOut,
    Moon,
    Palette,
    PanelLeft,
    Radio,
    RotateCcw,
    Server,
    Settings,
    Shield,
    SlidersHorizontal,
    Sun,
    ZoomIn,
} from 'lucide-react';
import { ROLE_LABELS } from '@contracts/recording';
import { useOpsAuth } from '@/context/OpsBackendContext';
import { AlertsIconTrigger } from '@/features/cluster';
import type { ThemeMode } from '@/hooks/useThemeMode';
import { Z_INDEX } from '@/styles/zIndex';
import type { AdminModuleKey } from '@/types/pexip';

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
    'w-8 h-8 border border-[var(--rmx-brandbar-btn-border)] bg-[var(--rmx-brandbar-btn-bg)] text-[var(--rmx-brandbar-fg)] inline-flex items-center justify-center cursor-pointer shrink-0';
const BRAND_DIVIDER_CLASS = 'ops-hide-mobile w-px h-4 bg-[var(--rmx-brandbar-divider)] shrink-0 mx-0.5';
const DROPDOWN_CLASS =
    'ops-popover absolute left-0 top-[calc(100%+5px)] min-w-[256px] overflow-y-auto p-[5px] flex flex-col gap-0.5';
const DROPDOWN_BOUNDS_STYLE = {
    zIndex: Z_INDEX.popover + 6,
    maxWidth: 'calc(100vw / var(--ui-zoom, 1) - 16px)',
    maxHeight: 'calc(100dvh / var(--ui-zoom, 1) - 56px)',
};
const DROP_ITEM_CLASS =
    'ops-menu-item flex items-center gap-2 px-[9px] py-1.5 border-0 bg-transparent text-[var(--text-primary)] text-[12px] font-medium cursor-pointer text-left w-full whitespace-nowrap';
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
    leftCollapsed: boolean;
    onToggleLeft: () => void;
    checkingHealth?: boolean;
    onCheckHealth?: () => void;
    onOpenModule?: (key: AdminModuleKey) => void;
    onOpenDevStudio?: () => void;
    onOpenChangePassword?: () => void;
    onOpenCalendar?: () => void;
    onJumpToConference?: (conferenceId: string) => void;
}

const AppHeaderComponent: FC<AppHeaderProps> = ({
    theme,
    onToggleTheme,
    leftCollapsed,
    onToggleLeft,
    checkingHealth = false,
    onCheckHealth,
    onOpenModule,
    onOpenDevStudio,
    onOpenChangePassword,
    onOpenCalendar,
    onJumpToConference,
}) => {
    const { backendOnline, authDisabled, branding, user, hasPerm, logout } = useOpsAuth();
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
        if (leftCollapsed) onToggleLeft();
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

    return (
        <header
            ref={headerRef}
            className="h-[var(--topbar-h)] px-2 bg-[var(--rmx-brandbar-bg)] text-[var(--rmx-brandbar-fg)] border-b border-[var(--rmx-brandbar-border)] flex items-center justify-between gap-2 min-w-0 shrink-0"
            style={{
                zIndex: openMenu || alertsPopoverOpen ? Z_INDEX.popover + 5 : Z_INDEX.topbar,
            }}
        >
            {/* Bên trái: Toggle cột + Thương hiệu gọn + Menu điều khiển */}
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <button
                    type="button"
                    onClick={onToggleLeft}
                    className={BRAND_ICON_BTN_CLASS}
                    aria-label={
                        leftCollapsed
                            ? 'Mở cột Máy chủ Node và Phòng họp'
                            : 'Thu gọn cột điều khiển bên trái'
                    }
                    title={
                        leftCollapsed
                            ? 'Mở cột Máy chủ Node & Phòng họp'
                            : 'Thu gọn cột điều khiển bên trái'
                    }
                >
                    <PanelLeft size={16} />
                </button>

                {branding.logoUrl ? (
                    <img
                        src={branding.logoUrl}
                        alt={branding.appName}
                        className="w-[26px] h-[26px] object-contain bg-white/92 p-0.5 shrink-0"
                    />
                ) : (
                    <div className="w-[26px] h-[26px] bg-[var(--rmx-brandbar-emblem-bg)] border border-[var(--rmx-brandbar-emblem-border)] flex items-center justify-center shrink-0">
                        <Radio size={12} className="text-[var(--rmx-brandbar-emblem-fg)]" />
                    </div>
                )}

                <strong
                    className="ops-hide-mobile text-[13px] font-extrabold tracking-[-0.01em] text-[var(--rmx-brandbar-fg)] whitespace-nowrap overflow-hidden text-ellipsis max-w-[210px]"
                    title={
                        branding.subtitle
                            ? `${branding.appName} — ${branding.subtitle}`
                            : branding.appName
                    }
                >
                    {branding.appName}
                </strong>

                <span className={BRAND_DIVIDER_CLASS} />

                <nav aria-label="Thanh menu chính" className="flex items-center gap-0.5 shrink-0">
                    {/* Menu: Hiển thị */}
                    <div className="relative">
                        <button
                            type="button"
                            onClick={() => toggleMenu('view')}
                            className={`rmx-menu-trigger${openMenu === 'view' ? ' rmx-menu-trigger--open' : ''}`}
                        >
                            Hiển thị
                        </button>
                        {openMenu === 'view' && (
                            <div className={DROPDOWN_CLASS} style={DROPDOWN_BOUNDS_STYLE}>
                                <div className="flex items-center justify-between gap-2 px-[9px] py-[5px] text-[12px] font-medium text-[var(--text-primary)]">
                                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                                        <ZoomIn size={13} className="text-[var(--text-muted)]" />
                                        Thu phóng (Zoom)
                                    </span>
                                    <select
                                        className="ops-select ops-select--sm w-[82px] h-6"
                                        aria-label="Mức thu phóng giao diện"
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
                                    <RotateCcw size={13} /> Khôi phục mặc định hiển thị
                                </button>
                            </div>
                        )}
                    </div>

                    {/* Menu: Quản trị (gộp toàn bộ Quản trị, Cấu hình & Kỹ thuật) */}
                    <div className="relative">
                        <button
                            type="button"
                            onClick={() => toggleMenu('admin')}
                            className={`rmx-menu-trigger${openMenu === 'admin' ? ' rmx-menu-trigger--open' : ''}`}
                        >
                            Quản trị
                        </button>
                        {openMenu === 'admin' && (
                            <div className={DROPDOWN_CLASS} style={DROPDOWN_BOUNDS_STYLE}>
                                {backendOnline && onOpenModule && (
                                    <>
                                        {hasPerm('recordings.view') && (
                                            <button
                                                type="button"
                                                onClick={() => openMod('recordings')}
                                                className={DROP_ITEM_CLASS}
                                            >
                                                <Film size={13} /> Thư viện Bản ghi Dual-Stream
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => openMod('schedule')}
                                            className={DROP_ITEM_CLASS}
                                        >
                                            <CalendarClock size={13} /> Lịch họp tự động (Scheduler)
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => openMod('addressbook')}
                                            className={DROP_ITEM_CLASS}
                                        >
                                            <BookUser size={13} /> Quản trị Danh bạ dùng chung
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => openMod('templates')}
                                            className={DROP_ITEM_CLASS}
                                        >
                                            <FileText size={13} /> Quản trị Mẫu cuộc họp
                                        </button>
                                        {hasPerm('admin') && (
                                            <button
                                                type="button"
                                                onClick={() => openMod('vmr')}
                                                className={DROP_ITEM_CLASS}
                                            >
                                                <Server size={13} /> Quản trị Phòng họp (VMR)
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
                                                    <FileClock size={13} /> Nhật ký kiểm toán (Audit Log)
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => openMod('cdr')}
                                                    className={DROP_ITEM_CLASS}
                                                >
                                                    <History size={13} /> Lịch sử cuộc họp (CDR)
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
                                                    <Shield size={13} /> Người dùng &amp; Phân quyền (RBAC)
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => openMod('branding')}
                                                    className={DROP_ITEM_CLASS}
                                                >
                                                    <Palette size={13} /> Nhận diện thương hiệu (Branding)
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => openMod('system')}
                                                    className={DROP_ITEM_CLASS}
                                                >
                                                    <SlidersHorizontal size={13} /> Cấu hình hệ thống (.env)
                                                </button>
                                            </>
                                        )}
                                        <div className={DIVIDER_CLASS} />
                                        <button
                                            type="button"
                                            onClick={() => openMod('settings')}
                                            className={DROP_ITEM_CLASS}
                                        >
                                            <Settings size={13} /> Cài đặt lưu vết điểm cầu
                                        </button>
                                    </>
                                )}
                                {onCheckHealth && (
                                    <button
                                        type="button"
                                        disabled={checkingHealth}
                                        onClick={() => {
                                            setOpenMenu(null);
                                            onCheckHealth();
                                        }}
                                        className={DROP_ITEM_CLASS}
                                    >
                                        <Activity size={13} /> Kiểm tra kết nối TCP 443 các Node
                                    </button>
                                )}
                                {onOpenDevStudio && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setOpenMenu(null);
                                            onOpenDevStudio();
                                        }}
                                        className={DROP_ITEM_CLASS}
                                    >
                                        <Code2 size={13} /> Dev Studio (API &amp; SSE)
                                    </button>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Menu: Trợ giúp */}
                    <div className="relative">
                        <button
                            type="button"
                            onClick={() => toggleMenu('help')}
                            className={`rmx-menu-trigger${openMenu === 'help' ? ' rmx-menu-trigger--open' : ''}`}
                        >
                            Trợ giúp
                        </button>
                        {openMenu === 'help' && (
                            <div
                                className={`${DROPDOWN_CLASS} min-w-[275px] p-2.5`}
                                style={DROPDOWN_BOUNDS_STYLE}
                            >
                                <div className="flex items-center gap-1.5 text-[12px] font-bold text-[var(--text-primary)] pb-1.5 mb-1.5 border-b border-[var(--border-subtle)]">
                                    <HelpCircle size={13} className="text-[var(--text-accent)]" />
                                    <span>Phím tắt &amp; Thao tác nhanh</span>
                                </div>
                                <div className="flex flex-col gap-[5px] text-[11.5px] text-[var(--text-secondary)]">
                                    <div className={SHORTCUT_ROW_CLASS}>
                                        <span>Mời điểm cầu (Dial-out)</span>
                                        <kbd className={KBD_CLASS}>Ctrl+I</kbd>
                                    </div>
                                    <div className={SHORTCUT_ROW_CLASS}>
                                        <span>Tìm điểm cầu trong phòng</span>
                                        <kbd className={KBD_CLASS}>Ctrl+F</kbd>
                                    </div>
                                    <div className={SHORTCUT_ROW_CLASS}>
                                        <span>Gọi lại tất cả điểm đã ngắt</span>
                                        <kbd className={KBD_CLASS}>F5</kbd>
                                    </div>
                                    <div className={SHORTCUT_ROW_CLASS}>
                                        <span>Gọi nhanh từ Danh bạ</span>
                                        <kbd className={KBD_CLASS}>Kéo thả</kbd>
                                    </div>
                                    <div className={SHORTCUT_ROW_CLASS}>
                                        <span>Đóng hộp thoại</span>
                                        <kbd className={KBD_CLASS}>Esc</kbd>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </nav>
            </div>

            {/* Bên phải: Trạng thái hệ thống · Nhóm biểu tượng · Sáng/Tối · Tài khoản */}
            <div className="flex items-center gap-1.5 shrink-0">
                <div className="inline-flex items-center gap-1">
                    <AlertsIconTrigger
                        onJumpToConference={onJumpToConference}
                        onAlertsOpenChange={setAlertsPopoverOpen}
                    />
                    {backendOnline && onOpenModule && hasPerm('recordings.view') && (
                        <button
                            type="button"
                            onClick={() => openMod('recordings')}
                            className={BRAND_ICON_BTN_CLASS}
                            title="Thư viện Bản ghi hình Dual-Stream"
                            aria-label="Thư viện Bản ghi hình"
                        >
                            <Film size={16} className="text-[var(--rmx-brandbar-emblem-fg)] shrink-0" />
                        </button>
                    )}
                    {onOpenCalendar && (
                        <button
                            type="button"
                            onClick={onOpenCalendar}
                            className={BRAND_ICON_BTN_CLASS}
                            title="Pexip Meeting Calendar (Lịch họp)"
                            aria-label="Mở Lịch họp Pexip"
                        >
                            <CalendarDays size={16} className="text-[var(--rmx-brandbar-emblem-fg)] shrink-0" />
                        </button>
                    )}
                </div>

                <span className={BRAND_DIVIDER_CLASS} />

                <button
                    type="button"
                    onClick={onToggleTheme}
                    className={BRAND_ICON_BTN_CLASS}
                    title={
                        theme === 'dark'
                            ? 'Chuyển sang Giao diện Sáng'
                            : 'Chuyển sang Giao diện Tối (Studio)'
                    }
                    aria-label={
                        theme === 'dark'
                            ? 'Chuyển sang Giao diện Sáng'
                            : 'Chuyển sang Giao diện Tối (Studio)'
                    }
                >
                    {theme === 'dark' ? (
                        <Sun size={16} className="text-[var(--icon-sun)] shrink-0" aria-hidden="true" />
                    ) : (
                        <Moon size={16} className="text-[var(--icon-moon)] shrink-0" aria-hidden="true" />
                    )}
                </button>

                {backendOnline && user && (
                    <div className="relative">
                        <button
                            type="button"
                            onClick={() => toggleMenu('user')}
                            aria-haspopup="menu"
                            aria-expanded={openMenu === 'user'}
                            className="inline-flex items-center gap-1.5 h-8 pl-1.5 pr-2 border border-[var(--rmx-brandbar-btn-border)] bg-[var(--rmx-brandbar-btn-bg)] text-[var(--rmx-brandbar-fg)] cursor-pointer"
                            title={`${user.displayName} (${ROLE_LABELS[user.role]})`}
                        >
                            <span className="w-6 h-6 bg-[var(--rmx-brandbar-avatar-bg)] border border-[var(--rmx-brandbar-avatar-border)] text-[var(--rmx-brandbar-avatar-fg)] text-[10.5px] font-extrabold inline-flex items-center justify-center">
                                {initials}
                            </span>
                            <span className="ops-hide-mobile text-[12px] font-semibold max-w-[120px] whitespace-nowrap overflow-hidden text-ellipsis">
                                {user.displayName}
                            </span>
                            <ChevronDown size={11} className="text-[var(--rmx-brandbar-muted)]" />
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
                                            {ROLE_LABELS[user.role]}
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
                                        <KeyRound size={13} /> Đổi mật khẩu
                                    </button>
                                )}
                                {!authDisabled && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setOpenMenu(null);
                                            void logout();
                                        }}
                                        className={`${DROP_ITEM_CLASS} text-[var(--badge-red-text)]`}
                                    >
                                        <LogOut size={13} /> Đăng xuất
                                    </button>
                                )}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </header>
    );
};

export const AppHeader = memo(AppHeaderComponent);
