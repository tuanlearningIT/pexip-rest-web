import { useEffect, useMemo, useRef, useState, type FC } from 'react';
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

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    return (
        <div
            className="ops-modal-overlay"
            style={{ zIndex: Z_INDEX.dialog }}
            role="dialog"
            aria-modal="true"
            aria-label={`Mời điểm cầu vào phòng ${conferenceAlias}`}
            onClick={onClose}
        >
            <div
                className="ops-panel w-full max-w-[740px] overflow-y-auto p-4 flex flex-col gap-3"
                style={{ maxHeight: 'calc(92vh / var(--ui-zoom, 1))' }}
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <UserPlus size={16} className="text-[var(--text-accent)]" />
                        <strong className="text-[14px] text-[var(--text-primary)]">
                            Mời điểm cầu vào phòng <span className="ops-badge ops-badge--sky">{conferenceAlias}</span>
                        </strong>
                    </div>
                    <button type="button" onClick={onClose} className="ops-btn ops-btn--xs" aria-label="Đóng">
                        <X size={13} />
                    </button>
                </div>

                <div className="ops-segmented self-start">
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
                    <div className="flex flex-col gap-2.5">
                        <div className="flex gap-2 items-center flex-wrap">
                            <div className="ops-search-box flex-[1_1_200px] h-[30px]">
                                <Search size={13} className="text-[var(--text-dim)] shrink-0" />
                                <input
                                    ref={regSearchRef}
                                    className="ops-bare-input border-0 bg-transparent text-[var(--text-primary)] text-[12.5px] outline-none w-full"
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
                            <span className="text-[11.5px] text-[var(--text-muted)]">
                                Đã chọn: <b>{selectedRegs.size}</b>
                            </span>
                        </div>
                        <div className="max-h-[260px] overflow-y-auto flex flex-col gap-1.5 p-1.5 bg-[var(--surface-sub)] border border-[var(--border-subtle)]">
                            {filteredRegs.length === 0 ? (
                                <div className="p-[18px] text-center text-[12px] text-[var(--text-muted)]">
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
                                            className={`flex items-center gap-2 px-[9px] py-1.5 bg-[var(--surface-card)] flex-wrap ${
                                                locked ? 'opacity-65 cursor-not-allowed' : 'opacity-100 cursor-pointer'
                                            }`}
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
                                            <strong className="text-[12.5px] text-[var(--text-primary)]">
                                                {r.displayName || r.alias}
                                            </strong>
                                            <span className="ops-mono text-[11px] text-[var(--text-muted)]">
                                                {r.alias}
                                            </span>
                                            <span className="ops-badge">{r.protocol.toUpperCase()}</span>
                                            {r.node && <span className="ops-badge ops-badge--sky">{r.node}</span>}
                                            {inRoom && (
                                                <span className="ops-badge ops-badge--emerald ml-auto">
                                                    Trong phòng
                                                </span>
                                            )}
                                            {isDialing && (
                                                <span className="ops-badge ops-badge--sky ml-auto">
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
                    <div className="flex flex-col gap-2">
                        {rows.map((r) => (
                            <div key={r.id} className="flex items-center gap-1.5 flex-wrap">
                                <select
                                    className="ops-select ops-select--sm w-[88px]"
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
                                    className="ops-input ops-input--sm flex-[1_1_180px]"
                                    value={r.alias}
                                    onChange={(e) => updateRow(r.id, { alias: e.target.value })}
                                    placeholder={tab === 'ip' ? 'VD: 192.168.100.94:1720' : 'VD: 1001@domain.com'}
                                />
                                <input
                                    className="ops-input ops-input--sm w-[130px]"
                                    value={r.displayName}
                                    onChange={(e) => updateRow(r.id, { displayName: e.target.value })}
                                    placeholder="Tên hiển thị"
                                />
                                <select
                                    className="ops-select ops-select--sm w-[82px]"
                                    value={r.role}
                                    onChange={(e) => updateRow(r.id, { role: e.target.value as Role })}
                                >
                                    <option value="guest">Guest</option>
                                    <option value="chair">Host</option>
                                </select>
                                <input
                                    className="ops-input ops-input--sm w-[78px]"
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
                            className="ops-btn ops-btn--xs self-start"
                        >
                            <Plus size={12} /> Thêm dòng đầu cuối
                        </button>
                    </div>
                )}

                {error && <div className="ops-error-box">{error}</div>}

                <div className="flex items-center justify-between gap-2.5 flex-wrap mt-1">
                    {backendOnline && tab !== 'registered' ? (
                        <label className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] cursor-pointer">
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
                    <div className="flex gap-2">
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
