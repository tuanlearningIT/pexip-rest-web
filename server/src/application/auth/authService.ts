// Quản lý người dùng cục bộ, phiên đăng nhập, giới hạn sai mật khẩu và phân quyền RBAC 4 vai trò.
// Lưu nguyên tử tại DATA_DIR/users.json.

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { atomicWriteJsonAsync, atomicWriteJsonSync } from '../../../../shared/node/fs.ts';
import { can, type Permission, type UserInfo, type UserRole } from '../../../../shared/recording.ts';
import { config } from '../../config.ts';
import { AuthError } from '../../domain/errors.ts';
import { checkPassword, hashPassword, verifyPassword } from './password.ts';

export { AuthError };

const ROLES: UserRole[] = ['admin', 'operator', 'auditor', 'user'];

const LAB_ADMIN_USER: UserInfo = {
  id: 'lab-admin',
  username: 'admin',
  displayName: 'Quản trị Lab (No-Auth)',
  role: 'admin',
  disabled: false,
  createdAt: 0,
  lastLoginAt: null,
};

interface StoredUser extends UserInfo {
  passwordHash: string;
}

const publicUser = (u: StoredUser): UserInfo => ({
  id: u.id,
  username: u.username,
  displayName: u.displayName,
  role: u.role,
  disabled: u.disabled,
  createdAt: u.createdAt,
  lastLoginAt: u.lastLoginAt,
});

export interface Session {
  token: string;
  userId: string;
  createdAt: number;
  lastSeen: number;
  ip: string;
}

export class Auth {
  private file = join(config.dataDir, 'users.json');
  private sessionsFile = join(config.dataDir, 'sessions.json');
  private users: StoredUser[] = [];
  private sessions = new Map<string, Session>();
  private failures = new Map<string, { count: number; until: number; lastFailedAt: number }>();
  private dummyHash = '';
  private usersWriteChain: Promise<void> = Promise.resolve();
  private sessionsWriteChain: Promise<void> = Promise.resolve();

  isDisabled(): boolean {
    return config.auth.disabled;
  }

  async init() {
    mkdirSync(config.dataDir, { recursive: true });
    this.dummyHash = await hashPassword(randomUUID());
    if (existsSync(this.file)) {
      this.users = (JSON.parse(readFileSync(this.file, 'utf8')) as { users?: StoredUser[] }).users ?? [];
    }
    if (!this.users.length) {
      const pw = config.auth.adminInitialPassword || randomBytes(9).toString('base64url');
      this.users.push({
        id: randomUUID(),
        username: 'admin',
        displayName: 'Quản trị hệ thống',
        role: 'admin',
        disabled: false,
        createdAt: Date.now(),
        lastLoginAt: null,
        passwordHash: await hashPassword(pw),
      });
      atomicWriteJsonSync(this.file, { users: this.users }, { mode: 0o600 });
      console.log('──────────────────────────────────────────────────────────────');
      console.log(' Đã tạo tài khoản quản trị đầu tiên: admin');
      if (!config.auth.adminInitialPassword) console.log(` Mật khẩu: ${pw}   (đổi ngay sau khi đăng nhập)`);
      else console.log(' Mật khẩu: giá trị ADMIN_INITIAL_PASSWORD trong .env');
      console.log('──────────────────────────────────────────────────────────────');
    }
    this.loadPersistedSessions();
    if (config.auth.disabled) {
      console.log('[auth] CẢNH BÁO: AUTH_DISABLED=true — bỏ qua đăng nhập (chỉ dùng trong lab nội bộ).');
    }
    setInterval(() => this.sweep(), 60_000).unref();
  }

  private loadPersistedSessions() {
    if (!existsSync(this.sessionsFile)) return;
    try {
      const parsed = JSON.parse(readFileSync(this.sessionsFile, 'utf8')) as { sessions?: Session[] };
      const now = Date.now();
      const idle = config.auth.sessionIdleHours * 3600_000;
      const activeUserIds = new Set(this.users.filter((u) => !u.disabled).map((u) => u.id));
      let dropped = false;
      for (const s of parsed.sessions ?? []) {
        if (
          s &&
          typeof s.token === 'string' &&
          s.token.length >= 16 &&
          typeof s.userId === 'string' &&
          activeUserIds.has(s.userId) &&
          Number.isFinite(s.lastSeen) &&
          now - s.lastSeen <= idle
        ) {
          this.sessions.set(s.token, s);
        } else {
          dropped = true;
        }
      }
      if (dropped) this.saveSessions();
    } catch (err) {
      console.warn('[auth] Không đọc được sessions.json, bỏ qua:', (err as Error).message);
    }
  }

  private save() {
    const snapshot = { users: structuredClone(this.users) };
    this.usersWriteChain = this.usersWriteChain
      .then(() => atomicWriteJsonAsync(this.file, snapshot, { mode: 0o600 }))
      .catch((err) => {
        console.error('[auth] Lỗi lưu users.json:', (err as Error).message);
      });
  }

  private saveSessions() {
    const snapshot = { sessions: [...this.sessions.values()].map((s) => ({ ...s })) };
    this.sessionsWriteChain = this.sessionsWriteChain
      .then(() => atomicWriteJsonAsync(this.sessionsFile, snapshot, { mode: 0o600 }))
      .catch((err) => {
        console.error('[auth] Lỗi lưu sessions.json:', (err as Error).message);
      });
  }

  async flush(): Promise<void> {
    await Promise.all([this.usersWriteChain, this.sessionsWriteChain]);
  }

  private sweep() {
    const now = Date.now();
    const idle = config.auth.sessionIdleHours * 3600_000;
    let removedSession = false;
    for (const [t, s] of this.sessions) {
      if (now - s.lastSeen > idle) {
        this.sessions.delete(t);
        removedSession = true;
      }
    }
    if (removedSession) this.saveSessions();
    for (const [k, f] of this.failures) {
      if (f.until < now && now - f.lastFailedAt > 3600_000) this.failures.delete(k);
    }
  }

  private throttled(key: string) {
    const f = this.failures.get(key);
    return f && f.until > Date.now() ? Math.ceil((f.until - Date.now()) / 1000) : 0;
  }

  private fail(key: string) {
    const now = Date.now();
    if (!this.failures.has(key) && this.failures.size >= 10_000) {
      const oldestKey = this.failures.keys().next().value;
      if (oldestKey !== undefined) this.failures.delete(oldestKey);
    }
    const f = this.failures.get(key) ?? { count: 0, until: 0, lastFailedAt: now };
    f.count++;
    f.lastFailedAt = now;
    if (f.count >= 5) f.until = now + Math.min(15 * 60, 30 * 2 ** (f.count - 5)) * 1000;
    this.failures.set(key, f);
  }

  async login(username: unknown, password: unknown, ip: string): Promise<{ session: Session; user: UserInfo }> {
    if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
      throw new AuthError(400, 'Nhập tên đăng nhập và mật khẩu');
    }
    const name = username.trim().toLowerCase();
    const wait = Math.max(this.throttled(`ip:${ip}`), this.throttled(`u:${name}`));
    if (wait) throw new AuthError(429, `Đăng nhập sai nhiều lần. Thử lại sau ${wait} giây`);
    const u = this.users.find((x) => x.username === name);
    const ok = await verifyPassword(password, u?.passwordHash ?? this.dummyHash);
    if (!u || !ok) {
      this.fail(`ip:${ip}`);
      this.fail(`u:${name}`);
      throw new AuthError(401, 'Sai tên đăng nhập hoặc mật khẩu');
    }
    if (u.disabled) throw new AuthError(403, 'Tài khoản đã bị khóa');
    this.failures.delete(`ip:${ip}`);
    this.failures.delete(`u:${name}`);
    u.lastLoginAt = Date.now();
    this.save();
    const session: Session = {
      token: randomBytes(32).toString('base64url'),
      userId: u.id,
      createdAt: Date.now(),
      lastSeen: Date.now(),
      ip,
    };
    this.sessions.set(session.token, session);
    this.saveSessions();
    return { session, user: publicUser(u) };
  }

  logout(token: string) {
    if (this.sessions.delete(token)) {
      this.saveSessions();
    }
  }

  resolve(token: string | undefined, touch = true): UserInfo | null {
    if (config.auth.disabled) return LAB_ADMIN_USER;
    if (!token) return null;
    const s = this.sessions.get(token);
    if (!s) return null;
    if (Date.now() - s.lastSeen > config.auth.sessionIdleHours * 3600_000) {
      this.sessions.delete(token);
      this.saveSessions();
      return null;
    }
    const u = this.users.find((x) => x.id === s.userId);
    if (!u || u.disabled) {
      this.sessions.delete(token);
      this.saveSessions();
      return null;
    }
    if (touch) {
      const now = Date.now();
      const shouldPersist = now - s.lastSeen > 5 * 60_000;
      s.lastSeen = now;
      if (shouldPersist) this.saveSessions();
    }
    return publicUser(u);
  }

  require(user: UserInfo | null, p: Permission): UserInfo {
    if (config.auth.disabled) return user ?? LAB_ADMIN_USER;
    if (!user) throw new AuthError(401, 'Chưa đăng nhập');
    if (!can(user.role, p)) throw new AuthError(403, 'Bạn không có quyền thực hiện thao tác này');
    return user;
  }

  async changeOwnPassword(user: UserInfo, oldPw: unknown, newPw: unknown, currentToken?: string) {
    const u = this.users.find((x) => x.id === user.id);
    if (!u) throw new AuthError(404, 'Không tìm thấy người dùng');
    if (typeof oldPw !== 'string' || !(await verifyPassword(oldPw, u.passwordHash))) {
      throw new AuthError(400, 'Mật khẩu hiện tại không đúng');
    }
    u.passwordHash = await hashPassword(checkPassword(newPw));
    this.save();
    this.dropSessionsOf(u.id, currentToken);
  }

  private dropSessionsOf(userId: string, except?: string) {
    let changed = false;
    for (const [t, s] of this.sessions) {
      if (s.userId === userId && t !== except) {
        this.sessions.delete(t);
        changed = true;
      }
    }
    if (changed) this.saveSessions();
  }

  list(): (UserInfo & { online: boolean })[] {
    const online = new Set([...this.sessions.values()].map((s) => s.userId));
    return this.users.map((u) => ({ ...publicUser(u), online: online.has(u.id) }));
  }

  private activeAdmins(exceptId?: string) {
    return this.users.filter((u) => u.role === 'admin' && !u.disabled && u.id !== exceptId).length;
  }

  async create(b: Record<string, unknown>): Promise<UserInfo> {
    const username = typeof b.username === 'string' ? b.username.trim().toLowerCase() : '';
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
      throw new AuthError(400, 'Tên đăng nhập 3–32 ký tự: chữ thường không dấu, số, . _ -');
    }
    if (this.users.some((u) => u.username === username)) {
      throw new AuthError(409, `Tên đăng nhập "${username}" đã tồn tại`);
    }
    const role = b.role as UserRole;
    if (!ROLES.includes(role)) throw new AuthError(400, 'Vai trò không hợp lệ');
    const u: StoredUser = {
      id: randomUUID(),
      username,
      displayName: typeof b.displayName === 'string' && b.displayName.trim() ? b.displayName.trim().slice(0, 80) : username,
      role,
      disabled: false,
      createdAt: Date.now(),
      lastLoginAt: null,
      passwordHash: await hashPassword(checkPassword(b.password)),
    };
    this.users.push(u);
    this.save();
    return publicUser(u);
  }

  async update(
    actor: UserInfo,
    id: string,
    b: Record<string, unknown>,
    currentToken?: string,
  ): Promise<{ user: UserInfo; changes: string[] }> {
    const u = this.users.find((x) => x.id === id);
    if (!u) throw new AuthError(404, 'Không tìm thấy người dùng');
    const changes: string[] = [];
    if (b.displayName !== undefined) {
      if (typeof b.displayName !== 'string' || !b.displayName.trim()) throw new AuthError(400, 'Tên hiển thị không hợp lệ');
      u.displayName = b.displayName.trim().slice(0, 80);
      changes.push('tên hiển thị');
    }
    if (b.role !== undefined && b.role !== u.role) {
      if (!ROLES.includes(b.role as UserRole)) throw new AuthError(400, 'Vai trò không hợp lệ');
      if (u.role === 'admin' && this.activeAdmins(u.id) === 0) {
        throw new AuthError(409, 'Phải còn ít nhất một quản trị hệ thống');
      }
      changes.push(`vai trò ${u.role} → ${String(b.role)}`);
      u.role = b.role as UserRole;
    }
    if (b.disabled !== undefined && b.disabled !== u.disabled) {
      if (typeof b.disabled !== 'boolean') throw new AuthError(400, 'disabled phải là true/false');
      if (b.disabled && u.id === actor.id) throw new AuthError(409, 'Không thể tự khóa tài khoản của mình');
      if (b.disabled && u.role === 'admin' && this.activeAdmins(u.id) === 0) {
        throw new AuthError(409, 'Phải còn ít nhất một quản trị hệ thống');
      }
      u.disabled = b.disabled;
      changes.push(b.disabled ? 'khóa' : 'mở khóa');
    }
    if (b.password !== undefined) {
      u.passwordHash = await hashPassword(checkPassword(b.password));
      changes.push('đặt lại mật khẩu');
    }
    this.save();
    if (changes.some((c) => !c.startsWith('tên'))) {
      this.dropSessionsOf(u.id, u.id === actor.id ? currentToken : undefined);
    }
    return { user: publicUser(u), changes };
  }

  remove(actor: UserInfo, id: string): UserInfo {
    const u = this.users.find((x) => x.id === id);
    if (!u) throw new AuthError(404, 'Không tìm thấy người dùng');
    if (u.id === actor.id) throw new AuthError(409, 'Không thể xóa tài khoản đang đăng nhập');
    if (u.role === 'admin' && this.activeAdmins(u.id) === 0) {
      throw new AuthError(409, 'Phải còn ít nhất một quản trị hệ thống');
    }
    this.users = this.users.filter((x) => x.id !== id);
    this.save();
    this.dropSessionsOf(id);
    return publicUser(u);
  }
}
