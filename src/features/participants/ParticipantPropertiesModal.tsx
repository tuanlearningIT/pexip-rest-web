import { useRef, type FC } from 'react';
import { createPortal } from 'react-dom';
import { Activity, Copy, Info, Pin, X } from 'lucide-react';
import type { OpsParticipant } from '@contracts/cluster';
import { QOS_BADGE_STYLES } from '@/constants/qos';
import { useModalA11y } from '@/hooks/useModalA11y';
import { Z_INDEX } from '@/styles/zIndex';
import type { ActiveSlotItem, PexipParticipant } from '@/types/layout';
import type { ParticipantQosSummary } from '@/types/pexip';
import { formatRoleLabel } from '@/utils/formatters';
import { ParticipantPersonalLayoutSection } from './ParticipantPersonalLayoutSection';
import { resolveParticipantQuality } from './participantQuality';

interface ParticipantPropertiesModalProps {
    participant: PexipParticipant;
    allParticipants?: PexipParticipant[];
    nodeAddress?: string;
    conferenceAlias?: string;
    token?: string;
    canControl?: boolean;
    opsMeta?: OpsParticipant;
    qos?: ParticipantQosSummary;
    slotItem?: ActiveSlotItem;
    totalSlots: number;
    canPinSlot: boolean;
    onPinSlot?: (uuid: string, slotIndex: number) => void;
    onClose: () => void;
}

export const ParticipantPropertiesModal: FC<ParticipantPropertiesModalProps> = ({
    participant: p,
    allParticipants,
    nodeAddress,
    conferenceAlias,
    token,
    canControl = false,
    opsMeta,
    qos,
    slotItem,
    totalSlots,
    canPinSlot,
    onPinSlot,
    onClose,
}) => {
    const dialogRef = useRef<HTMLDivElement | null>(null);
    useModalA11y(dialogRef, onClose, true);

    const displayName = p.overlay_text || p.display_name || p.uri || 'Điểm cầu';
    const isMuted = p.is_muted === 'YES' || Boolean(p.is_client_muted);
    const isVideoMuted = Boolean(p.is_video_muted);
    const qualityLevel = resolveParticipantQuality(qos, opsMeta?.packetLoss);
    const qualityStyle = qualityLevel ? QOS_BADGE_STYLES[qualityLevel] : null;
    const txKbps = qos?.txBitrateKbps ?? opsMeta?.txBitrate ?? 0;
    const rxKbps = qos?.rxBitrateKbps ?? opsMeta?.rxBitrate ?? 0;
    const lossPct = qos?.maxPacketLossPct ?? opsMeta?.packetLoss ?? 0;

    return createPortal(
        <div
            className="ops-modal-overlay"
            style={{ zIndex: Z_INDEX.dialog }}
            role="dialog"
            aria-modal="true"
            aria-label={`Thông số kỹ thuật điểm cầu ${displayName}`}
        >
            <div
                ref={dialogRef}
                tabIndex={-1}
                onClick={(e) => e.stopPropagation()}
                className="ops-panel w-[520px] max-w-[94vw] max-h-[90vh] flex flex-col overflow-hidden outline-none"
            >
                <div className="rmx-pane-header h-[34px] px-3 shrink-0">
                    <span className="inline-flex items-center gap-1.5 font-bold truncate">
                        <Info size={13} className="text-[var(--text-accent)] shrink-0" />
                        <span className="truncate">Participant Properties — {displayName}</span>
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

                <div className="flex-1 min-h-0 overflow-y-auto p-3.5 flex flex-col gap-3 text-xs">
                    <div className="ops-subpanel p-2.5 grid grid-cols-[125px_1fr] gap-y-1.5 gap-x-2">
                        <span className="text-[var(--text-muted)]">Tên hiển thị:</span>
                        <strong className="text-[var(--text-primary)] break-all">{displayName}</strong>

                        <span className="text-[var(--text-muted)]">Địa chỉ / URI:</span>
                        <span className="ops-mono text-[var(--text-accent)] break-all">
                            {p.uri || opsMeta?.alias || '—'}
                        </span>

                        <span className="text-[var(--text-muted)]">UUID phiên gọi:</span>
                        <span className="inline-flex items-center gap-1.5 min-w-0">
                            <span className="ops-mono text-[11px] text-[var(--text-secondary)] truncate">
                                {p.uuid}
                            </span>
                            <button
                                type="button"
                                className="ops-btn ops-btn--xs shrink-0"
                                onClick={() => void navigator.clipboard?.writeText(p.uuid)}
                                title="Sao chép UUID"
                            >
                                <Copy size={10} />
                            </button>
                        </span>

                        <span className="text-[var(--text-muted)]">Giao thức &amp; Vai trò:</span>
                        <span className="text-[var(--text-primary)]">
                            <b>{(p.protocol || opsMeta?.protocol || '—').toUpperCase()}</b> ·{' '}
                            {formatRoleLabel(p.role)} ·{' '}
                            {opsMeta?.direction === 'out' || p.call_direction === 'out'
                                ? 'Gọi ra (Dial-out)'
                                : 'Gọi vào (Dial-in)'}
                        </span>

                        <span className="text-[var(--text-muted)]">Conferencing Node:</span>
                        <span className="ops-mono text-[var(--text-secondary)]">
                            {opsMeta?.node || '—'}
                        </span>

                        <span className="text-[var(--text-muted)]">Thiết bị / Vendor:</span>
                        <span className="text-[var(--text-secondary)] break-all">
                            {opsMeta?.vendor || '—'}
                        </span>
                    </div>

                    <div className="ops-subpanel p-2.5 flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                            <strong className="inline-flex items-center gap-1.5 text-[var(--text-primary)]">
                                <Activity size={13} className="text-[var(--text-accent)]" />
                                Thông số Kênh truyền &amp; Media (Realtime)
                            </strong>
                            {qualityStyle && (
                                <span
                                    className="ops-badge"
                                    style={{ color: qualityStyle.color }}
                                >
                                    {qualityStyle.label}
                                </span>
                            )}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <span className="text-[var(--text-muted)]">Bitrate Tx / Rx:</span>{' '}
                                <b className="ops-tabular">
                                    {txKbps} / {rxKbps} kbps
                                </b>
                            </div>
                            <div>
                                <span className="text-[var(--text-muted)]">Mất gói (Loss):</span>{' '}
                                <b className="ops-tabular">{lossPct}%</b>
                            </div>
                            <div>
                                <span className="text-[var(--text-muted)]">Độ trễ Jitter:</span>{' '}
                                <b className="ops-tabular">{qos ? `${qos.maxJitterMs} ms` : '—'}</b>
                            </div>
                            <div>
                                <span className="text-[var(--text-muted)]">Codec &amp; Khung hình:</span>{' '}
                                <b className="ops-mono">
                                    {qos?.videoCodec
                                        ? `${qos.videoCodec} ${qos.videoResolution || ''}`
                                        : '—'}
                                </b>
                            </div>
                            <div>
                                <span className="text-[var(--text-muted)]">Trạng thái Micro:</span>{' '}
                                <b>{isMuted ? 'Đang tắt (Muted)' : 'Đang mở (Active)'}</b>
                            </div>
                            <div>
                                <span className="text-[var(--text-muted)]">Trạng thái Camera:</span>{' '}
                                <b>{isVideoMuted ? 'Tạm dừng (Suspended)' : 'Đang phát'}</b>
                            </div>
                        </div>
                    </div>

                    {canPinSlot && totalSlots > 0 && onPinSlot && (
                        <div className="ops-subpanel p-2.5 flex items-center justify-between gap-2 flex-wrap">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-secondary)]">
                                <Pin size={12} className="text-[var(--text-accent)]" />
                                Ấn định Ô hiển thị (Video Forcing):
                            </span>
                            <select
                                className="ops-select ops-select--sm"
                                value={slotItem ? String(slotItem.slot) : ''}
                                onChange={(e) => {
                                    if (e.target.value !== '') {
                                        onPinSlot(p.uuid, Number(e.target.value));
                                    }
                                }}
                                aria-label="Chọn ô hiển thị trên layout"
                            >
                                <option value="">
                                    {slotItem ? `Đang ở Ô #${slotItem.slot + 1}` : '-- Chọn ô trên sân khấu --'}
                                </option>
                                {Array.from({ length: totalSlots }, (_, idx) => (
                                    <option key={idx} value={String(idx)}>
                                        Ghim vào Ô #{idx + 1}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    {canControl && token && nodeAddress && conferenceAlias && allParticipants && allParticipants.length > 0 && (
                        <ParticipantPersonalLayoutSection
                            participant={p}
                            allParticipants={allParticipants}
                            nodeAddress={nodeAddress}
                            conferenceAlias={conferenceAlias}
                            token={token}
                        />
                    )}
                </div>

                <div className="rmx-modal-footer justify-end">
                    <button type="button" className="ops-btn ops-btn--sm ops-btn--primary" onClick={onClose}>
                        Đóng
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};
