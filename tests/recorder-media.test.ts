import assert from 'node:assert/strict';
import test from 'node:test';

process.env.RECORDER_API_TOKEN = 'test-recorder-token-12345';
process.env.ALLOW_EXTERNAL_AI = 'false';

test('SIP parseMessage and StreamFramer parse compact headers and drop oversized bodies safely', async () => {
  const { parseMessage, StreamFramer } = await import('../recorder/src/sip/message.ts');
  const raw =
    'INVITE sip:rec@10.0.0.5 SIP/2.0\r\n' +
    'v: SIP/2.0/TCP 10.0.0.2:5060\r\n' +
    'f: <sip:room@10.0.0.2>;tag=abc\r\n' +
    't: <sip:rec@10.0.0.5>\r\n' +
    'i: call-123\r\n' +
    'CSeq: 1 INVITE\r\n' +
    'l: 5\r\n\r\n' +
    'hello';

  const parsed = parseMessage(raw);
  assert.equal(parsed.isRequest, true);
  assert.equal(parsed.method, 'INVITE');
  assert.equal(parsed.body, 'hello');
  assert.ok(parsed.headers.some(([k, v]) => k === 'call-id' && v === 'call-123'));

  const received: string[] = [];
  const framer = new StreamFramer((msg) => received.push(msg));
  framer.push(Buffer.from(raw.slice(0, 20)));
  assert.equal(received.length, 0);
  framer.push(Buffer.from(raw.slice(20)));
  assert.equal(received.length, 1);

  // Oversized Content-Length should be dropped without crashing or emitting
  const huge = 'INVITE sip:x@10.0.0.5 SIP/2.0\r\nContent-Length: 99999999\r\n\r\nbody';
  framer.push(Buffer.from(huge));
  assert.equal(received.length, 1);
});

test('h264HasKeyframe detects IDR/SPS/FU-A/STAP-A and handles malformed STAP-A without crashing', async () => {
  const { h264HasKeyframe } = await import('../recorder/src/media/rtp.ts');

  // Single NAL IDR (type 5) and SPS (type 7)
  assert.equal(h264HasKeyframe(Buffer.from([0x65, 0x88])), true);
  assert.equal(h264HasKeyframe(Buffer.from([0x67, 0x42])), true);
  assert.equal(h264HasKeyframe(Buffer.from([0x41, 0x9a])), false);

  // FU-A start of IDR (type 28, S=1, nal=5)
  assert.equal(h264HasKeyframe(Buffer.from([0x7c, 0x85, 0x00])), true);
  // FU-A continuation (S=0) -> false
  assert.equal(h264HasKeyframe(Buffer.from([0x7c, 0x05, 0x00])), false);

  // Valid STAP-A (type 24) containing non-keyframe + SPS (type 7)
  const validStapA = Buffer.from([
    0x78, // STAP-A (24)
    0x00, 0x02, 0x41, 0x00, // 2-byte non-IDR
    0x00, 0x02, 0x67, 0x42, // 2-byte SPS
  ]);
  assert.equal(h264HasKeyframe(validStapA), true);

  // Malformed STAP-A with zero-length NALU (must break safely, no infinite loop!)
  const zeroLenStapA = Buffer.from([0x78, 0x00, 0x00, 0x65, 0x00]);
  assert.equal(h264HasKeyframe(zeroLenStapA), false);

  // Malformed STAP-A with out-of-bounds length
  const oobStapA = Buffer.from([0x78, 0x00, 0x50, 0x65, 0x00]);
  assert.equal(h264HasKeyframe(oobStapA), false);
});

test('isAllowedRtpSource blocks spoofed RTP IPs and accepts expected SDP peer or allowlist', async () => {
  const { isAllowedRtpSource } = await import('../recorder/src/media/rtp.ts');
  assert.equal(isAllowedRtpSource('10.10.1.5', '10.10.1.5', []), true);
  assert.equal(isAllowedRtpSource('::ffff:10.10.1.5', '10.10.1.5', []), true);
  assert.equal(isAllowedRtpSource('198.51.100.99', '10.10.1.5', []), false);
  assert.equal(isAllowedRtpSource('10.10.1.9', '10.10.1.5', ['10.10.1.9']), true);
  assert.equal(isAllowedRtpSource('10.10.1.8', '10.10.1.5', ['10.10.1.9']), false);
});

test('internalOnly blocks public IPs and DNS rebinding attacks while allowing RFC1918/loopback', async () => {
  const { assertInternalResolved, isInternalIp, isInternalUrl } = await import(
    '../recorder/src/transcript/internalOnly.ts'
  );
  assert.equal(isInternalIp('127.0.0.1'), true);
  assert.equal(isInternalIp('192.168.1.50'), true);
  assert.equal(isInternalIp('10.2.3.4'), true);
  assert.equal(isInternalIp('172.16.5.1'), true);
  assert.equal(isInternalIp('::1'), true);
  assert.equal(isInternalIp('8.8.8.8'), false);
  assert.equal(isInternalIp('1.1.1.1'), false);

  assert.equal(isInternalUrl('http://whisper.internal:8000/v1'), true);
  assert.equal(isInternalUrl('https://api.openai.com/v1'), false);

  // Mock DNS resolving an internal-looking .local hostname to a public IP (DNS rebinding)
  await assert.rejects(
    () =>
      assertInternalResolved('http://rebind.local:8080/v1', 'Whisper', async () => [
        { address: '8.8.8.8' },
      ]),
    /ngoài mạng nội bộ/i,
  );

  // Mock DNS resolving cleanly to LAN IP
  await assert.doesNotReject(() =>
    assertInternalResolved('http://whisper.local:8080/v1', 'Whisper', async () => [
      { address: '192.168.1.50' },
    ]),
  );
});
