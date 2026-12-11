// Nhóm route cụm Pexip, health node TCP, QoS và Monitor Ticket.

import { probeTcpPort } from '../../../../shared/node/net.ts';
import type { OpsState } from '../../application/opsState.ts';
import { BadRequestError } from '../../domain/errors.ts';
import type { ApiRouter } from '../router.ts';

const ALLOWED_HEALTH_PORTS = new Set([80, 443, 8443]);
const MAX_HEALTH_HOSTS = 32;

export function registerClusterRoutes(router: ApiRouter, state: OpsState) {
  router.route('GET', '/api/health/nodes', 'console', async (c) => {
    const hostsParam = c.query.get('hosts') ?? '';
    const portParam = parseInt(c.query.get('port') ?? '443', 10);
    const port = ALLOWED_HEALTH_PORTS.has(portParam) ? portParam : 443;
    const hosts = Array.from(
      new Set(
        hostsParam
          .split(',')
          .map((h) => h.trim())
          .filter((h) => /^[a-zA-Z0-9._-]+$/.test(h) && state.isAllowedProxyNode(h)),
      ),
    ).slice(0, MAX_HEALTH_HOSTS);
    const results = await Promise.all(hosts.map((host) => probeTcpPort(host, port, 2500)));
    return { checkedAt: new Date().toISOString(), port, results };
  });

  router.route('GET', '/api/cluster/rooms', 'console', () => state.fetchClusterRoomsOverview());

  router.route('GET', '/api/cluster/locations', 'console', async () => ({
    locations: await state.listSystemLocations(),
  }));

  router.route('GET', '/api/cluster/custom-layouts', 'console', (c) =>
    state.fetchCustomLayouts(c.query.get('refresh') === '1'),
  );

  router.route('POST', '/api/cluster/qos', 'console', (c) => {
    const uuids = Array.isArray(c.body.participantUuids)
      ? (c.body.participantUuids as unknown[]).filter((x): x is string => typeof x === 'string')
      : [];
    return state.fetchConferenceQos(uuids);
  });

  router.postConsole('/api/monitor/ticket', (_, b) => {
    if (typeof b.conferenceId !== 'string') throw new BadRequestError('Thiếu conferenceId');
    return state.monitorTicket(b.conferenceId, b.role === 'guest' ? 'guest' : 'host');
  });
}
