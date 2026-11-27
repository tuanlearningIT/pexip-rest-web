import { memo, useEffect, useRef, useState, type CSSProperties, type FC } from 'react';
import { Maximize2, Monitor, Play, Square, Tv, Volume2, VolumeX } from 'lucide-react';
import type { LiveMonitorStatus } from '../../hooks/usePexipLiveMonitor';
import type { ActivePresenterInfo } from '../../types/pexip';

interface LiveMonitorPanelProps {
    embedded?: boolean;
    connected: boolean;
    status: LiveMonitorStatus;
    error: string | null;
    remoteStream: MediaStream | null;
    presenter: ActivePresenterInfo | null;
    presentationImageUrl: string | null;
    onStart: () => void;
    onStop: () => void;
}

const LiveMonitorPanelComponent: FC<LiveMonitorPanelProps> = ({
    embedded = false,
    connected,
    status,
    error,
    remoteStream,
    presenter,
    presentationImageUrl,
    onStart,
    onStop,
}) => {
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const [audioMuted, setAudioMuted] = useState(true);

    const isActive = status === 'live' || status === 'connecting';

    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = remoteStream;
    }, [isActive, remoteStream]);

    if (!connected) return null;
    const badgeClass =
        status === 'live'
            ? 'ops-badge--emerald'
            : status === 'connecting'
                ? 'ops-badge--indigo'
                : status === 'error'
                    ? 'ops-badge--red'
                    : '';

    const statusLabel =
        status === 'live'
            ? 'LIVE · WebRTC'
            : status === 'connecting'
                ? 'Đang kết nối...'
                : status === 'error'
                    ? 'Lỗi WebRTC'
                    : 'Chờ bật';

    const content = (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            {/* Broadcast Studio 16:9 Monitor Frame */}
            <div style={styles.videoFrame}>
                <div style={styles.frameLabel}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span
                            className={status === 'live' ? 'ops-live-dot' : undefined}
                            style={{
                                width: 7,
                                height: 7,
                                borderRadius: '50%',
                                backgroundColor: status === 'live' ? 'var(--status-success)' : 'var(--text-dim)',
                            }}
                        />
                        <span>Main Video Mix</span>
                    </div>
                    <span className={`ops-badge ${badgeClass}`} style={{ fontSize: 'var(--text-2xs)' }}>
                        {statusLabel}
                    </span>
                </div>

                {isActive ? (
                    <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted={audioMuted}
                        style={styles.mediaEl}
                    />
                ) : (
                    <div style={styles.standbyStage}>
                        <Tv size={26} color="var(--text-on-media-muted)" />
                        <div style={{ fontSize: 'var(--text-sm)', fontWeight: 600, color: 'var(--text-on-media)' }}>
                            Màn hình Giám sát trực tiếp
                        </div>
                        <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-on-media-muted)', textAlign: 'center', maxWidth: 230 }}>
                            Xem video thực tế từ MCU song song khi kéo thả Sơ đồ SVG (dùng 1 video port).
                        </div>
                        <button
                            type="button"
                            onClick={onStart}
                            className="ops-btn ops-btn--sm ops-btn--primary"
                            style={{ marginTop: 4 }}
                        >
                            <Play size={11} /> Bật Giám sát
                        </button>
                    </div>
                )}

                {isActive && (
                    <div style={styles.controlBar}>
                        <button
                            type="button"
                            onClick={() => setAudioMuted((m) => !m)}
                            className={`ops-btn ops-btn--xs ${audioMuted ? '' : 'ops-btn--success'}`}
                            title="Bật/tắt âm thanh giám sát tại máy vận hành"
                        >
                            {audioMuted ? <VolumeX size={11} /> : <Volume2 size={11} />}
                            {audioMuted ? 'Tắt loa' : 'Đang nghe'}
                        </button>
                        <button
                            type="button"
                            onClick={() => void videoRef.current?.requestFullscreen?.()}
                            className="ops-btn ops-btn--xs"
                            title="Phóng to toàn màn hình"
                        >
                            <Maximize2 size={11} /> Phóng to
                        </button>
                        <button
                            type="button"
                            onClick={onStop}
                            className="ops-btn ops-btn--xs ops-btn--danger"
                            style={{ marginLeft: 'auto' }}
                        >
                            <Square size={10} /> Tắt
                        </button>
                    </div>
                )}
            </div>

            {error && <div style={styles.errorBox}>{error}</div>}

            {presenter && (
                <div style={styles.videoFrame}>
                    <div style={styles.frameLabel}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                            <Monitor size={11} color="var(--text-accent)" />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                Trình chiếu · {presenter.name}
                            </span>
                        </div>
                        <span className="ops-badge ops-badge--sky" style={{ fontSize: 10 }}>SLIDE</span>
                    </div>
                    {presentationImageUrl ? (
                        <img src={presentationImageUrl} alt="Presentation" style={styles.mediaEl} />
                    ) : (
                        <div style={{ ...styles.standbyStage, minHeight: 110 }}>
                            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                                Đang chờ khung hình trình chiếu...
                            </span>
                        </div>
                    )}
                </div>
            )}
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
        padding: 'var(--space-2) var(--space-3)',
        borderRadius: 'var(--radius-md)',
        backgroundColor: 'var(--badge-red-bg)',
        border: '1px solid var(--badge-red-border)',
        color: 'var(--badge-red-text)',
        fontSize: 'var(--text-xs)',
    },
    videoFrame: {
        borderRadius: 'var(--radius-lg)',
        overflow: 'hidden',
        border: '1px solid var(--border-default)',
        backgroundColor: 'var(--surface-media)',
    },
    frameLabel: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 6,
        padding: '6px 9px',
        fontSize: 'var(--text-xs)',
        fontWeight: 600,
        color: 'var(--text-secondary)',
        backgroundColor: 'var(--surface-sub)',
        borderBottom: '1px solid var(--border-subtle)',
    },
    standbyStage: {
        aspectRatio: '16 / 9',
        minHeight: 165,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        padding: 'var(--space-4)',
        backgroundColor: 'var(--surface-media)',
    },
    mediaEl: {
        width: '100%',
        aspectRatio: '16 / 9',
        objectFit: 'contain',
        display: 'block',
        backgroundColor: 'var(--surface-video)',
    },
    controlBar: {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        padding: '6px 8px',
        backgroundColor: 'var(--surface-sub)',
        borderTop: '1px solid var(--border-subtle)',
    },
};
