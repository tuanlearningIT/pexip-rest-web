import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { Conference, OpsParticipant, Platform, Snapshot } from '@contracts/cluster';
import { queryKeys } from '@/queries/queryKeys';
import {
    dispatchServerEventToStores,
    pickPersistedUiPrefs,
    useOpsStore,
} from '@/stores';

function makePlatform(id: string, mediaLoad: number): Platform {
    return {
        id,
        name: `Cluster ${id}`,
        managementNode: '198.51.100.11',
        version: '34.0',
        connected: true,
        nodes: [
            {
                id: `node-${id}`,
                name: 'conf-node-1',
                ip: '198.51.100.13',
                location: 'HN',
                role: 'transcoding',
                mediaLoad,
                maintenance: false,
            },
        ],
    };
}

function makeConference(id: string, recordingActive = false): Conference {
    return {
        id,
        platformId: 'p1',
        name: `Phong ${id}`,
        alias: `10001${id}`,
        serviceType: 'conference',
        startTime: Date.now(),
        locked: false,
        guestsMuted: false,
        layout: '1:7',
        pins: [],
        recording: recordingActive
            ? {
                  sessionId: 'rec-1',
                  participantId: 'part-rec',
                  startedAt: Date.now(),
                  startedBy: 'admin',
                  status: 'recording',
                  mode: 'recorder',
              }
            : null,
    };
}

function makeOpsParticipant(id: string, conferenceId: string): OpsParticipant {
    return {
        id,
        conferenceId,
        displayName: `Diem cau ${id}`,
        alias: `sip:${id}@lab`,
        protocol: 'sip',
        role: 'guest',
        state: 'connected',
        direction: 'in',
        audioMuted: false,
        videoMuted: false,
        presenting: false,
        isStreaming: false,
        connectTime: Date.now(),
        rxBitrate: 1024,
        txBitrate: 1024,
        packetLoss: 0,
        vendor: 'Pexip',
        node: '198.51.100.13',
    };
}

describe('TanStack Query keys factory', () => {
    it('chuẩn hóa key phân cấp theo từng domain quản trị', () => {
        assert.deepEqual(queryKeys.recordings.all, ['recordings']);
        assert.deepEqual(queryKeys.recordings.list(), ['recordings', 'list']);
        assert.deepEqual(queryKeys.recordings.search('nghi quyet', 'content'), [
            'recordings',
            'search',
            'content',
            'nghi quyet',
        ]);
        assert.deepEqual(queryKeys.schedules.list(), ['schedules', 'list']);
        assert.deepEqual(queryKeys.vmrs.list(), ['vmrs', 'list']);
        assert.deepEqual(queryKeys.audit.list({ user: 'admin', limit: 100 }), [
            'audit',
            'list',
            { user: 'admin', limit: 100 },
        ]);
        assert.deepEqual(queryKeys.cdr.participants({ conferenceName: '10001000' }), [
            'cdr',
            'participants',
            { conferenceName: '10001000' },
        ]);
        assert.deepEqual(queryKeys.branding.detail(), ['branding', 'detail']);
        assert.deepEqual(queryKeys.system.config(), ['system', 'config']);
    });
});

describe('Zustand slices & partialize bảo mật', () => {
    beforeEach(() => {
        const s = useOpsStore.getState();
        s.clearAuthSession();
        s.resetClusterState();
        s.clearAllRoomSessions();
        s.resetTransientModals();
        s.setLeftCollapsed(false);
        s.setRightPanelOpen(true);
        s.setRightPanelTab('live-monitor');
        s.setParticipantFilter('all');
    });

    it('partialize chỉ lưu tùy chọn giao diện cá nhân, không bao giờ lưu phiên/token/real-time', () => {
        const store = useOpsStore.getState();
        store.setAuthSession(
            {
                id: 'u1',
                username: 'operator1',
                displayName: 'Operator 1',
                role: 'operator',
                disabled: false,
                createdAt: Date.now(),
            },
            ['console', 'recordings.view']
        );
        store.setLeftCollapsed(true);
        store.setRightPanelTab('directory-templates');
        store.upsertConference(makeConference('1', true));

        const persisted = pickPersistedUiPrefs(useOpsStore.getState());
        assert.deepEqual(persisted, {
            leftCollapsed: true,
            rightPanelOpen: true,
            rightPanelTab: 'directory-templates',
            participantFilter: 'all',
        });
        assert.equal('user' in persisted, false);
        assert.equal('permissions' in persisted, false);
        assert.equal('conferences' in persisted, false);
        assert.equal('openRooms' in persisted, false);
        assert.equal('clusterAlerts' in persisted, false);
    });

    it('roomTabsSlice quản lý độc lập trạng thái nhiều phòng họp cùng lúc', () => {
        const store = useOpsStore.getState();
        store.upsertRoomSession('tab-1', {
            alias: '10001000',
            label: 'Phòng Giao ban',
            nodeAddress: '198.51.100.13',
            displayName: 'Meeting_Operator',
            connected: true,
            connecting: false,
            sseConnected: true,
            hasError: false,
            role: 'HOST',
            participants: [],
            qosByUuid: {},
            disconnectedCount: 1,
            raisedHands: [],
            raisedHandsCount: 2,
            layout: '1:7',
            layoutSlots: { 1: 'uuid-a', 2: 'uuid-b' },
            spotlightQueue: ['uuid-a'],
            stageMode: 'large',
            isRecording: true,
            hasSlides: false,
        });
        store.upsertRoomSession('tab-2', {
            alias: '10002000',
            label: 'Phòng Kỹ thuật',
            nodeAddress: '198.51.100.12',
            displayName: 'Meeting_Operator',
            connected: true,
            connecting: false,
            sseConnected: true,
            hasError: false,
            role: 'HOST',
            participants: [],
            qosByUuid: {},
            disconnectedCount: 0,
            raisedHands: [],
            raisedHandsCount: 0,
            layout: '2x2',
            layoutSlots: {},
            spotlightQueue: [],
            stageMode: 'compact',
            isRecording: false,
            hasSlides: true,
        });

        store.setActiveRoomId('tab-1');
        store.setRoomStageMode('tab-2', 'fullscreen');
        store.setRoomLayoutSlots('tab-2', { 1: 'uuid-c' });

        const state = useOpsStore.getState();
        assert.equal(state.activeRoomId, 'tab-1');
        assert.equal(state.openRooms['tab-1']?.raisedHandsCount, 2);
        assert.equal(state.openRooms['tab-1']?.isRecording, true);
        assert.deepEqual(state.openRooms['tab-1']?.layoutSlots, { 1: 'uuid-a', 2: 'uuid-b' });
        assert.equal(state.openRooms['tab-2']?.stageMode, 'fullscreen');
        assert.deepEqual(state.openRooms['tab-2']?.layoutSlots, { 1: 'uuid-c' });
        assert.equal(state.openRooms['tab-2']?.hasSlides, true);

        store.removeRoomSession('tab-1');
        assert.equal(useOpsStore.getState().openRooms['tab-1'], undefined);
        assert.equal(useOpsStore.getState().activeRoomId, '');
        assert.ok(useOpsStore.getState().openRooms['tab-2']);
    });
});

describe('WebSocket bridge đồng bộ Zustand + TanStack Query invalidation', () => {
    beforeEach(() => {
        useOpsStore.getState().resetClusterState();
    });

    it('cập nhật Zustand cho sự kiện real-time và invalidate đúng queryKeys cho sự kiện quản trị', () => {
        const invalidatedKeys: unknown[][] = [];
        const fakeQueryClient = {
            invalidateQueries: async (opts?: { queryKey?: readonly unknown[] }) => {
                if (opts?.queryKey) invalidatedKeys.push([...opts.queryKey]);
            },
        };
        const deps = {
            getStore: () => useOpsStore.getState(),
            queryClient: fakeQueryClient,
        };

        const snapshot: Snapshot = {
            platforms: [makePlatform('p1', 35)],
            conferences: [makeConference('c1', true)],
            participants: [makeOpsParticipant('u1', 'c1')],
            addressGroups: [],
            addressEntries: [],
            templates: [],
            registrations: [],
            settings: { retentionMinutes: 30 },
            branding: useOpsStore.getState().branding,
            license: { portsTotal: 100, portsUsed: 5, audioTotal: 200, audioUsed: 0 },
        };

        // 1. Snapshot + node_metrics -> cập nhật Zustand, không invalidate thừa
        dispatchServerEventToStores({ type: 'snapshot', data: snapshot }, deps);
        dispatchServerEventToStores({ type: 'node_metrics', platform: makePlatform('p1', 72) }, deps);
        assert.equal(useOpsStore.getState().platforms[0]?.nodes[0]?.mediaLoad, 72);
        assert.equal(invalidatedKeys.length, 0);

        // 2. Kết thúc ghi hình trên conference_upsert -> invalidate recordings & schedules
        dispatchServerEventToStores(
            { type: 'conference_upsert', conference: makeConference('c1', false) },
            deps
        );
        assert.ok(invalidatedKeys.some((k) => k[0] === 'recordings'));
        assert.ok(invalidatedKeys.some((k) => k[0] === 'schedules'));

        // 3. Các sự kiện quản trị chuyên biệt
        invalidatedKeys.length = 0;
        dispatchServerEventToStores({ type: 'recording_completed', recordingId: 'r1' }, deps);
        dispatchServerEventToStores({ type: 'schedule_triggered', scheduleId: 's1' }, deps);
        dispatchServerEventToStores({ type: 'vmr_updated', vmrId: 12 }, deps);
        dispatchServerEventToStores({ type: 'templates', templates: [] }, deps);
        dispatchServerEventToStores(
            { type: 'branding', branding: useOpsStore.getState().branding },
            deps
        );

        assert.deepEqual(
            invalidatedKeys.map((k) => k[0]),
            ['recordings', 'schedules', 'vmrs', 'templates', 'branding']
        );
    });
});
