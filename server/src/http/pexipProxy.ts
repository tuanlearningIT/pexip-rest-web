// Unified Pexip Proxy (/api/pexip-proxy/:node/* & /api/monitor/proxy/:node/*)
// Hỗ trợ CẢ Client REST API v2 lẫn Streaming SSE (/events) + đồng bộ layout + Audit Log tự động.

import type http from 'node:http';
import path from 'node:path';
import { PEXIP_OPS_CALL_TAG } from '../../../shared/constants.ts';
import { readBodyBuffer, sendJson } from '../../../shared/node/http.ts';
import { can, type UserInfo } from '../../../shared/recording.ts';
import { audit } from '../application/auditService.ts';
import type { OpsState } from '../application/opsState.ts';
import { config } from '../config.ts';
import { shouldAuditProxyAction } from '../domain/proxyPolicy.ts';
import { rawRequest, streamSseRequest } from '../infra/pexip/https.ts';
import { pexipSimulator } from '../infra/pexip/simulator.ts';

export async function handlePexipProxy(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  state: OpsState,
  user: UserInfo,
  node: string,
  rest: string,
  ip: string,
) {
  if (!state.isAllowedProxyNode(node)) {
    return sendJson(res, 403, { message: `Node ${node} không thuộc danh sách Pexip được phép` });
  }

  const qIdx = rest.indexOf('?');
  const rawPath = qIdx >= 0 ? rest.slice(0, qIdx) : rest;
  const queryPart = qIdx >= 0 ? rest.slice(qIdx) : '';
  if (rawPath.includes('\\') || /%2e|%2f|%5c/i.test(rawPath) || rawPath.split('/').includes('..')) {
    return sendJson(res, 400, { message: 'Đường dẫn proxy không hợp lệ' });
  }
  const pathOnly = path.posix.normalize(rawPath);
  const normalizedRest = `${pathOnly}${queryPart}`;

  const isClientApi = pathOnly.startsWith('/api/client/v2/');
  const isAdminApi = pathOnly.startsWith('/api/admin/');
  if (!isClientApi && !isAdminApi) {
    return sendJson(res, 403, { message: 'Chỉ cho phép chuyển tiếp Pexip Client API v2 hoặc Admin API' });
  }
  if (isAdminApi && !can(user.role, 'admin')) {
    return sendJson(res, 403, { message: 'Chỉ Quản trị hệ thống được gọi Admin API trực tiếp' });
  }

  const method = (req.method ?? 'GET').toUpperCase();
  const isSse =
    method === 'GET' &&
    (/(?:^|\/)events$/.test(pathOnly) || String(req.headers.accept ?? '').includes('text/event-stream'));

  const fwd: Record<string, string> = {};
  for (const h of ['content-type', 'token', 'pin', 'accept', 'authorization', 'last-event-id', 'cache-control']) {
    const v = req.headers[h];
    if (typeof v === 'string' && v.length > 0) fwd[h] = v;
  }

  const useSimNode = config.pexip.simulator && pexipSimulator.isSimulatorNode(node);
  const targetUrl = `${config.pexip.scheme}://${node}${normalizedRest}`;

  if (isSse) {
    if (useSimNode) {
      pexipSimulator.handleClientSse(normalizedRest, fwd, res);
      return;
    }
    try {
      await streamSseRequest(targetUrl, fwd, res);
    } catch (e) {
      if (!res.headersSent) {
        sendJson(res, 502, { message: `Lỗi mở luồng SSE tới ${node}: ${(e as Error).message}` });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
    return;
  }

  let body = method === 'GET' || method === 'HEAD' ? undefined : await readBodyBuffer(req);
  // Khi phòng đang ghi hình mà operator đổi layout qua proxy, tự giữ nguyên recording_indicator: true để không bị Pexip tắt mất icon REC
  if (method === 'POST' && isClientApi && body && pathOnly.endsWith('/transform_layout')) {
    const confMatch = pathOnly.match(/^\/api\/client\/v2\/conferences\/([^/]+)\/transform_layout$/);
    if (confMatch) {
      let confAlias = confMatch[1];
      try { confAlias = decodeURIComponent(confMatch[1]); } catch { /* ignore */ }
      const activeConf = state.findConference(confAlias);
      if (activeConf?.recording) {
        try {
          const parsed = JSON.parse(body.toString('utf8')) as { transforms?: Record<string, unknown> };
          if (parsed && typeof parsed === 'object' && parsed.transforms && parsed.transforms.recording_indicator === undefined) {
            parsed.transforms.recording_indicator = true;
            body = Buffer.from(JSON.stringify(parsed), 'utf8');
            fwd['content-length'] = String(body.length);
          }
        } catch { /* ignore */ }
      }
    }
  }
  // Khi chuyển điểm cầu sang phòng khác qua Client API, tự chuẩn hóa alias phòng đích và điền PIN phòng đích nếu chưa truyền
  let transferRequestInfo: { participantId: string; targetAlias: string } | null = null;
  if (method === 'POST' && isClientApi && body) {
    const txMatch = pathOnly.match(/^\/api\/client\/v2\/conferences\/[^/]+\/participants\/([^/]+)\/transfer$/);
    if (txMatch) {
      let participantId = txMatch[1];
      try { participantId = decodeURIComponent(txMatch[1]); } catch { /* ignore */ }
      try {
        const parsed = JSON.parse(body.toString('utf8')) as {
          conference_alias?: unknown;
          role?: unknown;
          pin?: unknown;
        };
        if (parsed && typeof parsed === 'object' && typeof parsed.conference_alias === 'string') {
          const rawTargetAlias = parsed.conference_alias;
          const target = state.resolveTransferTarget(rawTargetAlias);
          let mutated = false;
          if (target.alias && target.alias !== rawTargetAlias) {
            parsed.conference_alias = target.alias;
            mutated = true;
          }
          if (target.allowGuests === false && String(parsed.role ?? '').trim().toLowerCase() !== 'chair' && String(parsed.role ?? '').trim().toLowerCase() !== 'host') {
            parsed.role = 'chair';
            mutated = true;
          }
          const reqPin = typeof parsed.pin === 'string' ? parsed.pin : '';
          if (!reqPin) {
            const roleNorm = String(parsed.role ?? '').trim().toLowerCase();
            const inferredPin =
              roleNorm === 'chair' || roleNorm === 'host'
                ? (target.pin || '')
                : (target.guestPin || '');
            if (inferredPin) {
              parsed.pin = inferredPin;
              mutated = true;
            }
          }
          transferRequestInfo = { participantId, targetAlias: target.alias || rawTargetAlias };
          if (mutated) {
            body = Buffer.from(JSON.stringify(parsed), 'utf8');
            fwd['content-length'] = String(body.length);
          }
        }
      } catch { /* ignore */ }
    }
  }
  let r;
  try {
    if (useSimNode) {
      r = isAdminApi
        ? pexipSimulator.handleAdminRequest(
            method as 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
            normalizedRest,
            body,
          )
        : pexipSimulator.handleClientRequest(method, normalizedRest, fwd, body);
    } else {
      r = await rawRequest(targetUrl, { method, headers: fwd, body, maxBytes: 16 * 1024 * 1024 });
    }
  } catch (e) {
    const m = (e as NodeJS.ErrnoException).message;
    const code = (e as NodeJS.ErrnoException).code ?? '';
    const hint = /ALTNAME|certificate|SELF_SIGNED|UNABLE_TO_VERIFY|CERT_/i.test(`${code} ${m}`)
      ? `chứng chỉ của ${node} không được tin cậy — đặt PEXIP_VERIFY_TLS=false hoặc cấu hình PEXIP_CA_FILE`
      : /ECONNREFUSED/.test(code) ? `${node}:443 từ chối kết nối`
      : /ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|Hết thời gian/.test(`${code} ${m}`) ? `backend không tới được ${node}:443`
      : m;
    console.error(`[pexip-proxy] ${method} ${node}${pathOnly}: ${code} ${m}`);
    return sendJson(res, 502, { message: `Backend không gọi được Pexip Node ${node}: ${hint}` });
  }

  // Đồng bộ layout hiện tại sang state & tự động thu hồi Ops Control khi Meeting_Operator ngắt phiên
  if (method === 'POST' && isClientApi) {
    const confMatch = pathOnly.match(/^\/api\/client\/v2\/conferences\/([^/]+)(\/.*)$/);
    if (confMatch) {
      let confAlias = confMatch[1];
      try {
        confAlias = decodeURIComponent(confMatch[1]);
      } catch {
        /* giữ nguyên chuỗi gốc nếu percent-encoding không chuẩn */
      }
      const actionPath = confMatch[2];
      if (r.status >= 200 && r.status < 300) {
        if (actionPath === '/transform_layout' && body) {
          try {
            const parsed = JSON.parse(body.toString('utf8')) as { transforms?: { layout?: string } };
            if (parsed.transforms?.layout) state.noteProxyLayoutChange(confAlias, parsed.transforms.layout);
          } catch { /* ignore */ }
        } else if (actionPath === '/request_token' && body) {
          try {
            const reqJson = JSON.parse(body.toString('utf8')) as { call_tag?: string };
            if (reqJson.call_tag?.trim().toLowerCase() === PEXIP_OPS_CALL_TAG) {
              const resJson = JSON.parse(r.body.toString('utf8')) as {
                status?: string;
                result?: { token?: string; participant_uuid?: string };
              };
              if (resJson.status === 'success' && resJson.result?.token) {
                state.noteOperatorSessionOpened(
                  confAlias,
                  resJson.result.token,
                  resJson.result.participant_uuid ?? '',
                );
              }
            }
          } catch { /* ignore */ }
        } else if (transferRequestInfo) {
          try {
            const resJson = JSON.parse(r.body.toString('utf8')) as { status?: string; result?: unknown };
            if (resJson.status === 'success' && resJson.result !== false) {
              state.noteProxyParticipantTransferred(
                transferRequestInfo.participantId,
                transferRequestInfo.targetAlias,
              );
            }
          } catch {
            state.noteProxyParticipantTransferred(
              transferRequestInfo.participantId,
              transferRequestInfo.targetAlias,
            );
          }
        } else if (actionPath === '/refresh_token' && fwd['token']) {
          try {
            const resJson = JSON.parse(r.body.toString('utf8')) as {
              status?: string;
              result?: { token?: string };
            };
            if (resJson.status === 'success' && resJson.result?.token) {
              state.noteOperatorSessionRefreshed(confAlias, fwd['token'], resJson.result.token);
            }
          } catch { /* ignore */ }
        }
        if (shouldAuditProxyAction(actionPath)) {
          const cleanAction = actionPath.replace(/\/participants\/[^/]+/, '/participant').replace(/^\//, '').replace(/\//g, '.');
          const detail = body && body.length > 0 && body.length <= 500 ? body.toString('utf8') : undefined;
          audit({
            user: user.username,
            action: `console.${cleanAction}`,
            target: confAlias,
            detail: detail === '{}' ? undefined : detail,
            ip,
          });
        }
      }
      if (actionPath === '/release_token' && r.status < 500) {
        await state.noteOperatorSessionReleased(confAlias, fwd['token']).catch(() => {});
      }
    }
  }

  res.writeHead(r.status, {
    'Content-Type': String(r.headers['content-type'] ?? 'application/json'),
    'Cache-Control': 'no-store',
  });
  res.end(r.body);
}
