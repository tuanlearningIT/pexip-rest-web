import { memo, useEffect, useRef, useState, type FC } from 'react';
import { useTranslation } from 'react-i18next';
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
import { useOpsAuth } from '@/context/OpsBackendContext';
import type { LiveMonitorStatus } from '@/hooks/usePexipLiveMonitor';
import type { ActivePresenterInfo } from '@/types/pexip';
import { safeTrim } from '@/utils/formatters';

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
    const { t } = useTranslation();
    const { branding } = useOpsAuth();
    const wallpaperUrl = safeTrim(branding.backgroundUrl);
    const cleanAlias = safeTrim(conferenceAlias);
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
        ? t('monitor.statusWaitingConnect')
        : status === 'live'
            ? showingPresentation && presenter
                ? t('monitor.statusPresenting', { name: presenter.name })
                : presenter
                    ? t('monitor.statusCameraWithPresenter', { name: presenter.name })
                    : t('monitor.statusLive')
            : status === 'connecting'
                ? t('monitor.connectingState')
                : status === 'error'
                    ? t('monitor.statusWebRtcError')
                    : presenter
                        ? t('monitor.statusSharing', { name: presenter.name })
                        : t('monitor.readyState');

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
        <div className={`flex flex-col gap-0 ${fillHeight ? 'h-full min-h-0' : ''}`}>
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
                            title={t('monitor.videoDblClickTitle')}
                        />
                    ) : (
                        <div
                            className={`w-full box-border flex flex-col items-center justify-center px-3 py-2.5 text-center overflow-hidden bg-cover bg-center bg-no-repeat ${
                                fillHeight ? 'flex-1 min-h-0' : 'min-h-[156px]'
                            }`}
                            style={
                                wallpaperUrl
                                    ? {
                                          backgroundImage: `linear-gradient(rgba(15, 23, 42, 0.42), rgba(15, 23, 42, 0.48)), url("${wallpaperUrl}")`,
                                      }
                                    : {
                                          background:
                                              'radial-gradient(circle at 50% 35%, color-mix(in srgb, var(--accent-primary) 10%, var(--surface-media)) 0%, var(--surface-media) 78%)',
                                      }
                            }
                        >
                            <MonitorPlay
                                size={20}
                                className="text-[var(--text-accent)] shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]"
                            />
                            <div
                                className={`text-[11.5px] font-bold leading-[1.35] mt-1 ${
                                    wallpaperUrl
                                        ? 'text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.65)]'
                                        : 'text-[var(--text-on-media)]'
                                }`}
                            >
                                {connected
                                    ? presenter
                                        ? t('monitor.presenterSharingMsg', { name: presenter.name })
                                        : t('monitor.standbyPrompt')
                                    : cleanAlias
                                        ? t('monitor.notConnectedPrompt')
                                        : t('monitor.selectRoomPrompt')}
                            </div>
                            <div
                                className={`text-[10.5px] leading-[1.35] mt-0.5 ${
                                    wallpaperUrl
                                        ? 'text-slate-100/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]'
                                        : 'text-[var(--text-on-media-muted)]'
                                }`}
                            >
                                {connected && presenter
                                    ? t('monitor.presenterSharingDesc')
                                    : !connected && cleanAlias
                                        ? isRoomActiveOnCluster
                                            ? t('monitor.roomActiveAutoConnect', { alias: cleanAlias })
                                            : t('monitor.roomInactive', { alias: cleanAlias })
                                        : t('monitor.singleStreamDesc')}
                            </div>
                        </div>
                    )}

                    <div className="flex items-center justify-between gap-2 min-h-8 shrink-0 px-2 py-1 bg-[var(--surface-sub)] border-t border-[var(--border-subtle)] overflow-x-auto overflow-y-hidden">
                        <span
                            className={`text-[11px] font-semibold flex-1 min-w-[52px] truncate ${statusColorClass}`}
                            title={statusLabel}
                        >
                            {statusLabel}
                        </span>

                        <div className="inline-flex items-center gap-[3px] shrink-0">
                            {isActive && hasPresentationTrack && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        setCameraOverrideKey(showingPresentation ? presenterKey : null)
                                    }
                                    className="ops-btn ops-btn--xs shrink-0"
                                    title={
                                        showingPresentation
                                            ? t('monitor.switchToCameraTitle')
                                            : t('monitor.switchToPresentationTitle')
                                    }
                                >
                                    {showingPresentation ? (
                                        <>
                                            <Video size={10} />
                                            <span>{t('monitor.cameraBtn')}</span>
                                        </>
                                    ) : (
                                        <>
                                            <Monitor size={10} />
                                            <span>{t('monitor.presentationBtn')}</span>
                                        </>
                                    )}
                                </button>
                            )}

                            <button
                                type="button"
                                disabled={!isActive}
                                onClick={() => setAudioMuted((m) => !m)}
                                className="ops-btn ops-btn--xs w-[22px] h-[22px] p-0 shrink-0"
                                title={audioMuted ? t('monitor.unmuteMonitorTitle') : t('monitor.muteMonitorTitle')}
                                aria-label={audioMuted ? t('monitor.unmuteMonitorTitle') : t('monitor.muteMonitorTitle')}
                            >
                                {audioMuted ? <VolumeX size={11} /> : <Volume2 size={11} />}
                            </button>
                            <button
                                type="button"
                                disabled={!isActive}
                                onClick={() =>
                                    void videoRef.current?.requestFullscreen?.()?.catch(() => undefined)
                                }
                                className="ops-btn ops-btn--xs w-[22px] h-[22px] p-0 shrink-0"
                                title={t('monitor.fullscreenTitle')}
                                aria-label={t('monitor.fullscreenTitle')}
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
                                        ? t('monitor.startMonitorTitle')
                                        : t('monitor.connectBeforeMonitorTitle')
                                }
                            >
                                <Play size={10} /> {t('monitor.startBtn')}
                            </button>
                            <button
                                type="button"
                                disabled={!isActive}
                                onClick={onStop}
                                className="ops-btn ops-btn--xs ops-btn--danger shrink-0"
                                title={t('monitor.stopMonitorTitle')}
                            >
                                <Square size={9} /> {t('monitor.stopBtn')}
                            </button>
                        </div>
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
