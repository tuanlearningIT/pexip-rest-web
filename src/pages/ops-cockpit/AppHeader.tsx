import { memo, useEffect, useRef, useState, type CSSProperties, type FC } from 'react';
import {
    AlertTriangle,
    BookUser,
    CalendarClock,
    ChevronDown,
    FileClock,
    FileText,
    Film,
    Hand,
    History,
    KeyRound,
    LogOut,
    Moon,
    Palette,
    PanelLeft,
    Plus,
    Radio,
    Server,
    Settings,
    Shield,
    Sun,
    X,
} from 'lucide-react';
import { ROLE_LABELS } from '@contracts/recording';
import { useOpsAuth } from '@/context/OpsBackendContext';
import type { ThemeMode } from '@/hooks/useThemeMode';
import { Z_INDEX } from '@/styles/zIndex';
import type { AdminModuleKey, RoomTabItem, RoomTabSummary } from '@/types/pexip';

interface AppHeaderProps {
    theme: ThemeMode;
    onToggleTheme: () => void;
    tabs: RoomTabItem[];
    activeTabId: string;
    summaries: Record<string, RoomTabSummary>;
    closingTabIds: ReadonlySet<string>;
    liveSseCount: number;
    leftCollapsed: boolean;
    onToggleLeft: () => void;
    onSelectTab: (tabId: string) => void;
    onAddTab: () => void;
    onCloseTab: (tabId: string) => void;
    onOpenModule?: (key: AdminModuleKey) => void;
    onOpenChangePassword?: () => void;
}

const MAX_RECOMMENDED_SSE_TABS = 4;

const AppHeaderComponent: FC<AppHeaderProps> = ({
    theme,
    onToggleTheme,
    tabs,
    activeTabId,
    summaries,
    closingTabIds,
    liveSseCount,
    leftCollapsed,
    onToggleLeft,
    onSelectTab,
    onAddTab,
    onCloseTab,
    onOpenModule,
    onOpenChangePassword,
}) => {
    const { backendOnline, authDisabled, branding, user, hasPerm, logout } = useOpsAuth();
    const [adminOpen, setAdminOpen] = useState(false);
    const [userOpen, setUserOpen] = useState(false);
    const adminRef = useRef<HTMLDivElement | null>(null);
    const userRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        if (!adminOpen && !userOpen) return;
        const onDocClick = (e: MouseEvent) => {
            const target = e.target as Node;
            if (adminOpen && adminRef.current && !adminRef.current.contains(target)) {
                setAdminOpen(false);
            }
            if (userOpen && userRef.current && !userRef.current.contains(target)) {
                setUserOpen(false);
            }
        };
        document.addEventListener('mousedown', onDocClick);
        return () => document.removeEventListener('mousedown', onDocClick);
    }, [adminOpen, userOpen]);

    const openMod = (key: AdminModuleKey) => {
        setAdminOpen(false);
        onOpenModule?.(key);
    };

    const initials = (user?.displayName || user?.username || 'OP')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() ?? '')
        .join('');

    return (
        <header style={styles.topBar}>
            <div style={styles.brandZone}>
                <button
                    type="button"
                    onClick={onToggleLeft}
                    className={`ops-icon-btn ${!leftCollapsed ? 'ops-icon-btn--active' : ''}`}
                    title={leftCollapsed ? 'Mở thanh Danh sách phòng & Cụm' : 'Thu gọn thanh Danh sách phòng'}
                >
                    <PanelLeft size={15} />
                </button>

                {branding.logoUrl ? (
                    <img src={branding.logoUrl} alt={branding.appName} style={styles.logoImg} />
                ) : (
                    <div style={styles.brandEmblem}>
                        <Radio size={14} color="var(--text-accent)" />
                    </div>
                )}

                <span style={styles.brandTitle} title={`${branding.appName} — ${branding.subtitle}`}>
                    {branding.appName}
                </span>
            </div>

            <div className="ops-divider-v" />

            <div style={styles.tabsStrip} role="tablist" aria-label="Các phòng họp đang mở">
                {tabs.map((tab, idx) => {
                    const summary = summaries[tab.id];
                    const isActive = tab.id === activeTabId;
                    const isClosing = closingTabIds.has(tab.id);
                    const displayAlias =
                        summary?.alias || tab.initialConferenceAlias || `Phòng #${idx + 1}`;
                    const displayTitle =
                        tab.roomLabel && tab.roomLabel !== displayAlias
                            ? `${tab.roomLabel}`
                            : displayAlias;

                    const raisedHandsCount = summary?.raisedHandsCount ?? 0;

                    const dotColor = summary?.sseConnected
                        ? 'var(--status-success)'
                        : summary?.connected
                            ? 'var(--status-warning)'
                            : 'var(--text-dim)';

                    return (
                        <div
                            key={tab.id}
                            role="tab"
                            aria-selected={isActive}
                            className="ops-tab-item"
                            onClick={() => onSelectTab(tab.id)}
                            style={{
                                ...styles.tabItem,
                                backgroundColor: isActive ? 'var(--surface-tab-active)' : 'transparent',
                                borderColor: isActive
                                    ? 'var(--badge-sky-border)'
                                    : raisedHandsCount > 0
                                        ? 'var(--badge-amber-border)'
                                        : 'var(--border-subtle)',
                                color: isActive ? 'var(--text-primary)' : 'var(--text-muted)',
                                opacity: isClosing ? 0.5 : 1,
                            }}
                            title={`${displayTitle}${displayAlias !== displayTitle ? ` (${displayAlias})` : ''}${raisedHandsCount > 0 ? ` — ${raisedHandsCount} điểm cầu đang giơ tay phát biểu` : ''}`}
                        >
                            <span
                                className={summary?.sseConnected ? 'ops-live-dot' : undefined}
                                style={{ ...styles.tabDot, backgroundColor: dotColor }}
                            />
                            <span style={styles.tabTitle}>{displayTitle}</span>
                            {summary?.connected && (
                                <span style={styles.tabMeta} className="ops-tabular">
                                    {summary.layout || '—'} · {summary.participantCount}
                                </span>
                            )}
                            {raisedHandsCount > 0 && (
                                <span
                                    className="ops-badge ops-badge--amber ops-tabular"
                                    style={styles.tabRaisedBadge}
                                    title={`Có ${raisedHandsCount} điểm cầu đang giơ tay xin phát biểu`}
                                >
                                    <Hand size={10} /> {raisedHandsCount}
                                </span>
                            )}
                            <button
                                type="button"
                                disabled={isClosing}
                                title="Đóng tab & giải phóng phiên"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onCloseTab(tab.id);
                                }}
                                style={styles.tabCloseBtn}
                            >
                                <X size={11} />
                            </button>
                        </div>
                    );
                })}

                <button
                    type="button"
                    onClick={onAddTab}
                    className="ops-icon-btn"
                    title="Mở thêm tab phòng mới"
                    style={{ width: 26, height: 26 }}
                >
                    <Plus size={14} />
                </button>

                {liveSseCount >= MAX_RECOMMENDED_SSE_TABS && (
                    <span
                        className="ops-badge ops-badge--amber"
                        title={`Đang mở ${liveSseCount} luồng SSE song song — trình duyệt giới hạn ~6 kết nối HTTP/1.1 cùng lúc`}
                    >
                        <AlertTriangle size={10} /> {liveSseCount} SSE
                    </span>
                )}
            </div>

            <div style={styles.actionsZone}>
                {backendOnline && onOpenModule && hasPerm('recordings.view') && (
                    <button
                        type="button"
                        onClick={() => openMod('recordings')}
                        className="ops-btn ops-btn--sm"
                        title="Thư viện Bản ghi hình Dual-Stream"
                    >
                        <Film size={13} color="var(--text-accent)" />
                        <span>Bản ghi</span>
                    </button>
                )}

                {backendOnline && onOpenModule && (
                    <div ref={adminRef} style={{ position: 'relative' }}>
                        <button
                            type="button"
                            onClick={() => setAdminOpen((v) => !v)}
                            className={`ops-btn ops-btn--sm ${adminOpen ? 'ops-btn--sky-soft' : ''}`}
                        >
                            <Settings size={13} />
                            <span>Quản trị</span>
                            <ChevronDown size={11} />
                        </button>
                        {adminOpen && (
                            <div className="ops-popover" style={styles.dropdown}>
                                {hasPerm('recordings.view') && (
                                    <button type="button" onClick={() => openMod('recordings')} style={styles.dropItem}>
                                        <Film size={13} /> Thư viện Bản ghi Dual-Stream
                                    </button>
                                )}
                                <button type="button" onClick={() => openMod('schedule')} style={styles.dropItem}>
                                    <CalendarClock size={13} /> Lịch họp tự động (Scheduler)
                                </button>
                                <button type="button" onClick={() => openMod('addressbook')} style={styles.dropItem}>
                                    <BookUser size={13} /> Quản trị Danh bạ dùng chung
                                </button>
                                <button type="button" onClick={() => openMod('templates')} style={styles.dropItem}>
                                    <FileText size={13} /> Quản trị Mẫu cuộc họp
                                </button>
                                {hasPerm('admin') && (
                                    <button type="button" onClick={() => openMod('vmr')} style={styles.dropItem}>
                                        <Server size={13} /> Quản trị Phòng họp (VMR)
                                    </button>
                                )}
                                {hasPerm('audit.view') && (
                                    <>
                                        <div style={styles.divider} />
                                        <button type="button" onClick={() => openMod('audit')} style={styles.dropItem}>
                                            <FileClock size={13} /> Nhật ký kiểm toán (Audit Log)
                                        </button>
                                        <button type="button" onClick={() => openMod('cdr')} style={styles.dropItem}>
                                            <History size={13} /> Lịch sử cuộc họp (CDR)
                                        </button>
                                    </>
                                )}
                                {hasPerm('admin') && (
                                    <>
                                        <div style={styles.divider} />
                                        <button type="button" onClick={() => openMod('users')} style={styles.dropItem}>
                                            <Shield size={13} /> Người dùng &amp; Phân quyền (RBAC)
                                        </button>
                                        <button type="button" onClick={() => openMod('branding')} style={styles.dropItem}>
                                            <Palette size={13} /> Nhận diện thương hiệu (Branding)
                                        </button>
                                    </>
                                )}
                                <div style={styles.divider} />
                                <button type="button" onClick={() => openMod('settings')} style={styles.dropItem}>
                                    <Settings size={13} /> Cài đặt lưu vết điểm cầu
                                </button>
                            </div>
                        )}
                    </div>
                )}

                <button
                    type="button"
                    onClick={onToggleTheme}
                    className="ops-icon-btn"
                    title={theme === 'dark' ? 'Chuyển sang Giao diện Sáng' : 'Chuyển sang Giao diện Tối (Studio)'}
                >
                    {theme === 'dark' ? (
                        <Sun size={14} color="var(--icon-sun)" />
                    ) : (
                        <Moon size={14} color="var(--icon-moon)" />
                    )}
                </button>

                {backendOnline && user && (
                    <div ref={userRef} style={{ position: 'relative' }}>
                        <button
                            type="button"
                            onClick={() => setUserOpen((v) => !v)}
                            style={styles.userTrigger}
                            title={`${user.displayName} (${ROLE_LABELS[user.role]})`}
                        >
                            <span style={styles.avatar}>{initials}</span>
                            <span style={styles.userName}>{user.displayName}</span>
                            <ChevronDown size={11} color="var(--text-dim)" />
                        </button>
                        {userOpen && (
                            <div className="ops-popover" style={{ ...styles.dropdown, minWidth: 210 }}>
                                <div style={styles.userMenuHead}>
                                    <strong style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>
                                        {user.displayName}
                                    </strong>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3 }}>
                                        <span className="ops-mono" style={{ fontSize: 11, color: 'var(--text-dim)' }}>
                                            @{user.username}
                                        </span>
                                        <span className="ops-badge ops-badge--sky">{ROLE_LABELS[user.role]}</span>
                                    </div>
                                </div>
                                {!authDisabled && onOpenChangePassword && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setUserOpen(false);
                                            onOpenChangePassword();
                                        }}
                                        style={styles.dropItem}
                                    >
                                        <KeyRound size={13} /> Đổi mật khẩu
                                    </button>
                                )}
                                {!authDisabled && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setUserOpen(false);
                                            void logout();
                                        }}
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
    topBar: {
        height: 'var(--topbar-h)',
        padding: '0 10px',
        backgroundColor: 'var(--surface-topbar)',
        borderBottom: '1px solid var(--border-subtle)',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        minWidth: 0,
        zIndex: Z_INDEX.topbar,
    },
    brandZone: { display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 },
    brandEmblem: {
        width: 26,
        height: 26,
        borderRadius: 7,
        backgroundColor: 'var(--badge-sky-bg)',
        border: '1px solid var(--badge-sky-border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
    },
    logoImg: {
        width: 26,
        height: 26,
        borderRadius: 6,
        objectFit: 'contain',
        backgroundColor: 'var(--surface-sub)',
        padding: 2,
        border: '1px solid var(--border-subtle)',
    },
    brandTitle: {
        fontSize: 13,
        fontWeight: 800,
        letterSpacing: '-0.015em',
        color: 'var(--text-primary)',
        maxWidth: 195,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    tabsStrip: {
        flex: 1,
        minWidth: 0,
        display: 'flex',
        alignItems: 'center',
        gap: 5,
        overflowX: 'auto',
        padding: '2px 0',
    },
    tabItem: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        height: 30,
        padding: '0 7px 0 9px',
        borderRadius: 7,
        border: '1px solid var(--border-subtle)',
        cursor: 'pointer',
        maxWidth: 230,
        flexShrink: 0,
        userSelect: 'none',
    },
    tabDot: { width: 7, height: 7, borderRadius: '50%', flexShrink: 0 },
    tabTitle: {
        fontSize: 12,
        fontWeight: 600,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    tabMeta: {
        fontSize: 10.5,
        fontWeight: 600,
        color: 'var(--text-accent)',
        backgroundColor: 'var(--badge-sky-bg)',
        padding: '1px 5px',
        borderRadius: 4,
        flexShrink: 0,
    },
    tabRaisedBadge: {
        padding: '1px 5px',
        fontSize: 10.5,
        lineHeight: 1.2,
        gap: 3,
        flexShrink: 0,
    },
    tabCloseBtn: {
        border: 'none',
        background: 'transparent',
        color: 'var(--text-dim)',
        padding: 2,
        borderRadius: 4,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
    },
    actionsZone: { display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 },
    userTrigger: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        height: 28,
        padding: '0 8px 0 4px',
        borderRadius: 99,
        border: '1px solid var(--border-subtle)',
        backgroundColor: 'var(--surface-sub)',
        color: 'var(--text-primary)',
        cursor: 'pointer',
    },
    avatar: {
        width: 20,
        height: 20,
        borderRadius: '50%',
        backgroundColor: 'var(--badge-sky-bg)',
        border: '1px solid var(--badge-sky-border)',
        color: 'var(--badge-sky-text)',
        fontSize: 9.5,
        fontWeight: 800,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
    },
    userName: {
        fontSize: 11.5,
        fontWeight: 600,
        maxWidth: 118,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    dropdown: {
        position: 'absolute',
        right: 0,
        top: 'calc(100% + 6px)',
        zIndex: Z_INDEX.popover,
        minWidth: 245,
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
        padding: '7px 9px',
        borderRadius: 6,
        border: 'none',
        background: 'transparent',
        color: 'var(--text-primary)',
        fontSize: 12,
        fontWeight: 500,
        cursor: 'pointer',
        textAlign: 'left',
        width: '100%',
    },
    divider: {
        height: 1,
        backgroundColor: 'var(--border-subtle)',
        margin: '4px 5px',
    },
};
