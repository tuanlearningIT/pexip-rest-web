import type { OpsSliceCreator, UiSlice } from './types';

function readLegacyLeftCollapsed(): boolean {
    if (typeof window === 'undefined') return false;
    try {
        return window.localStorage.getItem('pexip_ops_left_collapsed_v1') === '1';
    } catch {
        return false;
    }
}

function detectInitialCalendarUrl(): boolean {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return window.location.hash === '#calendar' || params.get('view') === 'calendar';
}

/**
 * UiSlice — Quản lý trạng thái giao diện Cockpit 3 cột & các modal quản trị.
 */
export const createUiSlice: OpsSliceCreator<UiSlice> = (set) => ({
    leftCollapsed: readLegacyLeftCollapsed(),
    rightPanelOpen: true,
    rightPanelTab: 'live-monitor',
    centerTab: 'stage',
    participantFilter: 'all',
    participantSearch: '',
    activeAdminModule: null,
    showCalendar: detectInitialCalendarUrl(),
    showChangePassword: false,

    toggleLeftRail: () =>
        set(
            (state) => ({ leftCollapsed: !state.leftCollapsed }),
            false,
            'ui/toggleLeftRail'
        ),

    setLeftCollapsed: (leftCollapsed) =>
        set({ leftCollapsed }, false, 'ui/setLeftCollapsed'),

    toggleRightPanel: () =>
        set(
            (state) => ({ rightPanelOpen: !state.rightPanelOpen }),
            false,
            'ui/toggleRightPanel'
        ),

    setRightPanelOpen: (rightPanelOpen) =>
        set({ rightPanelOpen }, false, 'ui/setRightPanelOpen'),

    setRightPanelTab: (rightPanelTab) =>
        set({ rightPanelTab }, false, 'ui/setRightPanelTab'),

    setCenterTab: (centerTab) => set({ centerTab }, false, 'ui/setCenterTab'),

    setParticipantFilter: (participantFilter) =>
        set({ participantFilter }, false, 'ui/setParticipantFilter'),

    setParticipantSearch: (participantSearch) =>
        set({ participantSearch }, false, 'ui/setParticipantSearch'),

    setActiveAdminModule: (activeAdminModule) =>
        set({ activeAdminModule }, false, 'ui/setActiveAdminModule'),

    setShowCalendar: (showCalendar) =>
        set({ showCalendar }, false, 'ui/setShowCalendar'),

    setShowChangePassword: (showChangePassword) =>
        set({ showChangePassword }, false, 'ui/setShowChangePassword'),

    resetTransientModals: () =>
        set(
            {
                activeAdminModule: null,
                showChangePassword: false,
            },
            false,
            'ui/resetTransientModals'
        ),
});
