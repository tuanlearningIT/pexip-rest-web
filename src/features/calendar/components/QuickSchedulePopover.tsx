import { useLayoutEffect, useMemo, useRef, useState, type FC, type FormEvent } from 'react';
import {
    AlertTriangle,
    AlignLeft,
    Clock,
    Cpu,
    FileText,
    SlidersHorizontal,
    Video,
    X,
} from 'lucide-react';
import { getCurrentUiZoom } from '@/constants/layout';
import { useOpsDirectory } from '@/context/OpsBackendContext';
import {
    DYNAMIC_POOL_VMR_ID,
    extractCoreAlias,
    generateDynamicVmrAlias,
    VMR_COLOR_PALETTE,
} from '@/services/pexipSchedulerApi';
import type {
    CalendarSettings,
    EndpointResource,
    PexipMeetingEvent,
    ResourceConflict,
    VmrResource,
} from '@/types/pexipCalendar';
import {
    combineDateAndTime,
    formatTimeInputValue,
    toDateKey,
} from '@/utils/dateGrid';

interface QuickSchedulePopoverProps {
    initialStartAt: number;
    initialEndAt: number;
    initialAllDay?: boolean;
    anchorRect?: DOMRect | null;
    vmrs: VmrResource[];
    endpoints: EndpointResource[];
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
    onMoreOptions: (partial: {
        title: string;
        description: string;
        startAt: number;
        endAt: number;
        allDay: boolean;
        vmrMode: 'static' | 'dynamic';
        vmrId: string;
        vmrAlias: string;
        endpointIds: string[];
        templateId?: string;
        defaultLayout?: string;
        bannerText?: string;
        autoRecord?: boolean;
    }) => void;
    onClose: () => void;
}

const POPOVER_W = 400;
const POPOVER_H_EST = 380;

function computePopoverCoords(
    rect?: DOMRect | null,
    measuredSize?: { width: number; height: number }
): { left: number; top: number } {
    if (typeof window === 'undefined') return { left: 200, top: 120 };
    const zoom = getCurrentUiZoom();
    const vw = window.innerWidth / zoom;
    const vh = window.innerHeight / zoom;
    const margin = 12;
    const w = Math.min(measuredSize?.width || POPOVER_W, Math.max(240, vw - margin * 2));
    const h = Math.min(measuredSize?.height || POPOVER_H_EST, Math.max(220, vh - margin * 2));

    if (!rect) {
        return {
            left: Math.max(margin, Math.round((vw - w) / 2)),
            top: Math.max(52, Math.round((vh - h) / 2)),
        };
    }

    const rLeft = rect.left / zoom;
    const rRight = rect.right / zoom;
    const rTop = rect.top / zoom;
    const rBottom = rect.bottom / zoom;
    const gap = 8;

    let left: number;
    let top: number;

    if (rRight + gap + w <= vw - margin) {
        left = rRight + gap;
        top = Math.max(margin, Math.min(vh - h - margin, rTop));
    } else if (rLeft - w - gap >= margin) {
        left = rLeft - w - gap;
        top = Math.max(margin, Math.min(vh - h - margin, rTop));
    } else {
        // Wide single-day column or narrow viewport: keep anchored near the slot center without jumping away
        const slotCenterX = (rLeft + rRight) / 2;
        left = Math.max(margin, Math.min(vw - w - margin, Math.round(slotCenterX - w / 2)));
        if (rBottom + gap + h <= vh - margin) {
            top = rBottom + gap;
        } else if (rTop - gap - h >= margin) {
            top = rTop - gap - h;
        } else {
            top = Math.max(margin, Math.min(vh - h - margin, rTop));
        }
    }

    return { left: Math.round(left), top: Math.round(top) };
}

export const QuickSchedulePopover: FC<QuickSchedulePopoverProps> = ({
    initialStartAt,
    initialEndAt,
    initialAllDay = false,
    anchorRect,
    vmrs,
    endpoints,
    settings,
    validateConflicts,
    onSave,
    onMoreOptions,
    onClose,
}) => {
    const { templates } = useOpsDirectory();
    const staticVmrs = useMemo(() => vmrs.filter((v) => v.type === 'static'), [vmrs]);

    const [title, setTitle] = useState('');
    const [templateId, setTemplateId] = useState('');
    const [templateLayout, setTemplateLayout] = useState<string | undefined>(undefined);
    const [bannerText, setBannerText] = useState('');
    const [autoRecord, setAutoRecord] = useState(false);
    const [allDay, setAllDay] = useState(initialAllDay);
    const [dateKey, setDateKey] = useState(() => toDateKey(new Date(initialStartAt)));
    const [endDateKey, setEndDateKey] = useState(() => toDateKey(new Date(initialEndAt)));
    const [startTime, setStartTime] = useState(() => formatTimeInputValue(initialStartAt));
    const [endTime, setEndTime] = useState(() => formatTimeInputValue(initialEndAt));
    const [vmrMode, setVmrMode] = useState<'static' | 'dynamic'>(
        staticVmrs.length > 0 ? 'static' : 'dynamic'
    );
    const [vmrId, setVmrId] = useState<string>(staticVmrs[0]?.id ?? DYNAMIC_POOL_VMR_ID);
    const [dynamicAlias, setDynamicAlias] = useState<string>(() => generateDynamicVmrAlias());
    const [endpointIds, setEndpointIds] = useState<string[]>([]);
    const [description, setDescription] = useState('');
    const [error, setError] = useState<string | null>(null);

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

    const conflicts = useMemo(() => {
        if (endAt <= startAt) return [];
        return validateConflicts({
            startAt,
            endAt,
            vmrMode,
            vmrId: vmrMode === 'dynamic' ? DYNAMIC_POOL_VMR_ID : vmrId,
            endpointIds,
        });
    }, [endpointIds, endAt, startAt, validateConflicts, vmrId, vmrMode]);

    const formRef = useRef<HTMLFormElement | null>(null);
    const [popoverSize, setPopoverSize] = useState<{ width: number; height: number } | undefined>(
        undefined
    );

    useLayoutEffect(() => {
        const el = formRef.current;
        if (!el) return;
        const nextW = el.offsetWidth;
        const nextH = el.offsetHeight;
        if (nextW > 0 && nextH > 0) {
            setPopoverSize((prev) =>
                prev && prev.width === nextW && prev.height === nextH
                    ? prev
                    : { width: nextW, height: nextH }
            );
        }
    }, [allDay, endpoints.length, error, conflicts.length]);

    const coords = useMemo(
        () => computePopoverCoords(anchorRect, popoverSize),
        [anchorRect, popoverSize]
    );

    const handleApplyTemplate = (nextId: string) => {
        setTemplateId(nextId);
        if (!nextId) {
            setTemplateLayout(undefined);
            return;
        }
        const tpl = templates.find((t) => t.id === nextId);
        if (!tpl) return;
        setTitle(tpl.name);
        const tplCore = extractCoreAlias(tpl.vmrAlias);
        const matchedVmr = staticVmrs.find(
            (v) =>
                v.alias.toLowerCase() === tpl.vmrAlias.toLowerCase() ||
                (tplCore && extractCoreAlias(v.alias) === tplCore)
        );
        if (matchedVmr) {
            setVmrMode('static');
            setVmrId(matchedVmr.id);
        } else if (tpl.vmrAlias.trim()) {
            setVmrMode('dynamic');
            setDynamicAlias(tpl.vmrAlias.trim());
        }
        setTemplateLayout(tpl.layout || undefined);
        setBannerText(tpl.bannerText ?? '');
        setAutoRecord(Boolean(tpl.record));
        setEndpointIds(tpl.participantIds.filter((id) => endpoints.some((ep) => ep.id === id)));
        setError(null);
    };

    const toggleEndpoint = (epId: string) => {
        setEndpointIds((prev) =>
            prev.includes(epId) ? prev.filter((id) => id !== epId) : [...prev, epId]
        );
    };

    const handleSubmit = (e: FormEvent) => {
        e.preventDefault();
        if (!title.trim()) {
            setError('Vui lòng nhập tiêu đề cuộc họp.');
            return;
        }
        if (endAt <= startAt) {
            setError('Giờ kết thúc phải sau giờ bắt đầu.');
            return;
        }
        if (conflicts.length > 0) {
            setError(`Xung đột ${conflicts[0].resourceName} với "${conflicts[0].conflictingEventTitle}".`);
            return;
        }

        const resolvedVmr =
            vmrMode === 'dynamic'
                ? vmrs.find((v) => v.id === DYNAMIC_POOL_VMR_ID)
                : vmrs.find((v) => v.id === vmrId);
        const resolvedAlias =
            vmrMode === 'dynamic' ? dynamicAlias : resolvedVmr?.alias ?? '';

        onSave({
            title: title.trim(),
            description: description.trim(),
            startAt,
            endAt,
            allDay,
            timezone: settings.timezone,
            vmrMode,
            vmrId: vmrMode === 'dynamic' ? DYNAMIC_POOL_VMR_ID : vmrId,
            vmrAlias: resolvedAlias,
            vmrName:
                vmrMode === 'dynamic'
                    ? `Dynamic VMR #${resolvedAlias}`
                    : resolvedVmr?.name ?? `VMR ${resolvedAlias}`,
            endpointIds,
            host: 'Quản trị hệ thống',
            participants: [],
            color: resolvedVmr?.color ?? VMR_COLOR_PALETTE[0],
            lifecycle: {
                autoOpenBeforeMinutes: settings.defaultEarlyJoinMinutes,
                autoCloseAfterMinutes: 15,
                keepOpenWhileActive: true,
                lobbyEnabled: false,
            },
            vmrConfig: {
                hostPin: '',
                guestPin: '',
                defaultLayout: templateLayout ?? resolvedVmr?.defaultLayout ?? '1:7',
                systemLocation: resolvedVmr?.systemLocation ?? 'Default',
                maxBandwidthKbps: resolvedVmr?.maxBandwidthKbps ?? 2048,
                autoDialoutTargets: [],
            },
            recurrence: { frequency: 'none', interval: 1 },
            templateId: templateId || undefined,
            bannerText: bannerText.trim() || undefined,
            autoRecord,
        });
    };

    return (
        <div className="fixed inset-0 z-50" data-no-window-drag="true" onClick={onClose}>
            <form
                ref={formRef}
                onSubmit={handleSubmit}
                onClick={(e) => e.stopPropagation()}
                style={{
                    left: coords.left,
                    top: coords.top,
                    width: POPOVER_W,
                    maxWidth: 'calc(100vw / var(--ui-zoom, 1) - 24px)',
                    maxHeight: 'calc(100dvh / var(--ui-zoom, 1) - 24px)',
                }}
                className="fixed overflow-y-auto bg-[var(--cal-modal)] border border-[var(--cal-modal-border)] shadow-2xl flex flex-col text-xs"
            >
                {/* Header */}
                <div className="h-9 px-3 bg-[var(--cal-surface)] border-b border-[var(--cal-border)] flex items-center justify-between">
                    <span className="font-semibold text-[var(--cal-text-muted)] text-[11px]">
                        Tạo lịch họp nhanh
                    </span>
                    <button
                        type="button"
                        onClick={onClose}
                        className="w-7 h-7 p-0 inline-flex items-center justify-center border-0 bg-transparent text-[var(--cal-text-muted)] hover:text-[var(--cal-text)] hover:bg-[var(--cal-hover)] cursor-pointer shrink-0"
                        aria-label="Đóng"
                    >
                        <X size={16} />
                    </button>
                </div>

                {/* Body */}
                <div className="p-3.5 flex flex-col gap-3">
                    <input
                        type="text"
                        value={title}
                        onChange={(e) => {
                            setTitle(e.target.value);
                            setError(null);
                        }}
                        placeholder="Thêm tiêu đề cuộc họp..."
                        autoFocus
                        className="w-full pb-1.5 text-sm font-semibold bg-transparent border-0 border-b-2 border-[var(--cal-accent-bg)] text-[var(--cal-text)] outline-none"
                    />

                    {/* Date & Time */}
                    <div className="flex items-start gap-2.5">
                        <Clock size={14} className="mt-1.5 text-[var(--cal-text-muted)] shrink-0" />
                        <div className="flex-1 flex flex-col gap-1.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                                <input
                                    type="date"
                                    value={dateKey}
                                    onChange={(e) => {
                                        const next = e.target.value;
                                        setDateKey(next);
                                        if (endDateKey < next) setEndDateKey(next);
                                    }}
                                    className="h-7 px-1.5 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)] text-xs"
                                />
                                {allDay ? (
                                    <>
                                        <span className="text-[var(--cal-text-dim)]">–</span>
                                        <input
                                            type="date"
                                            value={endDateKey < dateKey ? dateKey : endDateKey}
                                            min={dateKey}
                                            onChange={(e) => setEndDateKey(e.target.value)}
                                            className="h-7 px-1.5 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)] text-xs"
                                        />
                                    </>
                                ) : (
                                    <>
                                        <input
                                            type="time"
                                            value={startTime}
                                            onChange={(e) => setStartTime(e.target.value)}
                                            className="h-7 px-1.5 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)] text-xs tabular-nums"
                                        />
                                        <span className="text-[var(--cal-text-dim)]">–</span>
                                        <input
                                            type="time"
                                            value={endTime}
                                            onChange={(e) => setEndTime(e.target.value)}
                                            className="h-7 px-1.5 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)] text-xs tabular-nums"
                                        />
                                    </>
                                )}
                                <button
                                    type="button"
                                    onClick={() => setAllDay((v) => !v)}
                                    className="h-7 px-2 border border-[var(--cal-border)] bg-transparent text-[11px] font-medium text-[var(--cal-text-secondary)] hover:bg-[var(--cal-hover)] cursor-pointer"
                                >
                                    {allDay ? 'Thêm giờ' : 'Cả ngày'}
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Template Picker */}
                    {templates.length > 0 && (
                        <div className="flex items-center gap-2.5">
                            <FileText size={14} className="text-[var(--cal-text-muted)] shrink-0" />
                            <select
                                value={templateId}
                                onChange={(e) => handleApplyTemplate(e.target.value)}
                                className="flex-1 h-7 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)] text-xs"
                                aria-label="Chọn mẫu cấu hình cuộc họp"
                            >
                                <option value="">-- Chọn từ mẫu cấu hình (tùy chọn) --</option>
                                {templates.map((t) => (
                                    <option key={t.id} value={t.id}>
                                        {t.name} ({t.vmrAlias} · {t.participantIds.length} thành viên)
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    {/* VMR Picker */}
                    <div className="flex items-center gap-2.5">
                        <Video size={14} className="text-[var(--cal-text-muted)] shrink-0" />
                        <div className="flex-1 flex items-center gap-1.5">
                            <select
                                value={vmrMode === 'dynamic' ? DYNAMIC_POOL_VMR_ID : vmrId}
                                onChange={(e) => {
                                    const val = e.target.value;
                                    if (val === DYNAMIC_POOL_VMR_ID) {
                                        setVmrMode('dynamic');
                                    } else {
                                        setVmrMode('static');
                                        setVmrId(val);
                                    }
                                }}
                                className="flex-1 h-7 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)] text-xs"
                                aria-label="Chọn phòng họp VMR"
                            >
                                {staticVmrs.map((v) => (
                                    <option key={v.id} value={v.id}>
                                        {v.name} ({v.alias})
                                    </option>
                                ))}
                                <option value={DYNAMIC_POOL_VMR_ID}>
                                    Tự cấp phát Dynamic VMR (#{dynamicAlias})
                                </option>
                            </select>
                        </div>
                    </div>

                    {/* Endpoints */}
                    {endpoints.length > 0 && (
                        <div className="flex items-start gap-2.5">
                            <Cpu size={14} className="mt-1 text-[var(--cal-text-muted)] shrink-0" />
                            <div className="flex-1 flex flex-wrap gap-1 max-h-20 overflow-y-auto">
                                {endpoints.map((ep) => {
                                    const picked = endpointIds.includes(ep.id);
                                    return (
                                        <button
                                            key={ep.id}
                                            type="button"
                                            onClick={() => toggleEndpoint(ep.id)}
                                            className={`px-2 py-0.5 text-[11px] border cursor-pointer ${picked
                                                ? 'bg-[var(--cal-selection-bg)] border-[var(--cal-selection-border)] text-[var(--cal-text)] font-semibold'
                                                : 'bg-transparent border-[var(--cal-border)] text-[var(--cal-text-muted)] hover:bg-[var(--cal-hover)]'
                                                }`}
                                        >
                                            {picked ? '✓ ' : ''}
                                            {ep.name}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* Description */}
                    <div className="flex items-center gap-2.5">
                        <AlignLeft size={14} className="text-[var(--cal-text-muted)] shrink-0" />
                        <input
                            type="text"
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            placeholder="Thêm mô tả ngắn..."
                            className="flex-1 h-7 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)] text-xs outline-none"
                        />
                    </div>

                    {(error || conflicts.length > 0) && (
                        <div className="px-2.5 py-1.5 bg-rose-500/15 border border-rose-500/40 text-rose-400 text-[11px] flex items-center gap-1.5">
                            <AlertTriangle size={12} className="shrink-0" />
                            <span>
                                {error ??
                                    `Trùng lịch ${conflicts[0].resourceName} (${conflicts[0].conflictingEventTitle})`}
                            </span>
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="px-3.5 py-2.5 bg-[var(--cal-surface)] border-t border-[var(--cal-border)] flex items-center justify-between gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            const resolvedVmr =
                                vmrMode === 'dynamic'
                                    ? vmrs.find((v) => v.id === DYNAMIC_POOL_VMR_ID)
                                    : vmrs.find((v) => v.id === vmrId);
                            onMoreOptions({
                                title: title.trim(),
                                description: description.trim(),
                                startAt,
                                endAt,
                                allDay,
                                vmrMode,
                                vmrId: vmrMode === 'dynamic' ? DYNAMIC_POOL_VMR_ID : vmrId,
                                vmrAlias:
                                    vmrMode === 'dynamic'
                                        ? dynamicAlias
                                        : resolvedVmr?.alias ?? '',
                                endpointIds,
                                templateId: templateId || undefined,
                                defaultLayout: templateLayout,
                                bannerText: bannerText.trim() || undefined,
                                autoRecord,
                            });
                        }}
                        className="h-7 px-2.5 inline-flex items-center gap-1.5 border border-transparent bg-transparent hover:bg-[var(--cal-hover)] text-[var(--cal-text-secondary)] font-semibold cursor-pointer"
                    >
                        <SlidersHorizontal size={12} /> Tùy chọn nâng cao
                    </button>

                    <button
                        type="submit"
                        className="h-7 px-4 border-0 bg-[var(--cal-accent-bg)] hover:bg-[var(--cal-accent-hover)] text-[var(--cal-accent-fg)] font-bold cursor-pointer"
                    >
                        Lưu
                    </button>
                </div>
            </form>
        </div>
    );
};
