import { useState, type CSSProperties, type FC } from 'react';
import { FolderPlus, Pencil, Plus, Trash2 } from 'lucide-react';
import { GUEST_GROUP_ID, PEXIP_DEVICES_GROUP_ID } from '@contracts/constants';
import type { Protocol, Role } from '@contracts/cluster';
import { useOpsDirectory } from '@/context/OpsBackendContext';
import { opsApi } from '@/services';
import { formatRoleLabel, getErrorMessage } from '@/utils/formatters';

export const AddressBookAdminView: FC = () => {
    const { addressGroups, addressEntries } = useOpsDirectory();
    const [groupName, setGroupName] = useState('');
    const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
    const [editingGroupName, setEditingGroupName] = useState('');
    const [name, setName] = useState('');
    const [alias, setAlias] = useState('');
    const [groupId, setGroupId] = useState(GUEST_GROUP_ID);
    const [protocol, setProtocol] = useState<Protocol>('sip');
    const [defaultRole, setDefaultRole] = useState<Role>('guest');
    const [dtmf, setDtmf] = useState('');
    const [error, setError] = useState<string | null>(null);

    const editableGroups = addressGroups.filter((g) => g.id !== PEXIP_DEVICES_GROUP_ID);
    const editableEntries = addressEntries.filter((e) => e.source !== 'pexip');

    const handleAddGroup = async () => {
        if (!groupName.trim()) return;
        setError(null);
        try {
            await opsApi.saveAddressGroup({ name: groupName.trim() });
            setGroupName('');
        } catch (err) {
            setError(getErrorMessage(err));
        }
    };

    const handleDeleteGroup = async (id: string) => {
        setError(null);
        try {
            await opsApi.deleteAddressGroup(id);
            if (editingGroupId === id) setEditingGroupId(null);
        } catch (err) {
            setError(getErrorMessage(err));
        }
    };

    const handleSaveEditGroup = async () => {
        if (!editingGroupId || !editingGroupName.trim()) return;
        setError(null);
        try {
            await opsApi.saveAddressGroup({ id: editingGroupId, name: editingGroupName.trim() });
            setEditingGroupId(null);
            setEditingGroupName('');
        } catch (err) {
            setError(getErrorMessage(err));
        }
    };

    const handleAddEntry = async () => {
        if (!name.trim() || !alias.trim()) {
            setError('Nhập tên hiển thị và địa chỉ đầu cuối.');
            return;
        }
        setError(null);
        try {
            await opsApi.saveAddressEntry({
                name: name.trim(),
                alias: alias.trim(),
                groupId,
                protocol,
                defaultRole,
                dtmf: dtmf.trim() || undefined,
                source: groupId === GUEST_GROUP_ID ? 'guest' : 'local',
            });
            setName('');
            setAlias('');
            setDtmf('');
        } catch (err) {
            setError(getErrorMessage(err));
        }
    };

    const handleDeleteEntry = async (id: string) => {
        setError(null);
        try {
            await opsApi.deleteAddressEntry(id);
        } catch (err) {
            setError(getErrorMessage(err));
        }
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="ops-subpanel" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <strong style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>Nhóm Danh bạ dùng chung</strong>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <input
                        className="ops-input ops-input--sm"
                        style={{ width: 220 }}
                        value={groupName}
                        onChange={(e) => setGroupName(e.target.value)}
                        placeholder="Tên nhóm mới (VD: Chi nhánh Miền Nam)"
                    />
                    <button type="button" onClick={() => void handleAddGroup()} className="ops-btn ops-btn--sm ops-btn--primary">
                        <FolderPlus size={12} /> Thêm nhóm
                    </button>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {editableGroups.map((g) =>
                        editingGroupId === g.id ? (
                            <span key={g.id} className="ops-badge" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <input
                                    className="ops-input ops-input--sm"
                                    style={{ width: 130, height: 20, fontSize: 11, padding: '0 4px' }}
                                    value={editingGroupName}
                                    onChange={(e) => setEditingGroupName(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') void handleSaveEditGroup();
                                        if (e.key === 'Escape') setEditingGroupId(null);
                                    }}
                                    autoFocus
                                />
                                <button
                                    type="button"
                                    onClick={() => void handleSaveEditGroup()}
                                    className="ops-btn ops-btn--xs ops-btn--primary"
                                    style={{ height: 20, padding: '0 6px', fontSize: 10.5 }}
                                >
                                    Lưu
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setEditingGroupId(null)}
                                    className="ops-btn ops-btn--xs ops-btn--ghost"
                                    style={{ height: 20, padding: '0 5px', fontSize: 10.5 }}
                                >
                                    Hủy
                                </button>
                            </span>
                        ) : (
                            <span key={g.id} className="ops-badge" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                                {g.name}
                                {g.id !== GUEST_GROUP_ID && (
                                    <>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setEditingGroupId(g.id);
                                                setEditingGroupName(g.name);
                                            }}
                                            title="Sửa tên nhóm"
                                            style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
                                        >
                                            <Pencil size={10} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => void handleDeleteGroup(g.id)}
                                            title="Xóa nhóm"
                                            style={{ background: 'none', border: 'none', color: 'var(--badge-red-text)', cursor: 'pointer', padding: 0 }}
                                        >
                                            ×
                                        </button>
                                    </>
                                )}
                            </span>
                        )
                    )}
                </div>
            </div>

            <div className="ops-subpanel" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <strong style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>Thêm Đầu cuối vào Danh bạ</strong>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <input className="ops-input ops-input--sm" style={{ width: 165 }} value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên đầu cuối" />
                    <input className="ops-input ops-input--sm" style={{ flex: '1 1 180px' }} value={alias} onChange={(e) => setAlias(e.target.value)} placeholder="Alias / IP (VD: 192.168.1.50)" />
                    <select className="ops-select ops-select--sm" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
                        {editableGroups.map((g) => (
                            <option key={g.id} value={g.id}>{g.name}</option>
                        ))}
                    </select>
                    <select className="ops-select ops-select--sm" value={protocol} onChange={(e) => setProtocol(e.target.value as Protocol)}>
                        <option value="sip">SIP</option>
                        <option value="h323">H.323</option>
                        <option value="auto">Auto</option>
                        <option value="mssip">MSSIP</option>
                    </select>
                    <select className="ops-select ops-select--sm" value={defaultRole} onChange={(e) => setDefaultRole(e.target.value as Role)}>
                        <option value="guest">Guest</option>
                        <option value="chair">Host</option>
                    </select>
                    <input className="ops-input ops-input--sm" style={{ width: 78 }} value={dtmf} onChange={(e) => setDtmf(e.target.value)} placeholder="DTMF" />
                    <button type="button" onClick={() => void handleAddEntry()} className="ops-btn ops-btn--sm ops-btn--success">
                        <Plus size={12} /> Lưu
                    </button>
                </div>
            </div>

            {error && <div style={styles.errorBox}>{error}</div>}

            <div style={styles.tableWrap}>
                <table style={styles.table}>
                    <thead>
                        <tr>
                            <th style={styles.th}>Tên đầu cuối</th>
                            <th style={styles.th}>Alias / IP</th>
                            <th style={styles.th}>Nhóm</th>
                            <th style={styles.th}>Giao thức</th>
                            <th style={styles.th}>Vai trò</th>
                            <th style={styles.th}>Xóa</th>
                        </tr>
                    </thead>
                    <tbody>
                        {editableEntries.length === 0 ? (
                            <tr>
                                <td colSpan={6} style={{ ...styles.td, textAlign: 'center', color: 'var(--text-muted)' }}>
                                    Chưa có mục danh bạ cục bộ nào (nhóm Thiết bị Pexip được đồng bộ tự động từ Management Node).
                                </td>
                            </tr>
                        ) : (
                            editableEntries.map((e) => (
                                <tr key={e.id}>
                                    <td style={styles.td}><strong>{e.name}</strong></td>
                                    <td style={styles.td} className="ops-mono">{e.alias}</td>
                                    <td style={styles.td}>{addressGroups.find((g) => g.id === e.groupId)?.name ?? 'Khách mời'}</td>
                                    <td style={styles.td}>{e.protocol.toUpperCase()}</td>
                                    <td style={styles.td}>{formatRoleLabel(e.defaultRole)}</td>
                                    <td style={styles.td}>
                                        <button type="button" onClick={() => void handleDeleteEntry(e.id)} className="ops-btn ops-btn--xs ops-btn--red-soft">
                                            <Trash2 size={11} />
                                        </button>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

const styles: Record<string, CSSProperties> = {
    errorBox: {
        padding: '8px 10px',
        borderRadius: 'var(--radius-md)',
        backgroundColor: 'var(--badge-red-bg)',
        border: '1px solid var(--badge-red-border)',
        color: 'var(--badge-red-text)',
        fontSize: 12,
    },
    tableWrap: { overflowX: 'auto', maxHeight: 340, overflowY: 'auto', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' },
    table: { width: '100%', borderCollapse: 'collapse', fontSize: 12 },
    th: { textAlign: 'left', padding: '8px 10px', backgroundColor: 'var(--surface-sub)', color: 'var(--text-muted)', borderBottom: '1px solid var(--border-subtle)' },
    td: { padding: '7px 10px', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-primary)' },
};
