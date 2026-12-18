import type {
    ClusterRoomOverview,
    HttpMethod,
    ParticipantQosSummary,
    PexipActiveConference,
    PexipActiveParticipantStatus,
    PexipConfiguredConference,
    PexipMediaStreamStatus,
    PexipMgmtAuth,
    QosQualityLevel,
    RawPexipResponse,
} from '../types/pexip';
import { safeTrim } from '../utils/formatters';
import { sendRawPexipRequest } from './pexipTransport';

async function sendPexipManagementRequest(params: {
    auth: PexipMgmtAuth;
    method: HttpMethod;
    path: string;
    body?: unknown;
}): Promise<RawPexipResponse> {
    const { auth, method, path, body } = params;
    const normalizedPath = path.startsWith('/api/')
        ? path
        : `/api/admin/${path.replace(/^\/+/, '')}`;

    return sendRawPexipRequest({
        nodeAddress: auth.mgmtNode,
        conferenceAlias: '',
        basicAuth: { username: auth.username, password: auth.password },
        method,
        path: normalizedPath,
        body:
            body === undefined
                ? undefined
                : typeof body === 'string'
                    ? body
                    : JSON.stringify(body),
    });
}

async function listMgmtObjects<T>(
    auth: PexipMgmtAuth,
    path: string
): Promise<{ res: RawPexipResponse; objects: T[] }> {
    const res = await sendPexipManagementRequest({ auth, method: 'GET', path });
    const objects = res.isJson && Array.isArray(res.data.objects) ? (res.data.objects as T[]) : [];
    return { res, objects };
}

function extractConfiguredAliases(raw: PexipConfiguredConference['aliases']): string[] {
    if (!Array.isArray(raw)) return [];
    const result: string[] = [];
    for (const entry of raw) {
        if (typeof entry === 'string') {
            const trimmed = safeTrim(entry);
            if (trimmed && !trimmed.startsWith('/api/')) result.push(trimmed);
        } else if (entry && typeof entry === 'object' && typeof entry.alias === 'string') {
            const trimmed = safeTrim(entry.alias);
            if (trimmed) result.push(trimmed);
        }
    }
    return result;
}

const CONFIGURED_VMRS_CACHE_TTL_MS = 60_000;
const configuredVmrsCache = new Map<
    string,
    { objects: PexipConfiguredConference[]; cachedAt: number }
>();

export async function fetchClusterRoomsOverviewApi(
    auth: PexipMgmtAuth,
    options?: { bypassConfigCache?: boolean }
): Promise<{
    statusRes: RawPexipResponse;
    rooms: ClusterRoomOverview[];
    activeCount: number;
    totalParticipants: number;
}> {
    const cacheKey = `${safeTrim(auth.mgmtNode).toLowerCase()}::${safeTrim(auth.username)}`;
    const cachedConfig = !options?.bypassConfigCache ? configuredVmrsCache.get(cacheKey) : undefined;
    const hasFreshConfig = Boolean(
        cachedConfig && Date.now() - cachedConfig.cachedAt < CONFIGURED_VMRS_CACHE_TTL_MS
    );

    const [activeData, participantsData, configData] = await Promise.all([
        listMgmtObjects<PexipActiveConference>(auth, '/api/admin/status/v1/conference/?limit=500'),
        listMgmtObjects<PexipActiveParticipantStatus>(
            auth,
            '/api/admin/status/v1/participant/?limit=500'
        ),
        hasFreshConfig && cachedConfig
            ? Promise.resolve({ res: null, objects: cachedConfig.objects })
            : listMgmtObjects<PexipConfiguredConference>(
                  auth,
                  '/api/admin/configuration/v1/conference/?limit=500'
              ),
    ]);

    if (!hasFreshConfig && configData.res && configData.res.status >= 200 && configData.res.status < 300) {
        configuredVmrsCache.set(cacheKey, {
            objects: configData.objects,
            cachedAt: Date.now(),
        });
    }

    if (activeData.res.status < 200 || activeData.res.status >= 300) {
        return { statusRes: activeData.res, rooms: [], activeCount: 0, totalParticipants: 0 };
    }

    const participantCountByConf = new Map<string, number>();
    let totalParticipants = 0;

    for (const p of participantsData.objects) {
        const protocol = String(p.protocol ?? '').toLowerCase();
        const serviceType = String(p.service_type ?? '').toLowerCase();
        if (protocol === 'api' || serviceType === 'api') continue;
        const confName = safeTrim(p.conference);
        if (!confName) continue;
        participantCountByConf.set(confName, (participantCountByConf.get(confName) ?? 0) + 1);
        totalParticipants += 1;
    }

    const activeByName = new Map<string, PexipActiveConference>();
    for (const active of activeData.objects) {
        const name = safeTrim(active.name);
        if (name) activeByName.set(name, active);
    }

    const rooms: ClusterRoomOverview[] = [];
    const seenNames = new Set<string>();

    for (const cfg of configData.objects) {
        const name = safeTrim(cfg.name);
        if (!name) continue;
        seenNames.add(name);
        const aliases = extractConfiguredAliases(cfg.aliases);
        const active = activeByName.get(name);
        const participantCount = participantCountByConf.get(name) ?? 0;

        rooms.push({
            key: `cfg:${cfg.id}:${name}`,
            name,
            primaryAlias: aliases[0] || name,
            aliases,
            serviceType: active?.service_type || cfg.service_type || 'conference',
            isActive: Boolean(active) || participantCount > 0,
            participantCount,
            isLocked: Boolean(active?.is_locked),
            hostPin: typeof cfg.pin === 'string' ? cfg.pin : '',
            allowGuests: cfg.allow_guests !== false,
            defaultLayout: (safeTrim(cfg.host_view) || safeTrim(cfg.guest_view)) || undefined,
            startTime: active?.start_time,
        });
    }

    for (const active of activeData.objects) {
        const name = safeTrim(active.name);
        if (!name || seenNames.has(name)) continue;
        const participantCount = participantCountByConf.get(name) ?? 0;

        rooms.push({
            key: `active:${active.id ?? name}`,
            name,
            primaryAlias: name,
            aliases: [name],
            serviceType: active.service_type || 'conference',
            isActive: true,
            participantCount,
            isLocked: Boolean(active.is_locked),
            hostPin: '',
            allowGuests: true,
            startTime: active.start_time,
        });
    }

    rooms.sort((a, b) => {
        if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
        if (a.participantCount !== b.participantCount) return b.participantCount - a.participantCount;
        return a.name.localeCompare(b.name);
    });

    return {
        statusRes: activeData.res,
        rooms,
        activeCount: rooms.filter((r) => r.isActive).length,
        totalParticipants,
    };
}

function classifyPacketLoss(lossPct: number): QosQualityLevel {
    if (lossPct >= 10) return 'terrible';
    if (lossPct >= 3) return 'bad';
    if (lossPct >= 1) return 'ok';
    return 'good';
}

function extractParticipantIdFromStreamRef(ref?: unknown): string {
    const trimmed = safeTrim(ref);
    if (!trimmed) return '';
    const match = trimmed.match(/\/participant\/([^/]+)\/?$/);
    return match?.[1] ?? trimmed;
}

export async function fetchConferenceQosApi(
    auth: PexipMgmtAuth,
    participantUuids: string[]
): Promise<{
    res: RawPexipResponse;
    qosByUuid: Record<string, ParticipantQosSummary>;
}> {
    const [streamsData, participantsData] = await Promise.all([
        listMgmtObjects<PexipMediaStreamStatus>(auth, '/api/admin/status/v1/media_stream/?limit=500'),
        listMgmtObjects<PexipActiveParticipantStatus>(
            auth,
            '/api/admin/status/v1/participant/?limit=500'
        ),
    ]);

    if (streamsData.res.status < 200 || streamsData.res.status >= 300 || !streamsData.res.isJson) {
        return { res: streamsData.res, qosByUuid: {} };
    }

    const uuidByRef = new Map<string, string>();
    const targetSet = new Set(participantUuids.map((u) => safeTrim(u).toLowerCase()).filter(Boolean));
    for (const p of participantsData.objects) {
        const realUuid = safeTrim(p.uuid) || safeTrim(p.id);
        if (!realUuid) continue;
        if (targetSet.size > 0 && !targetSet.has(realUuid.toLowerCase())) continue;
        uuidByRef.set(realUuid.toLowerCase(), realUuid);
        if (p.id) uuidByRef.set(String(p.id).toLowerCase(), realUuid);
    }

    const acc = new Map<
        string,
        {
            txBitrate: number;
            rxBitrate: number;
            maxLoss: number;
            maxJitter: number;
            resolution: string;
            codec: string;
            count: number;
        }
    >();

    for (const st of streamsData.objects) {
        const refId = extractParticipantIdFromStreamRef(st.participant).toLowerCase();
        if (!refId) continue;
        const matchedUuid = uuidByRef.get(refId) ?? (targetSet.has(refId) ? refId : '');
        if (!matchedUuid) continue;

        const entry = acc.get(matchedUuid) ?? {
            txBitrate: 0,
            rxBitrate: 0,
            maxLoss: 0,
            maxJitter: 0,
            resolution: '',
            codec: '',
            count: 0,
        };

        entry.txBitrate += Number(st.tx_bitrate ?? 0) || 0;
        entry.rxBitrate += Number(st.rx_bitrate ?? 0) || 0;
        entry.maxLoss = Math.max(
            entry.maxLoss,
            Number(st.tx_packet_loss ?? 0) || 0,
            Number(st.rx_packet_loss ?? 0) || 0
        );
        entry.maxJitter = Math.max(
            entry.maxJitter,
            Number(st.tx_jitter ?? 0) || 0,
            Number(st.rx_jitter ?? 0) || 0
        );
        if (st.stream_type === 'video' || !entry.resolution) {
            const resStr = st.rx_resolution || st.tx_resolution || '';
            if (resStr) entry.resolution = resStr;
            const codecStr = st.rx_codec || st.tx_codec || '';
            if (codecStr) entry.codec = codecStr;
        }
        entry.count += 1;
        acc.set(matchedUuid, entry);
    }

    const qosByUuid: Record<string, ParticipantQosSummary> = {};
    for (const [uuid, entry] of acc.entries()) {
        qosByUuid[uuid] = {
            uuid,
            quality: classifyPacketLoss(entry.maxLoss),
            txBitrateKbps: Math.round(entry.txBitrate),
            rxBitrateKbps: Math.round(entry.rxBitrate),
            maxPacketLossPct: Math.round(entry.maxLoss * 100) / 100,
            maxJitterMs: Math.round(entry.maxJitter * 10) / 10,
            videoResolution: entry.resolution,
            videoCodec: entry.codec,
            streamCount: entry.count,
        };
    }

    return { res: streamsData.res, qosByUuid };
}
