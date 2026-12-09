import { useEffect, useRef, useState, type FC } from 'react';
import {
    ChevronDown,
    ChevronRight,
    Cpu,
    Layers,
    MoreVertical,
    Plus,
    Video,
} from 'lucide-react';
import { VMR_COLOR_PALETTE } from '@/services/pexipSchedulerApi';
import type { EndpointResource, VmrResource } from '@/types/pexipCalendar';
import { MiniMonthPicker } from './MiniMonthPicker';

interface CalendarSidebarProps {
    open: boolean;
    anchorDate: Date;
    activeDateKeys: ReadonlySet<string>;
    weekStartsOn: 0 | 1;
    vmrs: VmrResource[];
    endpoints: EndpointResource[];
    visibleVmrIds: string[];
    visibleEndpointIds: string[];
    onScheduleNew: () => void;
    onSelectDate: (date: Date) => void;
    onSelectRange: (dates: Date[]) => void;
    onToggleVmr: (vmrId: string) => void;
    onSoloVmr: (vmrId: string) => void;
    onChangeVmrColor: (vmrId: string, color: string) => void;
    onConfigureVmr: (vmr: VmrResource) => void;
    onToggleEndpoint: (epId: string) => void;
}

export const CalendarSidebar: FC<CalendarSidebarProps> = ({
    open,
    anchorDate,
    activeDateKeys,
    weekStartsOn,
    vmrs,
    endpoints,
    visibleVmrIds,
    visibleEndpointIds,
    onScheduleNew,
    onSelectDate,
    onSelectRange,
    onToggleVmr,
    onSoloVmr,
    onChangeVmrColor,
    onConfigureVmr,
    onToggleEndpoint,
}) => {
    const [staticOpen, setStaticOpen] = useState(true);
    const [poolOpen, setPoolOpen] = useState(true);
    const [endpointsOpen, setEndpointsOpen] = useState(true);
    const [menuVmrId, setMenuVmrId] = useState<string | null>(null);
    const menuRef = useRef<HTMLDivElement | null>(null);

    const staticVmrs = vmrs.filter((v) => v.type === 'static');
    const poolVmrs = vmrs.filter((v) => v.type === 'dynamic_pool');
    const vmrVisibleSet = new Set(visibleVmrIds);
    const epVisibleSet = new Set(visibleEndpointIds);

    useEffect(() => {
        if (!menuVmrId) return;
        const onDocClick = (e: MouseEvent) => {
            if (menuRef.current && e.target instanceof Node && !menuRef.current.contains(e.target)) {
                setMenuVmrId(null);
            }
        };
        document.addEventListener('mousedown', onDocClick);
        return () => document.removeEventListener('mousedown', onDocClick);
    }, [menuVmrId]);

    return (
        <aside
            className={`shrink-0 flex flex-col bg-[var(--cal-surface)] border-r border-[var(--cal-border)] transition-[width] duration-200 overflow-hidden ${
                open ? 'w-[264px]' : 'w-0 border-r-0'
            }`}
            aria-hidden={!open}
        >
            <div className="w-[264px] h-full flex flex-col min-h-0">
                {/* Primary CTA */}
                <div className="p-2.5 border-b border-[var(--cal-border)]">
                    <button
                        type="button"
                        onClick={onScheduleNew}
                        className="w-full h-9 px-3 inline-flex items-center justify-center gap-2 bg-[var(--cal-accent-bg)] hover:bg-[var(--cal-accent-hover)] text-[var(--cal-accent-fg)] border-0 text-xs font-bold cursor-pointer"
                        title="Đặt lịch họp Pexip mới (C)"
                    >
                        <Plus size={15} />
                        <span>Schedule Meeting</span>
                    </button>
                </div>

                {/* Mini Calendar */}
                <MiniMonthPicker
                    anchorDate={anchorDate}
                    activeDateKeys={activeDateKeys}
                    weekStartsOn={weekStartsOn}
                    onSelectDate={onSelectDate}
                    onSelectRange={onSelectRange}
                />

                {/* Scrollable Pexip Resource Lists */}
                <div className="flex-1 min-h-0 overflow-y-auto px-2 py-2 flex flex-col gap-3">
                    {/* Static VMRs */}
                    <div>
                        <button
                            type="button"
                            onClick={() => setStaticOpen((v) => !v)}
                            className="w-full flex items-center justify-between px-1 py-1 bg-transparent border-0 text-[11px] font-bold uppercase tracking-wider text-[var(--cal-text-muted)] cursor-pointer hover:text-[var(--cal-text)]"
                        >
                            <span className="inline-flex items-center gap-1.5">
                                <Video size={12} /> Static VMRs ({staticVmrs.length})
                            </span>
                            {staticOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                        </button>

                        {staticOpen && (
                            <div className="mt-1 flex flex-col gap-0.5">
                                {staticVmrs.map((vmr) => {
                                    const checked = vmrVisibleSet.has(vmr.id);
                                    return (
                                        <div
                                            key={vmr.id}
                                            className="group relative flex items-center gap-2 px-1.5 py-1 hover:bg-[var(--cal-hover)]"
                                        >
                                            <label className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={checked}
                                                    onChange={() => onToggleVmr(vmr.id)}
                                                    className="w-3.5 h-3.5 shrink-0 cursor-pointer"
                                                    style={{ accentColor: vmr.color }}
                                                />
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center gap-1.5 min-w-0">
                                                        <span className="text-xs font-medium text-[var(--cal-text)] truncate">
                                                            {vmr.name}
                                                        </span>
                                                        <span
                                                            className={`w-2 h-2 shrink-0 cal-round ${
                                                                vmr.liveStatus === 'live'
                                                                    ? 'bg-emerald-500'
                                                                    : vmr.liveStatus === 'ready'
                                                                        ? 'bg-amber-400'
                                                                        : 'bg-zinc-500/50'
                                                            }`}
                                                            title={
                                                                vmr.liveStatus === 'live'
                                                                    ? `LIVE (${vmr.activeParticipants} điểm cầu)`
                                                                    : vmr.liveStatus === 'ready'
                                                                        ? 'Ready (Auto-Opened)'
                                                                        : 'Idle'
                                                            }
                                                        />
                                                    </div>
                                                    <div className="flex items-center gap-1.5 text-[10px] font-mono tabular-nums text-[var(--cal-text-dim)]">
                                                        <span>{vmr.alias}</span>
                                                        {vmr.liveStatus === 'live' && (
                                                            <span className="text-emerald-500 font-semibold">
                                                                LIVE · {vmr.activeParticipants}
                                                            </span>
                                                        )}
                                                        {vmr.liveStatus === 'ready' && (
                                                            <span className="text-amber-500 font-semibold">
                                                                Ready
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </label>

                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setMenuVmrId((cur) => (cur === vmr.id ? null : vmr.id))
                                                }
                                                className="w-5 h-5 inline-flex items-center justify-center border-0 bg-transparent text-[var(--cal-text-muted)] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-[var(--cal-text)] cursor-pointer shrink-0"
                                                title="Tùy chọn phòng VMR"
                                                aria-label={`Tùy chọn ${vmr.name}`}
                                            >
                                                <MoreVertical size={12} />
                                            </button>

                                            {menuVmrId === vmr.id && (
                                                <div
                                                    ref={menuRef}
                                                    className="absolute right-1 top-full mt-0.5 w-48 py-1 bg-[var(--cal-modal)] border border-[var(--cal-modal-border)] shadow-xl z-40 flex flex-col"
                                                >
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            onSoloVmr(vmr.id);
                                                            setMenuVmrId(null);
                                                        }}
                                                        className="px-2.5 py-1.5 text-left text-xs text-[var(--cal-text-secondary)] hover:bg-[var(--cal-hover)] bg-transparent border-0 cursor-pointer"
                                                    >
                                                        Chỉ xem lịch phòng này
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            onConfigureVmr(vmr);
                                                            setMenuVmrId(null);
                                                        }}
                                                        className="px-2.5 py-1.5 text-left text-xs text-[var(--cal-text-secondary)] hover:bg-[var(--cal-hover)] bg-transparent border-0 cursor-pointer"
                                                    >
                                                        Cấu hình VMR
                                                    </button>
                                                    <div className="h-px bg-[var(--cal-border)] my-1" />
                                                    <div className="px-2.5 py-1">
                                                        <div className="text-[10px] text-[var(--cal-text-muted)] mb-1">
                                                            Đổi màu hiển thị
                                                        </div>
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            {VMR_COLOR_PALETTE.map((c) => (
                                                                <button
                                                                    key={c}
                                                                    type="button"
                                                                    onClick={() => {
                                                                        onChangeVmrColor(vmr.id, c);
                                                                        setMenuVmrId(null);
                                                                    }}
                                                                    className={`w-4 h-4 border cursor-pointer ${
                                                                        vmr.color === c
                                                                            ? 'border-white ring-1 ring-[var(--cal-accent-bg)]'
                                                                            : 'border-transparent'
                                                                    }`}
                                                                    style={{ backgroundColor: c }}
                                                                    aria-label={`Chọn màu ${c}`}
                                                                />
                                                            ))}
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* Dynamic VMR Pool */}
                    <div>
                        <button
                            type="button"
                            onClick={() => setPoolOpen((v) => !v)}
                            className="w-full flex items-center justify-between px-1 py-1 bg-transparent border-0 text-[11px] font-bold uppercase tracking-wider text-[var(--cal-text-muted)] cursor-pointer hover:text-[var(--cal-text)]"
                        >
                            <span className="inline-flex items-center gap-1.5">
                                <Layers size={12} /> Dynamic VMR Pool
                            </span>
                            {poolOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                        </button>

                        {poolOpen && (
                            <div className="mt-1 flex flex-col gap-0.5">
                                {poolVmrs.map((vmr) => (
                                    <label
                                        key={vmr.id}
                                        className="flex items-center gap-2 px-1.5 py-1 hover:bg-[var(--cal-hover)] cursor-pointer"
                                    >
                                        <input
                                            type="checkbox"
                                            checked={vmrVisibleSet.has(vmr.id)}
                                            onChange={() => onToggleVmr(vmr.id)}
                                            className="w-3.5 h-3.5 shrink-0 cursor-pointer"
                                            style={{ accentColor: vmr.color }}
                                        />
                                        <div className="min-w-0 flex-1">
                                            <div className="text-xs font-medium text-[var(--cal-text)] truncate">
                                                {vmr.name}
                                            </div>
                                            <div className="text-[10px] font-mono text-[var(--cal-text-dim)]">
                                                Auto-provision · {vmr.alias}
                                            </div>
                                        </div>
                                    </label>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Hardware Endpoints */}
                    <div>
                        <button
                            type="button"
                            onClick={() => setEndpointsOpen((v) => !v)}
                            className="w-full flex items-center justify-between px-1 py-1 bg-transparent border-0 text-[11px] font-bold uppercase tracking-wider text-[var(--cal-text-muted)] cursor-pointer hover:text-[var(--cal-text)]"
                        >
                            <span className="inline-flex items-center gap-1.5">
                                <Cpu size={12} /> Endpoints / Điểm cầu ({endpoints.length})
                            </span>
                            {endpointsOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                        </button>

                        {endpointsOpen && (
                            <div className="mt-1 flex flex-col gap-0.5">
                                {endpoints.map((ep) => (
                                    <label
                                        key={ep.id}
                                        className="flex items-center gap-2 px-1.5 py-1 hover:bg-[var(--cal-hover)] cursor-pointer"
                                    >
                                        <input
                                            type="checkbox"
                                            checked={epVisibleSet.has(ep.id)}
                                            onChange={() => onToggleEndpoint(ep.id)}
                                            className="w-3.5 h-3.5 shrink-0 cursor-pointer"
                                            style={{ accentColor: ep.color }}
                                        />
                                        <div className="min-w-0 flex-1">
                                            <div className="text-xs font-medium text-[var(--cal-text)] truncate">
                                                {ep.name}
                                            </div>
                                            <div className="flex items-center gap-1.5 text-[10px] font-mono text-[var(--cal-text-dim)] truncate">
                                                <span className="uppercase">{ep.protocol}</span>
                                                <span>·</span>
                                                <span className="truncate">{ep.address}</span>
                                            </div>
                                        </div>
                                    </label>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                {/* Bottom Status Bar */}
                <div className="px-2.5 py-2 border-t border-[var(--cal-border)] bg-[var(--cal-cell-muted)] flex items-center gap-2 text-[11px] text-[var(--cal-text-muted)]">
                    <span className="w-2 h-2 bg-emerald-500 cal-round shrink-0" />
                    <span className="truncate">Pexip Auto-Provisioning Engine</span>
                </div>
            </div>
        </aside>
    );
};
