import { useCallback, useMemo, useState, type FC } from 'react';
import { createPortal } from 'react-dom';
import { KeyRound, Lock, LockOpen, Plus, RefreshCw, Shield, Trash2, X } from 'lucide-react';
import {
    ROLE_LABELS,
    ROLE_PERMISSIONS,
    type Permission,
    type UserInfo,
    type UserRole,
} from '@contracts/recording';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { TableSkeletonRows } from '@/components/TableSkeletonRows';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { useOpsAuth } from '@/context/OpsBackendContext';
import { useListVirtualizer } from '@/hooks/useListVirtualizer';
import {
    useCreateUserMutation,
    useDeleteUserMutation,
    useUpdateUserMutation,
    useUsersQuery,
} from '@/queries';
import { Z_INDEX } from '@/styles/zIndex';
import { getErrorMessage, safeTrim } from '@/utils/formatters';

const TH_CLASS = '';
const TD_CLASS = '';

type UserRow = UserInfo & { online: boolean };
const EMPTY_USERS: UserRow[] = [];

const ALL_ROLES: UserRole[] = ['admin', 'operator', 'auditor', 'user'];
const ALL_PERMS: Array<{ id: Permission; label: string }> = [
    { id: 'console', label: 'Điều hành cuộc họp & Ghi hình' },
    { id: 'recordings.view', label: 'Xem & tải bản ghi' },
    { id: 'recordings.edit', label: 'Sửa tiêu đề / mô tả bản ghi' },
    { id: 'recordings.delete', label: 'Xóa bản ghi' },
    { id: 'audit.view', label: 'Xem Audit Log & CDR' },
    { id: 'admin', label: 'Quản trị Users, VMR, Branding' },
];

export const UsersView: FC = () => {
    const { recorderEnabled } = useOpsAuth();
    const usersQuery = useUsersQuery();
    const createUserMutation = useCreateUserMutation();
    const updateUserMutation = useUpdateUserMutation();
    const deleteUserMutation = useDeleteUserMutation();

    const users = usersQuery.data ?? EMPTY_USERS;
    const {
        containerRef: userScrollRef,
        handleScroll: handleUserScroll,
        visibleItems: visibleUsers,
        topSpacerHeight: userTopSpacer,
        bottomSpacerHeight: userBottomSpacer,
    } = useListVirtualizer(users, { rowHeight: 38, threshold: 20, overscan: 5 });
    const visiblePerms = useMemo(
        () =>
            ALL_PERMS.filter((p) => recorderEnabled || !p.id.startsWith('recordings.')).map((p) =>
                p.id === 'console' && !recorderEnabled
                    ? { ...p, label: 'Điều hành cuộc họp' }
                    : p
            ),
        [recorderEnabled]
    );
    const loading = usersQuery.isLoading || usersQuery.isFetching;
    const [actionError, setActionError] = useState<string | null>(null);
    const error = actionError ?? (usersQuery.error ? getErrorMessage(usersQuery.error) : null);
    const [showMatrix, setShowMatrix] = useState(false);

    const [username, setUsername] = useState('');
    const [displayName, setDisplayName] = useState('');
    const [role, setRole] = useState<UserRole>('operator');
    const [password, setPassword] = useState('');
    const creating = createUserMutation.isPending;

    const load = useCallback(async () => {
        setActionError(null);
        await usersQuery.refetch();
    }, [usersQuery]);

    const handleCreate = async () => {
        const cleanUsername = safeTrim(username);
        if (!cleanUsername || password.length < 8) {
            setActionError('Nhập tên đăng nhập (3-32 ký tự) và mật khẩu tối thiểu 8 ký tự.');
            return;
        }
        setActionError(null);
        try {
            await createUserMutation.mutateAsync({
                username: cleanUsername,
                displayName: safeTrim(displayName) || cleanUsername,
                role,
                password,
            });
            setUsername('');
            setDisplayName('');
            setPassword('');
        } catch (err) {
            setActionError(getErrorMessage(err));
        }
    };

    const handleRoleChange = async (u: UserRow, nextRole: UserRole) => {
        setActionError(null);
        try {
            await updateUserMutation.mutateAsync({ id: u.id, patch: { role: nextRole } });
        } catch (err) {
            setActionError(getErrorMessage(err));
        }
    };

    const handleToggleDisable = async (u: UserRow) => {
        setActionError(null);
        try {
            await updateUserMutation.mutateAsync({ id: u.id, patch: { disabled: !u.disabled } });
        } catch (err) {
            setActionError(getErrorMessage(err));
        }
    };

    const [resetTarget, setResetTarget] = useState<UserRow | null>(null);
    const [resetPassword, setResetPassword] = useState('');
    const resetBusy = updateUserMutation.isPending;
    const [deleteTarget, setDeleteTarget] = useState<UserRow | null>(null);

    const handleResetPassword = (u: UserRow) => {
        setResetTarget(u);
        setResetPassword('');
    };

    const submitResetPassword = async () => {
        if (!resetTarget || resetPassword.length < 8) return;
        setActionError(null);
        try {
            await updateUserMutation.mutateAsync({
                id: resetTarget.id,
                patch: { password: resetPassword },
            });
            setResetTarget(null);
            setResetPassword('');
        } catch (err) {
            setActionError(getErrorMessage(err));
        }
    };

    const executeDelete = async (u: UserRow) => {
        setActionError(null);
        try {
            await deleteUserMutation.mutateAsync(u.id);
        } catch (err) {
            setActionError(getErrorMessage(err));
        }
    };

    const handleDelete = (u: UserRow) => {
        setDeleteTarget(u);
    };

    return (
        <div className="flex flex-col gap-3 flex-1 min-h-0">
            <div className="ops-subpanel p-3 flex flex-col gap-2 shrink-0">
                <div className="flex justify-between items-center flex-wrap gap-2">
                    <strong className="text-[12.5px] text-[var(--text-primary)]">Thêm tài khoản mới</strong>
                    <div className="flex gap-1.5">
                        <button
                            type="button"
                            onClick={() => setShowMatrix((v) => !v)}
                            className={`ops-btn ops-btn--xs ${showMatrix ? 'ops-btn--sky-soft' : ''}`}
                        >
                            <Shield size={11} /> Bảng phân quyền 4 vai trò
                        </button>
                        <button type="button" onClick={() => void load()} className="ops-btn ops-btn--xs">
                            <RefreshCw size={11} /> Làm mới
                        </button>
                    </div>
                </div>
                <div className="flex gap-2 flex-wrap">
                    <input
                        className="ops-input ops-input--sm w-[150px]"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Tên đăng nhập (a-z0-9)"
                    />
                    <input
                        className="ops-input ops-input--sm w-[180px]"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Tên hiển thị"
                    />
                    <select
                        className="ops-select ops-select--sm"
                        value={role}
                        onChange={(e) => setRole(e.target.value as UserRole)}
                    >
                        {ALL_ROLES.map((r) => (
                            <option key={r} value={r}>
                                {ROLE_LABELS[r]}
                            </option>
                        ))}
                    </select>
                    <input
                        className="ops-input ops-input--sm w-[165px]"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Mật khẩu (>= 8 ký tự)"
                    />
                    <button
                        type="button"
                        disabled={creating}
                        onClick={() => void handleCreate()}
                        className="ops-btn ops-btn--sm ops-btn--success"
                    >
                        <Plus size={12} /> Tạo tài khoản
                    </button>
                </div>
            </div>

            {showMatrix && (
                <div className="rmx-table-wrap shrink-0 max-h-[260px]">
                    <table className="rmx-table">
                        <thead>
                            <tr>
                                <th className={TH_CLASS}>Quyền hạn</th>
                                {ALL_ROLES.map((r) => (
                                    <th key={r} className={TH_CLASS}>
                                        {ROLE_LABELS[r]}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {visiblePerms.map((p) => (
                                <tr key={p.id}>
                                    <td className={TD_CLASS}>{p.label}</td>
                                    {ALL_ROLES.map((r) => (
                                        <td key={r} className={TD_CLASS}>
                                            {ROLE_PERMISSIONS[r].includes(p.id) ? '✓' : '—'}
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {error && (
                <div className="px-2.5 py-2 bg-[var(--badge-red-bg)] border border-[var(--badge-red-border)] text-[var(--badge-red-text)] text-[12px]">
                    {error}
                </div>
            )}

            <div
                ref={userScrollRef}
                onScroll={handleUserScroll}
                className="rmx-table-wrap flex-1 min-h-[240px]"
            >
                <table className="rmx-table">
                    <thead>
                        <tr>
                            <th className={TH_CLASS}>Tài khoản</th>
                            <th className={TH_CLASS}>Tên hiển thị</th>
                            <th className={TH_CLASS}>Vai trò</th>
                            <th className={TH_CLASS}>Trạng thái</th>
                            <th className={TH_CLASS}>Đăng nhập gần nhất</th>
                            <th className={TH_CLASS}>Thao tác</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            <TableSkeletonRows columns={6} rowHeight={38} count={6} />
                        ) : users.length === 0 ? (
                            <tr>
                                <td colSpan={6} className={`${TD_CLASS} text-center text-[var(--text-muted)]`}>
                                    Không có dữ liệu.
                                </td>
                            </tr>
                        ) : (
                            <>
                            <VirtualSpacerRow colSpan={6} height={userTopSpacer} rowHeight={38} />
                            {visibleUsers.map((u) => (
                                <tr key={u.id}>
                                    <td className={TD_CLASS}>
                                        <strong className="ops-mono">{u.username}</strong>
                                    </td>
                                    <td className={TD_CLASS}>{u.displayName}</td>
                                    <td className={TD_CLASS}>
                                        <select
                                            className="ops-select ops-select--sm"
                                            value={u.role}
                                            onChange={(e) => void handleRoleChange(u, e.target.value as UserRole)}
                                        >
                                            {ALL_ROLES.map((r) => (
                                                <option key={r} value={r}>
                                                    {ROLE_LABELS[r]}
                                                </option>
                                            ))}
                                        </select>
                                    </td>
                                    <td className={TD_CLASS}>
                                        {u.disabled ? (
                                            <span className="ops-badge ops-badge--red">Đã khóa</span>
                                        ) : u.online ? (
                                            <span className="ops-badge ops-badge--emerald">● Trực tuyến</span>
                                        ) : (
                                            <span className="ops-badge">Hoạt động</span>
                                        )}
                                    </td>
                                    <td className={`${TD_CLASS} ops-tabular`}>
                                        {u.lastLoginAt
                                            ? new Date(u.lastLoginAt).toLocaleString('vi-VN', { hour12: false })
                                            : '—'}
                                    </td>
                                    <td className={TD_CLASS}>
                                        <div className="flex gap-[5px] flex-wrap">
                                            <button
                                                type="button"
                                                onClick={() => void handleResetPassword(u)}
                                                className="ops-btn ops-btn--xs"
                                            >
                                                Đặt MK
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => void handleToggleDisable(u)}
                                                className="ops-btn ops-btn--xs"
                                                title={u.disabled ? 'Mở khóa tài khoản' : 'Khóa tài khoản'}
                                            >
                                                {u.disabled ? (
                                                    <LockOpen size={11} className="text-[var(--badge-emerald-text)]" />
                                                ) : (
                                                    <Lock size={11} className="text-[var(--badge-amber-text)]" />
                                                )}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => void handleDelete(u)}
                                                className="ops-btn ops-btn--xs ops-btn--red-soft"
                                                title="Xóa tài khoản"
                                            >
                                                <Trash2 size={11} />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                            <VirtualSpacerRow colSpan={6} height={userBottomSpacer} rowHeight={38} />
                            </>
                        )}
                    </tbody>
                </table>
            </div>
            {deleteTarget && (
                <ConfirmDialog
                    title="Xóa tài khoản"
                    message={`Xóa vĩnh viễn tài khoản "${deleteTarget.username}"?`}
                    confirmLabel="Xóa tài khoản"
                    danger
                    onCancel={() => setDeleteTarget(null)}
                    onConfirm={() => {
                        const target = deleteTarget;
                        setDeleteTarget(null);
                        void executeDelete(target);
                    }}
                />
            )}
            {resetTarget &&
                createPortal(
                    <div
                        className="ops-modal-overlay"
                        style={{ zIndex: Z_INDEX.dialog }}
                        role="dialog"
                        aria-modal="true"
                        aria-label="Đặt lại mật khẩu"
                    >
                        <div
                            className="ops-panel w-[380px] max-w-[94vw] max-h-[90vh] flex flex-col overflow-hidden"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className="rmx-pane-header h-[34px] px-3 shrink-0">
                                <span className="inline-flex items-center gap-1.5">
                                    <KeyRound size={13} color="var(--text-accent)" />
                                    Đặt lại mật khẩu: {resetTarget.username}
                                </span>
                                <button
                                    type="button"
                                    className="ops-btn ops-btn--xs ops-btn--ghost"
                                    onClick={() => !resetBusy && setResetTarget(null)}
                                    aria-label="Đóng"
                                >
                                    <X size={13} />
                                </button>
                            </div>
                            <form
                                className="flex-1 min-h-0 flex flex-col overflow-hidden"
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    void submitResetPassword();
                                }}
                            >
                                <div className="flex-1 min-h-0 overflow-y-auto p-3.5 flex flex-col gap-3">
                                    <label className="flex flex-col gap-1.5 text-[12px] text-[var(--text-muted)]">
                                        <span>Mật khẩu mới (tối thiểu 8 ký tự)</span>
                                        <input
                                            type="password"
                                            className="ops-input ops-input--sm"
                                            value={resetPassword}
                                            onChange={(e) => setResetPassword(e.target.value)}
                                            placeholder="Nhập mật khẩu mới..."
                                            minLength={8}
                                            autoFocus
                                        />
                                    </label>
                                </div>
                                <div className="rmx-modal-footer justify-end gap-2">
                                    <button
                                        type="button"
                                        className="ops-btn ops-btn--sm"
                                        disabled={resetBusy}
                                        onClick={() => setResetTarget(null)}
                                    >
                                        Hủy
                                    </button>
                                    <button
                                        type="submit"
                                        className="ops-btn ops-btn--sm ops-btn--primary"
                                        disabled={resetBusy || resetPassword.length < 8}
                                    >
                                        {resetBusy ? 'Đang lưu...' : 'Cập nhật mật khẩu'}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>,
                    document.body
                )}
        </div>
    );
};
