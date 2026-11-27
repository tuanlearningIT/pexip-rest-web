import { memo, type CSSProperties, type FC } from 'react';
import {
    Mic,
    MicOff,
    Monitor,
    MonitorOff,
    PhoneOff,
    ShieldCheck,
    User,
    Users,
    Video,
    VideoOff,
} from 'lucide-react';
import type { Role } from '@contracts/cluster';
import type { BatchParticipantAction } from '@/types/pexip';

interface BatchActionsBarProps {
    busy: boolean;
    selectedUuids: string[];
    onSelectGuests: () => void;
    onClearSelection: () => void;
    onBatchAction: (uuids: string[], action: BatchParticipantAction) => void;
    onSetRoleParticipants?: (uuids: string[], role: Role) => void;
}

export const BatchActionsBar: FC<BatchActionsBarProps> = memo(
    ({
        busy,
        selectedUuids,
        onSelectGuests,
        onClearSelection,
        onBatchAction,
        onSetRoleParticipants,
    }) => {
        const hasSelection = selectedUuids.length > 0;
        return (
            <div style={styles.bar} role="toolbar" aria-label="Thao tác nhanh điểm cầu">
                <button
                    type="button"
                    onClick={onSelectGuests}
                    className="ops-btn ops-btn--xs"
                    style={styles.iconBtn}
                    title="Chọn tất cả Guest"
                    aria-label="Chọn Guest"
                >
                    <Users size={12} />
                </button>

                <span style={styles.sep} />

                <button
                    type="button"
                    disabled={busy || !hasSelection}
                    onClick={() => onBatchAction(selectedUuids, 'mute')}
                    className="ops-btn ops-btn--xs"
                    style={styles.iconBtn}
                    title="Tắt tiếng nhóm"
                    aria-label="Tắt tiếng nhóm"
                >
                    <MicOff size={12} />
                </button>
                <button
                    type="button"
                    disabled={busy || !hasSelection}
                    onClick={() => onBatchAction(selectedUuids, 'unmute')}
                    className="ops-btn ops-btn--xs"
                    style={styles.iconBtn}
                    title="Mở tiếng nhóm"
                    aria-label="Mở tiếng nhóm"
                >
                    <Mic size={12} />
                </button>
                <button
                    type="button"
                    disabled={busy || !hasSelection}
                    onClick={() => onBatchAction(selectedUuids, 'video_muted')}
                    className="ops-btn ops-btn--xs"
                    style={styles.iconBtn}
                    title="Tắt hình nhóm"
                    aria-label="Tắt hình nhóm"
                >
                    <VideoOff size={12} />
                </button>
                <button
                    type="button"
                    disabled={busy || !hasSelection}
                    onClick={() => onBatchAction(selectedUuids, 'video_unmuted')}
                    className="ops-btn ops-btn--xs"
                    style={styles.iconBtn}
                    title="Mở hình nhóm"
                    aria-label="Mở hình nhóm"
                >
                    <Video size={12} />
                </button>

                <span style={styles.sep} />

                <button
                    type="button"
                    disabled={busy || !hasSelection}
                    onClick={() => onBatchAction(selectedUuids, 'allowrxpresentation')}
                    className="ops-btn ops-btn--xs"
                    style={styles.iconBtn}
                    title="Cho phép nhóm nhận nội dung chia sẻ"
                    aria-label="Cho phép nhóm nhận chia sẻ"
                >
                    <Monitor size={12} />
                </button>
                <button
                    type="button"
                    disabled={busy || !hasSelection}
                    onClick={() => onBatchAction(selectedUuids, 'denyrxpresentation')}
                    className="ops-btn ops-btn--xs"
                    style={styles.iconBtn}
                    title="Chặn nhóm nhận nội dung chia sẻ"
                    aria-label="Chặn nhóm nhận chia sẻ"
                >
                    <MonitorOff size={12} />
                </button>

                {onSetRoleParticipants && (
                    <>
                        <span style={styles.sep} />
                        <button
                            type="button"
                            disabled={busy || !hasSelection}
                            onClick={() => onSetRoleParticipants(selectedUuids, 'chair')}
                            className="ops-btn ops-btn--xs"
                            style={styles.iconBtn}
                            title="Nâng nhóm đã chọn lên Host"
                            aria-label="Nâng lên Host"
                        >
                            <ShieldCheck size={12} />
                        </button>
                        <button
                            type="button"
                            disabled={busy || !hasSelection}
                            onClick={() => onSetRoleParticipants(selectedUuids, 'guest')}
                            className="ops-btn ops-btn--xs"
                            style={styles.iconBtn}
                            title="Chuyển nhóm đã chọn thành Guest"
                            aria-label="Chuyển thành Guest"
                        >
                            <User size={12} />
                        </button>
                    </>
                )}

                <span style={styles.sep} />

                <button
                    type="button"
                    disabled={busy || !hasSelection}
                    onClick={() => {
                        if (
                            window.confirm(
                                `Ngắt kết nối ${selectedUuids.length} điểm cầu đang chọn?`
                            )
                        ) {
                            onBatchAction(selectedUuids, 'disconnect');
                            onClearSelection();
                        }
                    }}
                    className="ops-btn ops-btn--xs ops-btn--red-soft"
                    style={styles.iconBtn}
                    title="Ngắt kết nối nhóm đã chọn"
                    aria-label="Ngắt nhóm"
                >
                    <PhoneOff size={12} />
                </button>

                {hasSelection && (
                    <span className="ops-badge ops-tabular" style={{ marginLeft: 2 }}>
                        {selectedUuids.length}
                    </span>
                )}
            </div>
        );
    }
);

const styles: Record<string, CSSProperties> = {
    bar: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 3,
        flexWrap: 'wrap',
    },
    iconBtn: {
        width: 24,
        height: 24,
        padding: 0,
    },
    sep: {
        width: 1,
        height: 14,
        backgroundColor: 'var(--border-default)',
        margin: '0 2px',
    },
};
