import { memo, useCallback, useState, type FC } from 'react';
import { PhoneOutgoing, Save } from 'lucide-react';
import type { SavedDialContact } from '@/types/pexip';
import { safeTrim } from '@/utils/formatters';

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
            const dest = safeTrim(dialDest);
            if (!dest) return;
            const entry: SavedDialContact = {
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name: safeTrim(dialDisplayName) || dest,
                destination: dest,
                protocol: dialProtocol,
                role: dialRole,
            };
            onUpdateContacts((prev) => [entry, ...prev.filter((c) => c.destination !== dest)].slice(0, 30));
        }, [dialDest, dialDisplayName, dialProtocol, dialRole, onUpdateContacts]);

        return (
            <div className="ops-subpanel p-3">
                <div className="flex items-center gap-2 flex-wrap">
                    <select
                        className="ops-select ops-select--sm w-24"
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
                        className="ops-input ops-input--sm flex-[1_1_220px]"
                        value={dialDest}
                        onChange={(e) => setDialDest(e.target.value)}
                        placeholder="Địa chỉ đầu cuối (VD: 1001@sip.domain.com hoặc IP)"
                    />
                    <input
                        className="ops-input ops-input--sm w-[155px]"
                        value={dialDisplayName}
                        onChange={(e) => setDialDisplayName(e.target.value)}
                        placeholder="Tên hiển thị (tùy chọn)"
                    />
                    <select
                        className="ops-select ops-select--sm w-[92px]"
                        value={dialRole}
                        onChange={(e) => setDialRole(e.target.value as 'GUEST' | 'HOST')}
                    >
                        <option value="GUEST">GUEST</option>
                        <option value="HOST">HOST</option>
                    </select>
                    <button
                        type="button"
                        disabled={busy || !safeTrim(dialDest)}
                        onClick={() =>
                            onDialOut({
                                destination: safeTrim(dialDest),
                                protocol: dialProtocol,
                                role: dialRole,
                                sourceDisplayName: safeTrim(dialDisplayName),
                            })
                        }
                        className="ops-btn ops-btn--sm ops-btn--success"
                    >
                        <PhoneOutgoing size={12} /> Gọi ra
                    </button>
                    <button
                        type="button"
                        disabled={!safeTrim(dialDest)}
                        onClick={handleSaveContact}
                        className="ops-btn ops-btn--sm"
                        title="Lưu vào danh bạ nhanh trên trình duyệt (tự đồng bộ mọi tab)"
                    >
                        <Save size={12} /> Lưu danh bạ
                    </button>
                </div>

                {contacts.length > 0 && (
                    <div className="flex flex-wrap gap-[7px] mt-2.5">
                        {contacts.map((c) => (
                            <div
                                key={c.id}
                                className="inline-flex items-center gap-[5px] py-[3px] pr-1.5 pl-[9px] bg-[var(--surface-card)] border border-[var(--border-default)]"
                            >
                                <button
                                    type="button"
                                    onClick={() => {
                                        setDialDest(c.destination);
                                        setDialProtocol(c.protocol);
                                        setDialRole(c.role);
                                        setDialDisplayName(c.name);
                                    }}
                                    className="bg-transparent border-0 text-[var(--text-primary)] text-[11.5px] font-semibold cursor-pointer p-0"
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
                                    className="bg-transparent border-0 text-[var(--text-muted)] cursor-pointer text-[14px] leading-none px-[3px]"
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
