import { readStorageJson, safeTrim, writeStorageJson } from '../formatters';

const ROOM_ORDER_STORAGE_KEY = 'pexip_ops_room_order_v1';
const ROOM_ORDER_TTL_MS = 6 * 60 * 60 * 1000; // 6 giờ
const MAX_STORED_ROOMS = 30;
const WRITE_DEBOUNCE_MS = 300;

export interface PersistedRoomOrder {
    order: string[];
    stickyRecencyMap: Record<string, number>;
    source: 'mcu_layout' | 'visual';
    updatedAt: number;
}

type PersistedRoomOrderStore = Record<string, PersistedRoomOrder>;

const lastSignatureByKey = new Map<string, string>();
const pendingWrites = new Map<string, PersistedRoomOrder>();
let cachedStore: PersistedRoomOrderStore | null = null;
let flushTimer: number | null = null;
let unloadListenerAttached = false;

function makeRoomKey(nodeAddress: string, conferenceAlias: string): string {
    const node = safeTrim(nodeAddress).toLowerCase();
    const alias = safeTrim(conferenceAlias).toLowerCase();
    return `${node}::${alias}`;
}

function readStore(): PersistedRoomOrderStore {
    if (cachedStore !== null) return cachedStore;
    const raw = readStorageJson<unknown>(ROOM_ORDER_STORAGE_KEY, {});
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        cachedStore = {};
        return cachedStore;
    }
    cachedStore = raw as PersistedRoomOrderStore;
    return cachedStore;
}

function buildSignature(entry: Omit<PersistedRoomOrder, 'updatedAt'>): string {
    const stickyEntries = Object.entries(entry.stickyRecencyMap)
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([k, v]) => `${k}:${v}`)
        .join(',');
    return `${entry.source}|${entry.order.join(',')}|${stickyEntries}`;
}

function flushPendingWrites(): void {
    if (flushTimer !== null) {
        window.clearTimeout(flushTimer);
        flushTimer = null;
    }
    if (pendingWrites.size === 0) return;

    const store = readStore();
    const now = Date.now();
    for (const [key, entry] of pendingWrites.entries()) {
        store[key] = entry;
    }
    pendingWrites.clear();

    // Dọn các phòng hết hạn và giới hạn số bản ghi
    const validEntries = Object.entries(store)
        .filter(([, val]) => val && typeof val.updatedAt === 'number' && now - val.updatedAt <= ROOM_ORDER_TTL_MS)
        .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
        .slice(0, MAX_STORED_ROOMS);

    const pruned: PersistedRoomOrderStore = {};
    for (const [k, v] of validEntries) {
        pruned[k] = v;
    }

    cachedStore = pruned;
    writeStorageJson(ROOM_ORDER_STORAGE_KEY, pruned);
}

function ensureUnloadFlush(): void {
    if (unloadListenerAttached || typeof window === 'undefined') return;
    unloadListenerAttached = true;
    window.addEventListener('pagehide', flushPendingWrites);
    window.addEventListener('beforeunload', flushPendingWrites);
    window.addEventListener('storage', (ev) => {
        if (ev.key === ROOM_ORDER_STORAGE_KEY) cachedStore = null;
    });
}

export function loadPersistedRoomOrder(
    nodeAddress: string,
    conferenceAlias: string
): PersistedRoomOrder | null {
    const alias = safeTrim(conferenceAlias);
    if (!alias) return null;

    flushPendingWrites();
    const store = readStore();
    const exactKey = makeRoomKey(nodeAddress, alias);
    const now = Date.now();

    let entry = store[exactKey];
    // Fallback theo alias nếu failover sang Conferencing Node khác trong cùng cụm
    if (!entry) {
        const aliasSuffix = `::${alias.toLowerCase()}`;
        let newest: PersistedRoomOrder | null = null;
        for (const [k, v] of Object.entries(store)) {
            if (k.endsWith(aliasSuffix) && v && typeof v.updatedAt === 'number') {
                if (!newest || v.updatedAt > newest.updatedAt) newest = v;
            }
        }
        if (newest) entry = newest;
    }

    if (!entry || !Array.isArray(entry.order) || entry.order.length === 0) return null;
    if (now - entry.updatedAt > ROOM_ORDER_TTL_MS) return null;

    const order = entry.order.filter((u): u is string => typeof u === 'string' && safeTrim(u).length > 0);
    if (order.length === 0) return null;

    const stickyRecencyMap: Record<string, number> = {};
    if (entry.stickyRecencyMap && typeof entry.stickyRecencyMap === 'object') {
        for (const [uuid, seq] of Object.entries(entry.stickyRecencyMap)) {
            if (typeof seq === 'number' && Number.isFinite(seq) && seq > 0) {
                stickyRecencyMap[uuid] = seq;
            }
        }
    }

    const result: PersistedRoomOrder = {
        order,
        stickyRecencyMap,
        source: entry.source === 'mcu_layout' ? 'mcu_layout' : 'visual',
        updatedAt: entry.updatedAt,
    };
    lastSignatureByKey.set(exactKey, buildSignature(result));
    return result;
}

export function savePersistedRoomOrder(
    nodeAddress: string,
    conferenceAlias: string,
    payload: {
        order: string[];
        stickyRecencyMap?: Record<string, number>;
        source: 'mcu_layout' | 'visual';
    }
): void {
    const alias = safeTrim(conferenceAlias);
    if (!alias || payload.order.length === 0) return;

    const cleanOrder: string[] = [];
    const seen = new Set<string>();
    for (const uuid of payload.order) {
        const trimmed = safeTrim(uuid);
        if (!trimmed || seen.has(trimmed)) continue;
        seen.add(trimmed);
        cleanOrder.push(trimmed);
    }
    if (cleanOrder.length === 0) return;

    const key = makeRoomKey(nodeAddress, alias);
    const stickyCopy = payload.stickyRecencyMap ? { ...payload.stickyRecencyMap } : {};
    const signature = buildSignature({
        order: cleanOrder,
        stickyRecencyMap: stickyCopy,
        source: payload.source,
    });

    // Bỏ qua hoàn toàn I/O localStorage nếu thứ tự và sticky không thay đổi
    if (lastSignatureByKey.get(key) === signature) return;
    lastSignatureByKey.set(key, signature);

    pendingWrites.set(key, {
        order: cleanOrder,
        stickyRecencyMap: stickyCopy,
        source: payload.source,
        updatedAt: Date.now(),
    });

    ensureUnloadFlush();
    if (flushTimer !== null) window.clearTimeout(flushTimer);
    flushTimer = window.setTimeout(flushPendingWrites, WRITE_DEBOUNCE_MS);
}
