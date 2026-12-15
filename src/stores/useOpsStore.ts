import { create } from 'zustand';
import { createJSONStorage, devtools, persist, type StateStorage } from 'zustand/middleware';
import { useShallow } from 'zustand/react/shallow';
import { createAuthSlice } from './authSlice';
import { createClusterSlice } from './clusterSlice';
import { createRoomTabsSlice } from './roomTabsSlice';
import { createUiSlice } from './uiSlice';
import type { OpsStoreState, PersistedUiPreferences, RoomSessionState } from './types';

export const UI_PREFS_STORAGE_KEY = 'pexip_ops_ui_prefs_v1';

const memoryFallbackStorage: StateStorage = {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
};

function getSafeBrowserStorage(): StateStorage {
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
        return window.localStorage;
    }
    return memoryFallbackStorage;
}

/**
 * Chỉ lưu các tùy chọn giao diện cá nhân vào localStorage.
 * TUYỆT ĐỐI KHÔNG persist token, mật khẩu, thông tin phiên đăng nhập hay dữ liệu real-time.
 */
export function pickPersistedUiPrefs(state: OpsStoreState): PersistedUiPreferences {
    return {
        leftCollapsed: state.leftCollapsed,
        rightPanelOpen: state.rightPanelOpen,
        rightPanelTab: state.rightPanelTab,
        participantFilter: state.participantFilter,
    };
}

export const useOpsStore = create<OpsStoreState>()(
    devtools(
        persist(
            (...a) => ({
                ...createAuthSlice(...a),
                ...createClusterSlice(...a),
                ...createRoomTabsSlice(...a),
                ...createUiSlice(...a),
            }),
            {
                name: UI_PREFS_STORAGE_KEY,
                storage: createJSONStorage(getSafeBrowserStorage),
                partialize: pickPersistedUiPrefs,
                version: 1,
            }
        ),
        {
            name: 'PexipOpsStore',
            enabled: typeof import.meta !== 'undefined' && Boolean(import.meta.env?.DEV),
        }
    )
);

/** Atomic selector hook cho trạng thái Auth & Branding (giảm re-render thừa). */
export function useAuthSliceState() {
    return useOpsStore(
        useShallow((s) => ({
            booting: s.booting,
            backendOnline: s.backendOnline,
            authDisabled: s.authDisabled,
            recorderEnabled: s.recorderEnabled,
            user: s.user,
            role: s.role,
            permissions: s.permissions,
            isAuthenticated: s.isAuthenticated,
            branding: s.branding,
            settings: s.settings,
            envHints: s.envHints,
        }))
    );
}

/** Atomic selector hook cho trạng thái UI 3 cột Cockpit. */
export function useCockpitUiState() {
    return useOpsStore(
        useShallow((s) => ({
            leftCollapsed: s.leftCollapsed,
            rightPanelOpen: s.rightPanelOpen,
            rightPanelTab: s.rightPanelTab,
            centerTab: s.centerTab,
            participantFilter: s.participantFilter,
            participantSearch: s.participantSearch,
            activeAdminModule: s.activeAdminModule,
            showCalendar: s.showCalendar,
            showChangePassword: s.showChangePassword,
            toggleLeftRail: s.toggleLeftRail,
            setLeftCollapsed: s.setLeftCollapsed,
            toggleRightPanel: s.toggleRightPanel,
            setRightPanelOpen: s.setRightPanelOpen,
            setRightPanelTab: s.setRightPanelTab,
            setCenterTab: s.setCenterTab,
            setParticipantFilter: s.setParticipantFilter,
            setParticipantSearch: s.setParticipantSearch,
            setActiveAdminModule: s.setActiveAdminModule,
            setShowCalendar: s.setShowCalendar,
            setShowChangePassword: s.setShowChangePassword,
            resetTransientModals: s.resetTransientModals,
        }))
    );
}

/** Atomic selector hook cho trạng thái một phòng họp cụ thể (không bị ảnh hưởng bởi phòng khác). */
export function useRoomSession(roomId: string): RoomSessionState | undefined {
    return useOpsStore((s) => (roomId ? s.openRooms[roomId] : undefined));
}

/** Atomic selector hook lấy tổng số giơ tay & số phòng đang ghi hình toàn cụm tab. */
export function useRoomTabsGlobalBadges() {
    return useOpsStore(
        useShallow((s) => {
            let totalRaisedHands = 0;
            let recordingRooms = 0;
            let liveSseRooms = 0;
            for (const room of Object.values(s.openRooms)) {
                totalRaisedHands += room.raisedHandsCount;
                if (room.isRecording) recordingRooms += 1;
                if (room.sseConnected) liveSseRooms += 1;
            }
            return { totalRaisedHands, recordingRooms, liveSseRooms };
        })
    );
}
