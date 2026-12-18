// Client cho Pexip Infinity Management API (configuration / status / history / command).
// Hỗ trợ OAuth2 ES256 JWT (khuyến nghị) hoặc Basic Auth.

import { randomUUID, sign, type KeyObject } from 'node:crypto';
import { config } from '../../config.ts';
import { HttpError, parseJson, rawRequest, type RawResponse } from './https.ts';
import { loadPrivateKey } from './key.ts';
import { pexipSimulator } from './simulator.ts';

const base = () => `${config.pexip.scheme}://${config.pexip.host}`;
const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url');
const useSimulator = () => config.pexip.simulator && !config.pexip.host;

interface ListResponse<T> {
  meta?: { next?: string | null; total_count?: number };
  objects: T[];
}

export class PexipManagement {
  private token: { value: string; expiresAt: number } | null = null;
  private tokenPromise: Promise<string> | null = null;
  private key: KeyObject | null = null;
  private window: number[] = [];
  private authFailure: { error: Error; until: number } | null = null;

  configured(): boolean {
    return Boolean(config.pexip.host) || useSimulator();
  }

  private privateKey(): KeyObject {
    if (!this.key) this.key = loadPrivateKey(config.pexip.oauthPrivateKey);
    return this.key;
  }

  private clientAssertion(tokenUrl: string): string {
    const now = Math.floor(Date.now() / 1000);
    const header = b64url(JSON.stringify({ alg: 'ES256', typ: 'JWT' }));
    const payload = b64url(JSON.stringify({
      iss: config.pexip.oauthClientId,
      sub: config.pexip.oauthClientId,
      aud: tokenUrl,
      iat: now - 30,
      exp: now + 300,
      jti: randomUUID(),
    }));
    const sig = sign('sha256', Buffer.from(`${header}.${payload}`), { key: this.privateKey(), dsaEncoding: 'ieee-p1363' });
    return `${header}.${payload}.${b64url(sig)}`;
  }

  private async authHeader(): Promise<string> {
    if (config.pexip.authMode === 'basic') {
      return `Basic ${Buffer.from(`${config.pexip.username}:${config.pexip.password}`).toString('base64')}`;
    }
    if (this.token && this.token.expiresAt - 60_000 > Date.now()) return `Bearer ${this.token.value}`;
    if (this.authFailure && this.authFailure.until > Date.now()) throw this.authFailure.error;
    if (this.tokenPromise) return this.tokenPromise;
    this.tokenPromise = this.fetchToken()
      .catch((e) => {
        this.authFailure = { error: e as Error, until: Date.now() + 15_000 };
        throw e;
      })
      .finally(() => {
        this.tokenPromise = null;
      });
    return this.tokenPromise;
  }

  private async fetchToken(): Promise<string> {
    if (!config.pexip.oauthClientId) throw new Error('Chưa cấu hình PEXIP_OAUTH2_CLIENT_ID');
    const tokenUrl = `${base()}/oauth/token/`;
    const form = new URLSearchParams({
      grant_type: 'client_credentials',
      client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
      client_assertion: this.clientAssertion(tokenUrl),
      scope: config.pexip.oauthScope,
    }).toString();
    const r = await rawRequest(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', Accept: 'application/json' },
      body: form,
    });
    if (r.status === 400 || r.status === 401) {
      const text = r.body.toString('utf8');
      throw new HttpError(r.status, `OAuth2 bị từ chối (${text.slice(0, 120)}). Kiểm tra Client ID, Private key và đồng hồ NTP.`, text);
    }
    const j = parseJson<{ access_token: string; expires_in?: number }>(r, 'OAuth2 token');
    this.authFailure = null;
    this.token = { value: j.access_token, expiresAt: Date.now() + (j.expires_in ?? 3600) * 1000 };
    return `Bearer ${j.access_token}`;
  }

  private track() {
    const now = Date.now();
    this.window = this.window.filter((t) => now - t < 60_000);
    this.window.push(now);
  }

  requestsLastMinute() {
    const now = Date.now();
    return this.window.filter((t) => now - t < 60_000).length;
  }

  async requestRaw(
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    path: string,
    headers: Record<string, string> = {},
    body?: string | Buffer,
  ): Promise<RawResponse> {
    if (useSimulator()) {
      this.track();
      return pexipSimulator.handleAdminRequest(method, path, body);
    }
    if (!config.pexip.host) throw new Error('Chưa cấu hình PEXIP_HOST trong server/.env');
    const [p, q] = path.split('?');
    const url = `${base()}${p.endsWith('/') ? p : `${p}/`}${q ? `?${q}` : ''}`;
    for (let attempt = 0; ; attempt++) {
      const authorization = await this.authHeader();
      this.track();
      const r = await rawRequest(url, {
        method,
        headers: {
          Authorization: authorization,
          Accept: 'application/json',
          ...headers,
        },
        body,
      });
      if (r.status === 401 && attempt === 0 && config.pexip.authMode === 'oauth2') {
        this.token = null;
        continue;
      }
      if (r.status === 429 && attempt < 3) {
        await new Promise((res) => setTimeout(res, 1000 * 2 ** attempt));
        continue;
      }
      return r;
    }
  }

  async request<T>(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
    const [p] = path.split('?');
    const r = await this.requestRaw(
      method,
      path,
      body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body !== undefined ? JSON.stringify(body) : undefined,
    );
    return parseJson<T>(r, `${method} ${p}`);
  }

  async list<T>(path: string, query: Record<string, string> = {}): Promise<T[]> {
    const MAX_PAGES = 100;
    const qs = new URLSearchParams({ limit: '500', ...query }).toString();
    let next: string | null | undefined = `${path}?${qs}`;
    const seen = new Set<string>();
    const out: T[] = [];
    for (let pageCount = 0; next && pageCount < MAX_PAGES; pageCount++) {
      if (seen.has(next)) break;
      seen.add(next);
      const page: ListResponse<T> = await this.request<ListResponse<T>>('GET', next);
      out.push(...(page.objects ?? []));
      next = page.meta?.next ? page.meta.next.replace(/^https?:\/\/[^/]+/, '') : null;
    }
    return out;
  }

  async command<T = unknown>(path: string, body: Record<string, unknown>): Promise<T> {
    const r = await this.request<{ status?: string; message?: string; data?: T }>('POST', `/api/admin/command/v1/${path}`, body);
    if (r.status && r.status !== 'success') throw new HttpError(400, `Pexip ${path}: ${r.message ?? r.status}`);
    return r.data as T;
  }
}

export const mgmt = new PexipManagement();
