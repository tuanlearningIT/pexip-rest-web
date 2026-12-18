import { memo, useEffect, useRef, useState, type FC } from 'react';
import {
    Maximize2,
    Monitor,
    MonitorPlay,
    Play,
    Square,
    Video,
    Volume2,
    VolumeX,
} from 'lucide-react';
import type { LiveMonitorStatus } from '@/hooks/usePexipLiveMonitor';
import type { ActivePresenterInfo } from '@/types/pexip';

interface LiveMonitorPanelProps {
    embedded?: boolean;
    fillHeight?: boolean;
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
    fillHeight = false,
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
        if (activeStream) {
            void video.play().catch(() => undefined);
        }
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

    const statusColorClass =
        connected && status === 'live'
            ? showingPresentation
                ? 'text-[var(--text-accent)]'
                : 'text-[var(--text-success)]'
            : connected && status === 'connecting'
                ? 'text-[var(--badge-amber-text)]'
                : connected && status === 'error'
                    ? 'text-[var(--badge-red-text)]'
                    : 'text-[var(--text-muted)]';

    const content = (
        <div className={`flex flex-col gap-[5px] ${fillHeight ? 'h-full min-h-0' : ''}`}>
            <div
                className={`overflow-hidden border-0 bg-[var(--surface-media)] ${
                    fillHeight ? 'flex-1 min-h-0 flex flex-col' : ''
                }`}
            >
                <div className={fillHeight ? 'flex-1 min-h-0 flex flex-col' : 'block'}>
                    {isActive ? (
                        <video
                            ref={videoRef}
                            autoPlay
                            playsInline
                            muted={audioMuted}
                            onDoubleClick={() =>
                                void videoRef.current?.requestFullscreen?.()?.catch(() => undefined)
                            }
                            className={
                                fillHeight
                                    ? 'w-full flex-1 min-h-0 object-contain block bg-[var(--surface-video)] cursor-zoom-in'
                                    : 'w-full aspect-video h-auto max-h-[260px] object-contain block bg-[var(--surface-video)] cursor-zoom-in'
                            }
                            title="Nháy đúp để phóng to toàn màn hình"
                        />
                    ) : (
                        <div
                            className={`w-full box-border flex flex-col items-center justify-center gap-1.5 px-3 py-2 text-center overflow-hidden ${
                                fillHeight ? 'flex-1 min-h-0' : 'min-h-[148px] py-3.5'
                            }`}
                            style={{
                                background:
                                    'radial-gradient(circle at 50% 35%, color-mix(in srgb, var(--accent-primary) 10%, var(--surface-media)) 0%, var(--surface-media) 78%)',
                            }}
                        >
                            <div className="w-7 h-7 flex items-center justify-center bg-[var(--badge-sky-bg)] border border-[var(--badge-sky-border)]">
                                <MonitorPlay size={16} className="text-[var(--text-accent)]" />
                            </div>
                            <div className="text-[11.5px] font-medium text-[var(--text-on-media)] leading-[1.4]">
                                {connected
                                    ? presenter
                                        ? `${presenter.name} đang chia sẻ màn hình.`
                                        : 'Bấm Giám sát để xem hình ảnh trực tiếp.'
                                    : conferenceAlias.trim()
                                        ? 'Chưa kết nối phiên điều hành.'
                                        : 'Chọn phòng bên trái, kết nối rồi bấm Giám sát.'}
                            </div>
                            <div className="text-[10.5px] text-[var(--text-on-media-muted)] leading-[1.35] opacity-80">
                                {connected && presenter
                                    ? 'Bấm Giám sát để xem màn hình chia sẻ kèm âm thanh (1 luồng WebRTC duy nhất).'
                                    : !connected && conferenceAlias.trim()
                                        ? isRoomActiveOnCluster
                                            ? `Hội nghị ${conferenceAlias.trim()} đang họp — đang tự động kết nối...`
                                            : `Hội nghị ${conferenceAlias.trim()} chưa bật`
                                        : 'Gộp camera, trình chiếu và âm thanh trên 1 luồng WebRTC duy nhất.'}
                            </div>
                        </div>
                    )}

                    <div className="flex items-center gap-[5px] min-h-[30px] shrink-0 px-[7px] py-[3px] bg-[var(--surface-panel)] border-t border-[var(--border-subtle)] overflow-x-auto overflow-y-hidden">
                        <span
                            className={`text-[10.5px] font-semibold flex-1 min-w-[52px] truncate ${statusColorClass}`}
                            title={statusLabel}
                        >
                            {statusLabel}
                        </span>

                        {isActive && hasPresentationTrack && (
                            <button
                                type="button"
                                onClick={() =>
                                    setCameraOverrideKey(showingPresentation ? presenterKey : null)
                                }
                                className="ops-btn ops-btn--xs shrink-0"
                                title={
                                    showingPresentation
                                        ? 'Chuyển sang xem bố cục Camera'
                                        : 'Chuyển sang xem màn hình đang chia sẻ'
                                }
                            >
                                {showingPresentation ? (
                                    <>
                                        <Video size={10} />
                                        <span>Camera</span>
                                    </>
                                ) : (
                                    <>
                                        <Monitor size={10} />
                                        <span>Trình chiếu</span>
                                    </>
                                )}
                            </button>
                        )}

                        <button
                            type="button"
                            disabled={!isActive}
                            onClick={() => setAudioMuted((m) => !m)}
                            className="ops-icon-btn w-[22px] h-[22px] shrink-0"
                            title={audioMuted ? 'Bật tiếng giám sát' : 'Tắt tiếng giám sát'}
                            aria-label={audioMuted ? 'Bật tiếng giám sát' : 'Tắt tiếng giám sát'}
                        >
                            {audioMuted ? <VolumeX size={11} /> : <Volume2 size={11} />}
                        </button>
                        <button
                            type="button"
                            disabled={!isActive}
                            onClick={() =>
                                void videoRef.current?.requestFullscreen?.()?.catch(() => undefined)
                            }
                            className="ops-icon-btn w-[22px] h-[22px] shrink-0"
                            title="Phóng to toàn màn hình"
                            aria-label="Phóng to toàn màn hình"
                        >
                            <Maximize2 size={10} />
                        </button>

                        <button
                            type="button"
                            disabled={!connected || isActive}
                            onClick={onStart}
                            className="ops-btn ops-btn--xs ops-btn--primary shrink-0"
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
                            className={`ops-btn ops-btn--xs shrink-0 ${isActive ? 'ops-btn--danger' : ''}`}
                            title="Dừng giám sát"
                        >
                            <Square size={9} /> Dừng
                        </button>
                    </div>
                </div>
            </div>

            {error && (
                <div className="px-2 py-[5px] shrink-0 bg-[var(--badge-red-bg)] border border-[var(--badge-red-border)] text-[var(--badge-red-text)] text-[11px]">
                    {error}
                </div>
            )}
        </div>
    );

    if (embedded) return content;

    return <section className="ops-panel px-3 py-2.5 mb-2.5">{content}</section>;
};

export const LiveMonitorPanel = memo(LiveMonitorPanelComponent);
