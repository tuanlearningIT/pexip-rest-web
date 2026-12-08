import { memo, useEffect, useRef, useState, type CSSProperties, type FC } from 'react';
import {
    Activity,
    BookUser,
    CalendarClock,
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
    Sun,
    ZoomIn,
} from 'lucide-react';
import { ROLE_LABELS } from '@contracts/recording';
import { useOpsAuth } from '@/context/OpsBackendContext';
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
}) => {
    const { backendOnline, authDisabled, branding, user, hasPerm, logout } = useOpsAuth();
    const [openMenu, setOpenMenu] = useState<MenuKey>(null);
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
        <header ref={headerRef} style={styles.headerRoot}>
            {/* Bên trái: Toggle cột + Thương hiệu gọn + Menu điều khiển */}
            <div style={styles.leftZone}>
                <button
                    type="button"
                    onClick={onToggleLeft}
                    style={styles.brandIconBtn}
                    title={
                        leftCollapsed
                            ? 'Mở cột Máy chủ Node & Phòng họp'
                            : 'Thu gọn cột điều khiển bên trái'
                    }
                >
                    <PanelLeft size={14} />
                </button>

                {branding.logoUrl ? (
                    <img src={branding.logoUrl} alt={branding.appName} style={styles.logoImg} />
                ) : (
                    <div style={styles.brandEmblem}>
                        <Radio size={12} color="var(--rmx-brandbar-emblem-fg)" />
                    </div>
                )}

                <strong
                    className="ops-hide-mobile"
                    style={styles.brandTitle}
                    title={
                        branding.subtitle
                            ? `${branding.appName} — ${branding.subtitle}`
                            : branding.appName
                    }
                >
                    {branding.appName}
                </strong>

                <span className="ops-hide-mobile" style={styles.brandDivider} />

                <nav aria-label="Thanh menu chính" style={styles.menuGroup}>
                    {/* Menu: Hiển thị */}
                    <div style={{ position: 'relative' }}>
                        <button
                            type="button"
                            onClick={() => toggleMenu('view')}
                            className={`rmx-menu-trigger${openMenu === 'view' ? ' rmx-menu-trigger--open' : ''}`}
                        >
                            Hiển thị
                        </button>
                        {openMenu === 'view' && (
                            <div className="ops-popover" style={styles.dropdown}>
                                <div style={styles.zoomRow}>
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>
                                        <ZoomIn size={13} color="var(--text-muted)" />
                                        Thu phóng (Zoom)
                                    </span>
                                    <select
                                        className="ops-select ops-select--sm"
                                        aria-label="Mức thu phóng giao diện"
                                        value={uiZoom}
                                        onChange={(e) => setUiZoom(e.target.value)}
                                        style={{ width: 82, height: 24 }}
                                    >
                                        {ZOOM_OPTIONS.map((z) => (
                                            <option key={z} value={z}>
                                                {z}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div style={styles.divider} />
                                <button
                                    type="button"
                                    onClick={handleResetDisplayDefaults}
                                    className="ops-menu-item"
                                    style={styles.dropItem}
                                >
                                    <RotateCcw size={13} /> Khôi phục mặc định hiển thị
                                </button>
                            </div>
                        )}
                    </div>

                    {/* Menu: Quản trị (gộp toàn bộ Quản trị, Cấu hình & Kỹ thuật) */}
                    <div style={{ position: 'relative' }}>
                        <button
                            type="button"
                            onClick={() => toggleMenu('admin')}
                            className={`rmx-menu-trigger${openMenu === 'admin' ? ' rmx-menu-trigger--open' : ''}`}
                        >
                            Quản trị
                        </button>
                        {openMenu === 'admin' && (
                            <div className="ops-popover" style={styles.dropdown}>
                                {backendOnline && onOpenModule && (
                                    <>
                                        {hasPerm('recordings.view') && (
                                            <button
                                                type="button"
                                                onClick={() => openMod('recordings')}
                                                className="ops-menu-item"
                                                style={styles.dropItem}
                                            >
                                                <Film size={13} /> Thư viện Bản ghi Dual-Stream
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => openMod('schedule')}
                                            className="ops-menu-item"
                                            style={styles.dropItem}
                                        >
                                            <CalendarClock size={13} /> Lịch họp tự động (Scheduler)
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => openMod('addressbook')}
                                            className="ops-menu-item"
                                            style={styles.dropItem}
                                        >
                                            <BookUser size={13} /> Quản trị Danh bạ dùng chung
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => openMod('templates')}
                                            className="ops-menu-item"
                                            style={styles.dropItem}
                                        >
                                            <FileText size={13} /> Quản trị Mẫu cuộc họp
                                        </button>
                                        {hasPerm('admin') && (
                                            <button
                                                type="button"
                                                onClick={() => openMod('vmr')}
                                                className="ops-menu-item"
                                                style={styles.dropItem}
                                            >
                                                <Server size={13} /> Quản trị Phòng họp (VMR)
                                            </button>
                                        )}
                                        {hasPerm('audit.view') && (
                                            <>
                                                <div style={styles.divider} />
                                                <button
                                                    type="button"
                                                    onClick={() => openMod('audit')}
                                                    className="ops-menu-item"
                                                    style={styles.dropItem}
                                                >
                                                    <FileClock size={13} /> Nhật ký kiểm toán (Audit Log)
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => openMod('cdr')}
                                                    className="ops-menu-item"
                                                    style={styles.dropItem}
                                                >
                                                    <History size={13} /> Lịch sử cuộc họp (CDR)
                                                </button>
                                            </>
                                        )}
                                        {hasPerm('admin') && (
                                            <>
                                                <div style={styles.divider} />
                                                <button
                                                    type="button"
                                                    onClick={() => openMod('users')}
                                                    className="ops-menu-item"
                                                    style={styles.dropItem}
                                                >
                                                    <Shield size={13} /> Người dùng &amp; Phân quyền (RBAC)
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => openMod('branding')}
                                                    className="ops-menu-item"
                                                    style={styles.dropItem}
                                                >
                                                    <Palette size={13} /> Nhận diện thương hiệu (Branding)
                                                </button>
                                            </>
                                        )}
                                        <div style={styles.divider} />
                                        <button
                                            type="button"
                                            onClick={() => openMod('settings')}
                                            className="ops-menu-item"
                                            style={styles.dropItem}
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
                                        className="ops-menu-item"
                                        style={styles.dropItem}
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
                                        className="ops-menu-item"
                                        style={styles.dropItem}
                                    >
                                        <Code2 size={13} /> Dev Studio (API &amp; SSE)
                                    </button>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Menu: Trợ giúp */}
                    <div style={{ position: 'relative' }}>
                        <button
                            type="button"
                            onClick={() => toggleMenu('help')}
                            className={`rmx-menu-trigger${openMenu === 'help' ? ' rmx-menu-trigger--open' : ''}`}
                        >
                            Trợ giúp
                        </button>
                        {openMenu === 'help' && (
                            <div className="ops-popover" style={{ ...styles.dropdown, minWidth: 275, padding: 10 }}>
                                <div style={styles.helpTitle}>
                                    <HelpCircle size={13} color="var(--text-accent)" />
                                    <span>Phím tắt &amp; Thao tác nhanh</span>
                                </div>
                                <div style={styles.shortcutList}>
                                    <div style={styles.shortcutRow}>
                                        <span>Mời điểm cầu (Dial-out)</span>
                                        <kbd style={styles.kbd}>Ctrl+I</kbd>
                                    </div>
                                    <div style={styles.shortcutRow}>
                                        <span>Tìm điểm cầu trong phòng</span>
                                        <kbd style={styles.kbd}>Ctrl+F</kbd>
                                    </div>
                                    <div style={styles.shortcutRow}>
                                        <span>Gọi lại tất cả điểm đã ngắt</span>
                                        <kbd style={styles.kbd}>F5</kbd>
                                    </div>
                                    <div style={styles.shortcutRow}>
                                        <span>Gọi nhanh từ Danh bạ</span>
                                        <kbd style={styles.kbd}>Kéo thả</kbd>
                                    </div>
                                    <div style={styles.shortcutRow}>
                                        <span>Đóng hộp thoại</span>
                                        <kbd style={styles.kbd}>Esc</kbd>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </nav>
            </div>

            {/* Bên phải: Bản ghi + Sáng/Tối + Tài khoản */}
            <div style={styles.rightZone}>
                {backendOnline && onOpenModule && hasPerm('recordings.view') && (
                    <>
                        <button
                            type="button"
                            onClick={() => openMod('recordings')}
                            className="rmx-menu-trigger"
                            title="Thư viện Bản ghi hình Dual-Stream"
                        >
                            <Film size={12} color="var(--rmx-brandbar-emblem-fg)" />
                            <span className="ops-hide-tablet">Bản ghi</span>
                        </button>
                        <span className="ops-hide-mobile" style={styles.brandDivider} />
                    </>
                )}

                <button
                    type="button"
                    onClick={onToggleTheme}
                    style={styles.brandIconBtn}
                    title={
                        theme === 'dark'
                            ? 'Chuyển sang Giao diện Sáng'
                            : 'Chuyển sang Giao diện Tối (Studio)'
                    }
                >
                    {theme === 'dark' ? (
                        <Sun size={13} color="var(--icon-sun)" />
                    ) : (
                        <Moon size={13} color="var(--icon-moon)" />
                    )}
                </button>

                {backendOnline && user && (
                    <div style={{ position: 'relative' }}>
                        <button
                            type="button"
                            onClick={() => toggleMenu('user')}
                            style={styles.userTrigger}
                            title={`${user.displayName} (${ROLE_LABELS[user.role]})`}
                        >
                            <span style={styles.avatar}>{initials}</span>
                            <span className="ops-hide-mobile" style={styles.userName}>{user.displayName}</span>
                            <ChevronDown size={11} color="var(--rmx-brandbar-muted)" />
                        </button>
                        {openMenu === 'user' && (
                            <div className="ops-popover" style={{ ...styles.dropdown, right: 0, left: 'auto', minWidth: 215 }}>
                                <div style={styles.userMenuHead}>
                                    <strong style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>
                                        {user.displayName}
                                    </strong>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3 }}>
                                        <span className="ops-mono" style={{ fontSize: 11, color: 'var(--text-dim)' }}>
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
                                        className="ops-menu-item"
                                        style={styles.dropItem}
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
                                        className="ops-menu-item"
                                        style={{ ...styles.dropItem, color: 'var(--badge-red-text)' }}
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

const styles: Record<string, CSSProperties> = {
    headerRoot: {
        height: 'var(--topbar-h)',
        padding: '0 8px',
        background: 'var(--rmx-brandbar-bg)',
        color: 'var(--rmx-brandbar-fg)',
        borderBottom: '1px solid var(--rmx-brandbar-border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        minWidth: 0,
        flexShrink: 0,
        zIndex: Z_INDEX.topbar,
    },
    leftZone: {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        minWidth: 0,
        flex: 1,
    },
    rightZone: {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        flexShrink: 0,
    },
    brandIconBtn: {
        width: 24,
        height: 24,
        borderRadius: 'var(--radius-xs)',
        border: '1px solid var(--rmx-brandbar-btn-border)',
        backgroundColor: 'var(--rmx-brandbar-btn-bg)',
        color: 'var(--rmx-brandbar-fg)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
        flexShrink: 0,
    },
    brandEmblem: {
        width: 22,
        height: 22,
        borderRadius: 'var(--radius-xs)',
        backgroundColor: 'var(--rmx-brandbar-emblem-bg)',
        border: '1px solid var(--rmx-brandbar-emblem-border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
    },
    logoImg: {
        width: 22,
        height: 22,
        borderRadius: 'var(--radius-xs)',
        objectFit: 'contain',
        backgroundColor: 'rgba(255, 255, 255, 0.92)',
        padding: 2,
        flexShrink: 0,
    },
    brandTitle: {
        fontSize: 12.5,
        fontWeight: 800,
        letterSpacing: '-0.01em',
        color: 'var(--rmx-brandbar-fg)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        maxWidth: 210,
    },
    brandDivider: {
        width: 1,
        height: 14,
        backgroundColor: 'var(--rmx-brandbar-divider)',
        flexShrink: 0,
        margin: '0 2px',
    },
    userTrigger: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        height: 24,
        padding: '0 7px 0 3px',
        borderRadius: 'var(--radius-xs)',
        border: '1px solid var(--rmx-brandbar-btn-border)',
        backgroundColor: 'var(--rmx-brandbar-btn-bg)',
        color: 'var(--rmx-brandbar-fg)',
        cursor: 'pointer',
    },
    avatar: {
        width: 18,
        height: 18,
        borderRadius: 'var(--radius-xs)',
        backgroundColor: 'var(--rmx-brandbar-avatar-bg)',
        border: '1px solid var(--rmx-brandbar-avatar-border)',
        color: 'var(--rmx-brandbar-avatar-fg)',
        fontSize: 9.5,
        fontWeight: 800,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
    },
    userName: {
        fontSize: 11.5,
        fontWeight: 600,
        maxWidth: 115,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    menuGroup: {
        display: 'flex',
        alignItems: 'center',
        gap: 2,
        flexShrink: 0,
    },
    dropdown: {
        position: 'absolute',
        left: 0,
        top: 'calc(100% + 5px)',
        zIndex: Z_INDEX.popover,
        minWidth: 256,
        maxWidth: 'calc(100vw - 16px)',
        maxHeight: 'calc(100dvh - 52px)',
        overflowY: 'auto',
        padding: 5,
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
    },
    userMenuHead: {
        padding: '7px 9px 8px',
        borderBottom: '1px solid var(--border-subtle)',
        marginBottom: 4,
    },
    dropItem: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '6px 9px',
        borderRadius: 'var(--radius-xs)',
        border: 'none',
        background: 'transparent',
        color: 'var(--text-primary)',
        fontSize: 12,
        fontWeight: 500,
        cursor: 'pointer',
        textAlign: 'left',
        width: '100%',
        whiteSpace: 'nowrap',
    },
    divider: {
        height: 1,
        backgroundColor: 'var(--border-subtle)',
        margin: '4px 5px',
    },
    zoomRow: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        padding: '5px 9px',
        fontSize: 12,
        fontWeight: 500,
        color: 'var(--text-primary)',
    },
    helpTitle: {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        fontSize: 12,
        fontWeight: 700,
        color: 'var(--text-primary)',
        paddingBottom: 6,
        marginBottom: 6,
        borderBottom: '1px solid var(--border-subtle)',
    },
    shortcutList: {
        display: 'flex',
        flexDirection: 'column',
        gap: 5,
        fontSize: 11.5,
        color: 'var(--text-secondary)',
    },
    shortcutRow: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
    },
    kbd: {
        fontFamily: 'var(--font-mono)',
        fontSize: 10.5,
        padding: '1px 5px',
        borderRadius: 'var(--radius-xs)',
        backgroundColor: 'var(--surface-sub)',
        border: '1px solid var(--border-default)',
        color: 'var(--text-primary)',
    },
};
