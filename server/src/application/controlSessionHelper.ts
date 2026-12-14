// Helper dùng chung để thu hồi phiên Ops Control (Client REST API + fallback Management API).

import { CONTROL_CALL_TAG } from '../../../shared/constants.ts';
import type { PexParticipant } from '../domain/pexipMapping.ts';
import type { ControlSessions } from '../infra/pexip/clientApi.ts';
import { mgmt } from '../infra/pexip/mgmt.ts';

export interface ControlDropTarget {
  id: string;
  alias: string;
  name: string;
}

/**
 * Thu hồi ControlSession trên bộ nhớ; nếu không còn token (vd: sau restart),
 * tìm participant mang CONTROL_CALL_TAG trong livePex và ngắt qua Management API.
 * Trả về true nếu đã thực hiện fallback disconnect qua Management API.
 */
export async function dropControlSessionForConference(
  sessions: ControlSessions,
  livePex: Iterable<PexParticipant>,
  target: ControlDropTarget,
  extraAlias?: string,
): Promise<boolean> {
  const drops: Array<Promise<boolean>> = [
    sessions.drop(target.id),
    sessions.dropByAlias(target.alias),
    sessions.dropByAlias(target.name),
  ];
  if (extraAlias) drops.push(sessions.dropByAlias(extraAlias));
  const results = await Promise.all(drops);
  if (results.some(Boolean)) return false;

  let disconnectedAny = false;
  for (const p of livePex) {
    if (p.conference === target.name && p.call_tag?.trim().toLowerCase() === CONTROL_CALL_TAG) {
      await mgmt.command('participant/disconnect', { participant_id: p.id }).catch(() => {});
      disconnectedAny = true;
    }
  }
  return disconnectedAny;
}
