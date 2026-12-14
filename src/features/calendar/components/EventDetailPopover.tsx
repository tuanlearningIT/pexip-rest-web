import { useEffect, useRef, useState, type FC } from 'react';
import {
    Check,
    Clock,
    Copy,
    CopyPlus,
    Edit3,
    ExternalLink,
    Play,
    PlusCircle,
    Radio,
    Repeat,
    Shield,
    Trash2,
    Users,
    X,
} from 'lucide-react';
import { useModalA11y } from '@/hooks/useModalA11y';
import { buildConnectionDetails } from '@/services/pexipSchedulerApi';
import type { CalendarSettings, EndpointResource, PexipMeetingEvent } from '@/types/pexipCalendar';
import { formatTimeLabel } from '@/utils/dateGrid';
import { describeRecurrence } from '@/utils/recurrence';
import { isHolidayEvent } from '@/utils/vietnamHolidays';

interface EventDetailPopoverProps {
    event: PexipMeetingEvent;
    endpoints: EndpointResource[];
    settings: CalendarSettings;
    onClose: () => void;
    onOpenRoomNow: (ev: PexipMeetingEvent) => void;
    onOpenOpsConsole?: (vmrAlias: string) => void;
    onExtend15m: (ev: PexipMeetingEvent) => void;
    onEdit: (ev: PexipMeetingEvent) => void;
    onDuplicate: (ev: PexipMeetingEvent) => void;
    onDelete: (ev: PexipMeetingEvent) => void;
}

export const EventDetailPopover: FC<EventDetailPopoverProps> = ({
    event,
    endpoints,
    settings,
    onClose,
    onOpenRoomNow,
    onOpenOpsConsole,
    onExtend15m,
    onEdit,
    onDuplicate,
    onDelete,
}) => {
    const [copiedKey, setCopiedKey] = useState<string | null>(null);
    const copyTimerRef = useRef<number | null>(null);
    const dialogRef = useRef<HTMLDivElement>(null);
    useModalA11y(dialogRef, onClose, true);
    const holiday = isHolidayEvent(event);
    const conn = buildConnectionDetails(event);
    const bookedEndpoints = endpoints.filter((e) => event.endpointIds.includes(e.id));

    useEffect(() => {
        return () => {
            if (copyTimerRef.current !== null) {
                window.clearTimeout(copyTimerRef.current);
            }
        };
    }, []);

    const handleCopy = (key: string, val: string) => {
        void navigator.clipboard?.writeText(val);
        setCopiedKey(key);
        if (copyTimerRef.current !== null) {
            window.clearTimeout(copyTimerRef.current);
        }
        copyTimerRef.current = window.setTimeout(() => {
            setCopiedKey((cur) => (cur === key ? null : cur));
            copyTimerRef.current = null;
        }, 1500);
    };

    const statusBadge =
        event.status === 'live'
            ? { text: `ĐANG DIỄN RA (${event.liveParticipantCount})`, cls: 'ops-badge ops-badge--red' }
            : event.status === 'ready'
                ? { text: 'Đã mở sẵn (Ready)', cls: 'ops-badge ops-badge--amber' }
                : event.status === 'ended'
                    ? { text: 'Đã kết thúc', cls: 'ops-badge' }
                    : event.status === 'cancelled'
                        ? { text: 'Đã hủy', cls: 'ops-badge ops-badge--red' }
                        : { text: 'Đã lên lịch', cls: 'ops-badge ops-badge--sky' };

    const dateStr = new Date(event.startAt).toLocaleDateString('vi-VN', {
        weekday: 'long',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    });

    const copyRows: Array<{ key: string; label: string; value: string }> = [
        { key: 'webrtc', label: 'WebRTC Join URL', value: conn.webrtcUrl },
        { key: 'sip', label: 'SIP URI', value: conn.sipUri },
        { key: 'h323', label: 'H.323 Alias', value: conn.h323Alias },
        { key: 'hostPin', label: 'Host PIN', value: conn.hostPin },
        { key: 'guestPin', label: 'Guest PIN', value: conn.guestPin },
    ];

    if (holiday) {
        return (
            <div
                className="fixed inset-0 z-[var(--z-modal)] bg-[var(--surface-overlay)] flex items-center justify-center p-4"
                role="dialog"
                aria-modal="true"
                aria-label={event.title}
                onClick={onClose}
            >
                <div
                    ref={dialogRef}
                    tabIndex={-1}
                    className="w-full max-w-[380px] bg-[var(--cal-modal)] border border-[var(--cal-modal-border)] shadow-2xl flex flex-col overflow-hidden"
                    onClick={(e) => e.stopPropagation()}
                >
                    <div className="h-1.5 w-full" style={{ backgroundColor: event.color }} />
                    <div className="p-4 flex flex-col gap-2.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                            <div>
                                <span className="ops-badge ops-badge--emerald mb-1">
                                    Ngày lễ Việt Nam
                                </span>
                                <h3 className="m-0 text-base font-bold text-[var(--cal-text)]">
                                    {event.title}
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={onClose}
                                aria-label="Đóng chi tiết ngày lễ"
                                className="w-7 h-7 p-0 inline-flex items-center justify-center border-0 bg-transparent text-[var(--cal-text-muted)] hover:bg-[var(--cal-hover)] cursor-pointer"
                            >
                                <X size={15} aria-hidden="true" />
                            </button>
                        </div>
                        <div className="flex items-center gap-2 text-[var(--cal-text-secondary)]">
                            <Clock size={13} className="text-[var(--cal-text-muted)] shrink-0" />
                            <span className="capitalize">{dateStr} · Cả ngày</span>
                        </div>
                        {event.description && (
                            <div className="p-2 bg-[var(--cal-surface)] border border-[var(--cal-border)] text-[var(--cal-text-secondary)]">
                                {event.description}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div
            className="fixed inset-0 z-[var(--z-modal)] bg-[var(--surface-overlay)] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label={event.title}
            onClick={onClose}
        >
            <div
                ref={dialogRef}
                tabIndex={-1}
                className="w-full max-w-[490px] bg-[var(--cal-modal)] border border-[var(--cal-modal-border)] shadow-2xl flex flex-col overflow-hidden"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Top Color Strip + Actions */}
                <div
                    className="px-4 py-3 border-b border-[var(--cal-border)] flex items-start justify-between gap-3"
                    style={{ borderTop: `3px solid ${event.color}` }}
                >
                    <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className={`px-1.5 py-0.5 text-[10px] font-bold inline-flex items-center gap-1 ${statusBadge.cls}`}>
                                {event.status === 'live' && <Radio size={9} />}
                                {statusBadge.text}
                            </span>
                            <span className="text-[11px] font-mono text-[var(--cal-text-muted)]">
                                {event.vmrMode === 'dynamic' ? 'Dynamic VMR' : 'Static VMR'} · {event.vmrAlias}
                            </span>
                        </div>
                        <h3 className="m-0 text-sm font-bold text-[var(--cal-text)] leading-snug">
                            {event.title}
                        </h3>
                        <div className="text-xs text-[var(--cal-text-muted)] mt-1 flex items-center gap-1.5 flex-wrap">
                            <Clock size={12} />
                            <span>{dateStr}</span>
                            <span>·</span>
                            <span className="tabular-nums font-medium text-[var(--cal-text-secondary)]">
                                {event.allDay
                                    ? 'Cả ngày'
                                    : `${formatTimeLabel(event.startAt, settings.use24Hour)} – ${formatTimeLabel(event.endAt, settings.use24Hour)}`}
                            </span>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        className="w-7 h-7 p-0 inline-flex items-center justify-center border border-[var(--cal-border)] bg-transparent text-[var(--cal-text-muted)] hover:bg-[var(--cal-hover)] cursor-pointer shrink-0"
                        aria-label="Đóng"
                    >
                        <X size={14} />
                    </button>
                </div>

                {/* Body */}
                <div className="p-4 flex flex-col gap-3 max-h-[68vh] overflow-y-auto text-xs">
                    {event.description && (
                        <p className="m-0 text-[var(--cal-text-secondary)] leading-relaxed">
                            {event.description}
                        </p>
                    )}

                    {/* Lifecycle & VMR Specs */}
                    <div className="grid grid-cols-2 gap-2 p-2.5 bg-[var(--cal-cell-muted)] border border-[var(--cal-border)] text-[11px]">
                        <div>
                            <span className="text-[var(--cal-text-dim)]">Mở phòng tự động: </span>
                            <strong className="text-[var(--cal-text)]">
                                Trước {event.lifecycle.autoOpenBeforeMinutes}p
                            </strong>
                        </div>
                        <div>
                            <span className="text-[var(--cal-text-dim)]">Tự đóng sau: </span>
                            <strong className="text-[var(--cal-text)]">
                                {event.lifecycle.autoCloseAfterMinutes}p
                                {event.lifecycle.keepOpenWhileActive ? ' (Giữ nếu còn người)' : ''}
                            </strong>
                        </div>
                        <div>
                            <span className="text-[var(--cal-text-dim)]">Layout / Location: </span>
                            <strong className="text-[var(--cal-text)]">
                                {event.vmrConfig.defaultLayout} · {event.vmrConfig.systemLocation}
                            </strong>
                        </div>
                        <div className="flex items-center gap-1">
                            <Shield size={11} className="text-[var(--cal-accent-bg)]" />
                            <span className="text-[var(--cal-text-dim)]">Lobby: </span>
                            <strong className="text-[var(--cal-text)]">
                                {event.lifecycle.lobbyEnabled ? 'Bật (Chờ Host)' : 'Tắt'}
                            </strong>
                        </div>
                    </div>

                    {event.recurrence.frequency !== 'none' && (
                        <div className="flex items-center gap-1.5 text-[11px] text-[var(--cal-text-muted)]">
                            <Repeat size={12} />
                            <span>Lặp lại: {describeRecurrence(event.recurrence)}</span>
                        </div>
                    )}

                    {bookedEndpoints.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                            <Users size={12} className="text-[var(--cal-text-muted)] shrink-0" />
                            <span className="text-[var(--cal-text-muted)]">Điểm cầu đặt kèm:</span>
                            {bookedEndpoints.map((ep) => (
                                <span
                                    key={ep.id}
                                    className="px-1.5 py-0.5 bg-[var(--cal-cell-muted)] border border-[var(--cal-border)] text-[var(--cal-text-secondary)]"
                                >
                                    {ep.name}
                                </span>
                            ))}
                        </div>
                    )}

                    {/* 1-Touch Connection Info */}
                    <div className="border border-[var(--cal-border)] divide-y divide-[var(--cal-border)]">
                        {copyRows.map((row) => (
                            <div
                                key={row.key}
                                className="px-2.5 py-1.5 flex items-center justify-between gap-2 bg-[var(--cal-cell)]"
                            >
                                <div className="min-w-0 flex-1">
                                    <div className="text-[10px] font-semibold text-[var(--cal-text-dim)]">
                                        {row.label}
                                    </div>
                                    <div className="text-[11.5px] font-mono tabular-nums text-[var(--cal-text)] truncate">
                                        {row.value}
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => handleCopy(row.key, row.value)}
                                    className="h-6 px-2 inline-flex items-center gap-1 border border-[var(--cal-border)] bg-[var(--cal-surface)] hover:bg-[var(--cal-hover)] text-[10.5px] text-[var(--cal-text-secondary)] cursor-pointer shrink-0"
                                >
                                    {copiedKey === row.key ? (
                                        <>
                                            <Check size={10} className="text-emerald-500" /> Copied
                                        </>
                                    ) : (
                                        <>
                                            <Copy size={10} /> Copy
                                        </>
                                    )}
                                </button>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Ops Action Footer */}
                <div className="px-4 py-3 border-t border-[var(--cal-border)] bg-[var(--cal-surface)] flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                        {event.status === 'scheduled' && (
                            <button
                                type="button"
                                onClick={() => onOpenRoomNow(event)}
                                className="h-8 px-2.5 inline-flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white border-0 text-xs font-semibold cursor-pointer"
                            >
                                <Play size={12} /> Open Room Now
                            </button>
                        )}
                        {onOpenOpsConsole && !event.cancelled && (
                            <button
                                type="button"
                                onClick={() => onOpenOpsConsole(event.vmrAlias)}
                                className="h-8 px-2.5 inline-flex items-center gap-1 bg-[var(--cal-accent-bg)] hover:bg-[var(--cal-accent-hover)] text-[var(--cal-accent-fg)] border-0 text-xs font-semibold cursor-pointer"
                            >
                                <ExternalLink size={12} /> Ops Console
                            </button>
                        )}
                        {(event.status === 'live' || event.status === 'ready') && (
                            <button
                                type="button"
                                onClick={() => onExtend15m(event)}
                                className="h-8 px-2.5 inline-flex items-center gap-1 border border-[var(--cal-border)] bg-[var(--cal-cell)] hover:bg-[var(--cal-hover)] text-xs font-semibold text-[var(--cal-text)] cursor-pointer"
                            >
                                <PlusCircle size={12} /> Extend +15m
                            </button>
                        )}
                    </div>

                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            onClick={() => onEdit(event)}
                            className="h-8 px-2 inline-flex items-center gap-1 border border-[var(--cal-border)] bg-transparent hover:bg-[var(--cal-hover)] text-xs text-[var(--cal-text-secondary)] cursor-pointer"
                            title="Chỉnh sửa cuộc họp"
                        >
                            <Edit3 size={12} /> Edit
                        </button>
                        <button
                            type="button"
                            onClick={() => onDuplicate(event)}
                            className="h-8 px-2 inline-flex items-center gap-1 border border-[var(--cal-border)] bg-transparent hover:bg-[var(--cal-hover)] text-xs text-[var(--cal-text-secondary)] cursor-pointer"
                            title="Nhân bản cuộc họp"
                        >
                            <CopyPlus size={12} />
                        </button>
                        <button
                            type="button"
                            onClick={() => onDelete(event)}
                            className="h-8 px-2 inline-flex items-center gap-1 border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-xs text-rose-500 cursor-pointer"
                            title="Hủy / Xóa cuộc họp"
                        >
                            <Trash2 size={12} />
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};
