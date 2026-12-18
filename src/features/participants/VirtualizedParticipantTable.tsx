import { memo, type FC, type MouseEvent as ReactMouseEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type { OpsParticipant, Role } from '@contracts/cluster';
import { TableSkeletonRows } from '@/components/TableSkeletonRows';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import type { ActiveSlotItem } from '@/types/layout';
import type {
    BatchParticipantAction,
    ParticipantQosSummary,
    TransferringState,
} from '@/types/pexip';
import {
    ConnectingParticipantRow,
    DisconnectedParticipantRow,
} from './ParticipantAuxiliaryRows';
import { ParticipantGroupRow } from './ParticipantGroupRow';
import {
    VIRTUAL_ROW_HEIGHT,
    type FilterChip,
    type VirtualTableRow,
} from './participantTableTypes';
import { useTableVirtualizer } from './useTableVirtualizer';

export interface VirtualizedParticipantTableProps {
    embedded: boolean;
    isBodyOpen: boolean;
    tableRows: VirtualTableRow[];
    filterChip: FilterChip;
    searchText: string;
    canControl: boolean;
    canDragToSlot: boolean;
    busy: boolean;
    loading?: boolean;
    isAdaptive: boolean;
    isTabActive: boolean;
    totalSlots: number;
    filteredLiveCount: number;
    allFilteredSelected: boolean;
    headerCheckboxRef: RefObject<HTMLInputElement | null>;
    selectedSet: ReadonlySet<string>;
    transferringState?: TransferringState | null;
    recentlyArrivedUuids?: ReadonlySet<string>;
    slotByUuid: ReadonlyMap<string, ActiveSlotItem>;
    opsMetaById: ReadonlyMap<string, OpsParticipant>;
    qosByUuid: Readonly<Record<string, ParticipantQosSummary>>;
    onSelectAll: () => void;
    onClearSelection: () => void;
    onToggleSelect: (uuid: string, shiftKey?: boolean) => void;
    onBatchAction: (uuids: string[], action: BatchParticipantAction) => void;
    onToggleRole?: (uuid: string, nextRole: Role) => void;
    onToggleSpotlight?: (uuid: string, enabled: boolean) => void;
    onOpenPinMenu?: (uuid: string, label: string, rect: DOMRect) => void;
    onOpenProperties: (uuid: string) => void;
    onCancelDialing?: (alias: string) => void;
    onReconnectParticipants?: (uuids: string[]) => void;
    onRemoveKeptParticipants?: (uuids: string[]) => void;
    onLiveRowContextMenu: (e: ReactMouseEvent<HTMLTableRowElement>, uuid: string) => void;
    onConnectingRowContextMenu: (e: ReactMouseEvent<HTMLTableRowElement>, row: OpsParticipant) => void;
    onDisconnectedRowContextMenu: (e: ReactMouseEvent<HTMLTableRowElement>, row: OpsParticipant) => void;
    onEmptyContextMenu: (e: ReactMouseEvent<HTMLDivElement>) => void;
}

/**
 * Isolated virtualized table container so scrolling ONLY updates the visible row window
 * without re-rendering ParticipantGroupPanel, ParticipantTableToolbar, or selection memos.
 */
const VirtualizedParticipantTableComponent: FC<VirtualizedParticipantTableProps> = ({
    embedded,
    isBodyOpen,
    tableRows,
    filterChip,
    searchText,
    canControl,
    canDragToSlot,
    busy,
    loading = false,
    isAdaptive,
    isTabActive,
    totalSlots,
    filteredLiveCount,
    allFilteredSelected,
    headerCheckboxRef,
    selectedSet,
    transferringState = null,
    recentlyArrivedUuids,
    slotByUuid,
    opsMetaById,
    qosByUuid,
    onSelectAll,
    onClearSelection,
    onToggleSelect,
    onBatchAction,
    onToggleRole,
    onToggleSpotlight,
    onOpenPinMenu,
    onOpenProperties,
    onCancelDialing,
    onReconnectParticipants,
    onRemoveKeptParticipants,
    onLiveRowContextMenu,
    onConnectingRowContextMenu,
    onDisconnectedRowContextMenu,
    onEmptyContextMenu,
}) => {
    const { t } = useTranslation();
    const {
        tableWrapRef,
        isVirtualized,
        handleTableScroll,
        visibleRows,
        topSpacerHeight,
        bottomSpacerHeight,
    } = useTableVirtualizer(tableRows, isBodyOpen, filterChip, searchText);

    const totalColCount = canControl ? 13 : 11;

    return (
        <div
            ref={tableWrapRef}
            onScroll={isVirtualized ? handleTableScroll : undefined}
            onContextMenu={onEmptyContextMenu}
            className={`rmx-table-wrap overflow-y-auto ${embedded ? 'flex-1 min-h-0' : ''}`}
            style={embedded ? undefined : { maxHeight: 'calc(50vh / var(--ui-zoom, 1))' }}
        >
            <table
                className="rmx-table rmx-grid rmx-table--vrow-participants"
                aria-label={t('participants.tableAria')}
            >
                <thead>
                    <tr>
                        {canControl && (
                            <th className="w-[30px] text-center">
                                <input
                                    ref={headerCheckboxRef}
                                    type="checkbox"
                                    disabled={filteredLiveCount === 0}
                                    checked={allFilteredSelected}
                                    onChange={() => (allFilteredSelected ? onClearSelection() : onSelectAll())}
                                    className="w-[13px] h-[13px] accent-[var(--accent-primary)] cursor-pointer align-middle"
                                    title={t('participants.selectAllTitle')}
                                    aria-label={t('participants.selectAllVisibleAria')}
                                />
                            </th>
                        )}
                        <th className="min-w-[200px]">{t('participants.colName')}</th>
                        <th className="ops-col-hide-sm min-w-[74px]">{t('participants.colCallDuration')}</th>
                        <th className="min-w-[66px]">{t('participants.colStatus')}</th>
                        <th className="ops-col-hide-sm min-w-[58px]">{t('participants.colRole')}</th>
                        <th className="ops-col-hide-md min-w-[64px]">{t('participants.colAddressAlias')}</th>
                        <th className="ops-col-hide-md min-w-[64px]">{t('participants.colProtocol')}</th>
                        <th className="ops-col-hide-md min-w-[76px]">Bitrate</th>
                        <th className="ops-col-hide-md min-w-[56px]">Mất gói</th>
                        <th className="ops-col-hide-md min-w-[136px]">Codec / Độ phân giải</th>
                        <th className="ops-col-hide-md min-w-[78px]">{t('participants.colNode')}</th>
                        <th className="w-[46px] text-center">{t('participants.colSlot')}</th>
                        {canControl && <th className="min-w-[156px] text-right">{t('participants.colActions')}</th>}
                    </tr>
                </thead>
                <tbody>
                    <VirtualSpacerRow
                        height={topSpacerHeight}
                        colSpan={totalColCount}
                        rowHeight={VIRTUAL_ROW_HEIGHT}
                    />

                    {visibleRows.map((item) => {
                        if (item.kind === 'live') {
                            const p = item.participant;
                            const op = opsMetaById.get(p.uuid);
                            return (
                                <ParticipantGroupRow
                                    key={item.key}
                                    participant={p}
                                    slotItem={slotByUuid.get(p.uuid)}
                                    totalSlots={totalSlots}
                                    isAdaptive={isAdaptive}
                                    isTabActive={isTabActive}
                                    nodeName={op?.node}
                                    packetLoss={op?.packetLoss}
                                    isChecked={selectedSet.has(p.uuid)}
                                    transferringTarget={
                                        transferringState?.uuids.has(p.uuid)
                                            ? transferringState.targetName || transferringState.targetAlias
                                            : undefined
                                    }
                                    isRecentlyArrived={Boolean(recentlyArrivedUuids?.has(p.uuid))}
                                    canControl={canControl}
                                    canDragToSlot={canDragToSlot}
                                    busy={busy}
                                    qos={qosByUuid[p.uuid]}
                                    onToggleSelect={onToggleSelect}
                                    onSingleAction={onBatchAction}
                                    onToggleRole={onToggleRole}
                                    onToggleSpotlight={onToggleSpotlight}
                                    onOpenPinMenu={onOpenPinMenu}
                                    onOpenProperties={onOpenProperties}
                                    onRowContextMenu={onLiveRowContextMenu}
                                />
                            );
                        }
                        if (item.kind === 'connecting') {
                            return (
                                <ConnectingParticipantRow
                                    key={item.key}
                                    row={item.row}
                                    canControl={canControl}
                                    onCancelDialing={onCancelDialing}
                                    onRowContextMenu={onConnectingRowContextMenu}
                                />
                            );
                        }
                        return (
                            <DisconnectedParticipantRow
                                key={item.key}
                                row={item.row}
                                canControl={canControl}
                                busy={busy}
                                onReconnectParticipants={onReconnectParticipants}
                                onRemoveKeptParticipants={onRemoveKeptParticipants}
                                onRowContextMenu={onDisconnectedRowContextMenu}
                            />
                        );
                    })}

                    <VirtualSpacerRow
                        height={bottomSpacerHeight}
                        colSpan={totalColCount}
                        rowHeight={VIRTUAL_ROW_HEIGHT}
                    />

                    {tableRows.length === 0 && (
                        loading ? (
                            <TableSkeletonRows
                                columns={totalColCount}
                                rowHeight={VIRTUAL_ROW_HEIGHT}
                                count={10}
                            />
                        ) : (
                            <tr>
                                <td
                                    colSpan={totalColCount}
                                    className="text-center px-2 py-3.5 text-[var(--text-muted)]"
                                >
                                    {t('participants.emptySearch')}
                                </td>
                            </tr>
                        )
                    )}
                </tbody>
            </table>
        </div>
    );
};

export const VirtualizedParticipantTable = memo(VirtualizedParticipantTableComponent);
