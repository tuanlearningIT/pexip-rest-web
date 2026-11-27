import { memo, type CSSProperties, type FC } from 'react';
import { DoorOpen, Mic, MicOff, PhoneOff, ShieldCheck, Video, VideoOff } from 'lucide-react';
import type { Role } from '../../../shared/cluster';
import { QOS_BADGE_STYLES } from '../../constants/qos';
import type { PexipParticipant } from '../../types/layout';
import type { BatchParticipantAction, ParticipantQosSummary } from '../../types/pexip';
import { formatRoleLabel } from '../../utils/formatters';

interface ParticipantGroupRowProps {
    participant: PexipParticipant;
    nodeName?: string;
    isChecked: boolean;
    canControl: boolean;
    busy: boolean;
    qos?: ParticipantQosSummary;
    onToggleSelect: (uuid: string) => void;
    onSingleAction: (uuids: string[], action: BatchParticipantAction) => void;
    onToggleRole?: (uuid: string, nextRole: Role) => void;
}

function getInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export const ParticipantGroupRow: FC<ParticipantGroupRowProps> = memo(
    ({ participant: p, nodeName, isChecked, canControl, busy, qos, onToggleSelect, onSingleAction, onToggleRole }) => {
        const isWaiting = String(p.service_type ?? '').toLowerCase() === 'waiting_room';
        const isMuted = p.is_muted === 'YES' || Boolean(p.is_client_muted);
        const isVideoMuted = Boolean(p.is_video_muted);
        const isHost = p.role === 'chair';
        const qosStyle = qos ? QOS_BADGE_STYLES[qos.quality] : null;
        const displayName = p.overlay_text || p.display_name || p.uri || 'Điểm cầu';

        return (
            <div
                className="ops-row-card"
                style={{
                    ...styles.rowCard,
                    backgroundColor: isChecked ? 'var(--surface-tab-active)' : 'var(--surface-card)',
                    borderColor: isChecked
                        ? 'var(--badge-sky-border)'
                        : isWaiting
                            ? 'var(--badge-amber-border)'
                            : 'var(--border-subtle)',
                }}
            >
                <div style={styles.rowLeft}>
                    {canControl && (
                        <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => onToggleSelect(p.uuid)}
                            style={styles.checkbox}
                            aria-label={`Chọn ${displayName}`}
                        />
                    )}

                    <div
                        style={{
                            ...styles.avatar,
                            backgroundColor: isWaiting
                                ? 'var(--badge-amber-bg)'
                                : isHost
                                    ? 'var(--badge-sky-bg)'
                                    : 'var(--surface-elevated)',
                            borderColor: isWaiting
                                ? 'var(--badge-amber-border)'
                                : isHost
                                    ? 'var(--badge-sky-border)'
                                    : 'var(--border-default)',
                            color: isWaiting
                                ? 'var(--badge-amber-text)'
                                : isHost
                                    ? 'var(--badge-sky-text)'
                                    : 'var(--text-secondary)',
                        }}
                    >
                        {getInitials(displayName)}
                        <span
                            style={{
                                ...styles.statusPip,
                                backgroundColor: isWaiting
                                    ? 'var(--status-warning)'
                                    : isMuted
                                        ? 'var(--status-danger)'
                                        : 'var(--status-success)',
                            }}
                        />
                    </div>

                    <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={styles.nameRow}>
                            <strong style={styles.nameText} title={displayName}>
                                {displayName}
                            </strong>
                            {isHost && <span className="ops-badge ops-badge--amber">{formatRoleLabel(p.role)}</span>}
                            {isWaiting && <span className="ops-badge ops-badge--amber">Phòng chờ</span>}
                            {p.has_media === false && (
                                <span
                                    className="ops-badge"
                                    title="Điểm cầu đang kết nối nhưng chưa có luồng âm thanh/hình ảnh (không chiếm ô trên Sân khấu MCU)"
                                >
                                    Không media
                                </span>
                            )}
                            {qos && qosStyle && (
                                <span
                                    className="ops-badge ops-tabular"
                                    style={{
                                        backgroundColor: qosStyle.bg,
                                        borderColor: qosStyle.border,
                                        color: qosStyle.color,
                                    }}
                                    title={`Streams: ${qos.streamCount} | Codec: ${qos.videoCodec || '—'} | Jitter: ${qos.maxJitterMs}ms`}
                                >
                                    {qosStyle.label} · ↑{qos.txBitrateKbps}/↓{qos.rxBitrateKbps}k · {qos.maxPacketLossPct}%
                                </span>
                            )}
                        </div>
                        <div style={styles.metaSubRow}>
                            <span className="ops-mono" style={styles.uriText} title={p.uri || p.uuid}>
                                {p.uri || p.uuid}
                            </span>
                            {p.protocol && (
                                <span style={styles.metaChip}>{p.protocol.toUpperCase()}</span>
                            )}
                            {nodeName && (
                                <span style={{ ...styles.metaChip, color: 'var(--text-accent)' }}>{nodeName}</span>
                            )}
                        </div>
                    </div>
                </div>

                {canControl && (
                    <div style={styles.rowActions}>
                        {isWaiting && (
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => onSingleAction([p.uuid], 'unlock')}
                                className="ops-btn ops-btn--xs ops-btn--success"
                            >
                                <DoorOpen size={11} /> Duyệt vào
                            </button>
                        )}
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => onSingleAction([p.uuid], isMuted ? 'unmute' : 'mute')}
                            className={`ops-btn ops-btn--xs ${isMuted ? 'ops-btn--danger' : ''}`}
                            style={styles.iconAction}
                            title={isMuted ? 'Mở tiếng (Unmute)' : 'Tắt tiếng (Mute)'}
                        >
                            {isMuted ? <MicOff size={12} /> : <Mic size={12} />}
                        </button>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                                onSingleAction(
                                    [p.uuid],
                                    isVideoMuted ? 'video_unmuted' : 'video_muted'
                                )
                            }
                            className={`ops-btn ops-btn--xs ${isVideoMuted ? 'ops-btn--amber' : ''}`}
                            style={styles.iconAction}
                            title={isVideoMuted ? 'Mở hình (Video Unmute)' : 'Tắt hình (Video Mute)'}
                        >
                            {isVideoMuted ? <VideoOff size={12} /> : <Video size={12} />}
                        </button>
                        {onToggleRole && (
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => onToggleRole(p.uuid, isHost ? 'guest' : 'chair')}
                                className={`ops-btn ops-btn--xs ${isHost ? 'ops-btn--amber-soft' : ''}`}
                                style={styles.iconAction}
                                title={isHost ? 'Chuyển thành Guest' : 'Nâng lên Host'}
                            >
                                <ShieldCheck size={12} />
                            </button>
                        )}
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => onSingleAction([p.uuid], 'disconnect')}
                            className="ops-btn ops-btn--xs ops-btn--red-soft"
                            style={styles.iconAction}
                            title="Ngắt kết nối điểm cầu"
                        >
                            <PhoneOff size={12} />
                        </button>
                    </div>
                )}
            </div>
        );
    }
);

const styles: Record<string, CSSProperties> = {
    rowCard: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 10,
        padding: '7px 10px',
        borderRadius: 8,
        border: '1px solid var(--border-subtle)',
    },
    rowLeft: {
        display: 'flex',
        alignItems: 'center',
        gap: 9,
        minWidth: 0,
        flex: 1,
    },
    checkbox: {
        width: 14,
        height: 14,
        accentColor: 'var(--accent-primary)',
        cursor: 'pointer',
        flexShrink: 0,
    },
    avatar: {
        position: 'relative',
        width: 28,
        height: 28,
        borderRadius: '50%',
        border: '1px solid var(--border-default)',
        fontSize: 10,
        fontWeight: 800,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
    },
    statusPip: {
        position: 'absolute',
        right: -1,
        bottom: -1,
        width: 8,
        height: 8,
        borderRadius: '50%',
        border: '1.5px solid var(--surface-card)',
    },
    nameRow: {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        flexWrap: 'wrap',
        minWidth: 0,
    },
    nameText: {
        fontSize: 12.5,
        fontWeight: 700,
        color: 'var(--text-primary)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        maxWidth: 240,
    },
    metaSubRow: {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        marginTop: 1,
        minWidth: 0,
    },
    uriText: {
        fontSize: 10.5,
        color: 'var(--text-dim)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        maxWidth: 240,
    },
    metaChip: {
        fontSize: 10,
        fontWeight: 600,
        color: 'var(--text-muted)',
        padding: '0 4px',
        borderRadius: 4,
        backgroundColor: 'var(--surface-sub)',
        border: '1px solid var(--border-subtle)',
        flexShrink: 0,
    },
    rowActions: {
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        flexShrink: 0,
    },
    iconAction: {
        width: 26,
        height: 26,
        padding: 0,
    },
};
