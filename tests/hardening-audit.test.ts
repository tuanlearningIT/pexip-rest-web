import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import type http from 'node:http';
import { readJsonBody, readJsonPayload } from '../shared/node/http.ts';
import { isAllowedOrigin } from '../server/src/http/originPolicy.ts';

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
