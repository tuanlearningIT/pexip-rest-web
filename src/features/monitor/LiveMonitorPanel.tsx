import { memo, useEffect, useRef, useState, type CSSProperties, type FC } from 'react';
import { ChevronDown, ChevronRight, Maximize2, Monitor, Play, Square, Volume2, VolumeX } from 'lucide-react';
import type {
    LiveMonitorStatus,
    PresentationStreamStatus,
} from '../../hooks/usePexipLiveMonitor';
import type { ActivePresenterInfo } from '../../types/pexip';

interface LiveMonitorPanelProps {
    embedded?: boolean;
    connected: boolean;
    status: LiveMonitorStatus;
    error: string | null;
    remoteStream: MediaStream | null;
    presenter: ActivePresenterInfo | null;
    presentationStream?: MediaStream | null;
    presentationStatus?: PresentationStreamStatus;
    presentationError?: string | null;
    onStart: () => void;
    onStop: () => void;
    onStartPresentationStream?: () => void;
    onStopPresentationStream?: () => void;
}

const LiveMonitorPanelComponent: FC<LiveMonitorPanelProps> = ({
    embedded = false,
    connected,
    status,
    error,
    remoteStream,
    presenter,
    presentationStream = null,
    presentationStatus = 'idle',
    presentationError = null,
    onStart,
    onStop,
    onStartPresentationStream,
    onStopPresentationStream,
}) => {
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const presVideoRef = useRef<HTMLVideoElement | null>(null);
    const [audioMuted, setAudioMuted] = useState(true);
    const [collapsed, setCollapsed] = useState(false);

    const isActive = connected && (status === 'live' || status === 'connecting');
    const isPresVideoActive =
        connected &&
        Boolean(presenter) &&
        (presentationStatus === 'live' || presentationStatus === 'connecting');

    useEffect(() => {
        const video = presVideoRef.current;
        if (!video) return;
        video.srcObject = presentationStream;
        return () => {
            video.srcObject = null;
        };
    }, [isPresVideoActive, presentationStream]);

    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = remoteStream;
        return () => {
            video.srcObject = null;
        };
    }, [collapsed, isActive, remoteStream]);

    const statusLabel = !connected
        ? 'Chờ kết nối'
        : status === 'live'
            ? 'LIVE'
            : status === 'connecting'
                ? 'Đang nối...'
                : status === 'error'
                    ? 'Lỗi WebRTC'
                    : 'Sẵn sàng';

    const content = (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <div style={styles.videoFrame}>
                <div style={styles.frameLabel}>
                    <button
                        type="button"
                        onClick={() => setCollapsed((v) => !v)}
                        style={styles.frameToggleBtn}
                        title={collapsed ? 'Mở rộng khung Giám sát trực tiếp' : 'Thu gọn khung Giám sát trực tiếp'}
                    >
                        {collapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                        <span
                            className={connected && status === 'live' ? 'ops-live-dot' : undefined}
                            style={{
                                width: 6,
                                height: 6,
                                borderRadius: '50%',
                                backgroundColor:
                                    connected && status === 'live'
                                        ? 'var(--status-success)'
                                        : 'var(--text-dim)',
                            }}
                        />
                        <span>Giám sát trực tiếp</span>
                    </button>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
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
                            style={styles.mediaEl}
                        />
                    ) : (
                        <div style={styles.standbyStage}>
                            <div style={styles.standbyTitle}>
                                {connected
                                    ? 'Bấm Giám sát để xem hình ảnh trực tiếp.'
                                    : 'Chọn phòng bên trái, kết nối rồi bấm Giám sát.'}
                            </div>
                            <div style={styles.standbySub}>
                                Mỗi lúc giám sát 1 cuộc họp (dùng 1 cổng license).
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
                                        ? 'var(--text-success)'
                                        : status === 'error'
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
                                    ? 'Bắt đầu xem hình ảnh trực tiếp qua WebRTC'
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

            {connected && presenter && (
                <div style={styles.videoFrame}>
                    <div style={styles.frameLabel}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                            <Monitor size={11} color="var(--text-accent)" style={{ flexShrink: 0 }} />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                Trình chiếu · {presenter.name}
                            </span>
                        </div>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                            <span
                                className={`ops-badge ${presentationStatus === 'live' ? 'ops-badge--emerald' : 'ops-badge--sky'}`}
                                style={{ fontSize: 9.5 }}
                            >
                                {presentationStatus === 'live'
                                    ? '30FPS'
                                    : presentationStatus === 'connecting'
                                        ? '...'
                                        : 'SLIDE'}
                            </span>
                            <button
                                type="button"
                                disabled={!isPresVideoActive}
                                onClick={() => {
                                    void presVideoRef.current?.requestFullscreen?.()?.catch(() => undefined);
                                }}
                                style={styles.frameIconBtn}
                                title="Phóng to trình chiếu toàn màn hình"
                            >
                                <Maximize2 size={11} />
                            </button>
                        </div>
                    </div>

                    {isPresVideoActive ? (
                        <video
                            ref={presVideoRef}
                            autoPlay
                            playsInline
                            muted
                            onDoubleClick={() =>
                                void presVideoRef.current?.requestFullscreen?.()?.catch(() => undefined)
                            }
                            style={{ ...styles.mediaEl, cursor: 'zoom-in' }}
                            title="Nháy đúp để phóng to toàn màn hình"
                        />
                    ) : (
                        <div style={{ ...styles.standbyStage, height: 84 }}>
                            <span style={{ fontSize: 11, color: 'var(--text-on-media-muted)' }}>
                                {presentationStatus === 'error'
                                    ? 'Mất luồng trình chiếu 30fps — bấm Video 30fps để nối lại.'
                                    : 'Đã dừng xem trình chiếu — bấm Video 30fps để xem lại.'}
                            </span>
                        </div>
                    )}

                    {onStartPresentationStream && onStopPresentationStream && (
                        <div style={styles.controlBar}>
                            <span
                                style={{
                                    fontSize: 10.5,
                                    fontWeight: 600,
                                    color:
                                        presentationStatus === 'live'
                                            ? 'var(--text-success)'
                                            : presentationStatus === 'error'
                                                ? 'var(--badge-red-text)'
                                                : 'var(--text-muted)',
                                    flex: '1 1 0',
                                    minWidth: 0,
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                }}
                            >
                                {presentationStatus === 'live'
                                    ? 'LIVE · 30fps'
                                    : presentationStatus === 'connecting'
                                        ? 'Đang nối...'
                                        : presentationStatus === 'error'
                                            ? 'Lỗi luồng'
                                            : 'Đã dừng'}
                            </span>
                            <button
                                type="button"
                                disabled={isPresVideoActive}
                                onClick={onStartPresentationStream}
                                className="ops-btn ops-btn--xs ops-btn--primary"
                                style={{ flexShrink: 0 }}
                                title="Mở luồng video WebRTC 30fps cho trình chiếu"
                            >
                                <Play size={10} /> Video 30fps
                            </button>
                            <button
                                type="button"
                                disabled={!isPresVideoActive}
                                onClick={onStopPresentationStream}
                                className={`ops-btn ops-btn--xs ${isPresVideoActive ? 'ops-btn--danger' : ''}`}
                                style={{ flexShrink: 0 }}
                                title="Dừng xem luồng trình chiếu 30fps"
                            >
                                <Square size={9} /> Dừng
                            </button>
                        </div>
                    )}

                    {presentationError && <div style={styles.errorBox}>{presentationError}</div>}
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
    },
    frameIconBtn: {
        width: 20,
        height: 20,
        border: 'none',
        borderRadius: 'var(--radius-xs)',
        background: 'transparent',
        color: 'var(--rmx-brandbar-muted)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
    },
    standbyStage: {
        height: 92,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        padding: '10px 14px',
        backgroundColor: 'var(--surface-media)',
        textAlign: 'center',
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
        height: 156,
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
