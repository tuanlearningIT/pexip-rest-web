import { PEXIP_V42_ENDPOINTS } from '@/constants/endpoints';
import type {
    ApiEndpointDef,
    BatchParticipantAction,
    ClusterRoomOverview,
    HttpMethod,
} from '@/types/pexip';
import { safeTrim } from '@/utils/formatters';

export const BATCH_CONCURRENCY = 10;

export const BATCH_ACTION_LABELS: Readonly<Record<BatchParticipantAction, string>> = {
    mute: 'Tắt tiếng',
    unmute: 'Mở tiếng',
    video_muted: 'Tắt hình',
    video_unmuted: 'Mở hình',
    allowrxpresentation: 'Cho nhận chia sẻ',
    denyrxpresentation: 'Chặn nhận chia sẻ',
    disconnect: 'Ngắt kết nối',
    unlock: 'Duyệt vào phòng',
};

export interface RoomCommandContext {
    token: string;
    sseConnected: boolean;
    conferenceAlias: string;
    resolvedNode: string;
    currentView: string;
    selectedUuid: string;
    breakoutUuid: string;
    mgmtNode: string;
    mgmtUser: string;
    mgmtPass: string;
    selfUuid?: string;
    backendOnline?: boolean;
    availableRooms?: ClusterRoomOverview[];
}

export type RunRoomEndpoint = (
    method: HttpMethod,
    rawPath: string,
    rawBody?: string,
    options?: { trackLoading?: boolean; skipLayoutReflow?: boolean }
) => Promise<{ ok: boolean; status: number; data?: unknown; error?: string }>;

export async function runWithConcurrency<T, R>(
    items: readonly T[],
    concurrency: number,
    worker: (item: T) => Promise<{ ok: boolean; result: R }>,
    options?: {
        onProgress?: (completed: number, failed: number) => void;
        shouldAbort?: () => boolean;
    }
): Promise<R[]> {
    const results = new Array<R>(items.length);
    let cursor = 0;
    let completed = 0;
    let failed = 0;
    const workerCount = Math.min(Math.max(1, concurrency), items.length);

    const runWorker = async () => {
        while (true) {
            if (options?.shouldAbort?.()) return;
            const idx = cursor++;
            if (idx >= items.length) return;
            const res = await worker(items[idx]);
            results[idx] = res.result;
            completed += 1;
            if (!res.ok) failed += 1;
            options?.onProgress?.(completed, failed);
        }
    };

    await Promise.all(Array.from({ length: workerCount }, runWorker));
    return results;
}

const COMPILED_ENDPOINT_MATCHERS = PEXIP_V42_ENDPOINTS.map((ep) => {
    const cleanEp = safeTrim(ep.path).replace(/^\/+/, '');
    const epNoQuery = cleanEp.split('?')[0];
    const regexStr =
        '^' +
        epNoQuery
            .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
            .replace(/\\\{uuid\\\}/g, '[^/]+')
            .replace(/\\\{breakout_uuid\\\}/g, '[^/]+') +
        '$';
    return { ep, cleanEp, regex: new RegExp(regexStr) };
});

export function findMatchingEndpoint(method: HttpMethod, calledPath: string): ApiEndpointDef | undefined {
    const cleanCalled = safeTrim(calledPath).replace(/^\/+/, '');
    const calledNoQuery = cleanCalled.split('?')[0];
    return COMPILED_ENDPOINT_MATCHERS.find(
        ({ ep, cleanEp, regex }) =>
            ep.method === method && (cleanEp === cleanCalled || regex.test(calledNoQuery))
    )?.ep;
}
