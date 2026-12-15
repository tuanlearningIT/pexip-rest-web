import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import type http from 'node:http';
import { readJsonBody, readJsonPayload, sendJson } from '../shared/node/http.ts';
import { resolveConfinedPath } from '../shared/node/security.ts';
import { sanitizeErrorMessage } from '../server/src/http/errorHandler.ts';
import { isAllowedOrigin } from '../server/src/http/originPolicy.ts';
import { negotiateEncoding } from '../server/src/http/staticSpa.ts';
import { JsonFileRepository } from '../server/src/infra/storage/jsonRepository.ts';

function mockJsonReq(payload: unknown): http.IncomingMessage {
  const s = Readable.from([Buffer.from(JSON.stringify(payload), 'utf8')]);
  return s as unknown as http.IncomingMessage;
}

test('readJsonPayload accepts JSON arrays for Pexip Event Sink while readJsonBody rejects them', async () => {
  const arr = [{ event: 'conference_started', data: { name: 'room-1' } }];
  const parsed = await readJsonPayload(mockJsonReq(arr));
  assert.ok(Array.isArray(parsed));
  assert.equal(parsed.length, 1);

  await assert.rejects(() => readJsonBody(mockJsonReq(arr)));
});

test('originPolicy ignores spoofed X-Forwarded-Host when trustProxy is false even with X-Forwarded-Proto', () => {
  const req = {
    method: 'POST',
    headers: {
      host: 'ops.internal:4000',
      origin: 'https://evil.example',
      'x-forwarded-host': 'evil.example',
      'x-forwarded-proto': 'https',
    },
  } as unknown as http.IncomingMessage;

  assert.equal(isAllowedOrigin(req, { trustProxy: false, allowedOrigins: [] }), false);
  assert.equal(isAllowedOrigin(req, { trustProxy: true, allowedOrigins: [] }), true);
});

test('resolveConfinedPath confines child paths and blocks traversal, NUL bytes, and sibling-prefix escapes', () => {
  const base = '/tmp/pexip-recordings';
  assert.equal(resolveConfinedPath(base, 'rec-1', 'main.mp4'), resolve(base, 'rec-1', 'main.mp4'));
  assert.equal(resolveConfinedPath(base, '../etc/passwd'), null);
  assert.equal(resolveConfinedPath(base, '../pexip-recordings-evil/secret.txt'), null);
  assert.equal(resolveConfinedPath(base, 'rec-1', '../../etc/shadow'), null);
  assert.equal(resolveConfinedPath(base, 'rec-1\0.mp4'), null);
  assert.equal(resolveConfinedPath(base, '.'), null);
});

test('sanitizeErrorMessage redacts filesystem/stack leaks on 5xx while preserving safe operational messages', () => {
  assert.equal(
    sanitizeErrorMessage(502, 'ENOENT: no such file or directory, open \'/var/lib/pexip/secret.json\''),
    'Lỗi kết nối hoặc xử lý phía máy chủ',
  );
  assert.equal(
    sanitizeErrorMessage(500, 'TypeError: Cannot read properties of undefined'),
    'Lỗi kết nối hoặc xử lý phía máy chủ',
  );
  assert.equal(
    sanitizeErrorMessage(502, 'Không thể kết nối tới Pexip Management Node'),
    'Không thể kết nối tới Pexip Management Node',
  );
  assert.equal(sanitizeErrorMessage(400, 'Thiếu conferenceId'), 'Thiếu conferenceId');
});

test('sendJson sets X-Content-Type-Options: nosniff and Cache-Control: no-store', () => {
  let statusCode = 0;
  let headers: Record<string, string> = {};
  let body = '';
  const mockRes = {
    writeHead(status: number, hdrs: Record<string, string>) {
      statusCode = status;
      headers = hdrs;
    },
    end(data: string) {
      body = data;
    },
  } as unknown as http.ServerResponse;

  sendJson(mockRes, 200, { ok: true });
  assert.equal(statusCode, 200);
  assert.equal(headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(headers['Cache-Control'], 'no-store');
  assert.equal(body, '{"ok":true}');
});

test('negotiateEncoding prefers Brotli over Gzip and honors q=0 opt-out', () => {
  assert.equal(negotiateEncoding('gzip, deflate, br'), 'br');
  assert.equal(negotiateEncoding('gzip, deflate'), 'gzip');
  assert.equal(negotiateEncoding('br;q=0, gzip;q=1'), 'gzip');
  assert.equal(negotiateEncoding('br;q=0, gzip;q=0'), null);
  assert.equal(negotiateEncoding(undefined), null);
});

test('JsonFileRepository coalesces burst mutations and flushes all updates cleanly on waitForPendingWrites', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pexip-repo-perf-'));
  try {
    const file = join(dir, 'store.json');
    const repo = new JsonFileRepository(file, 200);
    for (let i = 0; i < 10; i++) {
      repo.upsertGroup({ id: `grp-${i}`, name: `Phòng ban ${i}` });
    }
    await repo.waitForPendingWrites();
    const persisted = JSON.parse(readFileSync(file, 'utf8')) as { addressGroups: { id: string }[] };
    for (let i = 0; i < 10; i++) {
      assert.ok(persisted.addressGroups.some((g) => g.id === `grp-${i}`));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
