import { useCallback, useEffect, useState, type FC } from 'react';
import { Lock, LockOpen, Plus, RefreshCw, Shield, Trash2 } from 'lucide-react';
import {
    ROLE_LABELS,
    ROLE_PERMISSIONS,
    type Permission,
    type UserInfo,
    type UserRole,
} from '@contracts/recording';
import { opsApi } from '@/services';
import { getErrorMessage } from '@/utils/formatters';

const TH_CLASS =
    'text-left px-2.5 py-2 bg-[var(--surface-sub)] text-[var(--text-muted)] border-b border-[var(--border-subtle)] whitespace-nowrap';
const TD_CLASS = 'px-2.5 py-2 border-b border-[var(--border-subtle)] text-[var(--text-primary)]';

type UserRow = UserInfo & { online: boolean };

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
    const [users, setUsers] = useState<UserRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [showMatrix, setShowMatrix] = useState(false);

    const [username, setUsername] = useState('');
    const [displayName, setDisplayName] = useState('');
    const [role, setRole] = useState<UserRole>('operator');
    const [password, setPassword] = useState('');
    const [creating, setCreating] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            setUsers(await opsApi.listUsers());
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let cancelled = false;
        void opsApi
            .listUsers()
            .then((list) => {
                if (!cancelled) {
                    setUsers(list);
                    setError(null);
                }
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(getErrorMessage(err));
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const handleCreate = async () => {
        if (!username.trim() || password.length < 8) {
            setError('Nhập tên đăng nhập (3-32 ký tự) và mật khẩu tối thiểu 8 ký tự.');
            return;
        }
        setCreating(true);
        setError(null);
        try {
            await opsApi.createUser({
                username: username.trim(),
                displayName: displayName.trim() || username.trim(),
                role,
                password,
            });
            setUsername('');
            setDisplayName('');
            setPassword('');
            await load();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setCreating(false);
        }
    };

    const handleRoleChange = async (u: UserRow, nextRole: UserRole) => {
        setError(null);
        try {
            await opsApi.updateUser(u.id, { role: nextRole });
            await load();
        } catch (err) {
            setError(getErrorMessage(err));
        }
    };

    const handleToggleDisable = async (u: UserRow) => {
        setError(null);
        try {
            await opsApi.updateUser(u.id, { disabled: !u.disabled });
            await load();
        } catch (err) {
            setError(getErrorMessage(err));
        }
    };

    const handleResetPassword = async (u: UserRow) => {
        const nextPw = window.prompt(`Nhập mật khẩu mới cho "${u.username}" (tối thiểu 8 ký tự):`);
        if (!nextPw) return;
        setError(null);
        try {
            await opsApi.updateUser(u.id, { password: nextPw });
            await load();
        } catch (err) {
            setError(getErrorMessage(err));
        }
    };

    const handleDelete = async (u: UserRow) => {
        if (!window.confirm(`Xóa tài khoản "${u.username}"?`)) return;
        setError(null);
        try {
            await opsApi.deleteUser(u.id);
            await load();
        } catch (err) {
            setError(getErrorMessage(err));
        }
    };

    return (
        <div className="flex flex-col gap-3">
            <div className="ops-subpanel p-3 flex flex-col gap-2">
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
                        placeholder="Username (a-z0-9)"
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
                <div className="overflow-x-auto border border-[var(--border-subtle)]">
                    <table className="w-full border-collapse text-[12px]">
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
                            {ALL_PERMS.map((p) => (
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

            <div className="overflow-x-auto border border-[var(--border-subtle)]">
                <table className="w-full border-collapse text-[12px]">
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
                        {users.length === 0 ? (
                            <tr>
                                <td colSpan={6} className={`${TD_CLASS} text-center text-[var(--text-muted)]`}>
                                    {loading ? 'Đang tải...' : 'Không có dữ liệu.'}
                                </td>
                            </tr>
                        ) : (
                            users.map((u) => (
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
                                            <span className="ops-badge ops-badge--emerald">● Online</span>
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
                                                {u.disabled ? <LockOpen size={11} /> : <Lock size={11} />}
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
                            ))
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
};
