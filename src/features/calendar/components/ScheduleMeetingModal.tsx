import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FC, type FormEvent } from 'react';
import { AlertTriangle, CalendarClock, FileText, X } from 'lucide-react';
import { useOpsDirectory } from '@/context/OpsBackendContext';
import { useModalA11y } from '@/hooks/useModalA11y';
import {
    DYNAMIC_POOL_VMR_ID,
    extractCoreAlias,
    generateDynamicVmrAlias,
    generateRandomPin,
    VMR_COLOR_PALETTE,
} from '@/services/pexipSchedulerApi';
import type {
    AutoDialoutTarget,
    CalendarSettings,
    EndpointResource,
    LifecycleConfig,
    PexipDefaultLayout,
    PexipMeetingEvent,
    PexipSystemLocation,
    RecurrenceFrequency,
    ResourceConflict,
    VmrResource,
} from '@/types/pexipCalendar';
import {
    combineDateAndTime,
    formatTimeInputValue,
    formatTimeLabel,
    pad2,
    toDateKey,
} from '@/utils/dateGrid';
import {
    getCustomLayoutsVersion,
    getSelectableLayoutOptions,
    subscribeCustomLayouts,
    syncCustomLayoutsFromBackend,
} from '@/utils/layout';
import { safeTrim } from '@/utils/formatters';
import { FindATimeTimeline } from './FindATimeTimeline';
import { MeetingBasicInfoSection } from './MeetingBasicInfoSection';
import { MeetingRecurrenceSection } from './MeetingRecurrenceSection';
import { MeetingVmrConfigSection } from './MeetingVmrConfigSection';

export interface QuickDraftSeed {
    title?: string;
    description?: string;
    vmrMode?: 'static' | 'dynamic';
    vmrId?: string;
    vmrAlias?: string;
    endpointIds?: string[];
    templateId?: string;
    defaultLayout?: string;
    bannerText?: string;
    autoRecord?: boolean;
}

interface ScheduleMeetingModalProps {
    initialEvent?: PexipMeetingEvent | null;
    initialStartAt?: number;
    initialEndAt?: number;
    initialAllDay?: boolean;
    initialDraft?: QuickDraftSeed | null;
    events: PexipMeetingEvent[];
    vmrs: VmrResource[];
    endpoints: EndpointResource[];
    systemLocations: readonly PexipSystemLocation[];
    settings: CalendarSettings;
    validateConflicts: (candidate: {
        id?: string;
        seriesId?: string;
        startAt: number;
        endAt: number;
        vmrMode: 'static' | 'dynamic';
        vmrId: string;
        endpointIds: string[];
    }) => ResourceConflict[];
    onSave: (draft: Omit<PexipMeetingEvent, 'id' | 'status' | 'liveParticipantCount'>) => void;
    onClose: () => void;
}

export const ScheduleMeetingModal: FC<ScheduleMeetingModalProps> = ({
    initialEvent,
    initialStartAt,
    initialEndAt,
    initialAllDay,
    initialDraft,
    events,
    vmrs,
    endpoints,
    systemLocations,
    settings,
    validateConflicts,
    onSave,
    onClose,
}) => {
    const { templates } = useOpsDirectory();
    const staticVmrs = useMemo(() => vmrs.filter((v) => v.type === 'static'), [vmrs]);
    const [initialBounds] = useState(() => {
        const start = initialEvent?.startAt ?? initialStartAt ?? Date.now() + 30 * 60_000;
        const end = initialEvent?.endAt ?? initialEndAt ?? start + 60 * 60_000;
        return { start, end };
    });

    const [activeTab, setActiveTab] = useState<'details' | 'findTime'>('details');
    const [title, setTitle] = useState(initialEvent?.title ?? initialDraft?.title ?? '');
    const [description, setDescription] = useState(initialEvent?.description ?? initialDraft?.description ?? '');
    const [dateKey, setDateKey] = useState(() => toDateKey(new Date(initialBounds.start)));
    const [endDateKey, setEndDateKey] = useState(() => toDateKey(new Date(initialBounds.end)));
    const [startTime, setStartTime] = useState(() => formatTimeInputValue(initialBounds.start));
    const [endTime, setEndTime] = useState(() => formatTimeInputValue(initialBounds.end));
    const [allDay, setAllDay] = useState(initialEvent?.allDay ?? initialAllDay ?? false);
    const [timezone, setTimezone] = useState(initialEvent?.timezone ?? settings.timezone);

    const [vmrMode, setVmrMode] = useState<'static' | 'dynamic'>(
        initialEvent?.vmrMode ?? initialDraft?.vmrMode ?? (staticVmrs.length > 0 ? 'static' : 'dynamic')
    );
    const [vmrId, setVmrId] = useState<string>(
        initialEvent?.vmrId ?? initialDraft?.vmrId ?? staticVmrs[0]?.id ?? DYNAMIC_POOL_VMR_ID
    );
    const [dynamicAlias, setDynamicAlias] = useState<string>(() =>
        initialEvent?.vmrMode === 'dynamic'
            ? initialEvent.vmrAlias
            : initialDraft?.vmrMode === 'dynamic' && initialDraft.vmrAlias
              ? initialDraft.vmrAlias
              : generateDynamicVmrAlias()
    );
    const [endpointIds, setEndpointIds] = useState<string[]>(
        initialEvent?.endpointIds ?? initialDraft?.endpointIds ?? []
    );
    const [host, setHost] = useState(initialEvent?.host ?? 'Quản trị hệ thống');
    const [participantsText, setParticipantsText] = useState(initialEvent?.participants.join(', ') ?? '');

    const [autoOpenBefore, setAutoOpenBefore] = useState<LifecycleConfig['autoOpenBeforeMinutes']>(
        initialEvent?.lifecycle.autoOpenBeforeMinutes ?? settings.defaultEarlyJoinMinutes
    );
    const [autoCloseAfter, setAutoCloseAfter] = useState<LifecycleConfig['autoCloseAfterMinutes']>(
        initialEvent?.lifecycle.autoCloseAfterMinutes ?? 15
    );
    const [keepOpenWhileActive, setKeepOpenWhileActive] = useState<boolean>(
        initialEvent?.lifecycle.keepOpenWhileActive ?? true
    );
    const [lobbyEnabled, setLobbyEnabled] = useState<boolean>(initialEvent?.lifecycle.lobbyEnabled ?? false);
    const [templateId, setTemplateId] = useState<string>(
        initialEvent?.templateId ?? initialDraft?.templateId ?? ''
    );
    const [bannerText, setBannerText] = useState<string>(
        initialEvent?.bannerText ?? initialDraft?.bannerText ?? ''
    );
    const [autoRecord, setAutoRecord] = useState<boolean>(
        initialEvent?.autoRecord ?? initialDraft?.autoRecord ?? false
    );

    const [hostPin, setHostPin] = useState(initialEvent?.vmrConfig.hostPin ?? generateRandomPin(5));
    const [guestPin, setGuestPin] = useState(initialEvent?.vmrConfig.guestPin ?? '');
    const [defaultLayout, setDefaultLayout] = useState<PexipDefaultLayout>(
        initialEvent?.vmrConfig.defaultLayout ?? initialDraft?.defaultLayout ?? '1:7'
    );
    const customLayoutsVersion = useSyncExternalStore(
        subscribeCustomLayouts,
        getCustomLayoutsVersion,
        getCustomLayoutsVersion
    );
    useEffect(() => {
        void syncCustomLayoutsFromBackend();
    }, []);
    const layoutOptions = useMemo(() => {
        void customLayoutsVersion;
        return getSelectableLayoutOptions(defaultLayout);
    }, [customLayoutsVersion, defaultLayout]);
    const initialSystemLocation = initialEvent?.vmrConfig.systemLocation;
    const locationOptions = useMemo(() => {
        const set = new Set<string>(systemLocations.length > 0 ? systemLocations : ['Default']);
        if (initialSystemLocation) set.add(initialSystemLocation);
        return Array.from(set);
    }, [initialSystemLocation, systemLocations]);
    const [systemLocation, setSystemLocation] = useState<PexipSystemLocation>(
        initialSystemLocation ?? locationOptions[0] ?? 'Default'
    );
    const [maxBandwidthKbps, setMaxBandwidthKbps] = useState<number>(
        initialEvent?.vmrConfig.maxBandwidthKbps ?? 2048
    );
    const [autoDialouts, setAutoDialouts] = useState<AutoDialoutTarget[]>(
        initialEvent?.vmrConfig.autoDialoutTargets ?? []
    );
    const [newDialAddr, setNewDialAddr] = useState('');
    const [newDialProto, setNewDialProto] = useState<'sip' | 'h323'>('sip');

    const [recFreq, setRecFreq] = useState<RecurrenceFrequency>(initialEvent?.recurrence.frequency ?? 'none');
    const [recInterval, setRecInterval] = useState<number>(initialEvent?.recurrence.interval ?? 1);
    const [recWeekDays, setRecWeekDays] = useState<number[]>(
        () => initialEvent?.recurrence.byWeekDays ?? [new Date(initialBounds.start).getDay()]
    );
    const [recUntil, setRecUntil] = useState<string>(initialEvent?.recurrence.until ?? '');
    const [formError, setFormError] = useState<string | null>(null);

    const startAt = useMemo(
        () => (allDay ? combineDateAndTime(dateKey, '00:00') : combineDateAndTime(dateKey, startTime)),
        [allDay, dateKey, startTime]
    );
    const endAt = useMemo(
        () =>
            allDay
                ? combineDateAndTime(endDateKey < dateKey ? dateKey : endDateKey, '23:59')
                : combineDateAndTime(dateKey, endTime),
        [allDay, dateKey, endDateKey, endTime]
    );

    const selectedStartMin = useMemo(() => {
        const [h, m] = startTime.split(':').map(Number);
        return (h || 0) * 60 + (m || 0);
    }, [startTime]);
    const selectedEndMin = useMemo(() => {
        const [h, m] = endTime.split(':').map(Number);
        return Math.max(selectedStartMin + 15, (h || 0) * 60 + (m || 0));
    }, [endTime, selectedStartMin]);

    const conflicts = useMemo(() => {
        if (endAt <= startAt) return [];
        return validateConflicts({
            id: initialEvent?.id,
            seriesId: initialEvent?.seriesId,
            startAt,
            endAt,
            vmrMode,
            vmrId: vmrMode === 'dynamic' ? DYNAMIC_POOL_VMR_ID : vmrId,
            endpointIds,
        });
    }, [endpointIds, endAt, initialEvent?.id, initialEvent?.seriesId, startAt, validateConflicts, vmrId, vmrMode]);

    const handleApplyTemplate = (nextId: string) => {
        setTemplateId(nextId);
        if (!nextId) return;
        const tpl = templates.find((t) => t.id === nextId);
        if (!tpl) return;
        setTitle(tpl.name);
        const tplAlias = safeTrim(tpl.vmrAlias);
        const tplCore = extractCoreAlias(tplAlias);
        const matchedVmr = staticVmrs.find(
            (v) =>
                safeTrim(v.alias).toLowerCase() === tplAlias.toLowerCase() ||
                (tplCore && extractCoreAlias(v.alias) === tplCore)
        );
        if (matchedVmr) {
            setVmrMode('static');
            setVmrId(matchedVmr.id);
        } else if (tplAlias) {
            setVmrMode('dynamic');
            setDynamicAlias(tplAlias);
        }
        if (tpl.layout) setDefaultLayout(tpl.layout);
        setBannerText(tpl.bannerText ?? '');
        setAutoRecord(Boolean(tpl.record));
        const validEpIds = tpl.participantIds.filter((id) => endpoints.some((ep) => ep.id === id));
        setEndpointIds(validEpIds);
        const names = validEpIds
            .map((id) => endpoints.find((ep) => ep.id === id)?.name)
            .filter((n): n is string => Boolean(n));
        setParticipantsText(names.join(', '));
        setFormError(null);
    };

    const handleSubmit = (e: FormEvent) => {
        e.preventDefault();
        const cleanTitle = safeTrim(title);
        if (!cleanTitle) return setFormError('Vui lòng nhập tiêu đề cuộc họp.');
        if (endAt <= startAt) return setFormError('Giờ kết thúc phải lớn hơn giờ bắt đầu.');
        if (conflicts.length > 0) {
            return setFormError('Vui lòng giải quyết xung đột VMR/Điểm cầu trước khi lưu (hoặc dùng tab Find a Time).');
        }

        const resolvedVmr =
            vmrMode === 'dynamic'
                ? vmrs.find((v) => v.id === DYNAMIC_POOL_VMR_ID)
                : vmrs.find((v) => v.id === vmrId);
        const resolvedAlias =
            vmrMode === 'dynamic' ? safeTrim(dynamicAlias) || generateDynamicVmrAlias() : safeTrim(resolvedVmr?.alias);

        onSave({
            title: cleanTitle,
            description: safeTrim(description),
            startAt,
            endAt,
            allDay,
            timezone,
            vmrMode,
            vmrId: vmrMode === 'dynamic' ? DYNAMIC_POOL_VMR_ID : vmrId,
            vmrAlias: resolvedAlias,
            vmrName: vmrMode === 'dynamic' ? `Dynamic VMR #${resolvedAlias}` : resolvedVmr?.name ?? `VMR ${resolvedAlias}`,
            endpointIds,
            host: safeTrim(host) || 'Operator',
            participants: String(participantsText ?? '').split(',').map((s) => safeTrim(s)).filter(Boolean),
            color: resolvedVmr?.color ?? VMR_COLOR_PALETTE[0],
            lifecycle: { autoOpenBeforeMinutes: autoOpenBefore, autoCloseAfterMinutes: autoCloseAfter, keepOpenWhileActive, lobbyEnabled },
            vmrConfig: { hostPin: safeTrim(hostPin), guestPin: safeTrim(guestPin), defaultLayout, systemLocation, maxBandwidthKbps, autoDialoutTargets: autoDialouts },
            recurrence: { frequency: recFreq, interval: Math.max(1, recInterval), byWeekDays: recFreq === 'custom' ? recWeekDays : undefined, until: recUntil || undefined },
            excludedDates: initialEvent?.excludedDates,
            manualOpenedAt: initialEvent?.manualOpenedAt,
            extendedMinutes: initialEvent?.extendedMinutes,
            templateId: templateId || undefined,
            bannerText: safeTrim(bannerText) || undefined,
            autoRecord,
        });
    };

    const dialogRef = useRef<HTMLFormElement>(null);
    useModalA11y(dialogRef, onClose, true);

    return (
        <div
            className="fixed inset-0 z-[var(--z-modal)] bg-[var(--surface-overlay)] flex items-center justify-center p-3 sm:p-5"
            role="dialog"
            aria-modal="true"
            aria-label={initialEvent ? 'Chỉnh sửa Lịch họp Pexip' : 'Tạo Lịch họp Pexip'}
        >
            <form
                ref={dialogRef}
                tabIndex={-1}
                onSubmit={handleSubmit}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-[780px] max-h-[92vh] bg-[var(--cal-modal)] border border-[var(--cal-modal-border)] shadow-2xl flex flex-col overflow-hidden"
            >
                <div className="rmx-modal-header border-b border-[var(--cal-border)] bg-[var(--cal-surface)] flex items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                        <CalendarClock size={14} className="text-[var(--cal-accent-bg)] shrink-0" aria-hidden="true" />
                        <strong className="text-xs font-bold text-[var(--cal-text)] truncate whitespace-nowrap">
                            {initialEvent ? 'Chỉnh sửa Lịch họp Pexip' : 'Đặt lịch họp Pexip'}
                        </strong>
                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        className="ops-btn ops-btn--xs ops-btn--ghost shrink-0"
                        aria-label="Đóng"
                        title="Đóng (Esc)"
                    >
                        <X size={14} aria-hidden="true" />
                    </button>
                </div>

                <div className="px-3.5 pt-1 bg-[var(--surface-sub)] border-b border-[var(--border-subtle)] shrink-0">
                    <div className="ops-segmented" role="tablist" aria-label="Chế độ đặt lịch">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'details'}
                            onClick={() => setActiveTab('details')}
                            className={`ops-segmented__btn px-3 py-1.5 text-[11.5px]${
                                activeTab === 'details' ? ' ops-segmented__btn--active' : ''
                            }`}
                        >
                            Chi tiết &amp; Pexip VMR
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'findTime'}
                            onClick={() => setActiveTab('findTime')}
                            className={`ops-segmented__btn px-3 py-1.5 text-[11.5px]${
                                activeTab === 'findTime' ? ' ops-segmented__btn--active' : ''
                            }`}
                        >
                            Tìm giờ trống
                        </button>
                    </div>
                </div>

                {conflicts.length > 0 && (
                    <div
                        role="alert"
                        className="px-4 py-2 bg-[var(--badge-red-bg)] border-b border-[var(--badge-red-border)] text-[var(--badge-red-text)] text-xs flex items-start gap-2 shrink-0"
                    >
                        <AlertTriangle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
                        <div className="flex-1">
                            <strong>Phát hiện xung đột tài nguyên ({conflicts.length}):</strong>
                            <ul className="m-0 pl-4 mt-0.5">
                                {conflicts.map((c, idx) => (
                                    <li key={idx}>
                                        <b>{c.resourceName}</b> trùng với &quot;{c.conflictingEventTitle}&quot; (
                                        {formatTimeLabel(c.conflictingStartAt, settings.use24Hour)} –{' '}
                                        {formatTimeLabel(c.conflictingEndAt, settings.use24Hour)})
                                        {c.reason === 'buffer' && ` [Buffer ${settings.bufferMinutes}p]`}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>
                )}

                <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-4 text-xs">
                    {activeTab === 'findTime' ? (
                        <FindATimeTimeline
                            dateKey={dateKey}
                            selectedStartMin={selectedStartMin}
                            selectedEndMin={selectedEndMin}
                            selectedVmrId={vmrMode === 'static' ? vmrId : ''}
                            selectedEndpointIds={endpointIds}
                            events={events}
                            vmrs={vmrs}
                            endpoints={endpoints}
                            excludeEventId={initialEvent?.seriesId ?? initialEvent?.id}
                            onPickSlot={(sMin, eMin, pickedVmrId) => {
                                setAllDay(false);
                                setStartTime(`${pad2(Math.floor(sMin / 60))}:${pad2(sMin % 60)}`);
                                setEndTime(`${pad2(Math.floor(eMin / 60))}:${pad2(eMin % 60)}`);
                                if (pickedVmrId) {
                                    setVmrMode('static');
                                    setVmrId(pickedVmrId);
                                }
                            }}
                        />
                    ) : (
                        <>
                            {templates.length > 0 && (
                                <div className="p-2.5 bg-[var(--cal-cell-muted)] border border-[var(--cal-border)] flex items-center justify-between gap-2.5 flex-wrap">
                                    <span className="font-semibold text-[var(--cal-text)] inline-flex items-center gap-1.5">
                                        <FileText size={13} className="text-[var(--cal-accent-bg)]" aria-hidden="true" />
                                        Nạp từ Mẫu cấu hình cuộc họp:
                                    </span>
                                    <select
                                        value={templateId}
                                        onChange={(e) => handleApplyTemplate(e.target.value)}
                                        aria-label="Chọn mẫu cấu hình cuộc họp"
                                        className="flex-1 min-w-[220px] h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                                    >
                                        <option value="">-- Tự thiết lập thủ công (không gắn mẫu) --</option>
                                        {templates.map((t) => (
                                            <option key={t.id} value={t.id}>
                                                {t.name} — VMR {t.vmrAlias} · Layout {t.layout} ({t.participantIds.length} thành viên)
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            <MeetingBasicInfoSection
                                title={title}
                                onTitleChange={(v) => { setTitle(v); setFormError(null); }}
                                dateKey={dateKey}
                                onDateKeyChange={(next) => { setDateKey(next); if (endDateKey < next) setEndDateKey(next); }}
                                endDateKey={endDateKey}
                                onEndDateKeyChange={setEndDateKey}
                                startTime={startTime}
                                onStartTimeChange={setStartTime}
                                endTime={endTime}
                                onEndTimeChange={setEndTime}
                                allDay={allDay}
                                onAllDayChange={setAllDay}
                                host={host}
                                onHostChange={setHost}
                                participantsText={participantsText}
                                onParticipantsTextChange={setParticipantsText}
                                timezone={timezone}
                                onTimezoneChange={setTimezone}
                            />

                            <MeetingVmrConfigSection
                                vmrMode={vmrMode}
                                onVmrModeChange={setVmrMode}
                                vmrId={vmrId}
                                onVmrIdChange={setVmrId}
                                staticVmrs={staticVmrs}
                                dynamicAlias={dynamicAlias}
                                onDynamicAliasChange={setDynamicAlias}
                                endpoints={endpoints}
                                endpointIds={endpointIds}
                                onToggleEndpoint={(id) =>
                                    setEndpointIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
                                }
                                onSelectManyEndpoints={(ids) =>
                                    setEndpointIds((prev) => Array.from(new Set([...prev, ...ids])))
                                }
                                onClearEndpoints={() => setEndpointIds([])}
                                autoOpenBefore={autoOpenBefore}
                                onAutoOpenBeforeChange={setAutoOpenBefore}
                                autoCloseAfter={autoCloseAfter}
                                onAutoCloseAfterChange={setAutoCloseAfter}
                                keepOpenWhileActive={keepOpenWhileActive}
                                onKeepOpenWhileActiveChange={setKeepOpenWhileActive}
                                lobbyEnabled={lobbyEnabled}
                                onLobbyEnabledChange={setLobbyEnabled}
                                autoRecord={autoRecord}
                                onAutoRecordChange={setAutoRecord}
                                bannerText={bannerText}
                                onBannerTextChange={setBannerText}
                                hostPin={hostPin}
                                onHostPinChange={setHostPin}
                                guestPin={guestPin}
                                onGuestPinChange={setGuestPin}
                                defaultLayout={defaultLayout}
                                onDefaultLayoutChange={setDefaultLayout}
                                layoutOptions={layoutOptions}
                                systemLocation={systemLocation}
                                onSystemLocationChange={setSystemLocation}
                                locationOptions={locationOptions}
                                maxBandwidthKbps={maxBandwidthKbps}
                                onMaxBandwidthKbpsChange={setMaxBandwidthKbps}
                                autoDialouts={autoDialouts}
                                newDialProto={newDialProto}
                                onNewDialProtoChange={setNewDialProto}
                                newDialAddr={newDialAddr}
                                onNewDialAddrChange={setNewDialAddr}
                                onAddAutoDialout={() => {
                                    const addr = safeTrim(newDialAddr);
                                    if (!addr) return;
                                    setAutoDialouts((prev) => [...prev, { id: `ad-${Date.now()}`, address: addr, protocol: newDialProto }]);
                                    setNewDialAddr('');
                                }}
                                onRemoveAutoDialout={(id) => setAutoDialouts((prev) => prev.filter((x) => x.id !== id))}
                            />

                            <MeetingRecurrenceSection
                                recFreq={recFreq}
                                onRecFreqChange={setRecFreq}
                                recInterval={recInterval}
                                onRecIntervalChange={setRecInterval}
                                recUntil={recUntil}
                                onRecUntilChange={setRecUntil}
                                recWeekDays={recWeekDays}
                                onToggleWeekDay={(idx) =>
                                    setRecWeekDays((prev) => (prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]))
                                }
                                description={description}
                                onDescriptionChange={setDescription}
                            />
                        </>
                    )}

                    {formError && (
                        <div
                            role="alert"
                            className="px-3 py-2 bg-[var(--badge-red-bg)] border border-[var(--badge-red-border)] text-[var(--badge-red-text)] text-xs"
                        >
                            {formError}
                        </div>
                    )}
                </div>

                <div className="rmx-modal-footer justify-between gap-2">
                    <span className="text-[11px] text-[var(--cal-text-muted)]">
                        Buffer chống trùng lịch: <b>{settings.bufferMinutes} phút</b>
                    </span>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="h-7 px-3 border border-[var(--cal-border)] bg-transparent text-xs text-[var(--cal-text-secondary)] hover:bg-[var(--cal-hover)] cursor-pointer"
                        >
                            Hủy
                        </button>
                        <button
                            type="submit"
                            className="h-7 px-4 bg-[var(--cal-accent-bg)] hover:bg-[var(--cal-accent-hover)] text-[var(--cal-accent-fg)] border-0 text-xs font-bold cursor-pointer"
                        >
                            {initialEvent ? 'Lưu thay đổi' : 'Lưu lịch họp'}
                        </button>
                    </div>
                </div>
            </form>
        </div>
    );
};
