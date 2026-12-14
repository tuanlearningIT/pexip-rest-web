import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildZipArchive } from '../server/src/infra/zip/buildZip.ts';
import { extractCustomLayoutsFromZip, isZipBuffer } from '../server/src/infra/zip/extractCustomLayouts.ts';
import { DiskBrandingLogoStore } from '../server/src/infra/storage/brandingStorage.ts';
import { wrapBannerLinesForPexip } from '../src/features/ops-toolbar/useBannerTicker.ts';

process.env.RECORDER_API_TOKEN ||= 'test-recorder-token-12345';

test('buildZipArchive produces valid PKZIP readable by extractCustomLayoutsFromZip', () => {
  const layoutJson = JSON.stringify({
    name: 'gov_1_plus_9',
    modes: [
      {
        grid_size: [4, 4],
        constraints: { min_slots: 1, max_slots: 10 },
        slots: [{ start_x: 0, start_y: 0, width: 3, is_speaker_slot: true }],
      },
    ],
  });
  const zipBuf = buildZipArchive([
    { name: 'themeconfig.json', data: Buffer.from('{"theme_version":2}', 'utf8') },
    { name: 'custom_layout_gov.json', data: Buffer.from(layoutJson, 'utf8') },
  ]);

  assert.equal(isZipBuffer(zipBuf), true);
  const parsed = extractCustomLayoutsFromZip(zipBuf, 'GovTheme');
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].name, 'gov_1_plus_9');
  assert.equal(parsed[0].themeName, 'GovTheme');
});

test('DiskBrandingLogoStore saves and resolves custom background images up to 2MB', () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'pexip-branding-'));
  try {
    const store = new DiskBrandingLogoStore(tempDir);
    const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
    const dataUrl = `data:image/jpeg;base64,${fakeJpeg.toString('base64')}`;
    const url = store.saveBackgroundDataUrl(dataUrl);

    assert.match(url, /^\/api\/branding\/logo\/background\.jpg\?v=\d+$/);
    assert.ok(store.resolveLogoPath('background.jpg'));
    assert.equal(store.resolveLogoPath('../background.jpg'), null);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('wrapBannerLinesForPexip splits long announcements cleanly by word boundary', () => {
  const text = 'Cuộc họp giao ban trực tuyến toàn quốc đang được ghi hình vui lòng tắt micro khi chưa phát biểu';
  const wrapped = wrapBannerLinesForPexip(text, 38);
  const lines = wrapped.split('\n');

  assert.ok(lines.length >= 2);
  for (const line of lines) {
    assert.ok(line.length <= 38, `Line exceeded limit: "${line}"`);
  }
  assert.equal(lines.join(' '), text);
});

test('RecorderSession.finalize invokes composite builder and deduplicates totalSize', async () => {
  const { RecorderSession } = await import('../recorder/src/domain/recorderSession.ts');
  const sessionId = `test-comp-${Date.now()}`;
  const session = new RecorderSession(
    {
      id: sessionId,
      conferenceName: 'room-hq',
      title: 'Họp thử ghép file',
      description: '',
      startedBy: 'admin',
      createdAt: Date.now(),
      endedAt: null,
      state: 'recording',
      segments: [],
      totalSize: 0,
      durationSec: 0,
      hasSlides: false,
    },
    10,
  );

  try {
    session.newSegment();
    await session.finalize(
      async (tsPath) => (tsPath.endsWith('-main.ts') ? { size: 12_000, durationSec: 30 } : null),
      async (_dir, info) => {
        info.combinedFile = info.segments[0].main;
      },
    );

    assert.equal(session.info.state, 'done');
    assert.equal(session.info.combinedFile?.name, 'seg-001-main.mp4');
    assert.equal(session.info.totalSize, 12_000);
  } finally {
    rmSync(session.dir, { recursive: true, force: true });
  }
});
