import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { fetchConferenceQosApi, opsApi } from '../../../services';
import type { PexipParticipant } from '../../../types/layout';
import type { ParticipantQosSummary } from '../../../types/pexip';

interface UseRoomQosPollingParams {
    token: string;
    isActive: boolean;
    backendOnline: boolean;
    mgmtNode: string;
    mgmtUser: string;
    mgmtPass: string;
    participantsRef: MutableRefObject<PexipParticipant[]>;
}

function areQosMapsEqual(
    prev: Record<string, ParticipantQosSummary>,
    next: Record<string, ParticipantQosSummary>
): boolean {
    const prevKeys = Object.keys(prev);
    const nextKeys = Object.keys(next);
    if (prevKeys.length !== nextKeys.length) return false;
    for (const key of nextKeys) {
        const a = prev[key];
        const b = next[key];
        if (
            !a ||
            a.quality !== b.quality ||
            a.txBitrateKbps !== b.txBitrateKbps ||
            a.rxBitrateKbps !== b.rxBitrateKbps ||
            a.maxPacketLossPct !== b.maxPacketLossPct ||
            a.maxJitterMs !== b.maxJitterMs ||
            a.videoResolution !== b.videoResolution
        ) {
            return false;
        }
    }
    return true;
}

export function useRoomQosPolling({
    token,
    isActive,
    backendOnline,
    mgmtNode,
    mgmtUser,
    mgmtPass,
    participantsRef,
}: UseRoomQosPollingParams) {
    const [qosEnabled, setQosEnabled] = useState(false);
    const [qosLoading, setQosLoading] = useState(false);
    const [qosByUuid, setQosByUuid] = useState<Record<string, ParticipantQosSummary>>({});
    const inFlightRef = useRef(false);
    const hasLoadedInitialRef = useRef(false);
    const qosEnabledRef = useRef(false);

    useEffect(() => {
        qosEnabledRef.current = qosEnabled;
    }, [qosEnabled]);

    const hasMgmtAuth = backendOnline || Boolean(mgmtNode.trim() && mgmtUser.trim() && mgmtPass);
    const isConnected = Boolean(token);

    useEffect(() => {
        if (!isConnected || !qosEnabled || !isActive || !hasMgmtAuth) return;
        let cancelled = false;
        hasLoadedInitialRef.current = false;

        const poll = async () => {
            if (inFlightRef.current) return;
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

            const uuids = participantsRef.current.map((p) => p.uuid);
            if (uuids.length === 0) {
                setQosByUuid((prev) => (Object.keys(prev).length === 0 ? prev : {}));
                return;
            }

            const showLoadingSpinner = !hasLoadedInitialRef.current;
            inFlightRef.current = true;
            if (showLoadingSpinner) setQosLoading(true);
            try {
                const nextQos = backendOnline
                    ? await opsApi.fetchClusterQos(uuids)
                    : (
                          await fetchConferenceQosApi(
                              { mgmtNode: mgmtNode.trim(), username: mgmtUser.trim(), password: mgmtPass },
                              uuids
                          )
                      ).qosByUuid;

                if (!cancelled) {
                    hasLoadedInitialRef.current = true;
                    setQosByUuid((prev) => (areQosMapsEqual(prev, nextQos) ? prev : nextQos));
                }
            } catch {
                // Giữ dữ liệu QoS gần nhất nếu có lỗi tạm thời
            } finally {
                inFlightRef.current = false;
                if (!cancelled && showLoadingSpinner) setQosLoading(false);
            }
        };

        const handleVisibility = () => {
            if (document.visibilityState === 'visible') {
                void poll();
            }
        };

        void poll();
        const timer = window.setInterval(() => void poll(), 5000);
        document.addEventListener('visibilitychange', handleVisibility);
        return () => {
            cancelled = true;
            inFlightRef.current = false;
            setQosLoading(false);
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', handleVisibility);
        };
    }, [backendOnline, hasMgmtAuth, isActive, isConnected, mgmtNode, mgmtPass, mgmtUser, participantsRef, qosEnabled]);

    const toggleQos = useCallback(() => {
        if (qosEnabledRef.current) {
            qosEnabledRef.current = false;
            setQosEnabled(false);
            setQosLoading(false);
            setQosByUuid((prev) => (Object.keys(prev).length === 0 ? prev : {}));
        } else {
            qosEnabledRef.current = true;
            setQosEnabled(true);
        }
    }, []);

    const resetQos = useCallback(() => {
        qosEnabledRef.current = false;
        setQosEnabled(false);
        setQosLoading(false);
        setQosByUuid((prev) => (Object.keys(prev).length === 0 ? prev : {}));
    }, []);

    return useMemo(
        () => ({ qosEnabled, qosLoading, qosByUuid, hasMgmtAuth, toggleQos, resetQos }),
        [hasMgmtAuth, qosByUuid, qosEnabled, qosLoading, resetQos, toggleQos]
    );
}
