import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';

const tempDir = mkdtempSync(join(tmpdir(), 'pexip-auth-test-'));
process.env.DATA_DIR = tempDir;
process.env.ADMIN_INITIAL_PASSWORD = 'TestPassword123!';
process.env.AUTH_DISABLED = 'false';

after(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

test('sessionCookie sets SameSite=None; Secure on HTTPS and SameSite=Lax on HTTP', async () => {
  const { sessionCookie, sessionToken, SESSION_COOKIE } = await import(
    '../server/src/application/auth/cookie.ts'
  );

  const httpsCookie = sessionCookie('tok_123', 3600, true);
  assert.match(httpsCookie, new RegExp(`^${SESSION_COOKIE}=tok_123;`));
  assert.match(httpsCookie, /HttpOnly/);
  assert.match(httpsCookie, /SameSite=None/);
  assert.match(httpsCookie, /Secure/);
  assert.match(httpsCookie, /Partitioned/);

  const httpCookie = sessionCookie('tok_123', 3600, false);
  assert.match(httpCookie, /SameSite=Lax/);
  assert.doesNotMatch(httpCookie, /Secure/);
  assert.doesNotMatch(httpCookie, /Partitioned/);

  assert.equal(sessionToken(`foo=1; ${SESSION_COOKIE}=tok_123; bar=2`), 'tok_123');
  assert.equal(sessionToken(undefined), undefined);
});

test('Auth initializes admin user, authenticates, resolves session, and logs out', async () => {
  const { Auth } = await import('../server/src/application/auth/authService.ts');
  const auth = new Auth();
  await auth.init();

  assert.equal(auth.isDisabled(), false);

  const { session, user } = await auth.login('admin', 'TestPassword123!', '127.0.0.1');
  assert.equal(user.username, 'admin');
  assert.equal(user.role, 'admin');
  assert.ok(session.token.length > 10);

  const resolved = auth.resolve(session.token);
  assert.equal(resolved?.username, 'admin');

  await assert.rejects(() => auth.login('admin', 'WrongPass!', '127.0.0.1'));

  auth.logout(session.token);
  assert.equal(auth.resolve(session.token), null);
  await auth.flush();
});

test('Auth persists active sessions to sessions.json and restores them across restart', async () => {
  const { Auth } = await import('../server/src/application/auth/authService.ts');
  const auth1 = new Auth();
  await auth1.init();

  const { session } = await auth1.login('admin', 'TestPassword123!', '127.0.0.1');
  await auth1.flush();

  const auth2 = new Auth();
  await auth2.init();
  const restored = auth2.resolve(session.token);
  assert.equal(restored?.username, 'admin');
  assert.equal(restored?.role, 'admin');

  auth2.logout(session.token);
  await auth2.flush();

  const auth3 = new Auth();
  await auth3.init();
  assert.equal(auth3.resolve(session.token), null);
});

