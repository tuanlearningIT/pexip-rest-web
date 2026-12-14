import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FC, type FormEvent } from 'react';
import {
    AlertTriangle,
    CalendarClock,
    Clock,
    Dice5,
    PhoneOutgoing,
    Plus,
    Repeat,
    Shield,
    Trash2,
    Video,
    X,
} from 'lucide-react';
import { SmartLayoutPicker } from '@/components/SmartLayoutPicker';
import { useModalA11y } from '@/hooks/useModalA11y';
import {
    DYNAMIC_POOL_VMR_ID,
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
import { FindATimeTimeline } from './FindATimeTimeline';

const WEEKDAY_LABELS = [
    { idx: 1, label: 'T2' },
    { idx: 2, label: 'T3' },
    { idx: 3, label: 'T4' },
    { idx: 4, label: 'T5' },
    { idx: 5, label: 'T6' },
    { idx: 6, label: 'T7' },
    { idx: 0, label: 'CN' },
] as const;

export interface QuickDraftSeed {
    title?: string;
    description?: string;
    vmrMode?: 'static' | 'dynamic';
    vmrId?: string;
    vmrAlias?: string;
    endpointIds?: string[];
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
    const staticVmrs = useMemo(() => vmrs.filter((v) => v.type === 'static'), [vmrs]);
    const [initialBounds] = useState(() => {
        const start = initialEvent?.startAt ?? initialStartAt ?? Date.now() + 30 * 60_000;
        const end = initialEvent?.endAt ?? initialEndAt ?? start + 60 * 60_000;
        return { start, end };
    });

    const [activeTab, setActiveTab] = useState<'details' | 'findTime'>('details');
    const [title, setTitle] = useState(initialEvent?.title ?? initialDraft?.title ?? '');
    const [description, setDescription] = useState(
        initialEvent?.description ?? initialDraft?.description ?? ''
    );
    const [dateKey, setDateKey] = useState(() => toDateKey(new Date(initialBounds.start)));
    const [endDateKey, setEndDateKey] = useState(() => toDateKey(new Date(initialBounds.end)));
    const [startTime, setStartTime] = useState(() => formatTimeInputValue(initialBounds.start));
    const [endTime, setEndTime] = useState(() => formatTimeInputValue(initialBounds.end));
    const [allDay, setAllDay] = useState(initialEvent?.allDay ?? initialAllDay ?? false);
    const [timezone, setTimezone] = useState(initialEvent?.timezone ?? settings.timezone);

    // Resource & VMR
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
    const [participantsText, setParticipantsText] = useState(
        initialEvent?.participants.join(', ') ?? ''
    );

    // Lifecycle
    const [autoOpenBefore, setAutoOpenBefore] = useState<LifecycleConfig['autoOpenBeforeMinutes']>(
        initialEvent?.lifecycle.autoOpenBeforeMinutes ?? settings.defaultEarlyJoinMinutes
    );
    const [autoCloseAfter, setAutoCloseAfter] = useState<LifecycleConfig['autoCloseAfterMinutes']>(
        initialEvent?.lifecycle.autoCloseAfterMinutes ?? 15
    );
    const [keepOpenWhileActive, setKeepOpenWhileActive] = useState<boolean>(
        initialEvent?.lifecycle.keepOpenWhileActive ?? true
    );
    const [lobbyEnabled, setLobbyEnabled] = useState<boolean>(
        initialEvent?.lifecycle.lobbyEnabled ?? false
    );

    // Pexip VMR Config & Auto-Dialout
    const [hostPin, setHostPin] = useState(initialEvent?.vmrConfig.hostPin ?? generateRandomPin(5));
    const [guestPin, setGuestPin] = useState(initialEvent?.vmrConfig.guestPin ?? '');
    const [defaultLayout, setDefaultLayout] = useState<PexipDefaultLayout>(
        initialEvent?.vmrConfig.defaultLayout ?? '1:7'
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

    // Recurrence
    const [recFreq, setRecFreq] = useState<RecurrenceFrequency>(
        initialEvent?.recurrence.frequency ?? 'none'
    );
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
        () => (allDay ? combineDateAndTime(endDateKey < dateKey ? dateKey : endDateKey, '23:59') : combineDateAndTime(dateKey, endTime)),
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

    const toggleEndpoint = (id: string) => {
        setEndpointIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    };

    const addAutoDialout = () => {
        const addr = newDialAddr.trim();
        if (!addr) return;
        setAutoDialouts((prev) => [
            ...prev,
            { id: `ad-${Date.now()}`, address: addr, protocol: newDialProto },
        ]);
        setNewDialAddr('');
    };

    const handleSubmit = (e: FormEvent) => {
        e.preventDefault();
        if (!title.trim()) {
            setFormError('Vui lòng nhập tiêu đề cuộc họp.');
            return;
        }
        if (endAt <= startAt) {
            setFormError('Giờ kết thúc phải lớn hơn giờ bắt đầu.');
            return;
        }
        if (conflicts.length > 0) {
            setFormError('Vui lòng giải quyết xung đột VMR/Điểm cầu trước khi lưu (hoặc dùng tab Find a Time).');
            return;
        }

        const resolvedVmr =
            vmrMode === 'dynamic'
                ? vmrs.find((v) => v.id === DYNAMIC_POOL_VMR_ID)
                : vmrs.find((v) => v.id === vmrId);

        const resolvedAlias =
            vmrMode === 'dynamic' ? dynamicAlias.trim() || generateDynamicVmrAlias() : resolvedVmr?.alias ?? '';

        onSave({
            title: title.trim(),
            description: description.trim(),
            startAt,
            endAt,
            allDay,
            timezone,
            vmrMode,
            vmrId: vmrMode === 'dynamic' ? DYNAMIC_POOL_VMR_ID : vmrId,
            vmrAlias: resolvedAlias,
            vmrName:
                vmrMode === 'dynamic'
                    ? `Dynamic VMR #${resolvedAlias}`
                    : resolvedVmr?.name ?? `VMR ${resolvedAlias}`,
            endpointIds,
            host: host.trim() || 'Operator',
            participants: participantsText
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
            color: resolvedVmr?.color ?? VMR_COLOR_PALETTE[0],
            lifecycle: {
                autoOpenBeforeMinutes: autoOpenBefore,
                autoCloseAfterMinutes: autoCloseAfter,
                keepOpenWhileActive,
                lobbyEnabled,
            },
            vmrConfig: {
                hostPin: hostPin.trim(),
                guestPin: guestPin.trim(),
                defaultLayout,
                systemLocation,
                maxBandwidthKbps,
                autoDialoutTargets: autoDialouts,
            },
            recurrence: {
                frequency: recFreq,
                interval: Math.max(1, recInterval),
                byWeekDays: recFreq === 'custom' ? recWeekDays : undefined,
                until: recUntil || undefined,
            },
            excludedDates: initialEvent?.excludedDates,
            manualOpenedAt: initialEvent?.manualOpenedAt,
            extendedMinutes: initialEvent?.extendedMinutes,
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
            onClick={onClose}
        >
            <form
                ref={dialogRef}
                tabIndex={-1}
                onSubmit={handleSubmit}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-[780px] max-h-[92vh] bg-[var(--cal-modal)] border border-[var(--cal-modal-border)] shadow-2xl flex flex-col overflow-hidden"
            >
                {/* Modal Header */}
                <div className="px-4 py-3 border-b border-[var(--cal-border)] bg-[var(--cal-surface)] flex items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-2">
                        <CalendarClock size={16} className="text-[var(--cal-accent-bg)]" />
                        <strong className="text-sm text-[var(--cal-text)]">
                            {initialEvent ? 'Chỉnh sửa Lịch họp Pexip' : 'Schedule Pexip Meeting'}
                        </strong>
                    </div>

                    <div className="flex items-center gap-1 border border-[var(--cal-border)] p-0.5 bg-[var(--cal-cell)]">
                        <button
                            type="button"
                            onClick={() => setActiveTab('details')}
                            className={`h-6 px-2.5 text-xs font-semibold border-0 cursor-pointer ${
                                activeTab === 'details'
                                    ? 'bg-[var(--cal-accent-bg)] text-[var(--cal-accent-fg)]'
                                    : 'bg-transparent text-[var(--cal-text-muted)]'
                            }`}
                        >
                            Chi tiết &amp; Pexip VMR
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('findTime')}
                            className={`h-6 px-2.5 text-xs font-semibold border-0 cursor-pointer ${
                                activeTab === 'findTime'
                                    ? 'bg-[var(--cal-accent-bg)] text-[var(--cal-accent-fg)]'
                                    : 'bg-transparent text-[var(--cal-text-muted)]'
                            }`}
                        >
                            Find a Time
                        </button>
                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        className="w-7 h-7 p-0 inline-flex items-center justify-center border border-[var(--cal-border)] bg-transparent text-[var(--cal-text-muted)] hover:bg-[var(--cal-hover)] cursor-pointer"
                        aria-label="Đóng"
                    >
                        <X size={14} />
                    </button>
                </div>

                {/* Live Conflict Banner */}
                {conflicts.length > 0 && (
                    <div className="px-4 py-2 bg-rose-600/15 border-b border-rose-500/40 text-rose-400 text-xs flex items-start gap-2 shrink-0">
                        <AlertTriangle size={14} className="shrink-0 mt-0.5" />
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

                {/* Scrollable Body */}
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
                            {/* 1. Basic Info */}
                            <div className="flex flex-col gap-2.5">
                                <input
                                    type="text"
                                    value={title}
                                    onChange={(e) => {
                                        setTitle(e.target.value);
                                        setFormError(null);
                                    }}
                                    placeholder="Thêm tiêu đề cuộc họp Pexip..."
                                    autoFocus
                                    className="h-10 px-3 text-sm font-bold bg-[var(--cal-cell)] border border-[var(--cal-border)] focus:border-[var(--cal-accent-bg)] text-[var(--cal-text)] outline-none"
                                />

                                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                                    <label className="flex flex-col gap-1">
                                        <span className="font-semibold text-[var(--cal-text-muted)]">
                                            {allDay ? 'Từ ngày' : 'Ngày họp'}
                                        </span>
                                        <input
                                            type="date"
                                            value={dateKey}
                                            onChange={(e) => {
                                                const next = e.target.value;
                                                setDateKey(next);
                                                if (endDateKey < next) setEndDateKey(next);
                                            }}
                                            className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                                        />
                                    </label>
                                    {allDay && (
                                        <label className="flex flex-col gap-1">
                                            <span className="font-semibold text-[var(--cal-text-muted)]">Đến ngày</span>
                                            <input
                                                type="date"
                                                value={endDateKey < dateKey ? dateKey : endDateKey}
                                                min={dateKey}
                                                onChange={(e) => setEndDateKey(e.target.value)}
                                                className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                                            />
                                        </label>
                                    )}
                                    {!allDay && (
                                        <>
                                            <label className="flex flex-col gap-1">
                                                <span className="font-semibold text-[var(--cal-text-muted)]">Bắt đầu</span>
                                                <input
                                                    type="time"
                                                    value={startTime}
                                                    onChange={(e) => setStartTime(e.target.value)}
                                                    className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)] tabular-nums"
                                                />
                                            </label>
                                            <label className="flex flex-col gap-1">
                                                <span className="font-semibold text-[var(--cal-text-muted)]">Kết thúc</span>
                                                <input
                                                    type="time"
                                                    value={endTime}
                                                    onChange={(e) => setEndTime(e.target.value)}
                                                    className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)] tabular-nums"
                                                />
                                            </label>
                                        </>
                                    )}
                                    <label className="flex items-center gap-2 h-8 text-[var(--cal-text-secondary)] cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={allDay}
                                            onChange={(e) => setAllDay(e.target.checked)}
                                        />
                                        <span>All day (Cả ngày)</span>
                                    </label>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                    <label className="flex flex-col gap-1">
                                        <span className="font-semibold text-[var(--cal-text-muted)]">Chủ trì (Host)</span>
                                        <input
                                            value={host}
                                            onChange={(e) => setHost(e.target.value)}
                                            className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                                        />
                                    </label>
                                    <label className="flex flex-col gap-1">
                                        <span className="font-semibold text-[var(--cal-text-muted)]">Thành phần tham dự</span>
                                        <input
                                            value={participantsText}
                                            onChange={(e) => setParticipantsText(e.target.value)}
                                            placeholder="Ngăn cách bằng dấu phẩy..."
                                            className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                                        />
                                    </label>
                                    <label className="flex flex-col gap-1">
                                        <span className="font-semibold text-[var(--cal-text-muted)]">Múi giờ</span>
                                        <select
                                            value={timezone}
                                            onChange={(e) => setTimezone(e.target.value)}
                                            className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                                        >
                                            <option value="Asia/Ho_Chi_Minh">Asia/Ho_Chi_Minh (GMT+7)</option>
                                            <option value="Asia/Singapore">Asia/Singapore (GMT+8)</option>
                                            <option value="UTC">UTC (GMT+0)</option>
                                            <option value="Europe/Oslo">Europe/Oslo</option>
                                        </select>
                                    </label>
                                </div>
                            </div>

                            {/* 2. VMR Allocation & Endpoints */}
                            <div className="p-3 bg-[var(--cal-cell-muted)] border border-[var(--cal-border)] flex flex-col gap-2.5">
                                <div className="flex items-center justify-between flex-wrap gap-2">
                                    <span className="font-bold text-[var(--cal-text)] inline-flex items-center gap-1.5">
                                        <Video size={13} className="text-[var(--cal-accent-bg)]" />
                                        Cấp phát Phòng họp VMR &amp; Điểm cầu vật lý
                                    </span>
                                    <div className="inline-flex border border-[var(--cal-border)]">
                                        <button
                                            type="button"
                                            onClick={() => setVmrMode('static')}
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
                                            onClick={() => setVmrMode('dynamic')}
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
                                        onChange={(e) => setVmrId(e.target.value)}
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
                                            onChange={(e) => setDynamicAlias(e.target.value)}
                                            className="flex-1 h-8 px-2 font-mono bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                                            placeholder="Dynamic VMR Alias"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setDynamicAlias(generateDynamicVmrAlias())}
                                            className="h-8 px-2.5 inline-flex items-center gap-1 border border-[var(--cal-border)] bg-[var(--cal-surface)] text-[var(--cal-text-secondary)] hover:bg-[var(--cal-hover)] cursor-pointer"
                                        >
                                            <Dice5 size={13} /> Sinh Alias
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
                                                    onClick={() => toggleEndpoint(ep.id)}
                                                    className={`h-7 px-2 text-[11px] border cursor-pointer ${
                                                        picked
                                                            ? 'bg-[var(--cal-selection-bg)] border-[var(--cal-selection-border)] text-[var(--cal-text)] font-semibold'
                                                            : 'bg-[var(--cal-cell)] border-[var(--cal-border)] text-[var(--cal-text-muted)]'
                                                    }`}
                                                >
                                                    {picked ? '✓ ' : ''}
                                                    {ep.name}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>

                            {/* 3. Auto-Provisioning & Lifecycle */}
                            <div className="p-3 bg-[var(--cal-cell-muted)] border border-[var(--cal-border)] flex flex-col gap-2.5">
                                <span className="font-bold text-[var(--cal-text)] inline-flex items-center gap-1.5">
                                    <Clock size={13} className="text-[var(--cal-accent-bg)]" />
                                    Tự động Mở / Đóng phòng (Auto-Provisioning &amp; Lifecycle)
                                </span>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    <label className="flex flex-col gap-1">
                                        <span className="text-[11px] text-[var(--cal-text-muted)]">
                                            Auto-open before start (Mở phòng trước)
                                        </span>
                                        <select
                                            value={autoOpenBefore}
                                            onChange={(e) =>
                                                setAutoOpenBefore(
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
                                            Auto-close after end (Tự động đóng / thu hồi sau)
                                        </span>
                                        <select
                                            value={autoCloseAfter}
                                            onChange={(e) =>
                                                setAutoCloseAfter(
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
                                            onChange={(e) => setKeepOpenWhileActive(e.target.checked)}
                                        />
                                        <span>Giữ phòng nếu vẫn còn người tham gia</span>
                                    </label>
                                    <label className="inline-flex items-center gap-1.5 text-[var(--cal-text-secondary)] cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={lobbyEnabled}
                                            onChange={(e) => setLobbyEnabled(e.target.checked)}
                                        />
                                        <Shield size={12} />
                                        <span>Bật Lobby / Waiting Room (chờ Host vào)</span>
                                    </label>
                                </div>
                            </div>

                            {/* 4. Pexip VMR Specs & Auto-Dialout */}
                            <div className="p-3 bg-[var(--cal-cell-muted)] border border-[var(--cal-border)] flex flex-col gap-2.5">
                                <span className="font-bold text-[var(--cal-text)] inline-flex items-center gap-1.5">
                                    <PhoneOutgoing size={13} className="text-[var(--cal-accent-bg)]" />
                                    Cấu hình Pexip VMR &amp; Scheduled Auto-Dialout
                                </span>
                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                                    <label className="flex flex-col gap-1">
                                        <span className="text-[11px] text-[var(--cal-text-muted)]">Host PIN</span>
                                        <div className="flex">
                                            <input
                                                value={hostPin}
                                                onChange={(e) => setHostPin(e.target.value)}
                                                className="w-full h-8 px-2 font-mono bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => setHostPin(generateRandomPin(5))}
                                                className="w-8 h-8 -ml-px p-0 inline-flex items-center justify-center border border-[var(--cal-border)] bg-[var(--cal-surface)] text-[var(--cal-text-muted)] cursor-pointer shrink-0"
                                                title="Sinh mã PIN ngẫu nhiên"
                                            >
                                                <Dice5 size={12} />
                                            </button>
                                        </div>
                                    </label>
                                    <label className="flex flex-col gap-1">
                                        <span className="text-[11px] text-[var(--cal-text-muted)]">Guest PIN</span>
                                        <div className="flex">
                                            <input
                                                value={guestPin}
                                                onChange={(e) => setGuestPin(e.target.value)}
                                                placeholder="Tùy chọn"
                                                className="w-full h-8 px-2 font-mono bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => setGuestPin(generateRandomPin(4))}
                                                className="w-8 h-8 -ml-px p-0 inline-flex items-center justify-center border border-[var(--cal-border)] bg-[var(--cal-surface)] text-[var(--cal-text-muted)] cursor-pointer shrink-0"
                                                title="Sinh mã PIN ngẫu nhiên"
                                            >
                                                <Dice5 size={12} />
                                            </button>
                                        </div>
                                    </label>
                                    <div className="flex flex-col gap-1">
                                        <span className="text-[11px] text-[var(--cal-text-muted)]">Default Layout</span>
                                        <SmartLayoutPicker
                                            busy={false}
                                            currentLayout={defaultLayout}
                                            quickLayouts={layoutOptions}
                                            onSelectLayout={setDefaultLayout}
                                            align="left"
                                            fullWidth
                                        />
                                    </div>
                                    <label className="flex flex-col gap-1">
                                        <span className="text-[11px] text-[var(--cal-text-muted)]">Location</span>
                                        <select
                                            value={systemLocation}
                                            onChange={(e) => setSystemLocation(e.target.value as PexipSystemLocation)}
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
                                            onChange={(e) => setMaxBandwidthKbps(Number(e.target.value))}
                                            className="h-8 px-1.5 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                                        >
                                            {[1024, 1536, 2048, 4096, 6144].map((bw) => (
                                                <option key={bw} value={bw}>{bw}k</option>
                                            ))}
                                        </select>
                                    </label>
                                </div>

                                {/* Scheduled Auto-Dialout Targets */}
                                <div className="flex flex-col gap-1.5">
                                    <span className="text-[11px] text-[var(--cal-text-muted)]">
                                        Tự động gọi ra (Auto-Dialout SIP/H.323 khi phòng mở):
                                    </span>
                                    <div className="flex gap-1.5">
                                        <select
                                            value={newDialProto}
                                            onChange={(e) => setNewDialProto(e.target.value as 'sip' | 'h323')}
                                            className="w-20 h-7 px-1.5 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                                        >
                                            <option value="sip">SIP</option>
                                            <option value="h323">H.323</option>
                                        </select>
                                        <input
                                            value={newDialAddr}
                                            onChange={(e) => setNewDialAddr(e.target.value)}
                                            placeholder="VD: room1@pexip.vn hoặc 10.9.40.22"
                                            className="flex-1 h-7 px-2 font-mono bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                                        />
                                        <button
                                            type="button"
                                            onClick={addAutoDialout}
                                            className="h-7 px-2.5 inline-flex items-center gap-1 border border-[var(--cal-border)] bg-[var(--cal-surface)] text-[var(--cal-text)] cursor-pointer"
                                        >
                                            <Plus size={11} /> Thêm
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
                                                        onClick={() =>
                                                            setAutoDialouts((prev) =>
                                                                prev.filter((x) => x.id !== t.id)
                                                            )
                                                        }
                                                        className="border-0 bg-transparent text-rose-500 cursor-pointer p-0"
                                                    >
                                                        <Trash2 size={10} />
                                                    </button>
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* 5. Recurrence & Description */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="p-2.5 bg-[var(--cal-cell-muted)] border border-[var(--cal-border)] flex flex-col gap-2">
                                    <span className="font-bold text-[var(--cal-text)] inline-flex items-center gap-1.5">
                                        <Repeat size={12} className="text-[var(--cal-accent-bg)]" />
                                        Lặp lại (Recurrence)
                                    </span>
                                    <select
                                        value={recFreq}
                                        onChange={(e) => setRecFreq(e.target.value as RecurrenceFrequency)}
                                        className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                                    >
                                        <option value="none">Không lặp lại</option>
                                        <option value="daily">Daily (Hàng ngày)</option>
                                        <option value="weekdays">Weekdays (Thứ 2 – Thứ 6)</option>
                                        <option value="weekly">Weekly (Hàng tuần)</option>
                                        <option value="monthly">Monthly (Hàng tháng)</option>
                                        <option value="custom">Custom Recurrence...</option>
                                    </select>
                                    {recFreq !== 'none' && (
                                        <div className="flex flex-col gap-2">
                                            <div className="flex items-center gap-2">
                                                <span className="text-[11px] text-[var(--cal-text-muted)]">Chu kỳ:</span>
                                                <input
                                                    type="number"
                                                    min={1}
                                                    max={12}
                                                    value={recInterval}
                                                    onChange={(e) => setRecInterval(Number(e.target.value) || 1)}
                                                    className="w-16 h-7 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                                                />
                                                <span className="text-[11px] text-[var(--cal-text-muted)]">Đến ngày:</span>
                                                <input
                                                    type="date"
                                                    value={recUntil}
                                                    onChange={(e) => setRecUntil(e.target.value)}
                                                    className="flex-1 h-7 px-1.5 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                                                />
                                            </div>
                                            {recFreq === 'custom' && (
                                                <div className="flex items-center gap-1 flex-wrap">
                                                    {WEEKDAY_LABELS.map((wd) => {
                                                        const active = recWeekDays.includes(wd.idx);
                                                        return (
                                                            <button
                                                                key={wd.idx}
                                                                type="button"
                                                                onClick={() =>
                                                                    setRecWeekDays((prev) =>
                                                                        prev.includes(wd.idx)
                                                                            ? prev.filter((x) => x !== wd.idx)
                                                                            : [...prev, wd.idx]
                                                                    )
                                                                }
                                                                className={`w-7 h-6 text-[10.5px] font-bold border cursor-pointer ${
                                                                    active
                                                                        ? 'bg-[var(--cal-accent-bg)] text-[var(--cal-accent-fg)] border-transparent'
                                                                        : 'bg-[var(--cal-cell)] text-[var(--cal-text-muted)] border-[var(--cal-border)]'
                                                                }`}
                                                            >
                                                                {wd.label}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>

                                <div className="flex flex-col gap-1">
                                    <span className="font-semibold text-[var(--cal-text-muted)]">
                                        Mô tả / Chương trình nghị sự
                                    </span>
                                    <textarea
                                        rows={4}
                                        value={description}
                                        onChange={(e) => setDescription(e.target.value)}
                                        placeholder="Ghi chú nội dung cuộc họp, hướng dẫn điểm cầu..."
                                        className="flex-1 p-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)] resize-none outline-none"
                                    />
                                </div>
                            </div>
                        </>
                    )}

                    {formError && (
                        <div className="px-3 py-2 bg-rose-600/15 border border-rose-500/40 text-rose-400 text-xs">
                            {formError}
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="px-4 py-3 border-t border-[var(--cal-border)] bg-[var(--cal-surface)] flex items-center justify-between gap-2 shrink-0">
                    <span className="text-[11px] text-[var(--cal-text-muted)]">
                        Buffer chống trùng lịch: <b>{settings.bufferMinutes} phút</b>
                    </span>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="h-8 px-3 border border-[var(--cal-border)] bg-transparent text-xs text-[var(--cal-text-secondary)] hover:bg-[var(--cal-hover)] cursor-pointer"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            className="h-8 px-4 bg-[var(--cal-accent-bg)] hover:bg-[var(--cal-accent-hover)] text-[var(--cal-accent-fg)] border-0 text-xs font-bold cursor-pointer"
                        >
                            {initialEvent ? 'Save Changes' : 'Save Meeting'}
                        </button>
                    </div>
                </div>
            </form>
        </div>
    );
};
