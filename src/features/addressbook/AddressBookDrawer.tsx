import { memo, useMemo, useState, type CSSProperties, type FC } from 'react';
import { BookUser, FileText, PhoneOutgoing, Play, Search, X } from 'lucide-react';
import { PEXIP_DEVICES_GROUP_ID } from '../../../shared/constants';
import type { AddressEntry, AddressGroup, ConferenceTemplate, DialTarget, Registration } from '../../../shared/cluster';

interface AddressBookDrawerProps {
    embedded?: boolean;
    addressGroups: AddressGroup[];
    addressEntries: AddressEntry[];
    templates: ConferenceTemplate[];
    registrations: Registration[];
    activeConferenceAlias: string;
    busy: boolean;
    onClose: () => void;
    onDialTarget: (target: DialTarget) => void;
    onStartTemplate: (templateId: string) => void;
}

const AddressBookDrawerComponent: FC<AddressBookDrawerProps> = ({
    embedded = false,
    addressGroups,
    addressEntries,
    templates,
    registrations,
    activeConferenceAlias,
    busy,
    onClose,
    onDialTarget,
    onStartTemplate,
}) => {
    const [tab, setTab] = useState<'contacts' | 'templates'>('contacts');
    const [search, setSearch] = useState('');

    const registeredSet = useMemo(
        () => new Set(registrations.map((r) => r.alias.toLowerCase())),
        [registrations]
    );

    const groupedEntries = useMemo(() => {
        const q = search.trim().toLowerCase();
        const byGroup = new Map<string, AddressEntry[]>();
        for (const e of addressEntries) {
            if (q && !e.name.toLowerCase().includes(q) && !e.alias.toLowerCase().includes(q)) {
                continue;
            }
            const gid = e.groupId ?? 'g-guest';
            const list = byGroup.get(gid);
            if (list) list.push(e);
            else byGroup.set(gid, [e]);
        }
        return addressGroups.map((g) => ({
            group: g,
            entries: byGroup.get(g.id) ?? [],
        }));
    }, [addressEntries, addressGroups, search]);

    const inner = (
        <>
            <div className="ops-panel-header">
                <div className="ops-header-left" style={embedded ? { width: '100%' } : undefined}>
                    {!embedded && (
                        <>
                            <div className="ops-icon-box">
                                <BookUser size={14} color="var(--text-accent)" />
                            </div>
                            <strong style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                                Danh bạ Pexip &amp; Mẫu cuộc họp
                            </strong>
                        </>
                    )}
                    <div className="ops-segmented" style={embedded ? { width: '100%' } : undefined}>
                        <button
                            type="button"
                            onClick={() => setTab('contacts')}
                            className={`ops-segmented__btn${tab === 'contacts' ? ' ops-segmented__btn--active' : ''}`}
                            style={embedded ? { flex: 1 } : undefined}
                        >
                            Danh bạ ({addressEntries.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setTab('templates')}
                            className={`ops-segmented__btn${tab === 'templates' ? ' ops-segmented__btn--active' : ''}`}
                            style={embedded ? { flex: 1 } : undefined}
                        >
                            Mẫu họp ({templates.length})
                        </button>
                    </div>
                </div>
                {!embedded && (
                    <button type="button" onClick={onClose} className="ops-btn ops-btn--xs">
                        <X size={13} /> Đóng
                    </button>
                )}
            </div>

            {tab === 'contacts' ? (
                <div style={{ marginTop: 9, display: 'flex', flexDirection: 'column', gap: 9 }}>
                    <div className="ops-search-box" style={{ maxWidth: embedded ? '100%' : 340 }}>
                        <Search size={12} color="var(--text-dim)" />
                        <input
                            className="ops-bare-input"
                            style={styles.searchInput}
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Tìm thiết bị Pexip, alias, IP..."
                        />
                    </div>
                    <div
                        style={
                            embedded
                                ? { display: 'flex', flexDirection: 'column', gap: 8 }
                                : styles.groupsGrid
                        }
                    >
                        {groupedEntries.map(({ group, entries }) => (
                            <div key={group.id} className="ops-subpanel" style={{ padding: 10 }}>
                                <div style={styles.groupTitle}>
                                    <span>{group.name}</span>
                                    <span className="ops-badge">{entries.length}</span>
                                </div>
                                {entries.length === 0 ? (
                                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', padding: '6px 0' }}>
                                        Không có mục nào.
                                    </div>
                                ) : (
                                    <div style={styles.entryList}>
                                        {entries.map((entry) => {
                                            const isOnline =
                                                entry.groupId === PEXIP_DEVICES_GROUP_ID &&
                                                registeredSet.has(entry.alias.toLowerCase());
                                            return (
                                                <div key={entry.id} style={styles.entryRow}>
                                                    <div style={{ minWidth: 0 }}>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                                                            {entry.groupId === PEXIP_DEVICES_GROUP_ID && (
                                                                <span
                                                                    style={{
                                                                        width: 7,
                                                                        height: 7,
                                                                        borderRadius: '50%',
                                                                        backgroundColor: isOnline ? 'var(--status-success)' : 'var(--text-dim)',
                                                                        flexShrink: 0,
                                                                    }}
                                                                    title={isOnline ? 'Đang đăng ký với Pexip' : 'Chưa đăng ký'}
                                                                />
                                                            )}
                                                            <strong style={{ fontSize: 12, color: 'var(--text-primary)' }}>
                                                                {entry.name}
                                                            </strong>
                                                            <span className="ops-badge">{entry.protocol.toUpperCase()}</span>
                                                        </div>
                                                        <div className="ops-mono" style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>
                                                            {entry.alias}
                                                        </div>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        disabled={busy || !activeConferenceAlias}
                                                        onClick={() =>
                                                            onDialTarget({
                                                                alias: entry.alias,
                                                                protocol: entry.protocol,
                                                                displayName: entry.name,
                                                                role: entry.defaultRole,
                                                                dtmf: entry.dtmf,
                                                                source: 'addressbook',
                                                            })
                                                        }
                                                        className="ops-btn ops-btn--xs ops-btn--emerald-soft"
                                                        title={`Gọi mời vào phòng ${activeConferenceAlias}`}
                                                    >
                                                        <PhoneOutgoing size={11} /> Gọi
                                                    </button>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </div>
            ) : (
                <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {templates.length === 0 ? (
                        <div style={{ padding: 14, textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
                            Chưa có mẫu cuộc họp dùng chung nào trên server. Mở <b>Quản trị ▾ → Mẫu cuộc họp</b> để tạo mới.
                        </div>
                    ) : (
                        templates.map((tpl) => (
                            <div key={tpl.id} className="ops-subpanel" style={styles.tplRow}>
                                <div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                        <FileText size={13} color="var(--text-accent)" />
                                        <strong style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>
                                            {tpl.name}
                                        </strong>
                                        <span className="ops-badge ops-badge--sky">{tpl.vmrAlias}</span>
                                        <span className="ops-badge">{tpl.layout}</span>
                                        {tpl.record && <span className="ops-badge ops-badge--red">Tự ghi REC</span>}
                                    </div>
                                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                                        {tpl.participantIds.length} điểm cầu trong mẫu
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => onStartTemplate(tpl.id)}
                                    className="ops-btn ops-btn--sm ops-btn--success"
                                >
                                    <Play size={12} /> Mở phòng &amp; gọi mẫu
                                </button>
                            </div>
                        ))
                    )}
                </div>
            )}
        </>
    );

    if (embedded) return inner;

    return (
        <section className="ops-panel" style={styles.panel}>
            {inner}
        </section>
    );
};

export const AddressBookDrawer = memo(AddressBookDrawerComponent);

const styles: Record<string, CSSProperties> = {
    panel: { padding: '10px 14px', marginBottom: 12 },
    searchInput: {
        border: 'none',
        background: 'transparent',
        color: 'var(--text-primary)',
        fontSize: 12,
        outline: 'none',
        width: '100%',
    },
    groupsGrid: {
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
        gap: 10,
    },
    groupTitle: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        fontSize: 12,
        fontWeight: 700,
        color: 'var(--text-secondary)',
        marginBottom: 8,
    },
    entryList: { display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 220, overflowY: 'auto' },
    entryRow: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        padding: '6px 8px',
        borderRadius: 7,
        backgroundColor: 'var(--surface-card)',
        border: '1px solid var(--border-subtle)',
    },
    tplRow: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        padding: '9px 12px',
        flexWrap: 'wrap',
    },
};
