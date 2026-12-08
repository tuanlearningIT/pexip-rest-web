import { memo, useEffect, useRef, useState, type CSSProperties, type FC } from 'react';
import {
    ChevronDown,
    ChevronRight,
    Maximize2,
    Monitor,
    MonitorPlay,
    Play,
    Square,
    Video,
    Volume2,
    VolumeX,
} from 'lucide-react';
import type { LiveMonitorStatus } from '../../hooks/usePexipLiveMonitor';
import type { ActivePresenterInfo } from '../../types/pexip';

interface LiveMonitorPanelProps {
    embedded?: boolean;
    connected: boolean;
    conferenceAlias?: string;
    isRoomActiveOnCluster?: boolean;
    status: LiveMonitorStatus;
    error: string | null;
    remoteStream: MediaStream | null;
    presenter: ActivePresenterInfo | null;
    presentationStream?: MediaStream | null;
    onStart: () => void;
    onStop: () => void;
}

const LiveMonitorPanelComponent: FC<LiveMonitorPanelProps> = ({
    embedded = false,
    connected,
    conferenceAlias = '',
    isRoomActiveOnCluster = false,
    status,
    error,
    remoteStream,
    presenter,
    presentationStream = null,
    onStart,
    onStop,
}) => {
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const [audioMuted, setAudioMuted] = useState(true);
    const [collapsed, setCollapsed] = useState(false);
    // Lưu presenterKey nếu người vận hành chủ động bấm xem lại Camera trong khi có trình chiếu
    const [cameraOverrideKey, setCameraOverrideKey] = useState<string | null>(null);

    const isActive = connected && (status === 'live' || status === 'connecting');
    const presenterKey = presenter ? `${presenter.uri}|${presenter.name}` : '';
    const hasPresentationTrack = connected && Boolean(presenter) && Boolean(presentationStream);
    const showingPresentation = hasPresentationTrack && cameraOverrideKey !== presenterKey;
    const activeStream = showingPresentation ? presentationStream : remoteStream;

    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = activeStream;
        return () => {
            video.srcObject = null;
        };
    }, [activeStream, isActive]);

    const statusLabel = !connected
        ? 'Chờ kết nối'
        : status === 'live'
            ? showingPresentation && presenter
                ? `Trình chiếu · ${presenter.name}`
                : presenter
                    ? `Camera · ${presenter.name} đang chia sẻ`
                    : 'LIVE'
            : status === 'connecting'
                ? 'Đang nối...'
                : status === 'error'
                    ? 'Lỗi WebRTC'
                    : presenter
                        ? `Đang chia sẻ · ${presenter.name}`
                        : 'Sẵn sàng';

    const content = (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <div style={styles.videoFrame}>
                <div style={styles.frameLabel}>
                    <button
                        type="button"
                        onClick={() => setCollapsed((v) => !v)}
                        style={styles.frameToggleBtn}
                        aria-expanded={!collapsed}
                        title={collapsed ? 'Mở rộng khung Giám sát trực tiếp' : 'Thu gọn khung Giám sát trực tiếp'}
                    >
                        {collapsed ? (
                            <ChevronRight size={12} style={{ flexShrink: 0 }} />
                        ) : (
                            <ChevronDown size={12} style={{ flexShrink: 0 }} />
                        )}
                        <span
                            aria-hidden="true"
                            className={
                                !connected
                                    ? 'ops-dot ops-dot--sm ops-dot--disconnected'
                                    : status === 'error'
                                        ? 'ops-dot ops-dot--sm ops-dot--error'
                                        : status === 'connecting'
                                            ? 'ops-dot ops-dot--sm ops-dot--connecting'
                                            : status === 'live'
                                                ? 'ops-dot ops-dot--sm ops-dot--connected'
                                                : 'ops-dot ops-dot--sm ops-dot--disconnected'
                            }
                        />
                        <span style={styles.frameTitleText}>Giám sát trực tiếp</span>
                    </button>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
                        {isActive && hasPresentationTrack && (
                            <button
                                type="button"
                                onClick={() =>
                                    setCameraOverrideKey(showingPresentation ? presenterKey : null)
                                }
                                style={styles.modeSwitchBtn}
                                title={
                                    showingPresentation
                                        ? 'Chuyển sang xem bố cục Camera'
                                        : 'Chuyển sang xem màn hình đang chia sẻ'
                                }
                            >
                                {showingPresentation ? (
                                    <>
                                        <Video size={11} />
                                        <span>Camera</span>
                                    </>
                                ) : (
                                    <>
                                        <Monitor size={11} />
                                        <span>Trình chiếu</span>
                                    </>
                                )}
                            </button>
                        )}
                        <button
                            type="button"
                            disabled={!isActive}
                            onClick={() => setAudioMuted((m) => !m)}
                            style={styles.frameIconBtn}
                            title={audioMuted ? 'Bật tiếng giám sát' : 'Tắt tiếng giám sát'}
                        >
                            {audioMuted ? <VolumeX size={12} /> : <Volume2 size={12} />}
                        </button>
                        <button
                            type="button"
                            disabled={!isActive || collapsed}
                            onClick={() =>
                                void videoRef.current?.requestFullscreen?.()?.catch(() => undefined)
                            }
                            style={styles.frameIconBtn}
                            title="Phóng to toàn màn hình"
                        >
                            <Maximize2 size={11} />
                        </button>
                    </div>
                </div>

                <div style={{ display: collapsed ? 'none' : 'block' }}>
                    {isActive ? (
                        <video
                            ref={videoRef}
                            autoPlay
                            playsInline
                            muted={audioMuted}
                            onDoubleClick={() =>
                                void videoRef.current?.requestFullscreen?.()?.catch(() => undefined)
                            }
                            style={{ ...styles.mediaEl, cursor: 'zoom-in' }}
                            title="Nháy đúp để phóng to toàn màn hình"
                        />
                    ) : (
                        <div style={styles.standbyStage}>
                            <div style={styles.standbyBadge}>
                                <MonitorPlay size={16} color="var(--text-accent)" />
                            </div>
                            <div style={styles.standbyTitle}>
                                {connected
                                    ? presenter
                                        ? `${presenter.name} đang chia sẻ màn hình.`
                                        : 'Bấm Giám sát để xem hình ảnh trực tiếp.'
                                    : conferenceAlias.trim()
                                        ? 'Chưa kết nối phiên điều hành.'
                                        : 'Chọn phòng bên trái, kết nối rồi bấm Giám sát.'}
                            </div>
                            <div style={styles.standbySub}>
                                {connected && presenter
                                    ? 'Bấm Giám sát để xem màn hình chia sẻ kèm âm thanh (1 luồng WebRTC duy nhất).'
                                    : !connected && conferenceAlias.trim()
                                        ? isRoomActiveOnCluster
                                            ? `Hội nghị ${conferenceAlias.trim()} đang họp — bấm Vào điều hành để kết nối.`
                                            : `Hội nghị ${conferenceAlias.trim()} chưa bật`
                                        : 'Gộp camera, trình chiếu và âm thanh trên 1 luồng WebRTC duy nhất.'}
                            </div>
                        </div>
                    )}

                    <div style={styles.controlBar}>
                        <span
                            style={{
                                fontSize: 10.5,
                                fontWeight: 600,
                                color:
                                    connected && status === 'live'
                                        ? showingPresentation
                                            ? 'var(--text-accent)'
                                            : 'var(--text-success)'
                                        : connected && status === 'connecting'
                                            ? 'var(--badge-amber-text)'
                                            : connected && status === 'error'
                                                ? 'var(--badge-red-text)'
                                                : 'var(--text-muted)',
                                flex: '1 1 0',
                                minWidth: 0,
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                            }}
                            title={statusLabel}
                        >
                            {statusLabel}
                        </span>

                        <button
                            type="button"
                            disabled={!connected || isActive}
                            onClick={onStart}
                            className="ops-btn ops-btn--xs ops-btn--primary"
                            style={{ flexShrink: 0 }}
                            title={
                                connected
                                    ? 'Bắt đầu giám sát trực tiếp (Camera + Trình chiếu + Âm thanh)'
                                    : 'Hãy kết nối vào phòng họp trước khi bật giám sát'
                            }
                        >
                            <Play size={10} /> Giám sát
                        </button>
                        <button
                            type="button"
                            disabled={!isActive}
                            onClick={onStop}
                            className={`ops-btn ops-btn--xs ${isActive ? 'ops-btn--danger' : ''}`}
                            style={{ flexShrink: 0 }}
                            title="Dừng giám sát"
                        >
                            <Square size={9} /> Dừng
                        </button>
                    </div>
                </div>
            </div>

            {error && <div style={styles.errorBox}>{error}</div>}
        </div>
    );

    if (embedded) return content;

    return (
        <section className="ops-panel" style={{ padding: '10px 12px', marginBottom: 10 }}>
            {content}
        </section>
    );
};

export const LiveMonitorPanel = memo(LiveMonitorPanelComponent);

const styles: Record<string, CSSProperties> = {
    errorBox: {
        padding: '5px 8px',
        borderRadius: 'var(--radius-sm)',
        backgroundColor: 'var(--badge-red-bg)',
        border: '1px solid var(--badge-red-border)',
        color: 'var(--badge-red-text)',
        fontSize: 11,
    },
    videoFrame: {
        borderRadius: 0,
        overflow: 'hidden',
        border: 'none',
        backgroundColor: 'var(--surface-media)',
    },
    frameLabel: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 6,
        height: 28,
        padding: '0 8px',
        fontSize: 11,
        fontWeight: 600,
        color: 'var(--rmx-brandbar-fg)',
        background: 'var(--rmx-brandbar-bg)',
        borderBottom: '1px solid var(--rmx-brandbar-border)',
    },
    frameToggleBtn: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        border: 'none',
        background: 'transparent',
        color: 'inherit',
        fontSize: 11,
        fontWeight: 700,
        padding: 0,
        cursor: 'pointer',
        minWidth: 0,
        overflow: 'hidden',
    },
    frameTitleText: {
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    frameIconBtn: {
        width: 20,
        height: 20,
        border: 'none',
        borderRadius: 0,
        background: 'transparent',
        color: 'var(--rmx-brandbar-muted)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
    },
    modeSwitchBtn: {
        height: 20,
        padding: '0 6px',
        border: '1px solid var(--rmx-brandbar-border)',
        borderRadius: 0,
        background: 'transparent',
        color: 'var(--rmx-brandbar-fg)',
        fontSize: 10,
        fontWeight: 600,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        cursor: 'pointer',
    },
    standbyStage: {
        width: '100%',
        boxSizing: 'border-box',
        minHeight: 148,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        padding: '14px 12px',
        background:
            'radial-gradient(circle at 50% 35%, color-mix(in srgb, var(--accent-primary) 10%, var(--surface-media)) 0%, var(--surface-media) 78%)',
        textAlign: 'center',
    },
    standbyBadge: {
        width: 28,
        height: 28,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'var(--badge-sky-bg)',
        border: '1px solid var(--badge-sky-border)',
    },
    standbyTitle: {
        fontSize: 11.5,
        fontWeight: 500,
        color: 'var(--text-on-media)',
        lineHeight: 1.4,
    },
    standbySub: {
        fontSize: 10.5,
        color: 'var(--text-on-media-muted)',
        lineHeight: 1.35,
        opacity: 0.8,
    },
    mediaEl: {
        width: '100%',
        aspectRatio: '16 / 9',
        height: 'auto',
        maxHeight: 260,
        objectFit: 'contain',
        display: 'block',
        backgroundColor: 'var(--surface-video)',
    },
    controlBar: {
        display: 'flex',
        alignItems: 'center',
        gap: 5,
        height: 30,
        padding: '0 7px',
        backgroundColor: 'var(--surface-panel)',
        borderTop: '1px solid var(--border-subtle)',
    },
};
