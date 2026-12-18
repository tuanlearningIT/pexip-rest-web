import { useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import { PhoneOutgoing, Plus, Search, Trash2, UserPlus, X } from 'lucide-react';
import type { DialTarget, Protocol, Role } from '@contracts/cluster';
import { isSameEndpointAlias } from '@contracts/constants';
import { useOpsDirectory } from '@/context/OpsBackendContext';
import { useListVirtualizer } from '@/hooks/useListVirtualizer';
import { Z_INDEX } from '@/styles/zIndex';
import { safeTrim } from '@/utils/formatters';
import { recordRecentDialTarget } from '@/utils/recentDialHistory';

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
    const { t } = useTranslation();
    const { registrations } = useOpsDirectory();
    const [tab, setTab] = useState<InviteTab>('alias');
    const [rows, setRows] = useState<DraftRow[]>(() => [makeRow('sip')]);
    const [regSearch, setRegSearch] = useState('');
    const [regFilter, setRegFilter] = useState<'all' | 'available' | 'selected'>('all');
    const deferredRegSearch = useDeferredValue(regSearch);
    const regSearchRef = useRef<HTMLInputElement | null>(null);
    const [selectedRegs, setSelectedRegs] = useState<Set<string>>(() => new Set());
    const [regRole, setRegRole] = useState<Role>('guest');
    const [saveToGuests, setSaveToGuests] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const enrichedRegs = useMemo(() => {
        return registrations.map((r) => {
            const inRoom = connectedAliases.some((a) => isSameEndpointAlias(a, r.alias));
            const isDialing = !inRoom && dialingAliases.some((a) => isSameEndpointAlias(a, r.alias));
            return { reg: r, inRoom, isDialing, locked: inRoom || isDialing };
        });
    }, [connectedAliases, dialingAliases, registrations]);

    const regCounts = useMemo(() => {
        let available = 0;
        let selected = 0;
        for (const item of enrichedRegs) {
            if (!item.locked) {
                available += 1;
                if (selectedRegs.has(item.reg.alias)) selected += 1;
            }
        }
        return { total: enrichedRegs.length, available, selected };
    }, [enrichedRegs, selectedRegs]);

    const filteredRegs = useMemo(() => {
        const q = safeTrim(deferredRegSearch).toLowerCase();
        return enrichedRegs.filter(({ reg: r, locked }) => {
            if (regFilter === 'available' && locked) return false;
            if (regFilter === 'selected' && (locked || !selectedRegs.has(r.alias))) return false;
            if (!q) return true;
            return (
                r.alias.toLowerCase().includes(q) ||
                r.displayName.toLowerCase().includes(q) ||
                r.remoteAddress.toLowerCase().includes(q)
            );
        });
    }, [deferredRegSearch, enrichedRegs, regFilter, selectedRegs]);

    const selectableFilteredAliases = useMemo(() => {
        const list: string[] = [];
        for (const item of filteredRegs) {
            if (!item.locked && !selectedRegs.has(item.reg.alias)) {
                list.push(item.reg.alias);
            }
        }
        return list;
    }, [filteredRegs, selectedRegs]);

    const {
        containerRef: regScrollRef,
        handleScroll: handleRegScroll,
        visibleItems: visibleRegs,
        topSpacerHeight: regTopSpacer,
        bottomSpacerHeight: regBottomSpacer,
    } = useListVirtualizer(tab === 'registered' ? filteredRegs : [], {
        rowHeight: 38,
        threshold: 15,
        overscan: 4,
        resetKey: `${tab}:${regFilter}:${deferredRegSearch}`,
    });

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

    const selectAllFilteredRegs = () => {
        if (selectableFilteredAliases.length === 0) return;
        setSelectedRegs((prev) => {
            const next = new Set(prev);
            for (const alias of selectableFilteredAliases) next.add(alias);
            return next;
        });
    };

    const clearAllSelectedRegs = () => {
        setSelectedRegs(new Set());
    };

    const handleSubmit = async () => {
        setError(null);
        let targets: DialTarget[];

        if (tab === 'registered') {
            targets = enrichedRegs
                .filter(({ reg: r, locked }) => !locked && selectedRegs.has(r.alias))
                .map(({ reg: r }) => ({
                    alias: r.alias,
                    protocol: r.protocol,
                    displayName: r.displayName || r.alias,
                    role: regRole,
                    source: 'registered' as const,
                    callType: 'video' as const,
                }));
            if (targets.length === 0) {
                setError(t('invite.errSelectRegistered'));
                return;
            }
        } else {
            const filled = rows.filter((r) => safeTrim(r.alias));
            if (filled.length === 0) {
                setError(t('invite.errEmptyAlias'));
                return;
            }
            if (tab === 'ip') {
                const bad = filled.find((r) => !/^\d{1,3}(\.\d{1,3}){3}(:\d+)?$/.test(safeTrim(r.alias)));
                if (bad) {
                    setError(t('invite.errInvalidIp', { alias: bad.alias }));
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
                    t('invite.errAlreadyActive', {
                        name: safeTrim(alreadyActive.displayName) || safeTrim(alreadyActive.alias),
                    })
                );
                return;
            }
            targets = filled.map((r) => {
                const cleanAlias = safeTrim(r.alias);
                return {
                    alias: cleanAlias,
                    protocol: tab === 'ip' && r.protocol === 'auto' ? 'sip' : r.protocol,
                    displayName: safeTrim(r.displayName) || cleanAlias,
                    role: r.role,
                    source: tab === 'ip' ? 'ip' : 'alias',
                    callType: r.callType,
                    dtmf: safeTrim(r.dtmf) || undefined,
                };
            });
        }

        try {
            await onSubmit(targets, saveToGuests);
            for (const tgt of targets) {
                recordRecentDialTarget(tgt);
            }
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
            aria-label={t('invite.dialogAria', { alias: conferenceAlias })}
        >
            <div
                className="ops-panel w-full max-w-[740px] flex flex-col overflow-hidden"
                style={{ maxHeight: 'calc(92vh / var(--ui-zoom, 1))' }}
                onClick={(e) => e.stopPropagation()}
            >
                <div className="rmx-pane-header h-[34px] px-3 shrink-0">
                    <span className="inline-flex items-center gap-1.5 font-bold">
                        <UserPlus size={14} className="text-[var(--text-accent)]" />
                        {t('invite.headerTitle')} <span className="ops-badge ops-badge--sky">{conferenceAlias}</span>
                    </span>
                    <button type="button" onClick={onClose} className="ops-btn ops-btn--xs ops-btn--ghost" aria-label={t('common.close')}>
                        <X size={13} />
                    </button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto p-3.5 flex flex-col gap-3">

                <div className="ops-segmented self-start">
                    <button
                        type="button"
                        onClick={() => setTab('alias')}
                        className={`ops-segmented__btn${tab === 'alias' ? ' ops-segmented__btn--active' : ''}`}
                    >
                        {t('invite.tabAlias')}
                    </button>
                    <button
                        type="button"
                        onClick={() => setTab('ip')}
                        className={`ops-segmented__btn${tab === 'ip' ? ' ops-segmented__btn--active' : ''}`}
                    >
                        {t('invite.tabIp')}
                    </button>
                    <button
                        type="button"
                        onClick={() => setTab('registered')}
                        className={`ops-segmented__btn${tab === 'registered' ? ' ops-segmented__btn--active' : ''}`}
                    >
                        {t('invite.tabRegistered', { count: registrations.length })}
                    </button>
                </div>

                {tab === 'registered' ? (
                    <div className="flex flex-col gap-2">
                        <div className="flex gap-2 items-center flex-wrap">
                            <div className="ops-search-box flex-[1_1_200px] h-[30px]">
                                <Search size={13} className="text-[var(--text-dim)] shrink-0" />
                                <input
                                    ref={regSearchRef}
                                    className="ops-bare-input border-0 bg-transparent text-[var(--text-primary)] text-[12.5px] outline-none w-full"
                                    value={regSearch}
                                    onChange={(e) => setRegSearch(e.target.value)}
                                    placeholder={t('invite.regSearchPlaceholder')}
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
                                        title={t('common.clearSearch')}
                                        aria-label={t('invite.regSearchClearAria')}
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
                                <option value="guest">{t('invite.roleGuest')}</option>
                                <option value="chair">{t('invite.roleHost')}</option>
                            </select>
                        </div>

                        <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="ops-segmented">
                                <button
                                    type="button"
                                    onClick={() => setRegFilter('all')}
                                    className={`ops-segmented__btn text-[11px]${regFilter === 'all' ? ' ops-segmented__btn--active' : ''}`}
                                >
                                    Tất cả ({regCounts.total})
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setRegFilter('available')}
                                    className={`ops-segmented__btn text-[11px]${regFilter === 'available' ? ' ops-segmented__btn--active' : ''}`}
                                >
                                    Chưa vào ({regCounts.available})
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setRegFilter('selected')}
                                    className={`ops-segmented__btn text-[11px]${regFilter === 'selected' ? ' ops-segmented__btn--active' : ''}`}
                                >
                                    Đã chọn ({regCounts.selected})
                                </button>
                            </div>
                            <div className="inline-flex items-center gap-1.5">
                                <button
                                    type="button"
                                    disabled={selectableFilteredAliases.length === 0}
                                    onClick={selectAllFilteredRegs}
                                    className="ops-btn ops-btn--xs"
                                    title="Chọn tất cả đầu cuối chưa vào phòng trong danh sách hiện tại"
                                >
                                    Chọn tất cả
                                </button>
                                <button
                                    type="button"
                                    disabled={regCounts.selected === 0}
                                    onClick={clearAllSelectedRegs}
                                    className="ops-btn ops-btn--xs"
                                    title="Bỏ chọn toàn bộ đầu cuối đã chọn"
                                >
                                    Bỏ chọn hết
                                </button>
                            </div>
                        </div>

                        <div
                            ref={regScrollRef}
                            onScroll={handleRegScroll}
                            style={{ willChange: 'scroll-position', overscrollBehavior: 'contain' }}
                            className="max-h-[260px] overflow-y-auto p-1.5 bg-[var(--surface-sub)] border border-[var(--border-subtle)]"
                        >
                            {filteredRegs.length === 0 ? (
                                <div className="p-[18px] text-center text-[12px] text-[var(--text-muted)]">
                                    {regFilter === 'selected' && regCounts.selected === 0
                                        ? 'Chưa chọn đầu cuối nào.'
                                        : regFilter === 'available' && regCounts.available === 0
                                            ? 'Tất cả đầu cuối đã ở trong phòng.'
                                            : backendOnline
                                                ? t('invite.emptyRegsOnline')
                                                : t('invite.emptyRegsOffline')}
                                </div>
                            ) : (
                                <div className="flex flex-col">
                                    {regTopSpacer > 0 && (
                                        <div
                                            aria-hidden="true"
                                            className="ops-virtual-spacer-skeleton"
                                            style={{ height: regTopSpacer, flexShrink: 0, '--vrow-h': '38px' } as CSSProperties}
                                        />
                                    )}
                                    {visibleRegs.map(({ reg: r, inRoom, isDialing, locked }) => {
                                        const checked = !locked && selectedRegs.has(r.alias);
                                        return (
                                            <div key={`${r.alias}-${r.protocol}`} className="pb-1.5 h-[38px] box-border">
                                                <label
                                                    className={`h-full flex items-center gap-2 px-[9px] bg-[var(--surface-card)] overflow-hidden ${
                                                        locked ? 'opacity-65 cursor-not-allowed' : 'opacity-100 cursor-pointer'
                                                    }`}
                                                    title={
                                                        inRoom
                                                            ? t('invite.regInRoomTitle')
                                                            : isDialing
                                                                ? t('invite.regDialingTitle')
                                                                : undefined
                                                    }
                                                >
                                                    <input
                                                        type="checkbox"
                                                        disabled={locked}
                                                        checked={checked}
                                                        onChange={() => toggleReg(r.alias)}
                                                    />
                                                    <strong className="text-[12.5px] text-[var(--text-primary)] truncate">
                                                        {r.displayName || r.alias}
                                                    </strong>
                                                    <span className="ops-mono text-[11px] text-[var(--text-muted)] shrink-0">
                                                        {r.alias}
                                                    </span>
                                                    <span className="ops-badge shrink-0">{r.protocol.toUpperCase()}</span>
                                                    {r.node && (
                                                        <span className="ops-badge ops-badge--sky shrink-0">{r.node}</span>
                                                    )}
                                                    {inRoom && (
                                                        <span className="ops-badge ops-badge--emerald ml-auto shrink-0">
                                                            {t('invite.regInRoomBadge')}
                                                        </span>
                                                    )}
                                                    {isDialing && (
                                                        <span className="ops-badge ops-badge--sky ml-auto shrink-0">
                                                            {t('invite.regDialingBadge')}
                                                        </span>
                                                    )}
                                                </label>
                                            </div>
                                        );
                                    })}
                                    {regBottomSpacer > 0 && (
                                        <div
                                            aria-hidden="true"
                                            className="ops-virtual-spacer-skeleton"
                                            style={{ height: regBottomSpacer, flexShrink: 0, '--vrow-h': '38px' } as CSSProperties}
                                        />
                                    )}
                                </div>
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
                                    {tab === 'alias' && backendOnline && <option value="auto">Tự động</option>}
                                    <option value="sip">SIP</option>
                                    <option value="h323">H.323</option>
                                    {tab === 'alias' && <option value="mssip">MSSIP</option>}
                                    {tab === 'alias' && <option value="rtmp">RTMP</option>}
                                </select>
                                <input
                                    className="ops-input ops-input--sm flex-[1_1_180px]"
                                    value={r.alias}
                                    onChange={(e) => updateRow(r.id, { alias: e.target.value })}
                                    placeholder={tab === 'ip' ? t('invite.ipPlaceholder') : t('invite.aliasPlaceholder')}
                                />
                                <input
                                    className="ops-input ops-input--sm w-[130px]"
                                    value={r.displayName}
                                    onChange={(e) => updateRow(r.id, { displayName: e.target.value })}
                                    placeholder={t('invite.namePlaceholder')}
                                />
                                <select
                                    className="ops-select ops-select--sm w-[88px]"
                                    value={r.role}
                                    onChange={(e) => updateRow(r.id, { role: e.target.value as Role })}
                                >
                                    <option value="guest">{t('invite.roleGuest')}</option>
                                    <option value="chair">{t('invite.roleHost')}</option>
                                </select>
                                <input
                                    className="ops-input ops-input--sm w-[78px]"
                                    value={r.dtmf}
                                    onChange={(e) => updateRow(r.id, { dtmf: e.target.value })}
                                    placeholder="DTMF"
                                    title={t('invite.dtmfTitle')}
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
                            <Plus size={12} /> {t('invite.addRowBtn')}
                        </button>
                    </div>
                )}

                {error && <div className="ops-error-box">{error}</div>}
                </div>

                <div className="rmx-modal-footer justify-between gap-2.5 flex-wrap">
                    {backendOnline && tab !== 'registered' ? (
                        <label className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                            <input
                                type="checkbox"
                                checked={saveToGuests}
                                onChange={(e) => setSaveToGuests(e.target.checked)}
                            />
                            {t('invite.saveToGuests')}
                        </label>
                    ) : (
                        <span />
                    )}
                    <div className="flex gap-2">
                        <button type="button" onClick={onClose} className="ops-btn ops-btn--sm">
                            {t('common.close')}
                        </button>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSubmit()}
                            className="ops-btn ops-btn--sm ops-btn--success"
                        >
                            <PhoneOutgoing size={13} />
                            {busy ? t('invite.dialingBtn') : t('invite.dialNowBtn')}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};
