import { useMemo, useRef, useState, type FC, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Folder, Monitor, Pencil, Save, X } from 'lucide-react';
import type { AddressEntry, AddressGroup, Protocol, Role } from '@contracts/cluster';
import { GUEST_GROUP_ID, PEXIP_DEVICES_GROUP_ID } from '@contracts/constants';
import { useModalA11y } from '@/hooks/useModalA11y';
import { queryClient } from '@/queries/queryClient';
import { queryKeys } from '@/queries/queryKeys';
import { opsApi } from '@/services';
import { Z_INDEX } from '@/styles/zIndex';
import { getErrorMessage } from '@/utils/formatters';

export interface AddressEntryModalProps {
    mode: 'create' | 'edit';
    initialEntry?: AddressEntry | null;
    defaultGroupId?: string;
    addressGroups: readonly AddressGroup[];
    onSaved?: (saved: AddressEntry) => void;
    onClose: () => void;
}

export const AddressEntryModal: FC<AddressEntryModalProps> = ({
    mode,
    initialEntry,
    defaultGroupId,
    addressGroups,
    onSaved,
    onClose,
}) => {
    const dialogRef = useRef<HTMLDivElement>(null);
    useModalA11y(dialogRef, onClose, true);

    const editableGroups = useMemo(
        () => addressGroups.filter((g) => g.id !== PEXIP_DEVICES_GROUP_ID),
        [addressGroups]
    );

    const resolvedInitialGroupId = useMemo(() => {
        const candidate =
            mode === 'edit'
                ? initialEntry?.groupId ?? GUEST_GROUP_ID
                : defaultGroupId ?? GUEST_GROUP_ID;
        if (
            candidate &&
            candidate !== PEXIP_DEVICES_GROUP_ID &&
            editableGroups.some((g) => g.id === candidate)
        ) {
            return candidate;
        }
        return editableGroups[0]?.id ?? GUEST_GROUP_ID;
    }, [defaultGroupId, editableGroups, initialEntry?.groupId, mode]);

    const [name, setName] = useState(() => (mode === 'edit' ? initialEntry?.name ?? '' : ''));
    const [alias, setAlias] = useState(() => (mode === 'edit' ? initialEntry?.alias ?? '' : ''));
    const [protocol, setProtocol] = useState<Protocol>(() =>
        mode === 'edit' ? initialEntry?.protocol ?? 'sip' : 'sip'
    );
    const [groupId, setGroupId] = useState<string>(resolvedInitialGroupId);
    const [defaultRole, setDefaultRole] = useState<Role>(() =>
        mode === 'edit' ? initialEntry?.defaultRole ?? 'guest' : 'guest'
    );
    const [dtmf, setDtmf] = useState(() => (mode === 'edit' ? initialEntry?.dtmf ?? '' : ''));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const title = mode === 'edit' ? 'Sửa điểm cầu danh bạ' : 'Thêm điểm cầu vào danh bạ';

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        const trimmedName = name.trim();
        const trimmedAlias = alias.trim();
        if (!trimmedName || !trimmedAlias) {
            setError('Tên hiển thị và Alias / IP không được để trống.');
            return;
        }
        setBusy(true);
        setError(null);
        try {
            const saved = await opsApi.saveAddressEntry({
                ...(mode === 'edit' && initialEntry ? { id: initialEntry.id } : {}),
                name: trimmedName,
                alias: trimmedAlias,
                groupId,
                protocol,
                defaultRole,
                dtmf: dtmf.trim() || undefined,
                source: groupId === GUEST_GROUP_ID ? 'guest' : 'local',
            });
            void queryClient.invalidateQueries({ queryKey: queryKeys.directory.all });
            onSaved?.(saved);
            onClose();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    return createPortal(
        <div
            className="ops-modal-overlay"
            style={{ zIndex: Z_INDEX.modal }}
            role="dialog"
            aria-modal="true"
            aria-label={title}
        >
            <div
                ref={dialogRef}
                tabIndex={-1}
                className="ops-panel w-[450px] max-w-[94vw] max-h-[90vh] flex flex-col overflow-hidden"
            >
                <div className="rmx-pane-header h-[34px] px-3 shrink-0">
                    <span className="inline-flex items-center gap-1.5">
                        {mode === 'edit' ? (
                            <Pencil size={13} className="text-[var(--text-accent)]" />
                        ) : (
                            <Monitor size={13} className="text-[var(--text-accent)]" />
                        )}
                        {title}
                    </span>
                    <button
                        type="button"
                        className="ops-btn ops-btn--xs ops-btn--ghost"
                        onClick={onClose}
                        disabled={busy}
                        aria-label="Đóng"
                    >
                        <X size={13} />
                    </button>
                </div>

                <form onSubmit={(e) => void handleSubmit(e)} className="flex-1 min-h-0 flex flex-col overflow-hidden">
                    <div className="flex-1 min-h-0 overflow-y-auto p-3.5 flex flex-col gap-3">
                    <div className="flex flex-col gap-1">
                        <label className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                            Tên hiển thị <span className="text-[var(--status-danger)]">*</span>
                        </label>
                        <input
                            className="ops-input ops-input--sm w-full"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="VD: Phòng họp Trụ sở chính"
                            disabled={busy}
                            autoFocus
                        />
                    </div>

                    <div className="flex flex-col gap-1">
                        <label className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                            Alias / Địa chỉ IP <span className="text-[var(--status-danger)]">*</span>
                        </label>
                        <input
                            className="ops-input ops-input--sm ops-mono w-full"
                            value={alias}
                            onChange={(e) => setAlias(e.target.value)}
                            placeholder="VD: 192.168.100.134 hoặc phonghop@company.vn"
                            disabled={busy}
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                        <div className="flex flex-col gap-1">
                            <label className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                                Giao thức
                            </label>
                            <select
                                className="ops-select ops-select--sm w-full"
                                value={protocol}
                                onChange={(e) => setProtocol(e.target.value as Protocol)}
                                disabled={busy}
                            >
                                <option value="sip">SIP</option>
                                <option value="h323">H.323</option>
                                <option value="webrtc">WebRTC</option>
                                <option value="rtmp">RTMP</option>
                                <option value="mssip">MSSIP</option>
                                <option value="auto">Auto</option>
                            </select>
                        </div>

                        <div className="flex flex-col gap-1">
                            <label className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                                Vai trò mặc định
                            </label>
                            <select
                                className="ops-select ops-select--sm w-full"
                                value={defaultRole}
                                onChange={(e) => setDefaultRole(e.target.value as Role)}
                                disabled={busy}
                            >
                                <option value="guest">Khách mời (Guest)</option>
                                <option value="chair">Chủ trì (Host)</option>
                            </select>
                        </div>
                    </div>

                    <div className="grid grid-cols-[1fr_110px] gap-2.5">
                        <div className="flex flex-col gap-1 min-w-0">
                            <label className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                                Nhóm danh bạ
                            </label>
                            <select
                                className="ops-select ops-select--sm w-full"
                                value={groupId}
                                onChange={(e) => setGroupId(e.target.value)}
                                disabled={busy}
                            >
                                {editableGroups.map((g) => (
                                    <option key={g.id} value={g.id}>
                                        {g.name}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="flex flex-col gap-1">
                            <label className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                                DTMF
                            </label>
                            <input
                                className="ops-input ops-input--sm ops-mono w-full"
                                value={dtmf}
                                onChange={(e) => setDtmf(e.target.value)}
                                placeholder="VD: 1234#"
                                disabled={busy}
                            />
                        </div>
                    </div>

                    {error && (
                        <div className="px-2.5 py-1.5 bg-[var(--badge-red-bg)] border border-[var(--badge-red-border)] text-[var(--badge-red-text)] text-[11.5px]">
                            {error}
                        </div>
                    )}
                    </div>

                    <div className="rmx-modal-footer justify-end gap-2">
                        <button
                            type="button"
                            className="ops-btn ops-btn--sm"
                            onClick={onClose}
                            disabled={busy}
                        >
                            Hủy
                        </button>
                        <button
                            type="submit"
                            className="ops-btn ops-btn--sm ops-btn--primary"
                            disabled={busy}
                        >
                            <Save size={12} />
                            {busy ? 'Đang lưu...' : mode === 'edit' ? 'Lưu thay đổi' : 'Thêm điểm cầu'}
                        </button>
                    </div>
                </form>
            </div>
        </div>,
        document.body
    );
};

export interface AddressGroupModalProps {
    mode: 'create' | 'edit';
    initialGroup?: AddressGroup | null;
    onSaved?: (saved: AddressGroup) => void;
    onClose: () => void;
}

export const AddressGroupModal: FC<AddressGroupModalProps> = ({
    mode,
    initialGroup,
    onSaved,
    onClose,
}) => {
    const dialogRef = useRef<HTMLDivElement>(null);
    useModalA11y(dialogRef, onClose, true);

    const [name, setName] = useState(() => (mode === 'edit' ? initialGroup?.name ?? '' : ''));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const title = mode === 'edit' ? 'Sửa tên nhóm danh bạ' : 'Thêm nhóm danh bạ mới';

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        const trimmedName = name.trim();
        if (!trimmedName) {
            setError('Tên nhóm không được để trống.');
            return;
        }
        setBusy(true);
        setError(null);
        try {
            const saved = await opsApi.saveAddressGroup({
                ...(mode === 'edit' && initialGroup ? { id: initialGroup.id } : {}),
                name: trimmedName,
            });
            void queryClient.invalidateQueries({ queryKey: queryKeys.directory.all });
            onSaved?.(saved);
            onClose();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    return createPortal(
        <div
            className="ops-modal-overlay"
            style={{ zIndex: Z_INDEX.modal }}
            role="dialog"
            aria-modal="true"
            aria-label={title}
        >
            <div
                ref={dialogRef}
                tabIndex={-1}
                className="ops-panel w-[400px] max-w-[94vw] max-h-[90vh] flex flex-col overflow-hidden"
            >
                <div className="rmx-pane-header h-[34px] px-3 shrink-0">
                    <span className="inline-flex items-center gap-1.5">
                        {mode === 'edit' ? (
                            <Pencil size={13} className="text-[var(--text-accent)]" />
                        ) : (
                            <Folder size={13} className="text-[var(--text-accent)]" />
                        )}
                        {title}
                    </span>
                    <button
                        type="button"
                        className="ops-btn ops-btn--xs ops-btn--ghost"
                        onClick={onClose}
                        disabled={busy}
                        aria-label="Đóng"
                    >
                        <X size={13} />
                    </button>
                </div>

                <form onSubmit={(e) => void handleSubmit(e)} className="flex-1 min-h-0 flex flex-col overflow-hidden">
                    <div className="flex-1 min-h-0 overflow-y-auto p-3.5 flex flex-col gap-3">
                    <div className="flex flex-col gap-1">
                        <label className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                            Tên nhóm <span className="text-[var(--status-danger)]">*</span>
                        </label>
                        <input
                            className="ops-input ops-input--sm w-full"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="VD: Miền Nam, Chi nhánh Hà Nội, Phòng họp..."
                            disabled={busy}
                            autoFocus
                        />
                    </div>

                    {error && (
                        <div className="px-2.5 py-1.5 bg-[var(--badge-red-bg)] border border-[var(--badge-red-border)] text-[var(--badge-red-text)] text-[11.5px]">
                            {error}
                        </div>
                    )}
                    </div>

                    <div className="rmx-modal-footer justify-end gap-2">
                        <button
                            type="button"
                            className="ops-btn ops-btn--sm"
                            onClick={onClose}
                            disabled={busy}
                        >
                            Hủy
                        </button>
                        <button
                            type="submit"
                            className="ops-btn ops-btn--sm ops-btn--primary"
                            disabled={busy}
                        >
                            <Save size={12} />
                            {busy ? 'Đang lưu...' : mode === 'edit' ? 'Lưu thay đổi' : 'Tạo nhóm'}
                        </button>
                    </div>
                </form>
            </div>
        </div>,
        document.body
    );
};
