// Ánh xạ lớp lỗi Domain/App/HTTP sang mã trạng thái HTTP nhất quán (giữ 100% tương thích ngược).

import type http from 'node:http';
import { HttpBodyError, sendJson } from '../../../shared/node/http.ts';
import { AuthError, BadRequestError, OpsError, RecorderError } from '../domain/errors.ts';

export function mapErrorStatus(e: unknown): number {
  if (e instanceof AuthError) return e.status;
  if (e instanceof RecorderError) return e.status;
  if (e instanceof HttpBodyError) return e.status === 413 ? 400 : e.status;
  if (e instanceof BadRequestError || e instanceof OpsError) return 400;
  return 502;
}

const INTERNAL_LEAK_RE =
  /(?:\/[a-zA-Z0-9._-]+\/[a-zA-Z0-9._/-]+|[A-Za-z]:\\|ENOENT|EACCES|EPERM|EISDIR|SyntaxError:|TypeError:|ReferenceError:|\bat\s+\S+\s+\()/;

export function sanitizeErrorMessage(status: number, message: string | undefined): string {
  const clean = (message ?? '').trim();
  if (!clean) return status >= 500 ? 'Lỗi kết nối dịch vụ nội bộ' : 'Yêu cầu không hợp lệ';
  if (status >= 500 && INTERNAL_LEAK_RE.test(clean)) {
    return 'Lỗi kết nối hoặc xử lý phía máy chủ';
  }
  return clean.slice(0, 300);
}

export function handleHttpError(req: http.IncomingMessage, res: http.ServerResponse, path: string, e: unknown): void {
  const err = e as Error;
  const status = mapErrorStatus(e);
  if (status === 502) console.error(`[${req.method} ${path}]`, err?.stack ?? err?.message ?? e);
  if (!res.headersSent) sendJson(res, status, { message: sanitizeErrorMessage(status, err?.message) });
}
