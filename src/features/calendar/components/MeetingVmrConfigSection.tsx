import type { FC } from 'react';
import { Check, Clock, Dice5, Disc, MessageSquare, PhoneOutgoing, Plus, Shield, Trash2, Video } from 'lucide-react';
import { SmartLayoutPicker } from '@/components/SmartLayoutPicker';
import { generateDynamicVmrAlias, generateRandomPin } from '@/services/pexipSchedulerApi';
import type {
    AutoDialoutTarget,
    EndpointResource,
    LifecycleConfig,
    PexipDefaultLayout,
    PexipSystemLocation,
    VmrResource,
} from '@/types/pexipCalendar';

interface MeetingVmrConfigSectionProps {
    vmrMode: 'static' | 'dynamic';
    onVmrModeChange: (mode: 'static' | 'dynamic') => void;
    vmrId: string;
    onVmrIdChange: (id: string) => void;
    staticVmrs: VmrResource[];
    dynamicAlias: string;
    onDynamicAliasChange: (alias: string) => void;
    endpoints: EndpointResource[];
    endpointIds: string[];
    onToggleEndpoint: (id: string) => void;
    autoOpenBefore: LifecycleConfig['autoOpenBeforeMinutes'];
    onAutoOpenBeforeChange: (val: LifecycleConfig['autoOpenBeforeMinutes']) => void;
    autoCloseAfter: LifecycleConfig['autoCloseAfterMinutes'];
    onAutoCloseAfterChange: (val: LifecycleConfig['autoCloseAfterMinutes']) => void;
    keepOpenWhileActive: boolean;
    onKeepOpenWhileActiveChange: (val: boolean) => void;
    lobbyEnabled: boolean;
    onLobbyEnabledChange: (val: boolean) => void;
    autoRecord: boolean;
    onAutoRecordChange: (val: boolean) => void;
    bannerText: string;
    onBannerTextChange: (val: string) => void;
    hostPin: string;
    onHostPinChange: (val: string) => void;
    guestPin: string;
    onGuestPinChange: (val: string) => void;
    defaultLayout: PexipDefaultLayout;
    onDefaultLayoutChange: (val: PexipDefaultLayout) => void;
    layoutOptions: string[];
    systemLocation: PexipSystemLocation;
    onSystemLocationChange: (val: PexipSystemLocation) => void;
    locationOptions: string[];
    maxBandwidthKbps: number;
    onMaxBandwidthKbpsChange: (val: number) => void;
    autoDialouts: AutoDialoutTarget[];
    newDialProto: 'sip' | 'h323';
    onNewDialProtoChange: (val: 'sip' | 'h323') => void;
    newDialAddr: string;
    onNewDialAddrChange: (val: string) => void;
    onAddAutoDialout: () => void;
    onRemoveAutoDialout: (id: string) => void;
}

export const MeetingVmrConfigSection: FC<MeetingVmrConfigSectionProps> = ({
    vmrMode,
    onVmrModeChange,
    vmrId,
    onVmrIdChange,
    staticVmrs,
    dynamicAlias,
    onDynamicAliasChange,
    endpoints,
    endpointIds,
    onToggleEndpoint,
    autoOpenBefore,
    onAutoOpenBeforeChange,
    autoCloseAfter,
    onAutoCloseAfterChange,
    keepOpenWhileActive,
    onKeepOpenWhileActiveChange,
    lobbyEnabled,
    onLobbyEnabledChange,
    autoRecord,
    onAutoRecordChange,
    bannerText,
    onBannerTextChange,
    hostPin,
    onHostPinChange,
    guestPin,
    onGuestPinChange,
    defaultLayout,
    onDefaultLayoutChange,
    layoutOptions,
    systemLocation,
    onSystemLocationChange,
    locationOptions,
    maxBandwidthKbps,
    onMaxBandwidthKbpsChange,
    autoDialouts,
    newDialProto,
    onNewDialProtoChange,
    newDialAddr,
    onNewDialAddrChange,
    onAddAutoDialout,
    onRemoveAutoDialout,
}) => (
    <>
        <div className="p-3 bg-[var(--cal-cell-muted)] border border-[var(--cal-border)] flex flex-col gap-2.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="font-bold text-[var(--cal-text)] inline-flex items-center gap-1.5">
                    <Video size={13} className="text-[var(--cal-accent-bg)]" aria-hidden="true" />
                    Cấp phát Phòng họp VMR &amp; Điểm cầu vật lý
                </span>
                <div className="inline-flex border border-[var(--cal-border)]">
                    <button
                        type="button"
                        onClick={() => onVmrModeChange('static')}
                        className={`h-6 px-2.5 text-[11px] font-semibold border-0 cursor-pointer ${
                            vmrMode === 'static'
                                ? 'bg-[var(--cal-accent-bg)] text-[var(--cal-accent-fg)]'
                                : 'bg-transparent text-[var(--cal-text-muted)]'
                        }`}
                    >
                        Static VMR
                    </button>
                    <button
                        type="button"
                        onClick={() => onVmrModeChange('dynamic')}
                        className={`h-6 px-2.5 text-[11px] font-semibold border-0 cursor-pointer ${
                            vmrMode === 'dynamic'
                                ? 'bg-[var(--cal-accent-bg)] text-[var(--cal-accent-fg)]'
                                : 'bg-transparent text-[var(--cal-text-muted)]'
                        }`}
                    >
                        Auto-assign Dynamic VMR
                    </button>
                </div>
            </div>

            {vmrMode === 'static' ? (
                <select
                    value={vmrId}
                    onChange={(e) => onVmrIdChange(e.target.value)}
                    aria-label="Chọn phòng VMR cố định"
                    className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                >
                    {staticVmrs.map((v) => (
                        <option key={v.id} value={v.id}>
                            {v.name} — Alias: {v.alias} ({v.systemLocation})
                        </option>
                    ))}
                </select>
            ) : (
                <div className="flex items-center gap-2">
                    <input
                        value={dynamicAlias}
                        onChange={(e) => onDynamicAliasChange(e.target.value)}
                        className="flex-1 h-8 px-2 font-mono bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                        placeholder="Dynamic VMR Alias"
                        aria-label="Dynamic VMR Alias"
                    />
                    <button
                        type="button"
                        onClick={() => onDynamicAliasChange(generateDynamicVmrAlias())}
                        className="h-8 px-2.5 inline-flex items-center gap-1 border border-[var(--cal-border)] bg-[var(--cal-surface)] text-[var(--cal-text-secondary)] hover:bg-[var(--cal-hover)] cursor-pointer"
                    >
                        <Dice5 size={13} aria-hidden="true" /> Sinh Alias
                    </button>
                </div>
            )}

            <div>
                <div className="text-[11px] font-semibold text-[var(--cal-text-muted)] mb-1.5">
                    Đặt kèm Thiết bị Điểm cầu (SIP / H.323):
                </div>
                <div className="flex flex-wrap gap-1.5">
                    {endpoints.map((ep) => {
                        const picked = endpointIds.includes(ep.id);
                        return (
                            <button
                                key={ep.id}
                                type="button"
                                onClick={() => onToggleEndpoint(ep.id)}
                                className={`h-7 px-2 text-[11px] border cursor-pointer inline-flex items-center gap-1 ${
                                    picked
                                        ? 'bg-[var(--cal-selection-bg)] border-[var(--cal-selection-border)] text-[var(--cal-text)] font-semibold'
                                        : 'bg-[var(--cal-cell)] border-[var(--cal-border)] text-[var(--cal-text-muted)]'
                                }`}
                            >
                                {picked && <Check size={11} aria-hidden="true" />}
                                {ep.name}
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>

        <div className="p-3 bg-[var(--cal-cell-muted)] border border-[var(--cal-border)] flex flex-col gap-2.5">
            <span className="font-bold text-[var(--cal-text)] inline-flex items-center gap-1.5">
                <Clock size={13} className="text-[var(--cal-accent-bg)]" aria-hidden="true" />
                Tự động Mở / Đóng phòng (Auto-Provisioning &amp; Lifecycle)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--cal-text-muted)]">
                        Mở phòng trước giờ họp
                    </span>
                    <select
                        value={autoOpenBefore}
                        onChange={(e) =>
                            onAutoOpenBeforeChange(
                                Number(e.target.value) as LifecycleConfig['autoOpenBeforeMinutes']
                            )
                        }
                        className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                    >
                        {[0, 5, 10, 15, 30].map((m) => (
                            <option key={m} value={m}>
                                {m === 0 ? 'Đúng giờ (0 phút)' : `Trước ${m} phút`}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--cal-text-muted)]">
                        Tự động đóng / thu hồi sau khi kết thúc
                    </span>
                    <select
                        value={autoCloseAfter}
                        onChange={(e) =>
                            onAutoCloseAfterChange(
                                Number(e.target.value) as LifecycleConfig['autoCloseAfterMinutes']
                            )
                        }
                        className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                    >
                        {[0, 15, 30].map((m) => (
                            <option key={m} value={m}>
                                {m === 0 ? 'Đóng ngay khi hết giờ' : `Sau ${m} phút`}
                            </option>
                        ))}
                    </select>
                </label>
            </div>
            <div className="flex items-center gap-5 flex-wrap">
                <label className="inline-flex items-center gap-1.5 text-[var(--cal-text-secondary)] cursor-pointer">
                    <input
                        type="checkbox"
                        checked={keepOpenWhileActive}
                        onChange={(e) => onKeepOpenWhileActiveChange(e.target.checked)}
                    />
                    <span>Giữ phòng nếu vẫn còn người tham gia</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-[var(--cal-text-secondary)] cursor-pointer">
                    <input
                        type="checkbox"
                        checked={lobbyEnabled}
                        onChange={(e) => onLobbyEnabledChange(e.target.checked)}
                    />
                    <Shield size={12} aria-hidden="true" />
                    <span>Bật Lobby / Waiting Room (chờ Host vào)</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-[var(--cal-text-secondary)] cursor-pointer">
                    <input
                        type="checkbox"
                        checked={autoRecord}
                        onChange={(e) => onAutoRecordChange(e.target.checked)}
                    />
                    <Disc size={12} className="text-[var(--status-danger)]" aria-hidden="true" />
                    <span>Tự động ghi hình khi mở phòng</span>
                </label>
            </div>
        </div>

        <div className="p-3 bg-[var(--cal-cell-muted)] border border-[var(--cal-border)] flex flex-col gap-2.5">
            <span className="font-bold text-[var(--cal-text)] inline-flex items-center gap-1.5">
                <PhoneOutgoing size={13} className="text-[var(--cal-accent-bg)]" aria-hidden="true" />
                Cấu hình Pexip VMR &amp; Scheduled Auto-Dialout
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--cal-text-muted)]">Host PIN</span>
                    <div className="flex">
                        <input
                            value={hostPin}
                            onChange={(e) => onHostPinChange(e.target.value)}
                            className="w-full h-8 px-2 font-mono bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                        />
                        <button
                            type="button"
                            onClick={() => onHostPinChange(generateRandomPin(5))}
                            className="w-8 h-8 -ml-px p-0 inline-flex items-center justify-center border border-[var(--cal-border)] bg-[var(--cal-surface)] text-[var(--cal-text-muted)] cursor-pointer shrink-0"
                            title="Sinh mã Host PIN ngẫu nhiên"
                            aria-label="Sinh mã Host PIN ngẫu nhiên"
                        >
                            <Dice5 size={12} aria-hidden="true" />
                        </button>
                    </div>
                </label>
                <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--cal-text-muted)]">Guest PIN</span>
                    <div className="flex">
                        <input
                            value={guestPin}
                            onChange={(e) => onGuestPinChange(e.target.value)}
                            placeholder="Tùy chọn"
                            className="w-full h-8 px-2 font-mono bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                        />
                        <button
                            type="button"
                            onClick={() => onGuestPinChange(generateRandomPin(4))}
                            className="w-8 h-8 -ml-px p-0 inline-flex items-center justify-center border border-[var(--cal-border)] bg-[var(--cal-surface)] text-[var(--cal-text-muted)] cursor-pointer shrink-0"
                            title="Sinh mã Guest PIN ngẫu nhiên"
                            aria-label="Sinh mã Guest PIN ngẫu nhiên"
                        >
                            <Dice5 size={12} aria-hidden="true" />
                        </button>
                    </div>
                </label>
                <div className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--cal-text-muted)]">Default Layout</span>
                    <SmartLayoutPicker
                        busy={false}
                        currentLayout={defaultLayout}
                        quickLayouts={layoutOptions}
                        onSelectLayout={onDefaultLayoutChange}
                        align="left"
                        fullWidth
                    />
                </div>
                <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--cal-text-muted)]">Location</span>
                    <select
                        value={systemLocation}
                        onChange={(e) => onSystemLocationChange(e.target.value as PexipSystemLocation)}
                        className="h-8 px-1.5 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                    >
                        {locationOptions.map((loc) => (
                            <option key={loc} value={loc}>{loc}</option>
                        ))}
                    </select>
                </label>
                <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--cal-text-muted)]">Bandwidth</span>
                    <select
                        value={maxBandwidthKbps}
                        onChange={(e) => onMaxBandwidthKbpsChange(Number(e.target.value))}
                        className="h-8 px-1.5 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                    >
                        {[1024, 1536, 2048, 4096, 6144].map((bw) => (
                            <option key={bw} value={bw}>{bw}k</option>
                        ))}
                    </select>
                </label>
            </div>

            <div className="flex flex-col gap-1">
                <span className="text-[11px] text-[var(--cal-text-muted)] inline-flex items-center gap-1">
                    <MessageSquare size={11} aria-hidden="true" />
                    Banner thông báo hiển thị trên Layout khi mở phòng (tùy chọn):
                </span>
                <input
                    value={bannerText}
                    onChange={(e) => onBannerTextChange(e.target.value)}
                    placeholder="VD: Cuộc họp giao ban trực tuyến — Vui lòng tắt micro khi chưa phát biểu"
                    className="h-7 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                />
            </div>

            <div className="flex flex-col gap-1.5">
                <span className="text-[11px] text-[var(--cal-text-muted)]">
                    Tự động gọi ra (Auto-Dialout SIP/H.323 khi phòng mở):
                </span>
                <div className="flex gap-1.5">
                    <select
                        value={newDialProto}
                        onChange={(e) => onNewDialProtoChange(e.target.value as 'sip' | 'h323')}
                        aria-label="Giao thức gọi ra"
                        className="w-20 h-7 px-1.5 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                    >
                        <option value="sip">SIP</option>
                        <option value="h323">H.323</option>
                    </select>
                    <input
                        value={newDialAddr}
                        onChange={(e) => onNewDialAddrChange(e.target.value)}
                        placeholder="VD: room1@example.internal hoặc 198.51.100.22"
                        aria-label="Địa chỉ điểm cầu tự động gọi ra"
                        className="flex-1 h-7 px-2 font-mono bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                    />
                    <button
                        type="button"
                        onClick={onAddAutoDialout}
                        className="h-7 px-2.5 inline-flex items-center gap-1 border border-[var(--cal-border)] bg-[var(--cal-surface)] text-[var(--cal-text)] cursor-pointer"
                    >
                        <Plus size={11} aria-hidden="true" /> Thêm
                    </button>
                </div>
                {autoDialouts.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                        {autoDialouts.map((t) => (
                            <span
                                key={t.id}
                                className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-[var(--cal-cell)] border border-[var(--cal-border)] font-mono text-[11px] text-[var(--cal-text-secondary)]"
                            >
                                <span className="uppercase text-[9.5px] font-bold text-[var(--cal-accent-bg)]">
                                    {t.protocol}
                                </span>
                                {t.address}
                                <button
                                    type="button"
                                    onClick={() => onRemoveAutoDialout(t.id)}
                                    aria-label={`Xóa điểm gọi ra ${t.address}`}
                                    className="border-0 bg-transparent text-[var(--status-danger)] cursor-pointer p-0"
                                >
                                    <Trash2 size={10} aria-hidden="true" />
                                </button>
                            </span>
                        ))}
                    </div>
                )}
            </div>
        </div>
    </>
);
