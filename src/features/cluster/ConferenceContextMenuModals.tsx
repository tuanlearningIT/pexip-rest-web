import { useRef, useState, type FC, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Info, Lock, MessageSquare, Radio, Trash2, X } from 'lucide-react';
import { useModalA11y } from '@/hooks/useModalA11y';
import { opsApi } from '@/services';
import { Z_INDEX } from '@/styles/zIndex';
import type { ClusterRoomOverview } from '@/types/pexip';
import { getErrorMessage } from '@/utils/formatters';

interface ConferencePropertiesModalProps {
    room: ClusterRoomOverview;
    onOpenRoom: (room: ClusterRoomOverview) => void;
    onClose: () => void;
}

export const ConferencePropertiesModal: FC<ConferencePropertiesModalProps> = ({
    room,
    onOpenRoom,
    onClose,
}) => {
    const dialogRef = useRef<HTMLDivElement | null>(null);
    useModalA11y(dialogRef, onClose, true);

    const startText = room.startTime
        ? new Date(room.startTime).toLocaleString('vi-VN', { hour12: false })
        : 'Chưa hoạt động';

    return createPortal(
        <div
            className="ops-modal-overlay"
            style={{ zIndex: Z_INDEX.dialog }}
            role="dialog"
            aria-modal="true"
            aria-label={`Thông tin phòng họp ${room.name}`}
        >
            <div
                ref={dialogRef}
                tabIndex={-1}
                onClick={(e) => e.stopPropagation()}
                className="ops-panel w-[430px] max-w-[94vw] overflow-hidden outline-none"
            >
                <div className="rmx-pane-header h-[34px] px-3">
                    <span className="inline-flex items-center gap-1.5 font-bold">
                        <Info size={13} className="text-[var(--text-accent)]" />
                        Thông tin Phòng họp (Conference Properties)
                    </span>
                    <button
                        type="button"
                        className="ops-btn ops-btn--xs ops-btn--ghost"
                        onClick={onClose}
                        aria-label="Đóng"
                    >
                        <X size={13} />
                    </button>
                </div>

                <div className="p-3.5 flex flex-col gap-2.5 text-xs">
                    <div className="grid grid-cols-[125px_1fr] gap-y-1.5 gap-x-2">
                        <span className="text-[var(--text-muted)]">Tên phòng họp:</span>
                        <strong className="text-[var(--text-primary)]">{room.name}</strong>

                        <span className="text-[var(--text-muted)]">Alias chính:</span>
                        <span className="ops-mono text-[var(--text-accent)]">{room.primaryAlias}</span>

                        <span className="text-[var(--text-muted)]">Danh sách Alias:</span>
                        <span className="ops-mono text-[var(--text-secondary)] break-all">
                            {room.aliases.length > 0 ? room.aliases.join(', ') : room.primaryAlias}
                        </span>

                        <span className="text-[var(--text-muted)]">Trạng thái:</span>
                        <span className="inline-flex items-center gap-1.5">
                            <span
                                className={`ops-badge ${
                                    room.isActive ? 'ops-badge--emerald' : ''
                                }`}
                            >
                                {room.isActive ? 'Đang họp (Ongoing)' : 'Chờ kết nối (Idle)'}
                            </span>
                            {room.isLocked && (
                                <span className="ops-badge ops-badge--amber inline-flex items-center gap-1">
                                    <Lock size={10} /> Đã khóa
                                </span>
                            )}
                            {room.isRecording && (
                                <span className="ops-badge ops-badge--red inline-flex items-center gap-1">
                                    <Radio size={10} /> Đang ghi
                                </span>
                            )}
                        </span>

                        <span className="text-[var(--text-muted)]">Số điểm cầu:</span>
                        <strong className="ops-tabular text-[var(--text-primary)]">
                            {room.participantCount}
                        </strong>

                        <span className="text-[var(--text-muted)]">Thời điểm mở:</span>
                        <span className="ops-tabular text-[var(--text-secondary)]">{startText}</span>

                        <span className="text-[var(--text-muted)]">Loại dịch vụ:</span>
                        <span className="ops-mono text-[var(--text-secondary)]">
                            {room.serviceType || 'conference'}
                        </span>
                    </div>

                    <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
                        <button type="button" className="ops-btn ops-btn--sm" onClick={onClose}>
                            Đóng
                        </button>
                        <button
                            type="button"
                            className="ops-btn ops-btn--sm ops-btn--primary"
                            onClick={() => {
                                onOpenRoom(room);
                                onClose();
                            }}
                        >
                            Vào Bàn điều hành
                        </button>
                    </div>
                </div>
            </div>
        </div>,
        document.body
    );
};

interface ConferenceBannerModalProps {
    room: ClusterRoomOverview;
    onClose: () => void;
    onSuccess?: (msg: string) => void;
}

export const ConferenceBannerModal: FC<ConferenceBannerModalProps> = ({
    room,
    onClose,
    onSuccess,
}) => {
    const dialogRef = useRef<HTMLFormElement | null>(null);
    useModalA11y(dialogRef, onClose, true);
    const [text, setText] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const send = async (nextText: string) => {
        setBusy(true);
        setError(null);
        try {
            await opsApi.setConferenceBanner(room.primaryAlias, nextText);
            onSuccess?.(
                nextText
                    ? `Đã gửi Banner tới phòng ${room.name}`
                    : `Đã xóa Banner trên phòng ${room.name}`
            );
            onClose();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    const handleSubmit = (e: FormEvent) => {
        e.preventDefault();
        void send(text.trim());
    };

    return createPortal(
        <div
            className="ops-modal-overlay"
            style={{ zIndex: Z_INDEX.dialog }}
            role="dialog"
            aria-modal="true"
            aria-label={`Gửi tin nhắn Banner phòng ${room.name}`}
        >
            <form
                ref={dialogRef}
                tabIndex={-1}
                onSubmit={handleSubmit}
                onClick={(e) => e.stopPropagation()}
                className="ops-panel w-[440px] max-w-[94vw] overflow-hidden outline-none"
            >
                <div className="rmx-pane-header h-[34px] px-3">
                    <span className="inline-flex items-center gap-1.5 font-bold">
                        <MessageSquare size={13} className="text-[var(--text-accent)]" />
                        Tin nhắn / Banner Overlay — {room.name}
                    </span>
                    <button
                        type="button"
                        className="ops-btn ops-btn--xs ops-btn--ghost"
                        onClick={onClose}
                        aria-label="Đóng"
                    >
                        <X size={13} />
                    </button>
                </div>

                <div className="p-3.5 flex flex-col gap-2.5 text-xs">
                    <textarea
                        rows={3}
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        autoFocus
                        placeholder="Nhập nội dung tin nhắn hiển thị trên layout toàn bộ cuộc họp..."
                        className="w-full px-2.5 py-2 border border-[var(--border-default)] bg-[var(--surface-input)] text-[var(--text-primary)] resize-y outline-none"
                    />
                    {error && <div className="ops-error-box">{error}</div>}
                    <div className="flex items-center justify-between gap-2 pt-1">
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => void send('')}
                            className="ops-btn ops-btn--sm ops-btn--danger"
                        >
                            <Trash2 size={12} /> Xóa Banner đang hiện
                        </button>
                        <div className="flex gap-2">
                            <button type="button" className="ops-btn ops-btn--sm" onClick={onClose}>
                                Hủy
                            </button>
                            <button
                                type="submit"
                                disabled={busy || !text.trim()}
                                className="ops-btn ops-btn--sm ops-btn--primary"
                            >
                                Hiển thị lên Layout
                            </button>
                        </div>
                    </div>
                </div>
            </form>
        </div>,
        document.body
    );
};
