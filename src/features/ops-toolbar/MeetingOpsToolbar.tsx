import { memo, useCallback, useState, type FC, type ReactNode } from 'react';
import {
    Activity,
    Bookmark,
    ChevronDown,
    ChevronUp,
    Clock,
    MessageSquare,
    Monitor,
    PhoneOutgoing,
    SlidersHorizontal,
} from 'lucide-react';
import { useOpsStorage } from '../../hooks/useOpsStorage';
import type {
    ActivePresenterInfo,
    ConferenceStatusState,
    MeetingPreset,
} from '../../types/pexip';
import { BannerTab } from './BannerTab';
import { ClockTab } from './ClockTab';
import {
    DEFAULT_CLOCK_DRAFT,
    type ClockDraftState,
    type ClockMode,
} from './clockTypes';
import { DialOutTab } from './DialOutTab';
import { PresetsTab } from './PresetsTab';
import { RoomControlsTab } from './RoomControlsTab';
import { useBannerTicker } from './useBannerTicker';

export interface MeetingOpsToolbarProps {
    embedded?: boolean;
    canControl: boolean;
    busy: boolean;
    currentLayout: string;
    pinnedSlotMap: Record<number, string>;
    conferenceStatus: ConferenceStatusState;
    presenter: ActivePresenterInfo | null;
    qosEnabled: boolean;
    qosLoading: boolean;
    hasMgmtAuth: boolean;
    onToggleQos: () => void;
    onSetBanner: (text: string) => void;
    onSetClock: (payload: Record<string, unknown>) => Promise<{ ok: boolean; error?: string }>;
    onGetClock?: () => Promise<{
        ok: boolean;
        clock?: Record<string, unknown> | null;
        error?: string;
    }>;
    onDialOut: (params: {
        destination: string;
        protocol: 'sip' | 'h323' | 'rtmp' | 'mssip';
        role: 'GUEST' | 'HOST';
        sourceDisplayName: string;
    }) => void;
    onToggleLock: (lock: boolean) => void;
    onToggleMuteGuests: (mute: boolean) => void;
    onToggleGuestsCanPresent: (allow: boolean) => void;
    onStopPresentation: () => void;
    onApplyPreset: (preset: MeetingPreset, dialContacts: boolean) => void;
}

type OpsTabKey = 'banner' | 'clock' | 'dial' | 'room' | 'preset';

const MeetingOpsToolbarComponent: FC<MeetingOpsToolbarProps> = ({
    embedded = false,
    canControl,
    busy,
    currentLayout,
    pinnedSlotMap,
    conferenceStatus,
    presenter,
    qosEnabled,
    qosLoading,
    hasMgmtAuth,
    onToggleQos,
    onSetBanner,
    onSetClock,
    onGetClock,
    onDialOut,
    onToggleLock,
    onToggleMuteGuests,
    onToggleGuestsCanPresent,
    onStopPresentation,
    onApplyPreset,
}) => {
    const [expanded, setExpanded] = useState(true);
    const [activeTab, setActiveTab] = useState<OpsTabKey>('banner');
    const [bannerText, setBannerText] = useState('');
    const bannerTicker = useBannerTicker(onSetBanner);
    const [lastClockPayload, setLastClockPayload] = useState<Record<string, unknown> | null>(null);
    const [clockDraft, setClockDraft] = useState<ClockDraftState>(DEFAULT_CLOCK_DRAFT);
    const [clockSyncedOnce, setClockSyncedOnce] = useState(false);
    const [activeClockMode, setActiveClockMode] = useState<ClockMode | null>(null);
    const [countdownEndAtMs, setCountdownEndAtMs] = useState<number | null>(null);
    const handleActiveClockStateChange = useCallback(
        (mode: ClockMode | null, synced: boolean, nextEndAtMs?: number | null) => {
            setActiveClockMode(mode);
            if (synced) setClockSyncedOnce(true);
            if (nextEndAtMs !== undefined) setCountdownEndAtMs(nextEndAtMs);
        },
        []
    );
    const { contacts, presets, updateContacts, updatePresets } = useOpsStorage();

    if (!canControl) return null;

    const bannerLabel = bannerTicker.tickerActive ? 'Dòng chữ chạy ●' : 'Banner / Chữ chạy';

    const tabs: ReadonlyArray<{ id: OpsTabKey; label: string; icon: ReactNode }> = embedded
        ? [
              { id: 'banner', label: bannerLabel, icon: <MessageSquare size={12} /> },
              { id: 'clock', label: 'Đồng hồ', icon: <Clock size={12} /> },
              { id: 'room', label: 'Chia sẻ & Quyền', icon: <Monitor size={12} /> },
              { id: 'preset', label: `Cấu hình mẫu (${presets.length})`, icon: <Bookmark size={12} /> },
          ]
        : [
              { id: 'banner', label: bannerLabel, icon: <MessageSquare size={12} /> },
              { id: 'clock', label: 'Đồng hồ', icon: <Clock size={12} /> },
              { id: 'dial', label: 'Mời gọi (Dial Out)', icon: <PhoneOutgoing size={12} /> },
              { id: 'room', label: 'Phòng & Chia sẻ', icon: <Monitor size={12} /> },
              { id: 'preset', label: `Cấu hình mẫu (${presets.length})`, icon: <Bookmark size={12} /> },
          ];

    const isBodyOpen = embedded || expanded;

    const inner = (
        <>
            <div className="ops-panel-header">
                <div className="ops-header-left">
                    {!embedded && (
                        <>
                            <div className="ops-icon-box">
                                <SlidersHorizontal size={14} color="var(--text-accent)" />
                            </div>
                            <strong style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                                Vận hành Cuộc họp
                            </strong>
                        </>
                    )}
                    <div className="ops-segmented">
                        {tabs.map((tab) => {
                            const isCurrent = activeTab === tab.id && isBodyOpen;
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => {
                                        setActiveTab(tab.id);
                                        if (!expanded) setExpanded(true);
                                    }}
                                    className={`ops-segmented__btn${
                                        isCurrent ? ' ops-segmented__btn--active' : ''
                                    }`}
                                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                                >
                                    {tab.icon} {tab.label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <button
                        type="button"
                        disabled={!hasMgmtAuth}
                        onClick={onToggleQos}
                        title={
                            hasMgmtAuth
                                ? 'Bật/Tắt giám sát chất lượng kết nối realtime (Bitrate, Packet Loss, Jitter)'
                                : 'Cần cấu hình Management Node'
                        }
                        className={`ops-btn ops-btn--xs ${qosEnabled ? 'ops-btn--emerald-soft' : ''}`}
                    >
                        <Activity size={11} className={qosEnabled ? 'ops-live-dot' : undefined} />
                        {qosEnabled ? (qosLoading ? 'QoS...' : 'QoS: Bật (5s)') : 'Bật QoS'}
                    </button>
                    {!embedded && (
                        <button
                            type="button"
                            onClick={() => setExpanded((v) => !v)}
                            className="ops-btn ops-btn--sm"
                        >
                            {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                            {expanded ? 'Thu gọn' : 'Mở rộng'}
                        </button>
                    )}
                </div>
            </div>

            {isBodyOpen && (
                <div style={{ marginTop: 10 }}>
                    {activeTab === 'banner' && (
                        <BannerTab
                            busy={busy}
                            bannerText={bannerText}
                            mode={bannerTicker.mode}
                            speed={bannerTicker.speed}
                            tickerActive={bannerTicker.tickerActive}
                            tickerPreview={bannerTicker.tickerPreview}
                            onBannerTextChange={setBannerText}
                            onModeChange={bannerTicker.setMode}
                            onSpeedChange={bannerTicker.setSpeed}
                            onPublishBanner={bannerTicker.publishBanner}
                            onStopTicker={bannerTicker.stopTicker}
                            onClearBanner={bannerTicker.clearBanner}
                        />
                    )}
                    {activeTab === 'clock' && (
                        <ClockTab
                            busy={busy}
                            draft={clockDraft}
                            hasSyncedOnce={clockSyncedOnce}
                            activeMode={activeClockMode}
                            countdownEndAtMs={countdownEndAtMs}
                            onDraftChange={setClockDraft}
                            onActiveStateChange={handleActiveClockStateChange}
                            onSetClock={onSetClock}
                            onGetClock={onGetClock}
                            onClockPayloadChange={setLastClockPayload}
                        />
                    )}
                    {activeTab === 'dial' && (
                        <DialOutTab
                            busy={busy}
                            contacts={contacts}
                            onUpdateContacts={updateContacts}
                            onDialOut={onDialOut}
                        />
                    )}
                    {activeTab === 'room' && (
                        <RoomControlsTab
                            busy={busy}
                            conferenceStatus={conferenceStatus}
                            presenter={presenter}
                            onToggleLock={onToggleLock}
                            onToggleMuteGuests={onToggleMuteGuests}
                            onToggleGuestsCanPresent={onToggleGuestsCanPresent}
                            onStopPresentation={onStopPresentation}
                        />
                    )}
                    {activeTab === 'preset' && (
                        <PresetsTab
                            busy={busy}
                            currentLayout={currentLayout}
                            pinnedSlotMap={pinnedSlotMap}
                            bannerText={bannerText}
                            lastClockPayload={lastClockPayload}
                            contacts={contacts}
                            presets={presets}
                            onUpdatePresets={updatePresets}
                            onApplyPreset={onApplyPreset}
                        />
                    )}
                </div>
            )}
        </>
    );

    if (embedded) return inner;

    return (
        <section className="ops-panel" style={{ padding: '12px 14px', marginBottom: 14 }}>
            {inner}
        </section>
    );
};

export const MeetingOpsToolbar = memo(MeetingOpsToolbarComponent);
