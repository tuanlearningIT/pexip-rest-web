// Phiên điều khiển thụ động qua Pexip Client REST API v2 (API-only, 0 license)
// dùng cho các tác vụ chạy nền của server: bật/tắt biểu tượng REC và Auto-Scheduler.

import { CONTROL_CALL_TAG } from '../../../../shared/constants.ts';
import { config } from '../../config.ts';
import { HttpError, parseJson, rawRequest } from './https.ts';
import { pexipSimulator } from './simulator.ts';

interface ClientResult<T> {
  status: string;
  result: T;
}

class ControlSession {
  private token = '';
  private timer: ReturnType<typeof setInterval> | undefined;
  private ready: Promise<void> | null = null;
  private reloginInFlight: Promise<void> | null = null;
  private closed = false;
  private releasedOnClose = false;

  constructor(
    public readonly node: string,
    public readonly alias: string,
    public readonly pin: string | null,
  ) {}

  private url(path: string) {
    return `${config.pexip.scheme}://${this.node}/api/client/v2/conferences/${encodeURIComponent(this.alias)}/${path}`;
  }

  private async raw<T>(path: string, body: unknown = {}, headers: Record<string, string> = {}, method: 'GET' | 'POST' = 'POST'): Promise<T> {
    const mergedHeaders = { ...(this.token ? { token: this.token } : {}), ...headers };
    const r =
      config.pexip.simulator && pexipSimulator.isSimulatorNode(this.node)
        ? pexipSimulator.handleClientRequest(
            method,
            `/api/client/v2/conferences/${encodeURIComponent(this.alias)}/${path}`,
            mergedHeaders,
            method === 'GET' ? undefined : JSON.stringify(body),
          )
        : await rawRequest(
            this.url(path),
            method === 'GET'
              ? { method: 'GET', headers: mergedHeaders }
              : {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', ...mergedHeaders },
                  body: JSON.stringify(body),
                },
          );
    const j = parseJson<ClientResult<T>>(r, `Client API ${path}`);
    if (j.status !== 'success') throw new HttpError(400, `Client API ${path}: ${JSON.stringify(j.result)}`);
    return j.result;
  }

  private async connect() {
    const tok = await this.raw<{ token: string; expires: string; participant_uuid: string; role: string }>(
      'request_token',
      { display_name: 'Ops Control', call_tag: CONTROL_CALL_TAG },
      { pin: this.pin ?? 'none' },
    );
    if (this.closed) {
      if (tok.token) {
        await this.raw('release_token', {}, { token: tok.token })
          .then(() => { this.releasedOnClose = true; })
          .catch(() => {});
      }
      return;
    }
    if (tok.role !== 'HOST') {
      if (tok.token) {
        await this.raw('release_token', {}, { token: tok.token }).catch(() => {});
      }
      throw new Error(`Phiên điều khiển vào "${this.alias}" với vai trò ${tok.role}; cần Host PIN đúng để điều khiển`);
    }
    this.token = tok.token;
    const ttl = Math.max(30, Number(tok.expires) || 120);
    clearInterval(this.timer);
    this.timer = setInterval(() => {
      this.raw<{ token: string }>('refresh_token')
        .then((r) => { this.token = r.token; })
        .catch(() => { this.ready = null; this.token = ''; clearInterval(this.timer); });
    }, (ttl / 3) * 1000);
    this.timer.unref();
  }

  ensure() {
    if (this.closed) return Promise.reject(new HttpError(499, 'Control session đã đóng'));
    if (!this.ready) this.ready = this.connect().catch((e) => { this.ready = null; throw e; });
    return this.ready;
  }

  private relogin(): Promise<void> {
    if (!this.reloginInFlight) {
      this.ready = null;
      this.token = '';
      this.reloginInFlight = this.ensure().finally(() => {
        this.reloginInFlight = null;
      });
    }
    return this.reloginInFlight;
  }

  private async withRelogin<T>(fn: () => Promise<T>): Promise<T> {
    await this.ensure();
    try {
      return await fn();
    } catch (e) {
      if (e instanceof HttpError && (e.status === 401 || e.status === 403)) {
        await this.relogin();
        return fn();
      }
      throw e;
    }
  }

  post<T = unknown>(path: string, body: unknown = {}): Promise<T> {
    return this.withRelogin(() => this.raw<T>(path, body));
  }

  get<T = unknown>(path: string): Promise<T> {
    return this.withRelogin(() => this.raw<T>(path, {}, {}, 'GET'));
  }

  async close(): Promise<boolean> {
    this.closed = true;
    clearInterval(this.timer);
    const inFlight = this.ready;
    if (inFlight && !this.token) {
      await inFlight.catch(() => {});
    }
    const hadToken = Boolean(this.token);
    let released = this.releasedOnClose;
    if (this.token) {
      try {
        await this.raw('release_token');
        released = true;
      } catch {
        released = false;
      }
    }
    this.token = '';
    this.ready = null;
    this.reloginInFlight = null;
    return (hadToken || this.releasedOnClose) && released;
  }
}

export class ControlSessions {
  private sessions = new Map<string, ControlSession>();

  get(conferenceId: string, node: string, alias: string, pin: string | null): ControlSession {
    let s = this.sessions.get(conferenceId);
    if (s && (s.node !== node || s.alias !== alias || s.pin !== pin)) {
      void s.close();
      s = undefined;
    }
    if (!s) {
      s = new ControlSession(node, alias, pin);
      this.sessions.set(conferenceId, s);
    }
    return s;
  }

  async drop(conferenceId: string): Promise<boolean> {
    const s = this.sessions.get(conferenceId);
    this.sessions.delete(conferenceId);
    return s ? s.close() : false;
  }

  async dropByAlias(alias: string): Promise<boolean> {
    const norm = alias.trim().toLowerCase();
    if (!norm) return false;
    const toClose: ControlSession[] = [];
    for (const [key, s] of this.sessions) {
      if (s.alias.trim().toLowerCase() === norm) {
        this.sessions.delete(key);
        toClose.push(s);
      }
    }
    if (toClose.length === 0) return false;
    const results = await Promise.all(toClose.map((s) => s.close()));
    return results.some(Boolean);
  }

  async closeAll() {
    await Promise.all([...this.sessions.values()].map((s) => s.close()));
    this.sessions.clear();
  }
}
