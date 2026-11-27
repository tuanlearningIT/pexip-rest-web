import { useCallback, useEffect, useState, type CSSProperties, type FC } from 'react';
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
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="ops-subpanel" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <strong style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>Thêm tài khoản mới</strong>
                    <div style={{ display: 'flex', gap: 6 }}>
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
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <input
                        className="ops-input ops-input--sm"
                        style={{ width: 150 }}
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Username (a-z0-9)"
                    />
                    <input
                        className="ops-input ops-input--sm"
                        style={{ width: 180 }}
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
                        className="ops-input ops-input--sm"
                        style={{ width: 165 }}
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
                <div style={styles.tableWrap}>
                    <table style={styles.table}>
                        <thead>
                            <tr>
                                <th style={styles.th}>Quyền hạn</th>
                                {ALL_ROLES.map((r) => (
                                    <th key={r} style={styles.th}>
                                        {ROLE_LABELS[r]}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {ALL_PERMS.map((p) => (
                                <tr key={p.id}>
                                    <td style={styles.td}>{p.label}</td>
                                    {ALL_ROLES.map((r) => (
                                        <td key={r} style={styles.td}>
                                            {ROLE_PERMISSIONS[r].includes(p.id) ? '✓' : '—'}
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {error && <div style={styles.errorBox}>{error}</div>}

            <div style={styles.tableWrap}>
                <table style={styles.table}>
                    <thead>
                        <tr>
                            <th style={styles.th}>Tài khoản</th>
                            <th style={styles.th}>Tên hiển thị</th>
                            <th style={styles.th}>Vai trò</th>
                            <th style={styles.th}>Trạng thái</th>
                            <th style={styles.th}>Đăng nhập gần nhất</th>
                            <th style={styles.th}>Thao tác</th>
                        </tr>
                    </thead>
                    <tbody>
                        {users.length === 0 ? (
                            <tr>
                                <td colSpan={6} style={{ ...styles.td, textAlign: 'center', color: 'var(--text-muted)' }}>
                                    {loading ? 'Đang tải...' : 'Không có dữ liệu.'}
                                </td>
                            </tr>
                        ) : (
                            users.map((u) => (
                                <tr key={u.id}>
                                    <td style={styles.td}>
                                        <strong className="ops-mono">{u.username}</strong>
                                    </td>
                                    <td style={styles.td}>{u.displayName}</td>
                                    <td style={styles.td}>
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
                                    <td style={styles.td}>
                                        {u.disabled ? (
                                            <span className="ops-badge ops-badge--red">Đã khóa</span>
                                        ) : u.online ? (
                                            <span className="ops-badge ops-badge--emerald">● Online</span>
                                        ) : (
                                            <span className="ops-badge">Hoạt động</span>
                                        )}
                                    </td>
                                    <td style={styles.td} className="ops-tabular">
                                        {u.lastLoginAt
                                            ? new Date(u.lastLoginAt).toLocaleString('vi-VN', { hour12: false })
                                            : '—'}
                                    </td>
                                    <td style={styles.td}>
                                        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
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

const styles: Record<string, CSSProperties> = {
    errorBox: {
        padding: '8px 10px',
        borderRadius: 'var(--radius-md)',
        backgroundColor: 'var(--badge-red-bg)',
        border: '1px solid var(--badge-red-border)',
        color: 'var(--badge-red-text)',
        fontSize: 12,
    },
    tableWrap: { overflowX: 'auto', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' },
    table: { width: '100%', borderCollapse: 'collapse', fontSize: 12 },
    th: {
        textAlign: 'left',
        padding: '8px 10px',
        backgroundColor: 'var(--surface-sub)',
        color: 'var(--text-muted)',
        borderBottom: '1px solid var(--border-subtle)',
        whiteSpace: 'nowrap',
    },
    td: {
        padding: '8px 10px',
        borderBottom: '1px solid var(--border-subtle)',
        color: 'var(--text-primary)',
    },
};
