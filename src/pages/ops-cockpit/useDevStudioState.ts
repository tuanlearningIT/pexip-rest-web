import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_SELECTED_ENDPOINT } from '@/constants/endpoints';
import { findMatchingEndpoint } from '@/features/workspace/hooks/useRoomCommands';
import type { ApiEndpointDef, HttpMethod, SessionDisconnectNotice } from '@/types/pexip';

export function useDevStudioState(disconnectNotice: SessionDisconnectNotice | null) {
    const [selectedUuid, setSelectedUuid] = useState('');
    const [selectedApi, setSelectedApi] = useState<ApiEndpointDef>(DEFAULT_SELECTED_ENDPOINT);
    const [customMethod, setCustomMethod] = useState<HttpMethod>(DEFAULT_SELECTED_ENDPOINT.method);
    const [customPath, setCustomPath] = useState<string>(DEFAULT_SELECTED_ENDPOINT.path);
    const [requestBody, setRequestBody] = useState<string>(
        DEFAULT_SELECTED_ENDPOINT.defaultBody || ''
    );
    const [lastResponse, setLastResponse] = useState<string>(
        '// Kết quả JSON từ Pexip sẽ hiển thị ở đây...'
    );
    const [showDevStudio, setShowDevStudio] = useState(false);

    useEffect(() => {
        if (!disconnectNotice) return;
        const msg = `// [${disconnectNotice.at}] Tự động ngắt phiên: ${disconnectNotice.reason}`;
        queueMicrotask(() => setLastResponse(msg));
    }, [disconnectNotice]);

    const handleCloseDevStudio = useCallback(() => setShowDevStudio(false), []);
    const handleOpenDevStudio = useCallback(() => setShowDevStudio(true), []);

    const syncCalledEndpoint = useCallback(
        (method: HttpMethod, calledPath: string, calledBody?: string) => {
            const matched = findMatchingEndpoint(method, calledPath);
            if (matched) setSelectedApi(matched);
            setCustomMethod(method);
            setCustomPath(calledPath);
            if (calledBody !== undefined) setRequestBody(calledBody);
            else if (method === 'GET' || method === 'DELETE') setRequestBody('');

            const uuidMatch = calledPath.match(/^participants\/([^/]+)\//);
            if (uuidMatch?.[1] && uuidMatch[1] !== '{uuid}') {
                setSelectedUuid(decodeURIComponent(uuidMatch[1]));
            }
        },
        []
    );

    const handleSelectEndpoint = useCallback((ep: ApiEndpointDef) => {
        setSelectedApi(ep);
        setCustomMethod(ep.method);
        setCustomPath(ep.path);
        setRequestBody(ep.defaultBody || '');
    }, []);

    return {
        selectedUuid,
        setSelectedUuid,
        selectedApi,
        customMethod,
        setCustomMethod,
        customPath,
        setCustomPath,
        requestBody,
        setRequestBody,
        lastResponse,
        setLastResponse,
        showDevStudio,
        setShowDevStudio,
        handleOpenDevStudio,
        handleCloseDevStudio,
        syncCalledEndpoint,
        handleSelectEndpoint,
    };
}
