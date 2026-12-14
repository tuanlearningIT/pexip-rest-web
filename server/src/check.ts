// Kiểm tra kết nối tới Pexip & Recorder theo từng bước: npm run check

import { buildSystemConfigSummary } from './application/systemDiagnosticsService.ts';
import { config } from './config.ts';
import { recorder } from './infra/gateways/recorderClient.ts';
import { rawRequest } from './infra/pexip/https.ts';
import { loadPrivateKey } from './infra/pexip/key.ts';
import { mgmt } from './infra/pexip/mgmt.ts';

const ok = (s: string) => console.log(`  [OK]   ${s}`);
const warn = (s: string) => console.log(`  [CẢNH BÁO] ${s}`);
const bad = (s: string) => console.log(`  [LỖI]  ${s}`);
const info = (s: string) => console.log(`         ${s}`);
let failed = false;

async function step(name: string, fn: () => Promise<string | void>) {
  try {
    const r = await fn();
    ok(`${name}${r ? `: ${r}` : ''}`);
    return true;
  } catch (e) {
    failed = true;
    const err = e as Error & { code?: string; cause?: { code?: string } };
    bad(`${name}: ${err.message}`);
    const code = err.code ?? err.cause?.code ?? '';
    if (/CERT|SELF_SIGNED|ALTNAME|UNABLE_TO/.test(code + err.message)) {
      info('→ Chứng chỉ TLS không tin cậy / không khớp IP: đặt PEXIP_VERIFY_TLS=false (lab) hoặc PEXIP_CA_FILE.');
    }
    if (/ECONNREFUSED|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|Hết thời gian/.test(code + err.message)) {
      info('→ Không tới được máy chủ: kiểm tra mạng / firewall tới cổng 443.');
    }
    return false;
  }
}

console.log(`Pexip: ${config.pexip.scheme}://${config.pexip.host || '(chưa đặt)'}  (auth: ${config.pexip.authMode}, verify TLS: ${config.pexip.verifyTls}, PORT: ${config.port})`);
console.log(`Thư mục chạy: ${process.cwd()}\n`);

if (!config.pexip.host) {
  bad('Chưa đặt PEXIP_HOST trong .env');
  process.exit(1);
}

const reach = await step('1. Kết nối tới Management Node', async () => {
  const r = await rawRequest(`${config.pexip.scheme}://${config.pexip.host}/admin/login/`, { timeoutMs: 8000 });
  return `HTTP ${r.status}`;
});

if (config.pexip.authMode === 'oauth2') {
  await step('2. Đọc Private key OAuth2', async () => {
    const k = loadPrivateKey(config.pexip.oauthPrivateKey);
    return `${k.asymmetricKeyType}/${k.asymmetricKeyDetails?.namedCurve}`;
  });
  if (!config.pexip.oauthClientId) { failed = true; bad('   Chưa đặt PEXIP_OAUTH2_CLIENT_ID'); }
} else {
  if (!config.pexip.username) {
    failed = true;
    bad('2. Chưa đặt PEXIP_USERNAME trong .env');
  } else if (!config.pexip.password) {
    failed = true;
    bad(`2. PEXIP_PASSWORD đang TRỐNG (tài khoản "${config.pexip.username}") — kiểm tra xem có dòng "PEXIP_PASSWORD=" rỗng nằm phía dưới ghi đè trong .env không!`);
  } else {
    ok(`2. Basic auth với tài khoản "${config.pexip.username}" (mật khẩu dài ${config.pexip.password.length} ký tự)`);
  }
}

if (reach) {
  await step('3. Xác thực + đọc trạng thái cuộc họp', async () => {
    const confs = await mgmt.list<{ name: string }>('/api/admin/status/v1/conference/');
    return `${confs.length} cuộc họp${confs.length ? ` (${confs.map((c) => c.name).join(', ')})` : ''}`;
  });
  await step('4. Đọc Conferencing Node', async () => {
    const w = await mgmt.list<{ name: string; system_location?: string }>('/api/admin/status/v1/worker_vm/');
    return w.map((x) => `${x.name}@${x.system_location}`).join(', ');
  });
  await step('5. Đọc cấu hình VMR', async () => {
    const c = await mgmt.list<{ name: string }>('/api/admin/configuration/v1/conference/');
    return c.map((x) => x.name).join(', ') || '(chưa có VMR)';
  });
}

if (recorder.enabled()) {
  const tok = config.recorder.token;
  info(`   Recorder URL = ${config.recorder.url} | API Token: đã cấu hình (${tok.length} ký tự)`);
  await step('6. Kết nối máy chủ Dual-Stream Recorder', async () => {
    const h = await recorder.health();
    return `OK (trống ${h.freePercent}% đĩa, ${h.activeSessions.length} phiên đang ghi)`;
  });
} else {
  info(`6. Chưa cấu hình đủ RECORDER_URL ("${config.recorder.url}") / RECORDER_API_TOKEN (dài ${config.recorder.token.length} ký tự).`);
}

const summary = buildSystemConfigSummary();
const nonInfoAdvisories = summary.advisories.filter((a) => a.level !== 'info');
if (nonInfoAdvisories.length > 0) {
  console.log('\nLưu ý cấu hình môi trường:');
  for (const adv of nonInfoAdvisories) {
    (adv.level === 'error' ? bad : warn)(`${adv.title} — ${adv.detail}`);
  }
} else {
  ok(`7. Đồng bộ cổng (${summary.network.port}) & chính sách AI nội bộ (${summary.securityAndAi.allowExternalAi ? 'mở ngoài' : 'chỉ nội bộ'})`);
}

console.log(failed ? '\nCòn lỗi — sửa theo gợi ý rồi chạy lại "npm run check".' : '\nMọi bước đều OK — chạy "npm start".');
process.exit(failed ? 1 : 0);
