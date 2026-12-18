import { lazy, Suspense, useCallback, useMemo, useRef, useState, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Info, X, AlertTriangle } from 'lucide-react';
import { useViewportTier } from '@/hooks/useViewportTier';
import type {
    PexipMeetingEvent,
    RecurrenceEditScope,
    VmrResource,
} from '@/types/pexipCalendar';
import {
    addDays,
    endOfDay,
    formatHeaderRangeTitle,
    getTimeGridDates,
    getViewRangeBounds,
    MS_PER_MINUTE,
    startOfDay,
    toDateKey,
} from '@/utils/dateGrid';
import { useCalendarNavigation } from './hooks/useCalendarNavigation';
import { useCalendarShortcuts } from './hooks/useCalendarShortcuts';
import { usePexipMeetings } from './hooks/usePexipMeetings';
import { CalendarHeader } from './components/CalendarHeader';
import { CalendarSidebar } from './components/CalendarSidebar';
import { TimeGridView } from './components/TimeGridView';
import { MonthView } from './components/MonthView';
import { EventContextMenu } from './components/EventContextMenu';
import { EventDetailPopover } from './components/EventDetailPopover';
import { QuickSchedulePopover } from './components/QuickSchedulePopover';
import type { QuickDraftSeed } from './components/ScheduleMeetingModal';
import './calendar.css';

const YearView = lazy(() => import('./components/YearView').then((m) => ({ default: m.YearView })));
const ScheduleView = lazy(() => import('./components/ScheduleView').then((m) => ({ default: m.ScheduleView })));
const ScheduleMeetingModal = lazy(() =>
    import('./components/ScheduleMeetingModal').then((m) => ({ default: m.ScheduleMeetingModal }))
);
const CalendarSettingsModal = lazy(() =>
    import('./components/CalendarSettingsModal').then((m) => ({ default: m.CalendarSettingsModal }))
);
const VmrConfigModal = lazy(() =>
    import('./components/VmrConfigModal').then((m) => ({ default: m.VmrConfigModal }))
);
const RecurrenceScopeDialog = lazy(() =>
    import('./components/RecurrenceScopeDialog').then((m) => ({ default: m.RecurrenceScopeDialog }))
);

export interface CalendarPageProps {
    theme?: 'light' | 'dark';
    onToggleTheme?: () => void;
    onExitCalendar?: () => void;
    onOpenOpsConsole?: (vmrAlias: string) => void;
}

type ModalDraftState =
    | {
        mode: 'quick';
        startAt: number;
        endAt: number;
        allDay?: boolean;
        anchorRect?: DOMRect;
    }
    | {
        mode: 'create';
        startAt?: number;
        endAt?: number;
        allDay?: boolean;
        initialDraft?: QuickDraftSeed;
    }
    | { mode: 'edit'; event: PexipMeetingEvent };

type PendingRecurrenceAction =
    | {
        kind: 'edit';
        event: PexipMeetingEvent;
        draft: Omit<PexipMeetingEvent, 'id' | 'status' | 'liveParticipantCount'>;
    }
    | { kind: 'delete'; event: PexipMeetingEvent };

function isRecurringEvent(ev: PexipMeetingEvent): boolean {
    return ev.recurrence.frequency !== 'none' || Boolean(ev.seriesId);
}

export const CalendarPage: FC<CalendarPageProps> = ({
    theme,
    onToggleTheme,
    onExitCalendar,
    onOpenOpsConsole,
}) => {
    const { t } = useTranslation();
    const searchInputRef = useRef<HTMLInputElement | null>(null);
    const { isCompactViewport } = useViewportTier();
    const [sidebarOpen, setSidebarOpen] = useState(() => !isCompactViewport);
    const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
    const [contextMenu, setContextMenu] = useState<{
        event: PexipMeetingEvent;
        x: number;
        y: number;
    } | null>(null);
    const [modalState, setModalState] = useState<ModalDraftState | null>(null);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [configVmr, setConfigVmr] = useState<VmrResource | null>(null);
    const [pendingRecurrence, setPendingRecurrence] = useState<PendingRecurrenceAction | null>(null);

    const {
        anchorDate,
        viewMode,
        customRangeDates,
        setViewMode,
        goToToday,
        jumpToDate,
        selectCustomRange,
        nextPeriod,
        prevPeriod,
    } = useCalendarNavigation('week');

    // Pad range bounds by +/- 7 days so weekStartsOn (0 vs 1) changes never miss edge events
    const paddedBounds = useMemo(() => {
        const raw = getViewRangeBounds(anchorDate, viewMode, 1, customRangeDates);
        const padMs = 7 * 24 * 60 * MS_PER_MINUTE;
        return {
            startMs: raw.startMs - padMs,
            endMs: raw.endMs + padMs,
        };
    }, [anchorDate, viewMode, customRangeDates]);

    const {
        expandedEvents,
        visibleEvents,
        vmrs,
        endpoints,
        systemLocations,
        settings,
        filters,
        nowMs,
        showHolidays,
        toggleHolidays,
        toast,
        setToast,
        setFilters,
        updateSettings,
        validateConflicts,
        createMeeting,
        updateMeeting,
        deleteMeeting,
        moveOrResizeMeeting,
        openRoomNow,
        extendMeeting,
        duplicateMeeting,
        toggleVmrVisibility,
        setAllStaticVmrsVisibility,
        soloVmr,
        toggleEndpointVisibility,
        setAllEndpointsVisibility,
        updateVmrResource,
        updateMeetingColor,
    } = usePexipMeetings(paddedBounds.startMs, paddedBounds.endMs);

    const timeGridDates = useMemo(
        () =>
            getTimeGridDates(
                anchorDate,
                viewMode,
                settings.weekStartsOn,
                settings.showWeekends,
                customRangeDates
            ),
        [anchorDate, viewMode, settings.weekStartsOn, settings.showWeekends, customRangeDates]
    );

    const activeDateKeys = useMemo(() => {
        if (viewMode === 'day' || viewMode === 'week' || viewMode === 'fourDays') {
            return new Set(timeGridDates.map(toDateKey));
        }
        return new Set([toDateKey(anchorDate)]);
    }, [anchorDate, timeGridDates, viewMode]);

    const rangeTitle = useMemo(
        () =>
            formatHeaderRangeTitle(
                anchorDate,
                viewMode,
                settings.weekStartsOn,
                customRangeDates
            ),
        [anchorDate, viewMode, settings.weekStartsOn, customRangeDates]
    );

    const selectedEvent = useMemo(
        () => (selectedEventId ? expandedEvents.find((e) => e.id === selectedEventId) ?? null : null),
        [expandedEvents, selectedEventId]
    );

    const openCreateModal = useCallback((startAt?: number, endAt?: number) => {
        setSelectedEventId(null);
        setModalState({ mode: 'create', startAt, endAt });
    }, []);

    const openQuickCreate = useCallback(
        (startAt: number, endAt: number, anchorRect?: DOMRect, allDay?: boolean) => {
            setSelectedEventId(null);
            setModalState({ mode: 'quick', startAt, endAt, allDay, anchorRect });
        },
        []
    );

    const handleCreateOnDate = useCallback(
        (date: Date, anchorRect?: DOMRect) => {
            const base = startOfDay(date);
            const start = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 9, 0, 0, 0);
            const end = new Date(start.getTime() + 60 * MS_PER_MINUTE);
            openQuickCreate(start.getTime(), end.getTime(), anchorRect, true);
        },
        [openQuickCreate]
    );

    const handleCreateRange = useCallback(
        (startDate: Date, endDate: Date, anchorRect?: DOMRect) => {
            setSelectedEventId(null);
            setModalState({
                mode: 'quick',
                startAt: startOfDay(startDate).getTime(),
                endAt: endOfDay(endDate).getTime(),
                allDay: true,
                anchorRect,
            });
        },
        []
    );

    const handleSelectEvent = useCallback((ev: PexipMeetingEvent) => {
        setContextMenu(null);
        setSelectedEventId(ev.id);
    }, []);

    const handleContextMenuEvent = useCallback((ev: PexipMeetingEvent, x: number, y: number) => {
        setSelectedEventId(null);
        setContextMenu({ event: ev, x, y });
    }, []);

    const handleEditEvent = useCallback((ev: PexipMeetingEvent) => {
        setSelectedEventId(null);
        setModalState({ mode: 'edit', event: ev });
    }, []);

    const handleDeleteRequest = useCallback(
        (ev: PexipMeetingEvent) => {
            setSelectedEventId(null);
            if (isRecurringEvent(ev)) {
                setPendingRecurrence({ kind: 'delete', event: ev });
            } else {
                deleteMeeting(ev, 'this');
            }
        },
        [deleteMeeting]
    );

    const handleSaveModal = useCallback(
        (draft: Omit<PexipMeetingEvent, 'id' | 'status' | 'liveParticipantCount'>) => {
            if (!modalState) return;
            if (modalState.mode === 'create' || modalState.mode === 'quick') {
                createMeeting(draft);
                setModalState(null);
                return;
            }
            const target = modalState.event;
            if (isRecurringEvent(target)) {
                setModalState(null);
                setPendingRecurrence({ kind: 'edit', event: target, draft });
            } else {
                updateMeeting(target, draft, 'this');
                setModalState(null);
            }
        },
        [createMeeting, modalState, updateMeeting]
    );

    const handleConfirmRecurrenceScope = useCallback(
        (scope: RecurrenceEditScope) => {
            if (!pendingRecurrence) return;
            if (pendingRecurrence.kind === 'edit') {
                updateMeeting(pendingRecurrence.event, pendingRecurrence.draft, scope);
            } else {
                deleteMeeting(pendingRecurrence.event, scope);
            }
            setPendingRecurrence(null);
        },
        [deleteMeeting, pendingRecurrence, updateMeeting]
    );

    const handleEscape = useCallback(() => {
        if (pendingRecurrence) {
            setPendingRecurrence(null);
            return;
        }
        if (configVmr) {
            setConfigVmr(null);
            return;
        }
        if (settingsOpen) {
            setSettingsOpen(false);
            return;
        }
        if (modalState) {
            setModalState(null);
            return;
        }
        if (selectedEventId) {
            setSelectedEventId(null);
            return;
        }
        if (contextMenu) {
            setContextMenu(null);
        }
    }, [configVmr, contextMenu, modalState, pendingRecurrence, selectedEventId, settingsOpen]);

    useCalendarShortcuts({
        onCreate: () => openCreateModal(),
        onToday: goToToday,
        onViewMode: setViewMode,
        onNext: nextPeriod,
        onPrev: prevPeriod,
        onFocusSearch: () => searchInputRef.current?.focus(),
        onEscape: handleEscape,
    });

    const handleSelectSidebarDate = useCallback(
        (date: Date) => {
            jumpToDate(date, false);
        },
        [jumpToDate]
    );

    const handleJumpToDay = useCallback(
        (date: Date) => {
            jumpToDate(date, true);
        },
        [jumpToDate]
    );

    const handleChangeVmrColor = useCallback(
        (vmrId: string, color: string) => {
            updateVmrResource(vmrId, { color });
        },
        [updateVmrResource]
    );

    const isTimeGrid = viewMode === 'day' || viewMode === 'week' || viewMode === 'fourDays';

    const defaultCreateRange = useMemo(() => {
        if (modalState?.mode === 'create' && modalState.startAt && modalState.endAt) {
            return { startAt: modalState.startAt, endAt: modalState.endAt };
        }
        const nextHour = new Date(anchorDate);
        const now = new Date();
        nextHour.setHours(now.getHours() + 1, 0, 0, 0);
        if (toDateKey(anchorDate) !== toDateKey(now)) {
            nextHour.setHours(9, 0, 0, 0);
        }
        return {
            startAt: nextHour.getTime(),
            endAt: nextHour.getTime() + 60 * MS_PER_MINUTE,
        };
    }, [anchorDate, modalState]);

    const activeDraftRange = useMemo(() => {
        if (
            (modalState?.mode !== 'create' && modalState?.mode !== 'quick') ||
            !modalState.startAt ||
            !modalState.endAt
        ) {
            return null;
        }
        return {
            startAt: modalState.startAt,
            endAt: modalState.endAt,
            allDay: modalState.allDay,
        };
    }, [modalState]);

    // Filter schedule view events to a sensible window starting from anchorDate
    const scheduleEvents = useMemo(() => {
        const minMs = startOfDay(addDays(anchorDate, -1)).getTime();
        return visibleEvents.filter((e) => e.endAt >= minMs);
    }, [anchorDate, visibleEvents]);

    return (
        <div className="pexip-calendar-root h-full w-full flex flex-col overflow-hidden bg-[var(--cal-surface)] text-[var(--cal-text)]">
            <CalendarHeader
                rangeTitle={rangeTitle}
                viewMode={viewMode}
                sidebarOpen={sidebarOpen}
                filters={filters}
                settings={settings}
                vmrs={vmrs}
                searchInputRef={searchInputRef}
                onToggleSidebar={() => setSidebarOpen((v) => !v)}
                onToday={goToToday}
                onPrev={prevPeriod}
                onNext={nextPeriod}
                onChangeViewMode={setViewMode}
                onChangeFilters={setFilters}
                onUpdateSettings={updateSettings}
                onOpenSettings={() => setSettingsOpen(true)}
                theme={theme}
                onToggleTheme={onToggleTheme}
                onExitCalendar={onExitCalendar}
            />

            <div className="flex-1 min-h-0 flex overflow-hidden relative">
                {isCompactViewport && sidebarOpen && (
                    <div
                        className="fixed inset-0 z-30"
                        onClick={() => setSidebarOpen(false)}
                        aria-hidden="true"
                    />
                )}
                <CalendarSidebar
                    open={sidebarOpen}
                    isDrawer={isCompactViewport}
                    onCloseDrawer={() => setSidebarOpen(false)}
                    anchorDate={anchorDate}
                    activeDateKeys={activeDateKeys}
                    weekStartsOn={settings.weekStartsOn}
                    vmrs={vmrs}
                    endpoints={endpoints}
                    visibleVmrIds={filters.visibleVmrIds}
                    visibleEndpointIds={filters.visibleEndpointIds}
                    showHolidays={showHolidays}
                    onScheduleNew={() => openCreateModal()}
                    onSelectDate={handleSelectSidebarDate}
                    onSelectRange={selectCustomRange}
                    onToggleVmr={toggleVmrVisibility}
                    onSetAllStaticVmrs={setAllStaticVmrsVisibility}
                    onSoloVmr={soloVmr}
                    onChangeVmrColor={handleChangeVmrColor}
                    onConfigureVmr={setConfigVmr}
                    onOpenOpsConsole={onOpenOpsConsole}
                    onToggleEndpoint={toggleEndpointVisibility}
                    onSetAllEndpoints={setAllEndpointsVisibility}
                    onToggleHolidays={toggleHolidays}
                />

                <main className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
                    {isTimeGrid && (
                        <TimeGridView
                            dates={timeGridDates}
                            events={visibleEvents}
                            settings={settings}
                            nowMs={nowMs}
                            onSelectTimeRange={(s, e, rect) => openQuickCreate(s, e, rect, false)}
                            onSelectEvent={handleSelectEvent}
                            onContextMenuEvent={handleContextMenuEvent}
                            onMoveOrResizeEvent={moveOrResizeMeeting}
                            draftRange={activeDraftRange}
                        />
                    )}
                    {viewMode === 'month' && (
                        <MonthView
                            anchorDate={anchorDate}
                            events={visibleEvents}
                            settings={settings}
                            onCreateOnDate={handleCreateOnDate}
                            onCreateRange={handleCreateRange}
                            onJumpToDay={handleJumpToDay}
                            onSelectEvent={handleSelectEvent}
                            onContextMenuEvent={handleContextMenuEvent}
                            onMoveEvent={moveOrResizeMeeting}
                            draftRange={activeDraftRange}
                        />
                    )}
                    {viewMode === 'year' && (
                        <Suspense fallback={null}>
                            <YearView
                                year={anchorDate.getFullYear()}
                                events={visibleEvents}
                                settings={settings}
                                onJumpToDay={handleJumpToDay}
                                onCreateOnDate={handleCreateOnDate}
                                onSelectEvent={handleSelectEvent}
                                onContextMenuEvent={handleContextMenuEvent}
                            />
                        </Suspense>
                    )}
                    {viewMode === 'schedule' && (
                        <Suspense fallback={null}>
                            <ScheduleView
                                events={scheduleEvents}
                                settings={settings}
                                onSelectEvent={handleSelectEvent}
                                onContextMenuEvent={handleContextMenuEvent}
                                onCreateOnDate={handleCreateOnDate}
                                onScheduleNew={() => openCreateModal()}
                                onJumpToDay={handleJumpToDay}
                                onOpenOpsConsole={onOpenOpsConsole}
                            />
                        </Suspense>
                    )}
                </main>
            </div>

            {contextMenu && (
                <EventContextMenu
                    event={contextMenu.event}
                    x={contextMenu.x}
                    y={contextMenu.y}
                    defaultColor={vmrs.find((v) => v.id === contextMenu.event.vmrId)?.color}
                    onOpenRoomNow={openRoomNow}
                    onOpenOpsConsole={onOpenOpsConsole}
                    onExtend15m={extendMeeting}
                    onDuplicate={duplicateMeeting}
                    onSelectColor={updateMeetingColor}
                    onEdit={handleEditEvent}
                    onDelete={handleDeleteRequest}
                    onClose={() => setContextMenu(null)}
                />
            )}

            {selectedEvent && (
                <EventDetailPopover
                    event={selectedEvent}
                    endpoints={endpoints}
                    settings={settings}
                    onClose={() => setSelectedEventId(null)}
                    onOpenRoomNow={openRoomNow}
                    onOpenOpsConsole={onOpenOpsConsole}
                    onExtend15m={extendMeeting}
                    onEdit={handleEditEvent}
                    onDuplicate={(ev) => {
                        duplicateMeeting(ev);
                        setSelectedEventId(null);
                    }}
                    onDelete={handleDeleteRequest}
                />
            )}

            {modalState?.mode === 'quick' && (
                <QuickSchedulePopover
                    initialStartAt={modalState.startAt}
                    initialEndAt={modalState.endAt}
                    initialAllDay={modalState.allDay}
                    anchorRect={modalState.anchorRect}
                    vmrs={vmrs}
                    endpoints={endpoints}
                    settings={settings}
                    validateConflicts={validateConflicts}
                    onSave={(draft) => {
                        createMeeting(draft);
                        setModalState(null);
                    }}
                    onMoreOptions={(partial) => {
                        setModalState({
                            mode: 'create',
                            startAt: partial.startAt,
                            endAt: partial.endAt,
                            allDay: partial.allDay,
                            initialDraft: {
                                title: partial.title,
                                description: partial.description,
                                vmrMode: partial.vmrMode,
                                vmrId: partial.vmrId,
                                vmrAlias: partial.vmrAlias,
                                endpointIds: partial.endpointIds,
                                templateId: partial.templateId,
                                defaultLayout: partial.defaultLayout,
                                bannerText: partial.bannerText,
                                autoRecord: partial.autoRecord,
                            },
                        });
                    }}
                    onClose={() => setModalState(null)}
                />
            )}

            <Suspense fallback={null}>
                {modalState && modalState.mode !== 'quick' && (
                    <ScheduleMeetingModal
                        initialEvent={modalState.mode === 'edit' ? modalState.event : null}
                        initialStartAt={defaultCreateRange.startAt}
                        initialEndAt={defaultCreateRange.endAt}
                        initialAllDay={modalState.mode === 'create' ? modalState.allDay : undefined}
                        initialDraft={modalState.mode === 'create' ? modalState.initialDraft : undefined}
                        events={expandedEvents}
                        vmrs={vmrs}
                        endpoints={endpoints}
                        systemLocations={systemLocations}
                        settings={settings}
                        validateConflicts={validateConflicts}
                        onSave={handleSaveModal}
                        onClose={() => setModalState(null)}
                    />
                )}

                {settingsOpen && (
                    <CalendarSettingsModal
                        settings={settings}
                        onSave={updateSettings}
                        onClose={() => setSettingsOpen(false)}
                    />
                )}

                {configVmr && (
                    <VmrConfigModal
                        vmr={configVmr}
                        systemLocations={systemLocations}
                        onSave={updateVmrResource}
                        onClose={() => setConfigVmr(null)}
                    />
                )}

                {pendingRecurrence && (
                    <RecurrenceScopeDialog
                        actionLabel={pendingRecurrence.kind === 'edit' ? t('calendar.recurrenceEdit') : t('calendar.recurrenceDelete')}
                        eventTitle={pendingRecurrence.event.title}
                        onConfirm={handleConfirmRecurrenceScope}
                        onCancel={() => setPendingRecurrence(null)}
                    />
                )}
            </Suspense>

            {toast && (
                <div
                    role={toast.tone === 'error' ? 'alert' : 'status'}
                    aria-live={toast.tone === 'error' ? 'assertive' : 'polite'}
                    aria-atomic="true"
                    className={`fixed bottom-4 right-4 z-[var(--z-toast)] max-w-md px-3.5 py-2.5 bg-[var(--cal-modal)] border border-[var(--cal-modal-border)] border-l-4 text-[var(--cal-text)] shadow-2xl flex items-center gap-2.5 text-xs ${
                        toast.tone === 'error'
                            ? 'border-l-[var(--status-danger)]'
                            : toast.tone === 'success'
                              ? 'border-l-[var(--status-success)]'
                              : 'border-l-[var(--status-info)]'
                    }`}
                >
                    {toast.tone === 'error' ? (
                        <AlertTriangle size={15} className="shrink-0 text-[var(--status-danger)]" aria-hidden="true" />
                    ) : toast.tone === 'success' ? (
                        <CheckCircle2 size={15} className="shrink-0 text-[var(--status-success)]" aria-hidden="true" />
                    ) : (
                        <Info size={15} className="shrink-0 text-[var(--status-info)]" aria-hidden="true" />
                    )}
                    <span className="flex-1 font-medium leading-snug">{toast.text}</span>
                    <button
                        type="button"
                        onClick={() => setToast(null)}
                        className="w-7 h-7 p-0 inline-flex items-center justify-center border-0 bg-transparent text-[var(--cal-text-muted)] hover:text-[var(--cal-text)] hover:bg-[var(--cal-hover)] cursor-pointer shrink-0"
                        aria-label={t('calendar.closeToastAria')}
                    >
                        <X size={16} />
                    </button>
                </div>
            )}
        </div>
    );
};
