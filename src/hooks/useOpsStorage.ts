import { useCallback, useEffect, useState } from 'react';
import type { MeetingPreset, SavedDialContact } from '../types/pexip';
import { readStorageJson, writeStorageJson } from '../utils/formatters';

const CONTACTS_STORAGE_KEY = 'pexip_ops_contacts_v1';
const PRESETS_STORAGE_KEY = 'pexip_ops_meeting_presets_v1';
const OPS_STORAGE_SYNC_EVENT = 'pexip_ops_storage_sync';

function broadcastSync(key: string) {
    window.dispatchEvent(new CustomEvent(OPS_STORAGE_SYNC_EVENT, { detail: key }));
}

function loadContacts(): SavedDialContact[] {
    const parsed = readStorageJson<unknown>(CONTACTS_STORAGE_KEY, []);
    return Array.isArray(parsed) ? (parsed as SavedDialContact[]) : [];
}

function loadPresets(): MeetingPreset[] {
    const parsed = readStorageJson<unknown>(PRESETS_STORAGE_KEY, []);
    return Array.isArray(parsed) ? (parsed as MeetingPreset[]) : [];
}

/**
 * Quản lý Danh bạ Quay số & Meeting Presets có đồng bộ tức thì giữa nhiều tab phòng
 * (tránh lỗi Tab 2 ghi đè dữ liệu vừa lưu ở Tab 1).
 */
export function useOpsStorage() {
    const [contacts, setContactsState] = useState<SavedDialContact[]>(loadContacts);
    const [presets, setPresetsState] = useState<MeetingPreset[]>(loadPresets);

    useEffect(() => {
        const handleSync = (evt: Event) => {
            const key = (evt as CustomEvent<string>).detail;
            if (!key || key === CONTACTS_STORAGE_KEY) setContactsState(loadContacts());
            if (!key || key === PRESETS_STORAGE_KEY) setPresetsState(loadPresets());
        };
        const handleStorage = (evt: StorageEvent) => {
            if (evt.key === CONTACTS_STORAGE_KEY) setContactsState(loadContacts());
            if (evt.key === PRESETS_STORAGE_KEY) setPresetsState(loadPresets());
        };
        window.addEventListener(OPS_STORAGE_SYNC_EVENT, handleSync);
        window.addEventListener('storage', handleStorage);
        return () => {
            window.removeEventListener(OPS_STORAGE_SYNC_EVENT, handleSync);
            window.removeEventListener('storage', handleStorage);
        };
    }, []);

    const updateContacts = useCallback(
        (updater: (prev: SavedDialContact[]) => SavedDialContact[]) => {
            const next = updater(loadContacts());
            writeStorageJson(CONTACTS_STORAGE_KEY, next);
            setContactsState(next);
            broadcastSync(CONTACTS_STORAGE_KEY);
        },
        []
    );

    const updatePresets = useCallback(
        (updater: (prev: MeetingPreset[]) => MeetingPreset[]) => {
            const next = updater(loadPresets());
            writeStorageJson(PRESETS_STORAGE_KEY, next);
            setPresetsState(next);
            broadcastSync(PRESETS_STORAGE_KEY);
        },
        []
    );

    return { contacts, presets, updateContacts, updatePresets };
}
