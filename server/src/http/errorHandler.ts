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

export function handleHttpError(req: http.IncomingMessage, res: http.ServerResponse, path: string, e: unknown): void {
  const err = e as Error;
  const status = mapErrorStatus(e);
  if (status === 502) console.error(`[${req.method} ${path}]`, err.message);
  if (!res.headersSent) sendJson(res, status, { message: err.message });
}
