import { memo, useCallback, useState, type CSSProperties, type FC } from 'react';
import { PhoneOutgoing, Save } from 'lucide-react';
import type { SavedDialContact } from '../../types/pexip';

interface DialOutTabProps {
    busy: boolean;
    contacts: SavedDialContact[];
    onUpdateContacts: (updater: (prev: SavedDialContact[]) => SavedDialContact[]) => void;
    onDialOut: (params: {
        destination: string;
        protocol: 'sip' | 'h323' | 'rtmp' | 'mssip';
        role: 'GUEST' | 'HOST';
        sourceDisplayName: string;
    }) => void;
}

export const DialOutTab: FC<DialOutTabProps> = memo(
    ({ busy, contacts, onUpdateContacts, onDialOut }) => {
        const [dialDest, setDialDest] = useState('');
        const [dialProtocol, setDialProtocol] = useState<'sip' | 'h323' | 'rtmp' | 'mssip'>('sip');
        const [dialRole, setDialRole] = useState<'GUEST' | 'HOST'>('GUEST');
        const [dialDisplayName, setDialDisplayName] = useState('');

        const handleSaveContact = useCallback(() => {
            const dest = dialDest.trim();
            if (!dest) return;
            const entry: SavedDialContact = {
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name: dialDisplayName.trim() || dest,
                destination: dest,
                protocol: dialProtocol,
                role: dialRole,
            };
            onUpdateContacts((prev) => [entry, ...prev.filter((c) => c.destination !== dest)].slice(0, 30));
        }, [dialDest, dialDisplayName, dialProtocol, dialRole, onUpdateContacts]);

        return (
            <div className="ops-subpanel" style={styles.sectionBox}>
                <div style={styles.inlineRow}>
                    <select
                        className="ops-select ops-select--sm"
                        style={{ width: 96 }}
                        value={dialProtocol}
                        onChange={(e) =>
                            setDialProtocol(e.target.value as 'sip' | 'h323' | 'rtmp' | 'mssip')
                        }
                    >
                        <option value="sip">SIP</option>
                        <option value="h323">H.323</option>
                        <option value="rtmp">RTMP</option>
                        <option value="mssip">MSSIP</option>
                    </select>
                    <input
                        className="ops-input ops-input--sm"
                        style={{ flex: '1 1 220px' }}
                        value={dialDest}
                        onChange={(e) => setDialDest(e.target.value)}
                        placeholder="Địa chỉ đầu cuối (VD: 1001@sip.domain.com hoặc IP)"
                    />
                    <input
                        className="ops-input ops-input--sm"
                        style={{ width: 155 }}
                        value={dialDisplayName}
                        onChange={(e) => setDialDisplayName(e.target.value)}
                        placeholder="Tên hiển thị (tùy chọn)"
                    />
                    <select
                        className="ops-select ops-select--sm"
                        style={{ width: 92 }}
                        value={dialRole}
                        onChange={(e) => setDialRole(e.target.value as 'GUEST' | 'HOST')}
                    >
                        <option value="GUEST">GUEST</option>
                        <option value="HOST">HOST</option>
                    </select>
                    <button
                        type="button"
                        disabled={busy || !dialDest.trim()}
                        onClick={() =>
                            onDialOut({
                                destination: dialDest.trim(),
                                protocol: dialProtocol,
                                role: dialRole,
                                sourceDisplayName: dialDisplayName.trim(),
                            })
                        }
                        className="ops-btn ops-btn--sm ops-btn--success"
                    >
                        <PhoneOutgoing size={12} /> Gọi ra
                    </button>
                    <button
                        type="button"
                        disabled={!dialDest.trim()}
                        onClick={handleSaveContact}
                        className="ops-btn ops-btn--sm"
                        title="Lưu vào danh bạ nhanh trên trình duyệt (tự đồng bộ mọi tab)"
                    >
                        <Save size={12} /> Lưu danh bạ
                    </button>
                </div>

                {contacts.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginTop: 10 }}>
                        {contacts.map((c) => (
                            <div key={c.id} style={styles.contactChip}>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setDialDest(c.destination);
                                        setDialProtocol(c.protocol);
                                        setDialRole(c.role);
                                        setDialDisplayName(c.name);
                                    }}
                                    style={styles.contactPickBtn}
                                    title={`${c.protocol.toUpperCase()} · ${c.destination} (${c.role})`}
                                >
                                    {c.name} ({c.protocol.toUpperCase()})
                                </button>
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                        onDialOut({
                                            destination: c.destination,
                                            protocol: c.protocol,
                                            role: c.role,
                                            sourceDisplayName: c.name,
                                        })
                                    }
                                    className="ops-btn ops-btn--xs ops-btn--emerald-soft"
                                    title="Quay số mời ngay"
                                >
                                    Gọi
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        onUpdateContacts((prev) => prev.filter((item) => item.id !== c.id))
                                    }
                                    style={styles.miniDelBtn}
                                    title="Xóa khỏi danh bạ nhanh"
                                >
                                    ×
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        );
    }
);

const styles: Record<string, CSSProperties> = {
    sectionBox: { padding: 12 },
    inlineRow: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
    contactChip: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        padding: '3px 6px 3px 9px',
        borderRadius: 'var(--radius-md)',
        backgroundColor: 'var(--surface-card)',
        border: '1px solid var(--border-default)',
    },
    contactPickBtn: {
        background: 'transparent',
        border: 'none',
        color: 'var(--text-primary)',
        fontSize: 11.5,
        fontWeight: 600,
        cursor: 'pointer',
        padding: 0,
    },
    miniDelBtn: {
        background: 'transparent',
        border: 'none',
        color: 'var(--text-muted)',
        cursor: 'pointer',
        fontSize: 14,
        lineHeight: 1,
        padding: '0 3px',
    },
};
