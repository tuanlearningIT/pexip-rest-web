// Nhóm route cụm Pexip, QoS và Monitor Ticket.

import type { OpsState } from '../../application/opsState.ts';
import { BadRequestError } from '../../domain/errors.ts';
import type { ApiRouter } from '../router.ts';

const MAX_QOS_UUIDS = 5000;

export function registerClusterRoutes(router: ApiRouter, state: OpsState) {
  router.route('GET', '/api/cluster/rooms', 'console', () => state.fetchClusterRoomsOverview());

  router.route('GET', '/api/cluster/locations', 'console', async () => ({
    locations: await state.listSystemLocations(),
  }));

  router.route('GET', '/api/cluster/custom-layouts', 'console', (c) =>
    state.fetchCustomLayouts(c.query.get('refresh') === '1'),
  );

  router.route('POST', '/api/cluster/qos', 'console', (c) => {
    const uuids = Array.isArray(c.body.participantUuids)
      ? (c.body.participantUuids as unknown[])
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0 && x.length <= 128)
          .map((x) => x.trim())
          .slice(0, MAX_QOS_UUIDS)
      : [];
    return state.fetchConferenceQos(uuids);
  });

  router.postConsole('/api/monitor/ticket', (_, b) => {
    if (typeof b.conferenceId !== 'string') throw new BadRequestError('Thiếu conferenceId');
    return state.monitorTicket(b.conferenceId, b.role === 'guest' ? 'guest' : 'host');
  });
}
