import { useMemo, useRef, useState, type CSSProperties, type FC } from 'react';
import { PhoneOutgoing, Plus, Search, Trash2, UserPlus, X } from 'lucide-react';
import type { DialTarget, Protocol, Role } from '@contracts/cluster';
import { isSameEndpointAlias } from '@contracts/constants';
import { useOpsDirectory } from '@/context/OpsBackendContext';
import { Z_INDEX } from '@/styles/zIndex';

interface InviteDialogProps {
    conferenceAlias: string;
    connectedAliases?: readonly string[];
    dialingAliases?: readonly string[];
    backendOnline: boolean;
    busy: boolean;
    onClose: () => void;
    onSubmit: (targets: DialTarget[], saveToGuests: boolean) => Promise<void>;
}

const EMPTY_ALIASES: readonly string[] = [];

type InviteTab = 'alias' | 'ip' | 'registered';

interface DraftRow {
    id: string;
    alias: string;
    displayName: string;
    protocol: Protocol;
    role: Role;
    callType: 'video' | 'audio';
    dtmf: string;
}

const makeRow = (protocol: Protocol = 'auto'): DraftRow => ({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    alias: '',
    displayName: '',
    protocol,
    role: 'guest',
    callType: 'video',
    dtmf: '',
});

export const InviteDialog: FC<InviteDialogProps> = ({
    conferenceAlias,
    connectedAliases = EMPTY_ALIASES,
    dialingAliases = EMPTY_ALIASES,
    backendOnline,
    busy,
    onClose,
    onSubmit,
}) => {
    const { registrations } = useOpsDirectory();
    const [tab, setTab] = useState<InviteTab>('alias');
    const [rows, setRows] = useState<DraftRow[]>(() => [makeRow('sip')]);
    const [regSearch, setRegSearch] = useState('');
    const regSearchRef = useRef<HTMLInputElement | null>(null);
    const [selectedRegs, setSelectedRegs] = useState<Set<string>>(() => new Set());
    const [regRole, setRegRole] = useState<Role>('guest');
    const [saveToGuests, setSaveToGuests] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const filteredRegs = useMemo(() => {
        const q = regSearch.trim().toLowerCase();
        if (!q) return registrations;
        return registrations.filter(
            (r) =>
                r.alias.toLowerCase().includes(q) ||
                r.displayName.toLowerCase().includes(q) ||
                r.remoteAddress.toLowerCase().includes(q)
        );
    }, [regSearch, registrations]);

    const updateRow = (id: string, patch: Partial<DraftRow>) => {
        setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    };

    const toggleReg = (alias: string) => {
        setSelectedRegs((prev) => {
            const next = new Set(prev);
            if (next.has(alias)) next.delete(alias);
            else next.add(alias);
            return next;
        });
    };

    const handleSubmit = async () => {
        setError(null);
        let targets: DialTarget[];

        if (tab === 'registered') {
            targets = registrations
                .filter(
                    (r) =>
                        selectedRegs.has(r.alias) &&
                        !connectedAliases.some((a) => isSameEndpointAlias(a, r.alias)) &&
                        !dialingAliases.some((a) => isSameEndpointAlias(a, r.alias))
                )
                .map((r) => ({
                    alias: r.alias,
                    protocol: r.protocol,
                    displayName: r.displayName || r.alias,
                    role: regRole,
                    source: 'registered' as const,
                    callType: 'video' as const,
                }));
            if (targets.length === 0) {
                setError('Hãy chọn ít nhất 1 đầu cuối chưa có mặt trong phòng.');
                return;
            }
        } else {
            const filled = rows.filter((r) => r.alias.trim());
            if (filled.length === 0) {
                setError('Vui lòng nhập ít nhất 1 địa chỉ IP hoặc Alias / URI.');
                return;
            }
            if (tab === 'ip') {
                const bad = filled.find((r) => !/^\d{1,3}(\.\d{1,3}){3}(:\d+)?$/.test(r.alias.trim()));
                if (bad) {
                    setError(`Địa chỉ IP không hợp lệ: "${bad.alias}" (VD: 192.168.1.50 hoặc 192.168.1.50:1720).`);
                    return;
                }
            }
            const alreadyActive = filled.find(
                (r) =>
                    connectedAliases.some((a) => isSameEndpointAlias(a, r.alias)) ||
                    dialingAliases.some((a) => isSameEndpointAlias(a, r.alias))
            );
            if (alreadyActive) {
                setError(
                    `Đầu cuối "${alreadyActive.displayName.trim() || alreadyActive.alias.trim()}" đã có mặt hoặc đang được gọi trong phòng — chỉ gọi lại được khi đã ngắt kết nối.`
                );
                return;
            }
            targets = filled.map((r) => ({
                alias: r.alias.trim(),
                protocol: tab === 'ip' && r.protocol === 'auto' ? 'sip' : r.protocol,
                displayName: r.displayName.trim() || r.alias.trim(),
                role: r.role,
                source: tab === 'ip' ? 'ip' : 'alias',
                callType: r.callType,
                dtmf: r.dtmf.trim() || undefined,
            }));
        }

        try {
            await onSubmit(targets, saveToGuests);
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        }
    };

    return (
        <div style={styles.overlay} onClick={onClose}>
            <div className="ops-panel" style={styles.modal} onClick={(e) => e.stopPropagation()}>
                <div style={styles.header}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <UserPlus size={16} color="var(--text-accent)" />
                        <strong style={{ fontSize: 14, color: 'var(--text-primary)' }}>
                            Mời điểm cầu vào phòng <span className="ops-badge ops-badge--sky">{conferenceAlias}</span>
                        </strong>
                    </div>
                    <button type="button" onClick={onClose} className="ops-btn ops-btn--xs">
                        <X size={13} />
                    </button>
                </div>

                <div className="ops-segmented" style={{ alignSelf: 'flex-start' }}>
                    <button
                        type="button"
                        onClick={() => setTab('alias')}
                        className={`ops-segmented__btn${tab === 'alias' ? ' ops-segmented__btn--active' : ''}`}
                    >
                        Theo Alias / URI
                    </button>
                    <button
                        type="button"
                        onClick={() => setTab('ip')}
                        className={`ops-segmented__btn${tab === 'ip' ? ' ops-segmented__btn--active' : ''}`}
                    >
                        Gọi thẳng IP (SIP / H.323)
                    </button>
                    <button
                        type="button"
                        onClick={() => setTab('registered')}
                        className={`ops-segmented__btn${tab === 'registered' ? ' ops-segmented__btn--active' : ''}`}
                    >
                        Đầu cuối đã đăng ký ({registrations.length})
                    </button>
                </div>

                {tab === 'registered' ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                            <div className="ops-search-box" style={{ flex: '1 1 200px', height: 30 }}>
                                <Search size={13} color="var(--text-dim)" style={{ flexShrink: 0 }} />
                                <input
                                    ref={regSearchRef}
                                    className="ops-bare-input"
                                    style={styles.searchInput}
                                    value={regSearch}
                                    onChange={(e) => setRegSearch(e.target.value)}
                                    placeholder="Tìm thiết bị đang đăng ký..."
                                    autoFocus
                                />
                                {regSearch && (
                                    <button
                                        type="button"
                                        className="ops-search-clear"
                                        onClick={() => {
                                            setRegSearch('');
                                            regSearchRef.current?.focus();
                                        }}
                                        title="Xóa từ khóa tìm kiếm"
                                        aria-label="Xóa tìm kiếm thiết bị đăng ký"
                                    >
                                        <X size={11} />
                                    </button>
                                )}
                            </div>
                            <select
                                className="ops-select ops-select--sm"
                                value={regRole}
                                onChange={(e) => setRegRole(e.target.value as Role)}
                            >
                                <option value="guest">Vai trò: Guest</option>
                                <option value="chair">Vai trò: Host</option>
                            </select>
                            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                                Đã chọn: <b>{selectedRegs.size}</b>
                            </span>
                        </div>
                        <div style={styles.regList}>
                            {filteredRegs.length === 0 ? (
                                <div style={{ padding: 18, textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
                                    {backendOnline
                                        ? 'Không có đầu cuối nào đang đăng ký khớp bộ lọc.'
                                        : 'Cần bật Backend server/ để đồng bộ danh sách đầu cuối đã đăng ký.'}
                                </div>
                            ) : (
                                filteredRegs.map((r) => {
                                    const inRoom = connectedAliases.some((a) => isSameEndpointAlias(a, r.alias));
                                    const isDialing =
                                        !inRoom && dialingAliases.some((a) => isSameEndpointAlias(a, r.alias));
                                    const locked = inRoom || isDialing;
                                    const checked = !locked && selectedRegs.has(r.alias);
                                    return (
                                        <label
                                            key={`${r.alias}-${r.protocol}`}
                                            style={{
                                                ...styles.regRow,
                                                opacity: locked ? 0.65 : 1,
                                                cursor: locked ? 'not-allowed' : 'pointer',
                                            }}
                                            title={
                                                inRoom
                                                    ? 'Đầu cuối đã có mặt trong phòng'
                                                    : isDialing
                                                        ? 'Đang gọi tới đầu cuối này...'
                                                        : undefined
                                            }
                                        >
                                            <input
                                                type="checkbox"
                                                disabled={locked}
                                                checked={checked}
                                                onChange={() => toggleReg(r.alias)}
                                            />
                                            <strong style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>
                                                {r.displayName || r.alias}
                                            </strong>
                                            <span className="ops-mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                                {r.alias}
                                            </span>
                                            <span className="ops-badge">{r.protocol.toUpperCase()}</span>
                                            {r.node && <span className="ops-badge ops-badge--sky">{r.node}</span>}
                                            {inRoom && (
                                                <span
                                                    className="ops-badge ops-badge--emerald"
                                                    style={{ marginLeft: 'auto' }}
                                                >
                                                    Trong phòng
                                                </span>
                                            )}
                                            {isDialing && (
                                                <span
                                                    className="ops-badge ops-badge--sky"
                                                    style={{ marginLeft: 'auto' }}
                                                >
                                                    Đang gọi...
                                                </span>
                                            )}
                                        </label>
                                    );
                                })
                            )}
                        </div>
                    </div>
                ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {rows.map((r) => (
                            <div key={r.id} style={styles.draftRow}>
                                <select
                                    className="ops-select ops-select--sm"
                                    style={{ width: 88 }}
                                    value={r.protocol}
                                    onChange={(e) => updateRow(r.id, { protocol: e.target.value as Protocol })}
                                >
                                    {tab === 'alias' && backendOnline && <option value="auto">Auto</option>}
                                    <option value="sip">SIP</option>
                                    <option value="h323">H.323</option>
                                    {tab === 'alias' && <option value="mssip">MSSIP</option>}
                                    {tab === 'alias' && <option value="rtmp">RTMP</option>}
                                </select>
                                <input
                                    className="ops-input ops-input--sm"
                                    style={{ flex: '1 1 180px' }}
                                    value={r.alias}
                                    onChange={(e) => updateRow(r.id, { alias: e.target.value })}
                                    placeholder={tab === 'ip' ? 'VD: 192.168.100.94:1720' : 'VD: 1001@domain.com'}
                                />
                                <input
                                    className="ops-input ops-input--sm"
                                    style={{ width: 130 }}
                                    value={r.displayName}
                                    onChange={(e) => updateRow(r.id, { displayName: e.target.value })}
                                    placeholder="Tên hiển thị"
                                />
                                <select
                                    className="ops-select ops-select--sm"
                                    style={{ width: 82 }}
                                    value={r.role}
                                    onChange={(e) => updateRow(r.id, { role: e.target.value as Role })}
                                >
                                    <option value="guest">Guest</option>
                                    <option value="chair">Host</option>
                                </select>
                                <input
                                    className="ops-input ops-input--sm"
                                    style={{ width: 78 }}
                                    value={r.dtmf}
                                    onChange={(e) => updateRow(r.id, { dtmf: e.target.value })}
                                    placeholder="DTMF"
                                    title="Chuỗi DTMF gửi tự động sau khi kết nối (VD: 1234#)"
                                />
                                {rows.length > 1 && (
                                    <button
                                        type="button"
                                        onClick={() => setRows((prev) => prev.filter((x) => x.id !== r.id))}
                                        className="ops-btn ops-btn--xs ops-btn--red-soft"
                                    >
                                        <Trash2 size={12} />
                                    </button>
                                )}
                            </div>
                        ))}
                        <button
                            type="button"
                            onClick={() => setRows((prev) => [...prev, makeRow(tab === 'ip' ? 'sip' : 'auto')])}
                            className="ops-btn ops-btn--xs"
                            style={{ alignSelf: 'flex-start' }}
                        >
                            <Plus size={12} /> Thêm dòng đầu cuối
                        </button>
                    </div>
                )}

                {error && <div style={styles.errorBox}>{error}</div>}

                <div style={styles.footer}>
                    {backendOnline && tab !== 'registered' ? (
                        <label style={styles.checkboxLabel}>
                            <input
                                type="checkbox"
                                checked={saveToGuests}
                                onChange={(e) => setSaveToGuests(e.target.checked)}
                            />
                            Lưu vào danh bạ nhóm Khách mời
                        </label>
                    ) : (
                        <span />
                    )}
                    <div style={{ display: 'flex', gap: 8 }}>
                        <button type="button" onClick={onClose} className="ops-btn ops-btn--sm">
                            Đóng
                        </button>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSubmit()}
                            className="ops-btn ops-btn--sm ops-btn--success"
                        >
                            <PhoneOutgoing size={13} />
                            {busy ? 'Đang gọi...' : 'Gọi mời ngay'}
                        </button>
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
        zIndex: Z_INDEX.dialog,
        backgroundColor: 'var(--surface-overlay)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'var(--space-4)',
    },
    modal: {
        width: '100%',
        maxWidth: 740,
        maxHeight: 'calc(92vh / var(--ui-zoom, 1))',
        overflowY: 'auto',
        padding: 'var(--space-4)',
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--space-3)',
    },
    header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-2)' },
    draftRow: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
    searchInput: {
        border: 'none',
        background: 'transparent',
        color: 'var(--text-primary)',
        fontSize: 12.5,
        outline: 'none',
        width: '100%',
    },
    regList: {
        maxHeight: 260,
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        padding: 6,
        borderRadius: 'var(--radius-md)',
        backgroundColor: 'var(--surface-sub)',
        border: '1px solid var(--border-subtle)',
    },
    regRow: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '6px 9px',
        borderRadius: 'var(--radius-sm)',
        backgroundColor: 'var(--surface-card)',
        cursor: 'pointer',
        flexWrap: 'wrap',
    },
    errorBox: {
        padding: '8px 10px',
        borderRadius: 'var(--radius-md)',
        backgroundColor: 'var(--badge-red-bg)',
        border: '1px solid var(--badge-red-border)',
        color: 'var(--badge-red-text)',
        fontSize: 12,
    },
    footer: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        flexWrap: 'wrap',
        marginTop: 4,
    },
    checkboxLabel: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        fontSize: 12,
        color: 'var(--text-secondary)',
        cursor: 'pointer',
    },
};
