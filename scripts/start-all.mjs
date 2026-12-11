// Khởi chạy đồng thời Recorder (Dual-Stream SIP/RTP) + Backend Web (server/) trong 1 cửa sổ terminal duy nhất.
// Nhấn Ctrl+C để dừng gọn cả 2 dịch vụ mà không để kẹt cổng.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const serverDir = join(rootDir, 'server');
const recorderDir = join(rootDir, 'recorder');

const serverEntry = join(serverDir, 'dist', 'server', 'src', 'server.js');
const recorderEntry = join(recorderDir, 'dist', 'recorder', 'src', 'main.js');
const rootEnv = join(rootDir, '.env');
const serverEnv = existsSync(join(serverDir, '.env')) ? join(serverDir, '.env') : rootEnv;
const recorderEnv = existsSync(join(recorderDir, '.env')) ? join(recorderDir, '.env') : rootEnv;

function hasRecorderToken(envPath) {
    if (!existsSync(envPath)) return false;
    try {
        return /^\s*RECORDER_API_TOKEN\s*=\s*\S+/m.test(readFileSync(envPath, 'utf8'));
    } catch {
        return false;
    }
}

if (!existsSync(serverEntry)) {
    console.error('[start-all] Chưa có bản build Backend (server/dist/...). Chạy "npm run build:all" trước.');
    process.exit(1);
}
if (!existsSync(serverEnv)) {
    console.error('[start-all] Thiếu file .env — sao chép từ .env.example ở thư mục gốc rồi cấu hình.');
    process.exit(1);
}

const useColor = process.stdout.isTTY;
const paint = (code, text) => (useColor ? `\x1b[${code}m${text}\x1b[0m` : text);

const children = [];
let shuttingDown = false;

function pipeLines(stream, prefix, isErr = false) {
    if (!stream) return;
    let buf = '';
    stream.on('data', (chunk) => {
        buf += chunk.toString('utf8');
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() ?? '';
        for (const line of lines) {
            if (!line) continue;
            (isErr ? console.error : console.log)(`${prefix} ${line}`);
        }
    });
    stream.on('end', () => {
        if (buf.trim()) (isErr ? console.error : console.log)(`${prefix} ${buf}`);
    });
}

function launch(name, colorCode, cwd, entryRelPath, envFilePath) {
    const tag = paint(colorCode, `[${name.padEnd(8)}]`);
    const args = envFilePath && existsSync(envFilePath) ? [`--env-file=${envFilePath}`, entryRelPath] : [entryRelPath];
    const child = spawn(process.execPath, args, {
        cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
    });
    children.push({ name, child });
    pipeLines(child.stdout, tag, false);
    pipeLines(child.stderr, tag, true);

    child.on('error', (err) => {
        console.error(`${tag} Không khởi chạy được tiến trình: ${err.message}`);
    });

    child.on('exit', (code, signal) => {
        if (shuttingDown) return;
        const reason = signal ? `signal ${signal}` : `mã ${code ?? 0}`;
        console.error(`${tag} Tiến trình đã dừng (${reason}).`);
        if (name === 'server') {
            shutdown(code ?? 1);
        }
    });

    return child;
}

function shutdown(exitCode = 0) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log('\n[start-all] Đang dừng toàn bộ dịch vụ (server + recorder)...');
    for (const { child } of children) {
        if (!child.killed && child.exitCode === null) {
            child.kill('SIGTERM');
        }
    }
    const forceTimer = setTimeout(() => {
        for (const { child } of children) {
            if (child.exitCode === null && child.signalCode === null) {
                if (process.platform === 'win32' && child.pid) {
                    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
                        stdio: 'ignore',
                        windowsHide: true,
                    });
                } else {
                    child.kill('SIGKILL');
                }
            }
        }
        process.exit(exitCode);
    }, 25000);
    forceTimer.unref();

    Promise.all(
        children.map(
            ({ child }) =>
                new Promise((res) => {
                    if (child.exitCode !== null) return res(undefined);
                    child.once('exit', () => res(undefined));
                    child.once('error', () => res(undefined));
                })
        )
    ).then(() => {
        clearTimeout(forceTimer);
        process.exit(exitCode);
    });
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

// 1. Khởi chạy Recorder trước (nếu đã cấu hình RECORDER_API_TOKEN & đã build)
if (hasRecorderToken(recorderEnv) && existsSync(recorderEntry)) {
    launch('recorder', '35', recorderDir, 'dist/recorder/src/main.js', recorderEnv);
} else if (!hasRecorderToken(recorderEnv)) {
    console.log(paint('33', '[recorder]') + ' Bỏ qua (chưa cấu hình RECORDER_API_TOKEN trong .env — chỉ chạy Backend + Web).');
} else {
    console.log(paint('33', '[recorder]') + ' Chưa build recorder — chạy "npm run build:recorder" để bật ghi hình.');
}

// 2. Khởi chạy Backend + Web Production sau 350ms để Recorder mở cổng :8090 trước
setTimeout(() => {
    if (!shuttingDown) {
        launch('server', '36', serverDir, 'dist/server/src/server.js', serverEnv);
    }
}, 350);
