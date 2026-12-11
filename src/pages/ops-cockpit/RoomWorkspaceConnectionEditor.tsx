import type { FC } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { ConnectionBar } from '@/features/workspace/connection/ConnectionBar';
import type {
    NodeHealthResult,
    ParticipantSyncState,
    SessionDisconnectNotice,
} from '@/types/pexip';

interface SharedConnectionEditorProps {
    draftNode: string;
    setDraftNode: (v: string) => void;
    draftAlias: string;
    setDraftAlias: (v: string) => void;
    draftDisplayName: string;
    setDraftDisplayName: (v: string) => void;
    draftPin: string;
    setDraftPin: (v: string) => void;
    connectedNode: string;
    selfUuid: string;
    role: string;
    sseConnected: boolean;
    loading: boolean;
    mgmtNode: string;
    nodeHealthResults: NodeHealthResult[];
    checkingHealth: boolean;
    onCheckHealth: () => void;
    onRequestToken: () => void;
    onToggleSSE: () => void;
    onResyncSSE: () => void;
    onReleaseToken: () => void;
}

export const RoomConnectionEditorBanner: FC<
    SharedConnectionEditorProps & { onClose: () => void }
> = ({
    draftNode,
    setDraftNode,
    draftAlias,
    setDraftAlias,
    draftDisplayName,
    setDraftDisplayName,
    draftPin,
    setDraftPin,
    connectedNode,
    selfUuid,
    role,
    sseConnected,
    loading,
    mgmtNode,
    nodeHealthResults,
    checkingHealth,
    onCheckHealth,
    onRequestToken,
    onToggleSSE,
    onResyncSSE,
    onReleaseToken,
    onClose,
}) => (
    <div className="flex flex-col gap-1.5 pt-1.5 px-3 pb-1 bg-[var(--surface-sub)] border-b border-[var(--border-subtle)]">
        <div className="flex items-center justify-between gap-2">
            <span className="text-[length:var(--text-xs)] font-bold text-[var(--text-secondary)]">
                Chỉnh sửa thông số kết nối phòng
            </span>
            <button
                type="button"
                onClick={onClose}
                className="ops-icon-btn w-[var(--ctrl-xs)] h-[var(--ctrl-xs)]"
                title="Đóng form sửa kết nối"
                aria-label="Đóng form sửa kết nối"
            >
                <X size={13} />
            </button>
        </div>
        <ConnectionBar
            nodeAddress={draftNode}
            setNodeAddress={setDraftNode}
            conferenceAlias={draftAlias}
            setConferenceAlias={setDraftAlias}
            displayName={draftDisplayName}
            setDisplayName={setDraftDisplayName}
            pin={draftPin}
            setPin={setDraftPin}
            token=""
            connectedNode={connectedNode}
            selfUuid={selfUuid}
            role={role}
            sseConnected={sseConnected}
            loading={loading}
            mgmtNode={mgmtNode}
            nodeHealthResults={nodeHealthResults}
            checkingHealth={checkingHealth}
            onCheckHealth={onCheckHealth}
            onRequestToken={onRequestToken}
            onToggleSSE={onToggleSSE}
            onResyncSSE={onResyncSSE}
            onReleaseToken={onReleaseToken}
        />
    </div>
);

export const RoomDisconnectedConnectView: FC<
    SharedConnectionEditorProps & {
        token: string;
        sseRetryCount: number;
        reconnectingAttempt: number;
        syncState: ParticipantSyncState;
        connectError: string | null;
        onDismissConnectError: () => void;
        disconnectNotice: SessionDisconnectNotice | null;
        onDismissDisconnectNotice: () => void;
    }
> = ({
    draftNode,
    setDraftNode,
    draftAlias,
    setDraftAlias,
    draftDisplayName,
    setDraftDisplayName,
    draftPin,
    setDraftPin,
    token,
    connectedNode,
    selfUuid,
    role,
    sseConnected,
    sseRetryCount,
    reconnectingAttempt,
    syncState,
    loading,
    mgmtNode,
    nodeHealthResults,
    checkingHealth,
    connectError,
    onDismissConnectError,
    disconnectNotice,
    onDismissDisconnectNotice,
    onCheckHealth,
    onRequestToken,
    onToggleSSE,
    onResyncSSE,
    onReleaseToken,
}) => (
    <div className="flex-1 flex items-center justify-center p-5 overflow-y-auto">
        <div className="w-full max-w-[880px] flex flex-col gap-2.5">
            <div className="flex flex-col gap-[3px] pl-0.5">
                <strong className="text-[15px] text-[var(--text-primary)]">
                    Kết nối Phòng họp Pexip
                </strong>
                <span className="text-[12px] text-[var(--text-muted)]">
                    Chọn nhanh phòng đang họp ở cột bên trái hoặc nhập thông tin kết nối bên dưới.
                </span>
            </div>
            {connectError && (
                <div className="flex items-center gap-2 px-2.5 py-[7px] bg-[var(--badge-amber-bg)] border border-[var(--badge-amber-border)] text-[var(--badge-amber-text)] text-[11.5px] font-medium shrink-0">
                    <AlertCircle size={14} className="shrink-0" />
                    <span className="flex-1 min-w-0">Không thể kết nối: {connectError}</span>
                    <button
                        type="button"
                        onClick={onDismissConnectError}
                        className="ops-icon-btn w-5 h-5 border-0"
                        title="Đóng thông báo"
                    >
                        <X size={12} />
                    </button>
                </div>
            )}
            <ConnectionBar
                nodeAddress={draftNode}
                setNodeAddress={setDraftNode}
                conferenceAlias={draftAlias}
                setConferenceAlias={setDraftAlias}
                displayName={draftDisplayName}
                setDisplayName={setDraftDisplayName}
                pin={draftPin}
                setPin={setDraftPin}
                token={token}
                connectedNode={connectedNode}
                selfUuid={selfUuid}
                role={role}
                sseConnected={sseConnected}
                sseRetryCount={sseRetryCount}
                reconnectingAttempt={reconnectingAttempt}
                syncState={syncState}
                loading={loading}
                mgmtNode={mgmtNode}
                nodeHealthResults={nodeHealthResults}
                checkingHealth={checkingHealth}
                disconnectNotice={disconnectNotice}
                onDismissDisconnectNotice={onDismissDisconnectNotice}
                onCheckHealth={onCheckHealth}
                onRequestToken={onRequestToken}
                onToggleSSE={onToggleSSE}
                onResyncSSE={onResyncSSE}
                onReleaseToken={onReleaseToken}
            />
        </div>
    </div>
);
