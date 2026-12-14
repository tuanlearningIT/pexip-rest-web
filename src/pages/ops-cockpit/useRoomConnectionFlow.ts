import {
    useCallback,
    useEffect,
    useRef,
    useState,
    type Dispatch,
    type MutableRefObject,
    type SetStateAction,
} from 'react';
import { opsApi } from '@/services';
import type {
    HttpMethod,
    RoomTabSummary,
    RoomWorkspaceHandle,
    SessionDisconnectNotice,
} from '@/types/pexip';
import { getErrorMessage } from '@/utils/formatters';

interface UseRoomConnectionFlowParams {
    tabId: string;
    roomLabel?: string;
    isActive: boolean;
    autoConnect: boolean;
    backendOnline: boolean;
    isRoomActiveOnCluster: boolean;
    isEndingConference: boolean;
    isEndingConferenceRef: MutableRefObject<boolean>;
    manualDisconnectRef: MutableRefObject<boolean>;
    nodeAddress: string;
    setNodeAddress: Dispatch<SetStateAction<string>>;
    conferenceAlias: string;
    setConferenceAlias: Dispatch<SetStateAction<string>>;
    displayName: string;
    setDisplayName: Dispatch<SetStateAction<string>>;
    pin: string;
    setPin: Dispatch<SetStateAction<string>>;
    resolvedNode: string;
    isConnected: boolean;
    isStandby: boolean;
    sseConnected: boolean;
    loading: boolean;
    setLoading: Dispatch<SetStateAction<boolean>>;
    reconnectingAttempt: number;
    role: string;
    activeLayoutName: string;
    participantCount: number;
    raisedHandsCount: number;
    disconnectNotice: SessionDisconnectNotice | null;
    requestToken: (
        displayName: string,
        pin: string,
        silent?: boolean,
        nodeOverride?: string
    ) => Promise<{ status?: string; result?: unknown; message?: unknown } | null>;
    releaseToken: () => Promise<void>;
    suppressAutoReconnect: () => void;
    stopAllMedia: () => Promise<void>;
    resetQos: () => void;
    syncCalledEndpoint: (method: HttpMethod, path: string, body?: string) => void;
    setLastResponse: Dispatch<SetStateAction<string>>;
    onSummaryChange: (tabId: string, summary: RoomTabSummary) => void;
    onRegisterHandle?: (tabId: string, handle: RoomWorkspaceHandle | null) => void;
    onOpenDevStudio: () => void;
    onAliasChanged: () => void;
}

export function useRoomConnectionFlow({
    tabId,
    roomLabel,
    isActive,
    autoConnect,
    backendOnline,
    isRoomActiveOnCluster,
    isEndingConference,
    isEndingConferenceRef,
    manualDisconnectRef,
    nodeAddress,
    setNodeAddress,
    conferenceAlias,
    setConferenceAlias,
    displayName,
    setDisplayName,
    pin,
    setPin,
    resolvedNode,
    isConnected,
    isStandby,
    sseConnected,
    loading,
    setLoading,
    reconnectingAttempt,
    role,
    activeLayoutName,
    participantCount,
    raisedHandsCount,
    disconnectNotice,
    requestToken,
    releaseToken,
    suppressAutoReconnect,
    stopAllMedia,
    resetQos,
    syncCalledEndpoint,
    setLastResponse,
    onSummaryChange,
    onRegisterHandle,
    onOpenDevStudio,
    onAliasChanged,
}: UseRoomConnectionFlowParams) {
    const [connectError, setConnectError] = useState<string | null>(null);
    const [showConnEditor, setShowConnEditor] = useState(false);
    const [draftNode, setDraftNode] = useState(nodeAddress);
    const [draftAlias, setDraftAlias] = useState(conferenceAlias);
    const [draftDisplayName, setDraftDisplayName] = useState(displayName);
    const [draftPin, setDraftPin] = useState(pin);

    const pendingDraftReconnectRef = useRef(false);
    const didAutoConnectRef = useRef(false);
    const ticketFetchedForAliasRef = useRef('');
    const autoConnectAttemptedRef = useRef('');
    const handleRequestTokenRef = useRef<() => Promise<void>>(async () => undefined);
    const disconnectAndReleaseRef = useRef<() => Promise<void>>(async () => undefined);
    const isConnectedRef = useRef(isConnected);
    const loadingRef = useRef(loading);

    useEffect(() => {
        isConnectedRef.current = isConnected;
        loadingRef.current = loading;
    }, [isConnected, loading]);

    useEffect(() => {
        onSummaryChange(tabId, {
            alias: conferenceAlias.trim(),
            label: roomLabel || conferenceAlias.trim(),
            nodeAddress: resolvedNode,
            displayName: displayName.trim(),
            connected: isConnected,
            sseConnected,
            connecting: loading || reconnectingAttempt > 0 || (isConnected && !sseConnected),
            hasError: !isConnected && Boolean(connectError),
            role,
            layout: activeLayoutName,
            participantCount,
            raisedHandsCount,
        });
    }, [
        activeLayoutName,
        conferenceAlias,
        connectError,
        displayName,
        isConnected,
        loading,
        onSummaryChange,
        participantCount,
        raisedHandsCount,
        reconnectingAttempt,
        resolvedNode,
        role,
        roomLabel,
        sseConnected,
        tabId,
    ]);

    useEffect(() => {
        if (!onRegisterHandle) return;
        onRegisterHandle(tabId, {
            disconnectAndRelease: async () => {
                await disconnectAndReleaseRef.current();
            },
            stopMonitorOnly: async () => {
                await stopAllMedia();
            },
            connectNow: () => {
                if (!isConnectedRef.current && !loadingRef.current) {
                    void handleRequestTokenRef.current();
                }
            },
            setExternalLog: (text: string) => setLastResponse(text),
            openDevStudio: onOpenDevStudio,
        });
        return () => onRegisterHandle(tabId, null);
    }, [onOpenDevStudio, onRegisterHandle, setLastResponse, stopAllMedia, tabId]);

    const handleRequestToken = useCallback(async () => {
        if (isEndingConferenceRef.current) return;
        manualDisconnectRef.current = false;
        setLoading(true);
        setConnectError(null);
        try {
            await stopAllMedia();
            let targetPin = pin;
            let targetNode = nodeAddress;
            const trimmedAlias = conferenceAlias.trim();
            const alreadyFetchedTicket = ticketFetchedForAliasRef.current === trimmedAlias;
            const needsTicket =
                backendOnline &&
                Boolean(trimmedAlias) &&
                (!targetNode.trim() || (!targetPin.trim() && !alreadyFetchedTicket));
            if (needsTicket) {
                ticketFetchedForAliasRef.current = trimmedAlias;
                const ticket = await opsApi.monitorTicket(trimmedAlias, 'host').catch(() => null);
                if (ticket) {
                    if (ticket.pin && !targetPin.trim()) {
                        targetPin = ticket.pin;
                        setPin(ticket.pin);
                    }
                    if (ticket.nodeIp && !targetNode.trim()) {
                        targetNode = ticket.nodeIp;
                        setNodeAddress(ticket.nodeIp);
                    }
                }
            }
            const json = await requestToken(displayName, targetPin, false, targetNode);
            setLastResponse(JSON.stringify(json, null, 2));
            if (json && json.status === 'success') {
                setShowConnEditor(false);
            } else {
                const reason =
                    typeof json?.result === 'string'
                        ? json.result
                        : typeof json?.message === 'string'
                            ? json.message
                            : 'Không thể kết nối vào phòng họp Pexip';
                setConnectError(reason);
            }
        } catch (err: unknown) {
            const msg = getErrorMessage(err);
            setLastResponse(`Error: ${msg}`);
            setConnectError(msg);
        } finally {
            setLoading(false);
        }
    }, [
        backendOnline,
        conferenceAlias,
        displayName,
        isEndingConferenceRef,
        manualDisconnectRef,
        nodeAddress,
        pin,
        requestToken,
        setLastResponse,
        setLoading,
        setNodeAddress,
        setPin,
        stopAllMedia,
    ]);

    useEffect(() => {
        handleRequestTokenRef.current = handleRequestToken;
    }, [handleRequestToken]);

    useEffect(() => {
        if (!autoConnect || didAutoConnectRef.current) return;
        didAutoConnectRef.current = true;
        if ((!backendOnline && !nodeAddress.trim()) || !conferenceAlias.trim() || !displayName.trim()) {
            return;
        }
        queueMicrotask(() => {
            void handleRequestToken();
        });
    }, [autoConnect, backendOnline, conferenceAlias, displayName, handleRequestToken, nodeAddress]);

    useEffect(() => {
        if (disconnectNotice) manualDisconnectRef.current = true;
    }, [disconnectNotice, manualDisconnectRef]);

    useEffect(() => {
        const trimmedAlias = conferenceAlias.trim();
        if (!isActive || !isRoomActiveOnCluster) {
            autoConnectAttemptedRef.current = '';
            if (!isActive) manualDisconnectRef.current = false;
            return;
        }
        if (!isStandby || loading || manualDisconnectRef.current || isEndingConference) return;
        if ((!backendOnline && !nodeAddress.trim()) || !trimmedAlias || !displayName.trim()) return;
        if (autoConnectAttemptedRef.current === trimmedAlias) return;
        autoConnectAttemptedRef.current = trimmedAlias;
        queueMicrotask(() => {
            void handleRequestToken();
        });
    }, [
        backendOnline,
        conferenceAlias,
        displayName,
        handleRequestToken,
        isActive,
        isEndingConference,
        isRoomActiveOnCluster,
        isStandby,
        loading,
        manualDisconnectRef,
        nodeAddress,
    ]);

    const handleReleaseToken = useCallback(async () => {
        manualDisconnectRef.current = true;
        await stopAllMedia();
        resetQos();
        syncCalledEndpoint('POST', 'release_token', '');
        await releaseToken();
        setLastResponse('// Token released.');
    }, [manualDisconnectRef, releaseToken, resetQos, setLastResponse, stopAllMedia, syncCalledEndpoint]);

    useEffect(() => {
        disconnectAndReleaseRef.current = async () => {
            manualDisconnectRef.current = true;
            suppressAutoReconnect();
            await stopAllMedia();
            await releaseToken();
        };
    }, [manualDisconnectRef, releaseToken, stopAllMedia, suppressAutoReconnect]);

    const handleToggleConnEditor = useCallback(() => {
        if (!showConnEditor) {
            setDraftNode(nodeAddress);
            setDraftAlias(conferenceAlias);
            setDraftDisplayName(displayName);
            setDraftPin(pin);
        }
        setShowConnEditor((prev) => !prev);
    }, [conferenceAlias, displayName, nodeAddress, pin, showConnEditor]);

    const handleDraftReconnectClick = useCallback(() => {
        const unchanged =
            nodeAddress === draftNode &&
            conferenceAlias === draftAlias &&
            displayName === draftDisplayName &&
            pin === draftPin;
        if (unchanged) {
            void handleRequestToken();
            return;
        }
        if (conferenceAlias !== draftAlias) onAliasChanged();
        setNodeAddress(draftNode);
        setConferenceAlias(draftAlias);
        setDisplayName(draftDisplayName);
        setPin(draftPin);
        pendingDraftReconnectRef.current = true;
    }, [
        conferenceAlias,
        displayName,
        draftAlias,
        draftDisplayName,
        draftNode,
        draftPin,
        handleRequestToken,
        nodeAddress,
        onAliasChanged,
        pin,
        setConferenceAlias,
        setDisplayName,
        setNodeAddress,
        setPin,
    ]);

    useEffect(() => {
        if (!pendingDraftReconnectRef.current) return;
        if (
            nodeAddress === draftNode &&
            conferenceAlias === draftAlias &&
            displayName === draftDisplayName &&
            pin === draftPin
        ) {
            pendingDraftReconnectRef.current = false;
            queueMicrotask(() => {
                void handleRequestToken();
            });
        }
    }, [
        conferenceAlias,
        displayName,
        draftAlias,
        draftDisplayName,
        draftNode,
        draftPin,
        handleRequestToken,
        nodeAddress,
        pin,
    ]);

    const handleRequestTokenClick = useCallback(() => void handleRequestToken(), [handleRequestToken]);
    const handleReleaseTokenClick = useCallback(() => void handleReleaseToken(), [handleReleaseToken]);
    const handleCloseConnEditor = useCallback(() => setShowConnEditor(false), []);
    const handleDismissConnectError = useCallback(() => setConnectError(null), []);

    return {
        isConnectedRef,
        connectError,
        showConnEditor,
        setShowConnEditor,
        draftNode,
        setDraftNode,
        draftAlias,
        setDraftAlias,
        draftDisplayName,
        setDraftDisplayName,
        draftPin,
        setDraftPin,
        handleRequestTokenClick,
        handleReleaseTokenClick,
        handleToggleConnEditor,
        handleCloseConnEditor,
        handleDismissConnectError,
        handleDraftReconnectClick,
    };
}
