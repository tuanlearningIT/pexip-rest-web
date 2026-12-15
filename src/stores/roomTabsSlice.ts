import type { OpsSliceCreator, RoomSessionState, RoomTabsSlice } from './types';

function createFallbackRoomSession(roomId: string): RoomSessionState {
    return {
        roomId,
        alias: '',
        label: '',
        nodeAddress: '',
        displayName: '',
        connected: false,
        connecting: false,
        sseConnected: false,
        hasError: false,
        role: '',
        participants: [],
        qosByUuid: {},
        disconnectedCount: 0,
        raisedHands: [],
        raisedHandsCount: 0,
        layout: '',
        layoutSlots: {},
        spotlightQueue: [],
        stageMode: 'large',
        isRecording: false,
        hasSlides: false,
        updatedAt: Date.now(),
    };
}

/**
 * RoomTabsSlice — Quản lý độc lập trạng thái real-time từng tab phòng họp (Multi-Room).
 * Mỗi phòng lưu riêng participants, QoS, raisedHands, layoutSlots (dynamic_pinning_config),
 * spotlightQueue, stageMode, isRecording, hasSlides.
 */
export const createRoomTabsSlice: OpsSliceCreator<RoomTabsSlice> = (set) => ({
    openRooms: {},
    activeRoomId: '',

    setActiveRoomId: (activeRoomId) =>
        set({ activeRoomId }, false, 'roomTabs/setActiveRoomId'),

    upsertRoomSession: (roomId, session) =>
        set(
            (state) => ({
                openRooms: {
                    ...state.openRooms,
                    [roomId]: {
                        ...session,
                        roomId,
                        updatedAt: Date.now(),
                    },
                },
            }),
            false,
            'roomTabs/upsertRoomSession'
        ),

    patchRoomSession: (roomId, patch) =>
        set(
            (state) => {
                const current = state.openRooms[roomId] ?? createFallbackRoomSession(roomId);
                return {
                    openRooms: {
                        ...state.openRooms,
                        [roomId]: {
                            ...current,
                            ...patch,
                            roomId,
                            updatedAt: Date.now(),
                        },
                    },
                };
            },
            false,
            'roomTabs/patchRoomSession'
        ),

    removeRoomSession: (roomId) =>
        set(
            (state) => {
                if (!(roomId in state.openRooms)) return state;
                const next = { ...state.openRooms };
                delete next[roomId];
                return {
                    openRooms: next,
                    activeRoomId: state.activeRoomId === roomId ? '' : state.activeRoomId,
                };
            },
            false,
            'roomTabs/removeRoomSession'
        ),

    setRoomStageMode: (roomId, stageMode) =>
        set(
            (state) => {
                const current = state.openRooms[roomId] ?? createFallbackRoomSession(roomId);
                if (current.stageMode === stageMode) return state;
                return {
                    openRooms: {
                        ...state.openRooms,
                        [roomId]: {
                            ...current,
                            stageMode,
                            updatedAt: Date.now(),
                        },
                    },
                };
            },
            false,
            'roomTabs/setRoomStageMode'
        ),

    setRoomLayoutSlots: (roomId, layoutSlots) =>
        set(
            (state) => {
                const current = state.openRooms[roomId] ?? createFallbackRoomSession(roomId);
                return {
                    openRooms: {
                        ...state.openRooms,
                        [roomId]: {
                            ...current,
                            layoutSlots,
                            updatedAt: Date.now(),
                        },
                    },
                };
            },
            false,
            'roomTabs/setRoomLayoutSlots'
        ),

    setRoomSpotlightQueue: (roomId, spotlightQueue) =>
        set(
            (state) => {
                const current = state.openRooms[roomId] ?? createFallbackRoomSession(roomId);
                return {
                    openRooms: {
                        ...state.openRooms,
                        [roomId]: {
                            ...current,
                            spotlightQueue,
                            updatedAt: Date.now(),
                        },
                    },
                };
            },
            false,
            'roomTabs/setRoomSpotlightQueue'
        ),

    clearAllRoomSessions: () =>
        set({ openRooms: {}, activeRoomId: '' }, false, 'roomTabs/clearAllRoomSessions'),
});
