import { memo, type FC } from 'react';
import { Mic, MicOff, Monitor, MonitorOff, PhoneOff, Video, VideoOff } from 'lucide-react';
import type { BatchParticipantAction } from '../../types/pexip';

interface BatchActionsBarProps {
    busy: boolean;
    selectedUuids: string[];
    onSelectAll: () => void;
    onSelectGuests: () => void;
    onClearSelection: () => void;
    onBatchAction: (uuids: string[], action: BatchParticipantAction) => void;
}

export const BatchActionsBar: FC<BatchActionsBarProps> = memo(
    ({ busy, selectedUuids, onSelectAll, onSelectGuests, onClearSelection, onBatchAction }) => {
        const hasSelection = selectedUuids.length > 0;
        return (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <button type="button" onClick={onSelectAll} className="ops-btn ops-btn--xs">
                    Chọn tất cả
                </button>
                <button type="button" onClick={onSelectGuests} className="ops-btn ops-btn--xs">
                    Chọn Guest
                </button>
                <button type="button" onClick={onClearSelection} className="ops-btn ops-btn--xs">
                    Bỏ chọn
                </button>
                <span style={{ color: 'var(--border-strong)', margin: '0 2px' }}>|</span>
                <button
                    type="button"
                    disabled={busy || !hasSelection}
                    onClick={() => onBatchAction(selectedUuids, 'mute')}
                    className="ops-btn ops-btn--xs ops-btn--danger"
                >
                    <MicOff size={11} /> Tắt tiếng nhóm
                </button>
                <button
                    type="button"
                    disabled={busy || !hasSelection}
                    onClick={() => onBatchAction(selectedUuids, 'unmute')}
                    className="ops-btn ops-btn--xs ops-btn--success"
                >
                    <Mic size={11} /> Mở tiếng nhóm
                </button>
                <button
                    type="button"
                    disabled={busy || !hasSelection}
                    onClick={() => onBatchAction(selectedUuids, 'video_muted')}
                    className="ops-btn ops-btn--xs ops-btn--amber"
                >
                    <VideoOff size={11} /> Tắt hình nhóm
                </button>
                <button
                    type="button"
                    disabled={busy || !hasSelection}
                    onClick={() => onBatchAction(selectedUuids, 'video_unmuted')}
                    className="ops-btn ops-btn--xs ops-btn--primary"
                >
                    <Video size={11} /> Mở hình nhóm
                </button>
                <button
                    type="button"
                    disabled={busy || !hasSelection}
                    onClick={() => onBatchAction(selectedUuids, 'allowrxpresentation')}
                    className="ops-btn ops-btn--xs"
                    title="Cho phép nhóm nhận nội dung chia sẻ"
                >
                    <Monitor size={11} /> Nhận Share
                </button>
                <button
                    type="button"
                    disabled={busy || !hasSelection}
                    onClick={() => onBatchAction(selectedUuids, 'denyrxpresentation')}
                    className="ops-btn ops-btn--xs"
                    title="Chặn nhóm nhận nội dung chia sẻ"
                >
                    <MonitorOff size={11} /> Chặn Share
                </button>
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
                    className="ops-btn ops-btn--xs ops-btn--danger"
                >
                    <PhoneOff size={11} /> Ngắt nhóm
                </button>
            </div>
        );
    }
);
