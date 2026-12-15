import type { QueryClient } from '@tanstack/react-query';
import type {
    Alert,
    Platform,
    ServerEvent,
    Snapshot,
} from '@contracts/cluster';
import { handleLiveTranscriptEvent } from '@/context/liveTranscriptStore';
import { queryClient as defaultQueryClient } from '@/queries/queryClient';
import { queryKeys } from '@/queries/queryKeys';
import type { OpsStoreState } from './types';
import { useOpsStore } from './useOpsStore';

/**
 * Các sự kiện WS mở rộng (tương thích ngược với ServerEvent hiện tại và hỗ trợ event quản trị mới).
 */
export type ExtendedWsEvent =
    | ServerEvent
    | { type: 'cluster_snapshot'; data: Snapshot }
    | { type: 'node_metrics'; platform: Platform }
    | { type: 'cluster_alert'; alert: Alert }
    | { type: 'recording_completed'; recordingId?: string; conferenceId?: string }
    | { type: 'schedule_triggered'; scheduleId?: string }
    | { type: 'vmr_updated'; vmrId?: number | string };

export interface WsBridgeDeps {
    getStore: () => OpsStoreState;
    queryClient: Pick<QueryClient, 'invalidateQueries'>;
    onLiveTranscript?: (msg: ServerEvent) => void;
}

const defaultDeps: WsBridgeDeps = {
    getStore: () => useOpsStore.getState(),
    queryClient: defaultQueryClient,
    onLiveTranscript: handleLiveTranscriptEvent,
};

function maybeInvalidateFromAlertText(
    alertText: string,
    qc: Pick<QueryClient, 'invalidateQueries'>
): void {
    const lower = alertText.toLowerCase();
    if (lower.includes('ghi hình') || lower.includes('bản ghi') || lower.includes('record')) {
        void qc.invalidateQueries({ queryKey: queryKeys.recordings.all });
    }
    if (lower.includes('lịch họp') || lower.includes('schedule')) {
        void qc.invalidateQueries({ queryKey: queryKeys.schedules.all });
    }
    if (lower.includes('vmr')) {
        void qc.invalidateQueries({ queryKey: queryKeys.vmrs.all });
    }
}

/**
 * Cầu nối trung tâm giữa luồng WebSocket `/ws` với Zustand (real-time) và TanStack Query (REST cache).
 * - Dữ liệu tần suất cao (snapshot, node metrics, conference/participant, license, alert) -> ghi thẳng Zustand.
 * - Dữ liệu quản trị / thay đổi danh mục (recording_completed, schedule_triggered, vmr_updated,
 *   address_*, templates, branding, hoặc khi phòng họp kết thúc ghi hình) -> gọi queryClient.invalidateQueries().
 */
export function dispatchServerEventToStores(
    msg: ExtendedWsEvent,
    deps: WsBridgeDeps = defaultDeps
): void {
    const store = deps.getStore();
    const qc = deps.queryClient;

    switch (msg.type) {
        case 'snapshot':
        case 'cluster_snapshot':
            store.applyClusterSnapshot(msg.data);
            break;

        case 'platform_upsert':
        case 'node_metrics':
            store.upsertPlatform(msg.platform);
            break;

        case 'conference_upsert': {
            const prev = store.conferences.find((c) => c.id === msg.conference.id);
            const recordingJustEnded =
                Boolean(prev?.recording) &&
                (!msg.conference.recording || msg.conference.recording.status === 'error');
            store.upsertConference(msg.conference);
            if (recordingJustEnded) {
                void qc.invalidateQueries({ queryKey: queryKeys.recordings.all });
                void qc.invalidateQueries({ queryKey: queryKeys.schedules.all });
            }
            break;
        }

        case 'conference_remove': {
            const prev = store.conferences.find((c) => c.id === msg.id);
            store.removeConference(msg.id);
            if (prev?.recording) {
                void qc.invalidateQueries({ queryKey: queryKeys.recordings.all });
            }
            void qc.invalidateQueries({ queryKey: queryKeys.schedules.all });
            void qc.invalidateQueries({ queryKey: queryKeys.cdr.all });
            break;
        }

        case 'participant_upsert':
            store.upsertClusterParticipant(msg.participant);
            break;

        case 'participant_remove':
            store.removeClusterParticipant(msg.id);
            break;

        case 'participant_batch':
            store.applyClusterParticipantBatch(msg.upserts, msg.removes);
            break;

        case 'address_upsert':
            store.upsertAddressEntry(msg.entry);
            void qc.invalidateQueries({ queryKey: queryKeys.directory.all });
            break;

        case 'address_remove':
            store.removeAddressEntry(msg.id);
            void qc.invalidateQueries({ queryKey: queryKeys.directory.all });
            break;

        case 'address_groups':
            store.setAddressGroups(msg.groups);
            void qc.invalidateQueries({ queryKey: queryKeys.directory.all });
            break;

        case 'templates':
            store.setTemplates(msg.templates);
            void qc.invalidateQueries({ queryKey: queryKeys.templates.all });
            break;

        case 'registrations':
            store.setRegistrations(msg.registrations);
            break;

        case 'settings':
            store.setSettings(msg.settings);
            break;

        case 'branding':
            store.setBranding(msg.branding);
            void qc.invalidateQueries({ queryKey: queryKeys.branding.all });
            break;

        case 'license':
            store.setLicense(msg.license);
            break;

        case 'alert':
        case 'cluster_alert':
            store.pushClusterAlert(msg.alert);
            maybeInvalidateFromAlertText(msg.alert.text, qc);
            break;

        case 'recording_completed':
            void qc.invalidateQueries({ queryKey: queryKeys.recordings.all });
            break;

        case 'schedule_triggered':
            void qc.invalidateQueries({ queryKey: queryKeys.schedules.all });
            break;

        case 'vmr_updated':
            void qc.invalidateQueries({ queryKey: queryKeys.vmrs.all });
            break;

        case 'live_transcript':
        case 'live_transcript_status':
        case 'live_caption_state':
            deps.onLiveTranscript?.(msg);
            break;

        case 'connection':
        case 'ping':
        default:
            break;
    }
}
