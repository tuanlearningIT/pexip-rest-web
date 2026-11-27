// Điều khiển stream recorder của Wowza Streaming Engine qua REST API (cổng 8087, HTTP Digest).

import { createHash, randomBytes } from 'node:crypto';
import { config } from '../../config.ts';
import { rawRequest, parseJson } from '../pexip/https.ts';

const md5 = (s: string) => createHash('md5').update(s).digest('hex');

function digestHeader(challenge: string, method: string, uri: string, user: string, pass: string): string {
  const p: Record<string, string> = {};
  for (const m of challenge.replace(/^Digest\s+/i, '').matchAll(/(\w+)=(?:"([^"]*)"|([^,\s]*))/g)) p[m[1]] = m[2] ?? m[3];
  const nc = '00000001';
  const cnonce = randomBytes(8).toString('hex');
  const ha1 = md5(`${user}:${p.realm}:${pass}`);
  const ha2 = md5(`${method}:${uri}`);
  const qop = p.qop?.split(',').map((x) => x.trim()).includes('auth') ? 'auth' : undefined;
  const response = qop ? md5(`${ha1}:${p.nonce}:${nc}:${cnonce}:${qop}:${ha2}`) : md5(`${ha1}:${p.nonce}:${ha2}`);
  return [
    `Digest username="${user}"`, `realm="${p.realm}"`, `nonce="${p.nonce}"`, `uri="${uri}"`,
    `response="${response}"`, p.opaque ? `opaque="${p.opaque}"` : '', qop ? `qop=${qop}, nc=${nc}, cnonce="${cnonce}"` : '',
  ].filter(Boolean).join(', ');
}

async function call(method: string, path: string, body?: unknown) {
  const w = config.wowza;
  const url = `${w.restUrl}${path}`;
  const uri = new URL(url).pathname;
  const headers: Record<string, string> = { Accept: 'application/json; charset=utf-8', 'Content-Type': 'application/json; charset=utf-8' };
  const data = body !== undefined ? JSON.stringify(body) : undefined;
  let r = await rawRequest(url, { method, headers, body: data });
  const challenge = r.headers['www-authenticate'];
  if (r.status === 401 && typeof challenge === 'string' && w.username) {
    r = await rawRequest(url, {
      method,
      headers: { ...headers, Authorization: digestHeader(challenge, method, uri, w.username, w.password) },
      body: data,
    });
  }
  return parseJson<{ success?: boolean; message?: string }>(r, `Wowza ${method} ${uri}`);
}

const recorderPath = (stream: string) =>
  `/v2/servers/_defaultServer_/vhosts/_defaultVHost_/applications/${encodeURIComponent(config.wowza.application)}/instances/_definst_/streamrecorders/${encodeURIComponent(stream)}`;

export const wowza = {
  enabled: () => !!config.wowza.restUrl,

  async startRecorder(stream: string) {
    const r = await call('POST', recorderPath(stream), {
      instanceName: '_definst_',
      recorderName: stream,
      recorderState: 'Waiting for stream',
      defaultRecorder: false,
      segmentationType: 'None',
      outputPath: '',
      baseFile: `${stream}.mp4`,
      fileFormat: 'MP4',
      fileVersionDelegateName: 'com.wowza.wms.livestreamrecord.manager.StreamRecorderFileVersionDelegate',
      fileTemplate: '${BaseFileName}_${RecordingStartTime}_${SegmentNumber}',
      segmentDuration: 0,
      segmentSize: 0,
      segmentSchedule: '',
      recordData: true,
      startOnKeyFrame: true,
      option: 'Version existing file',
      moveFirstVideoFrameToZero: true,
    });
    if (r.success === false) throw new Error(`Wowza: ${r.message}`);
  },

  async stopRecorder(stream: string) {
    const r = await call('PUT', `${recorderPath(stream)}/actions/stopRecording`);
    if (r.success === false) throw new Error(`Wowza: ${r.message}`);
  },

  rtmpUrl: (stream: string) => `${config.wowza.rtmpBase.replace(/\/$/, '')}/${stream}`,
};
