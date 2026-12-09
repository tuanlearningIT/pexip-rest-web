import { useState, type FC } from 'react';
import { FolderPlus, Pencil, Plus, Trash2 } from 'lucide-react';
import { GUEST_GROUP_ID, PEXIP_DEVICES_GROUP_ID } from '@contracts/constants';
import type { Protocol, Role } from '@contracts/cluster';
import { useOpsDirectory } from '@/context/OpsBackendContext';
import { opsApi } from '@/services';
import { formatRoleLabel, getErrorMessage } from '@/utils/formatters';

const TH_CLASS =
    'text-left px-2.5 py-2 bg-[var(--surface-sub)] text-[var(--text-muted)] border-b border-[var(--border-subtle)]';
const TD_CLASS = 'px-2.5 py-[7px] border-b border-[var(--border-subtle)] text-[var(--text-primary)]';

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
        <div className="flex flex-col gap-3">
            <div className="ops-subpanel p-3 flex flex-col gap-2">
                <strong className="text-[12.5px] text-[var(--text-primary)]">Nhóm Danh bạ dùng chung</strong>
                <div className="flex gap-2 flex-wrap items-center">
                    <input
                        className="ops-input ops-input--sm w-[220px]"
                        value={groupName}
                        onChange={(e) => setGroupName(e.target.value)}
                        placeholder="Tên nhóm mới (VD: Chi nhánh Miền Nam)"
                    />
                    <button type="button" onClick={() => void handleAddGroup()} className="ops-btn ops-btn--sm ops-btn--primary">
                        <FolderPlus size={12} /> Thêm nhóm
                    </button>
                </div>
                <div className="flex gap-1.5 flex-wrap">
                    {editableGroups.map((g) =>
                        editingGroupId === g.id ? (
                            <span key={g.id} className="ops-badge inline-flex items-center gap-1">
                                <input
                                    className="ops-input ops-input--sm w-[130px] h-5 text-[11px] px-1"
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
                                    className="ops-btn ops-btn--xs ops-btn--primary h-5 px-1.5 text-[10.5px]"
                                >
                                    Lưu
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setEditingGroupId(null)}
                                    className="ops-btn ops-btn--xs ops-btn--ghost h-5 px-[5px] text-[10.5px]"
                                >
                                    Hủy
                                </button>
                            </span>
                        ) : (
                            <span key={g.id} className="ops-badge inline-flex items-center gap-[5px]">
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
                                            className="bg-transparent border-0 text-[var(--text-secondary)] cursor-pointer p-0 inline-flex"
                                        >
                                            <Pencil size={10} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => void handleDeleteGroup(g.id)}
                                            title="Xóa nhóm"
                                            className="bg-transparent border-0 text-[var(--badge-red-text)] cursor-pointer p-0"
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

            <div className="ops-subpanel p-3 flex flex-col gap-2">
                <strong className="text-[12.5px] text-[var(--text-primary)]">Thêm Đầu cuối vào Danh bạ</strong>
                <div className="flex gap-2 flex-wrap">
                    <input className="ops-input ops-input--sm w-[165px]" value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên đầu cuối" />
                    <input className="ops-input ops-input--sm flex-[1_1_180px]" value={alias} onChange={(e) => setAlias(e.target.value)} placeholder="Alias / IP (VD: 192.168.1.50)" />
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
                    <input className="ops-input ops-input--sm w-[78px]" value={dtmf} onChange={(e) => setDtmf(e.target.value)} placeholder="DTMF" />
                    <button type="button" onClick={() => void handleAddEntry()} className="ops-btn ops-btn--sm ops-btn--success">
                        <Plus size={12} /> Lưu
                    </button>
                </div>
            </div>

            {error && (
                <div className="px-2.5 py-2 bg-[var(--badge-red-bg)] border border-[var(--badge-red-border)] text-[var(--badge-red-text)] text-[12px]">
                    {error}
                </div>
            )}

            <div className="overflow-x-auto max-h-[340px] overflow-y-auto border border-[var(--border-subtle)]">
                <table className="w-full border-collapse text-[12px]">
                    <thead>
                        <tr>
                            <th className={TH_CLASS}>Tên đầu cuối</th>
                            <th className={TH_CLASS}>Alias / IP</th>
                            <th className={TH_CLASS}>Nhóm</th>
                            <th className={TH_CLASS}>Giao thức</th>
                            <th className={TH_CLASS}>Vai trò</th>
                            <th className={TH_CLASS}>Xóa</th>
                        </tr>
                    </thead>
                    <tbody>
                        {editableEntries.length === 0 ? (
                            <tr>
                                <td colSpan={6} className={`${TD_CLASS} text-center text-[var(--text-muted)]`}>
                                    Chưa có mục danh bạ cục bộ nào (nhóm Thiết bị Pexip được đồng bộ tự động từ Management Node).
                                </td>
                            </tr>
                        ) : (
                            editableEntries.map((e) => (
                                <tr key={e.id}>
                                    <td className={TD_CLASS}><strong>{e.name}</strong></td>
                                    <td className={`${TD_CLASS} ops-mono`}>{e.alias}</td>
                                    <td className={TD_CLASS}>{addressGroups.find((g) => g.id === e.groupId)?.name ?? 'Khách mời'}</td>
                                    <td className={TD_CLASS}>{e.protocol.toUpperCase()}</td>
                                    <td className={TD_CLASS}>{formatRoleLabel(e.defaultRole)}</td>
                                    <td className={TD_CLASS}>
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
