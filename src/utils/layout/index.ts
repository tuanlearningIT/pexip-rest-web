export {
    buildDefaultEmptyStageGeometry,
    extractRequestedLayouts,
    getLayoutAliasNames,
    getMainSlotCount,
    getMaxSlotsForLayout,
    getSpotlightTimestamp,
    isAdaptiveLayout,
    isEligibleParticipant,
    isInternalApiBot,
    isMultiMainLayout,
    isParticipantVideoOff,
    normalizePexipLayoutCode,
    resolveLayoutGeometry,
} from './layoutMetadata';
export {
    loadPersistedRoomOrder,
    savePersistedRoomOrder,
    type PersistedRoomOrder,
} from './roomOrderPersistence';
export {
    buildDynamicPinningPayload,
    parsePinningConfigToSlotMap,
    reflowPinnedSlotMapForLayout,
    type ReflowPinnedResult,
} from './pinningUtils';
export {
    ensureCustomLayoutSynced,
    getCustomLayoutMaxSlots,
    getCustomLayoutsVersion,
    getSelectableLayoutOptions,
    resolveCustomLayoutModeGeometry,
    STANDARD_SELECTABLE_LAYOUTS,
    subscribeCustomLayouts,
    syncCustomLayoutsFromBackend,
    type PexipCustomLayoutDefinition,
    type PexipCustomLayoutMode,
    type PexipCustomLayoutSlot,
} from './customLayoutModes';
export { parseSvgGeometry } from './svgGeometryParser';
export { calculateRoomSlots, type CalculateRoomSlotsParams } from './slotAssignment';
