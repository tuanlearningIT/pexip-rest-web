import { useRef, type FC } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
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
    const { t } = useTranslation();
    const dialogRef = useRef<HTMLDivElement | null>(null);
    useModalA11y(dialogRef, onClose, true);

    const displayName = p.overlay_text || p.display_name || p.uri || t('participants.endpointFallback');
    const isMuted = p.is_muted === 'YES' || Boolean(p.is_client_muted);
    const isVideoMuted = Boolean(p.is_video_muted);
    const effectiveState =
        opsMeta?.state ??
        (p.service_type === 'connecting'
            ? 'connecting'
            : p.service_type === 'disconnected'
              ? 'disconnected'
              : 'connected');
    const isLive = effectiveState === 'connected' || effectiveState === 'waiting';
    const qualityLevel = resolveParticipantQuality(qos, opsMeta?.packetLoss);
    const qualityStyle = qualityLevel ? QOS_BADGE_STYLES[qualityLevel] : null;
    const txKbps = qos?.txBitrateKbps ?? opsMeta?.txBitrate ?? 0;
    const rxKbps = qos?.rxBitrateKbps ?? opsMeta?.rxBitrate ?? 0;
    const lossPct = qos?.maxPacketLossPct ?? opsMeta?.packetLoss ?? 0;
    const endedAtLabel =
        opsMeta?.endedAt && opsMeta.endedAt > 0 ? new Date(opsMeta.endedAt).toLocaleString() : '';

    return createPortal(
        <div
            className="ops-modal-overlay"
            style={{ zIndex: Z_INDEX.dialog }}
            role="dialog"
            aria-modal="true"
            aria-label={t('participants.props.dialogAria', { name: displayName })}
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
                        <span className="truncate">{t('participants.props.headerTitle', { name: displayName })}</span>
                    </span>
                    <button
                        type="button"
                        className="ops-btn ops-btn--xs ops-btn--ghost"
                        onClick={onClose}
                        aria-label={t('common.close')}
                    >
                        <X size={13} />
                    </button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto p-3.5 flex flex-col gap-3 text-xs">
                    <div className="ops-subpanel p-2.5 grid grid-cols-[125px_1fr] gap-y-1.5 gap-x-2">
                        <span className="text-[var(--text-muted)]">{t('participants.props.displayName')}</span>
                        <strong className="text-[var(--text-primary)] break-all">{displayName}</strong>

                        <span className="text-[var(--text-muted)]">{t('participants.props.uri')}</span>
                        <span className="ops-mono text-[var(--text-accent)] break-all">
                            {p.uri || opsMeta?.alias || '—'}
                        </span>

                        <span className="text-[var(--text-muted)]">{t('participants.props.uuid')}</span>
                        <span className="inline-flex items-center gap-1.5 min-w-0">
                            <span className="ops-mono text-[11px] text-[var(--text-secondary)] truncate">
                                {p.uuid}
                            </span>
                            <button
                                type="button"
                                className="ops-btn ops-btn--xs shrink-0"
                                onClick={() => void navigator.clipboard?.writeText(p.uuid)}
                                title={t('participants.props.copyUuid')}
                            >
                                <Copy size={10} />
                            </button>
                        </span>

                        <span className="text-[var(--text-muted)]">{t('participants.props.protocolRole')}</span>
                        <span className="text-[var(--text-primary)]">
                            <b>{(p.protocol || opsMeta?.protocol || '—').toUpperCase()}</b> ·{' '}
                            {formatRoleLabel(p.role)} ·{' '}
                            {opsMeta?.direction === 'out' || p.call_direction === 'out'
                                ? t('participants.props.dialOut')
                                : t('participants.props.dialIn')}
                        </span>

                        <span className="text-[var(--text-muted)]">{t('participants.props.statusLabel')}</span>
                        <span className="flex items-center gap-1.5 flex-wrap">
                            <span
                                className={`ops-badge ${
                                    effectiveState === 'disconnected' || effectiveState === 'failed'
                                        ? 'ops-badge--red'
                                        : effectiveState === 'connecting'
                                          ? 'ops-badge--sky'
                                          : 'ops-badge--emerald'
                                }`}
                            >
                                {effectiveState === 'disconnected'
                                    ? t('participants.props.statusDisconnected')
                                    : effectiveState === 'failed'
                                      ? t('participants.props.statusFailed')
                                      : effectiveState === 'connecting'
                                        ? t('participants.props.statusConnecting')
                                        : t('participants.props.statusLive')}
                            </span>
                        </span>

                        {opsMeta?.failReason && (
                            <>
                                <span className="text-[var(--text-muted)]">
                                    {t('participants.props.disconnectReason')}
                                </span>
                                <span className="text-[var(--badge-red-text)] font-medium break-words">
                                    {opsMeta.failReason}
                                </span>
                            </>
                        )}

                        {endedAtLabel && (
                            <>
                                <span className="text-[var(--text-muted)]">{t('participants.props.endedAt')}</span>
                                <span className="ops-mono text-[11px] text-[var(--text-secondary)]">
                                    {endedAtLabel}
                                </span>
                            </>
                        )}

                        <span className="text-[var(--text-muted)]">{t('participants.props.node')}</span>
                        <span className="ops-mono text-[var(--text-secondary)]">
                            {opsMeta?.node || '—'}
                        </span>

                        <span className="text-[var(--text-muted)]">{t('participants.props.vendor')}</span>
                        <span className="text-[var(--text-secondary)] break-all">
                            {opsMeta?.vendor || (typeof p.vendor === 'string' ? p.vendor : '') || '—'}
                        </span>
                    </div>

                    <div className="ops-subpanel p-2.5 flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                            <strong className="inline-flex items-center gap-1.5 text-[var(--text-primary)]">
                                <Activity size={13} className="text-[var(--text-accent)]" />
                                {isLive
                                    ? t('participants.props.mediaTitle')
                                    : t('participants.props.mediaHistoryTitle')}
                            </strong>
                            {qualityStyle && qualityLevel && (
                                <span
                                    className="ops-badge"
                                    style={{ color: qualityStyle.color }}
                                >
                                    {t(`qos.${qualityLevel}`)}
                                </span>
                            )}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <span className="text-[var(--text-muted)]">{t('participants.props.bitrateTxRx')}</span>{' '}
                                <b className="ops-tabular">
                                    {txKbps} / {rxKbps} kbps
                                </b>
                            </div>
                            <div>
                                <span className="text-[var(--text-muted)]">{t('participants.props.packetLoss')}</span>{' '}
                                <b className="ops-tabular">{lossPct}%</b>
                            </div>
                            <div>
                                <span className="text-[var(--text-muted)]">{t('participants.props.jitter')}</span>{' '}
                                <b className="ops-tabular">{qos ? `${qos.maxJitterMs} ms` : '—'}</b>
                            </div>
                            <div>
                                <span className="text-[var(--text-muted)]">{t('participants.props.codecResolution')}</span>{' '}
                                <b className="ops-mono">
                                    {qos?.videoCodec
                                        ? `${qos.videoCodec} ${qos.videoResolution || ''}`
                                        : '—'}
                                </b>
                            </div>
                            <div>
                                <span className="text-[var(--text-muted)]">{t('participants.props.micStatus')}</span>{' '}
                                <b>{isMuted ? t('participants.props.micMuted') : t('participants.props.micActive')}</b>
                            </div>
                            <div>
                                <span className="text-[var(--text-muted)]">{t('participants.props.camStatus')}</span>{' '}
                                <b>{isVideoMuted ? t('participants.props.camMuted') : t('participants.props.camActive')}</b>
                            </div>
                        </div>
                    </div>

                    {isLive && canPinSlot && totalSlots > 0 && onPinSlot && (
                        <div className="ops-subpanel p-2.5 flex items-center justify-between gap-2 flex-wrap">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-secondary)]">
                                <Pin size={12} className="text-[var(--text-accent)]" />
                                {t('participants.props.pinSlotLabel')}
                            </span>
                            <select
                                className="ops-select ops-select--sm"
                                value={slotItem ? String(slotItem.slot) : ''}
                                onChange={(e) => {
                                    if (e.target.value !== '') {
                                        onPinSlot(p.uuid, Number(e.target.value));
                                    }
                                }}
                                aria-label={t('participants.props.pinSlotAria')}
                            >
                                <option value="">
                                    {slotItem
                                        ? t('participants.props.pinCurrentSlot', { slot: slotItem.slot + 1 })
                                        : t('participants.props.pinSelectSlot')}
                                </option>
                                {Array.from({ length: totalSlots }, (_, idx) => (
                                    <option key={idx} value={String(idx)}>
                                        {t('participants.props.pinIntoSlot', { slot: idx + 1 })}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    {isLive &&
                        canControl &&
                        token &&
                        nodeAddress &&
                        conferenceAlias &&
                        allParticipants &&
                        allParticipants.length > 0 && (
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
                        {t('common.close')}
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};
