import type { LicenseStatus, OpsParticipant } from '@contracts/cluster';
import type { ClusterSlice, OpsSliceCreator } from './types';

export const EMPTY_STORE_LICENSE: LicenseStatus = {
    portsTotal: 0,
    portsUsed: 0,
    audioTotal: 0,
    audioUsed: 0,
};

function upsertById<T extends { id: string }>(list: T[], item: T): T[] {
    const idx = list.findIndex((x) => x.id === item.id);
    if (idx < 0) return [...list, item];
    const next = list.slice();
    next[idx] = item;
    return next;
}

/**
 * ClusterSlice — Trạng thái cụm Pexip thời gian thực đẩy qua WebSocket /ws.
 */
export const createClusterSlice: OpsSliceCreator<ClusterSlice> = (set) => ({
    wsStatus: 'disconnected',
    wsConnected: false,
    platforms: [],
    conferences: [],
    clusterParticipants: [],
    addressGroups: [],
    addressEntries: [],
    templates: [],
    registrations: [],
    license: EMPTY_STORE_LICENSE,
    clusterAlerts: [],
    unreadAlerts: 0,

    setWsStatus: (wsStatus) =>
        set(
            {
                wsStatus,
                wsConnected: wsStatus === 'connected',
            },
            false,
            'cluster/setWsStatus'
        ),

    applyClusterSnapshot: (snapshot) =>
        set(
            {
                platforms: snapshot.platforms,
                conferences: snapshot.conferences,
                clusterParticipants: snapshot.participants,
                addressGroups: snapshot.addressGroups,
                addressEntries: snapshot.addressEntries,
                templates: snapshot.templates,
                registrations: snapshot.registrations,
                settings: snapshot.settings,
                branding: snapshot.branding,
                license: snapshot.license,
            },
            false,
            'cluster/applyClusterSnapshot'
        ),

    upsertPlatform: (platform) =>
        set(
            (state) => ({
                platforms: upsertById(state.platforms, platform),
            }),
            false,
            'cluster/upsertPlatform'
        ),

    upsertConference: (conference) =>
        set(
            (state) => ({
                conferences: upsertById(state.conferences, conference),
            }),
            false,
            'cluster/upsertConference'
        ),

    removeConference: (conferenceId) =>
        set(
            (state) => ({
                conferences: state.conferences.filter((c) => c.id !== conferenceId),
            }),
            false,
            'cluster/removeConference'
        ),

    upsertClusterParticipant: (participant) =>
        set(
            (state) => ({
                clusterParticipants: upsertById(state.clusterParticipants, participant),
            }),
            false,
            'cluster/upsertClusterParticipant'
        ),

    removeClusterParticipant: (participantId) =>
        set(
            (state) => ({
                clusterParticipants: state.clusterParticipants.filter((p) => p.id !== participantId),
            }),
            false,
            'cluster/removeClusterParticipant'
        ),

    applyClusterParticipantBatch: (upserts, removes) =>
        set(
            (state) => {
                const map = new Map<string, OpsParticipant>();
                for (const existing of state.clusterParticipants) {
                    map.set(existing.id, existing);
                }
                for (const removedId of removes) {
                    map.delete(removedId);
                }
                for (const upserted of upserts) {
                    map.set(upserted.id, upserted);
                }
                return {
                    clusterParticipants: Array.from(map.values()),
                };
            },
            false,
            'cluster/applyClusterParticipantBatch'
        ),

    upsertAddressEntry: (entry) =>
        set(
            (state) => ({
                addressEntries: upsertById(state.addressEntries, entry),
            }),
            false,
            'cluster/upsertAddressEntry'
        ),

    removeAddressEntry: (entryId) =>
        set(
            (state) => ({
                addressEntries: state.addressEntries.filter((a) => a.id !== entryId),
            }),
            false,
            'cluster/removeAddressEntry'
        ),

    setAddressGroups: (addressGroups) =>
        set({ addressGroups }, false, 'cluster/setAddressGroups'),

    setTemplates: (templates) => set({ templates }, false, 'cluster/setTemplates'),

    setRegistrations: (registrations) =>
        set({ registrations }, false, 'cluster/setRegistrations'),

    setLicense: (license) => set({ license }, false, 'cluster/setLicense'),

    pushClusterAlert: (alert) =>
        set(
            (state) => ({
                clusterAlerts: [alert, ...state.clusterAlerts].slice(0, 500),
                unreadAlerts: state.unreadAlerts + 1,
            }),
            false,
            'cluster/pushClusterAlert'
        ),

    markAlertsRead: () => set({ unreadAlerts: 0 }, false, 'cluster/markAlertsRead'),

    clearAlerts: () =>
        set({ clusterAlerts: [], unreadAlerts: 0 }, false, 'cluster/clearAlerts'),

    resetClusterState: () =>
        set(
            {
                wsStatus: 'disconnected',
                wsConnected: false,
                platforms: [],
                conferences: [],
                clusterParticipants: [],
                addressGroups: [],
                addressEntries: [],
                templates: [],
                registrations: [],
                license: EMPTY_STORE_LICENSE,
                clusterAlerts: [],
                unreadAlerts: 0,
            },
            false,
            'cluster/resetClusterState'
        ),
});
