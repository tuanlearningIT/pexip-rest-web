import { memo, useCallback, useRef, useState, type ChangeEvent, type FC } from 'react';
import { Download, Save, Trash2, Upload } from 'lucide-react';
import type { MeetingPreset, SavedDialContact } from '@/types/pexip';
import { formatTimeVi, safeTrim } from '@/utils/formatters';

function isValidMeetingPreset(value: unknown): value is MeetingPreset {
    if (!value || typeof value !== 'object') return false;
    const obj = value as Record<string, unknown>;
    return (
        typeof obj.id === 'string' &&
        typeof obj.name === 'string' &&
        typeof obj.savedAt === 'string' &&
        typeof obj.layout === 'string' &&
        typeof obj.bannerText === 'string' &&
        Boolean(obj.pinnedSlotMap) &&
        typeof obj.pinnedSlotMap === 'object' &&
        !Array.isArray(obj.pinnedSlotMap) &&
        Array.isArray(obj.dialContacts)
    );
}

interface PresetsTabProps {
    busy: boolean;
    currentLayout: string;
    pinnedSlotMap: Record<number, string>;
    bannerText: string;
    lastClockPayload: Record<string, unknown> | null;
    contacts: SavedDialContact[];
    presets: MeetingPreset[];
    onUpdatePresets: (updater: (prev: MeetingPreset[]) => MeetingPreset[]) => void;
    onApplyPreset: (preset: MeetingPreset, dialContacts: boolean) => void;
}

export const PresetsTab: FC<PresetsTabProps> = memo(
    ({
        busy,
        currentLayout,
        pinnedSlotMap,
        bannerText,
        lastClockPayload,
        contacts,
        presets,
        onUpdatePresets,
        onApplyPreset,
    }) => {
        const [presetName, setPresetName] = useState('');
        const [presetNotice, setPresetNotice] = useState<string | null>(null);
        const fileInputRef = useRef<HTMLInputElement | null>(null);

        const handleSavePreset = useCallback(() => {
            const name = safeTrim(presetName) || `Cấu hình ${currentLayout} (${formatTimeVi()})`;
            const nextPreset: MeetingPreset = {
                id: `preset-${Date.now()}`,
                name,
                savedAt: new Date().toLocaleString('vi-VN', { hour12: false }),
                layout: currentLayout,
                pinnedSlotMap: { ...pinnedSlotMap },
                bannerText,
                clockPayload: lastClockPayload,
                dialContacts: contacts,
            };
            onUpdatePresets((prev) => [nextPreset, ...prev].slice(0, 20));
            setPresetName('');
            setPresetNotice(
                `Đã lưu cấu hình "${name}" (Layout ${currentLayout}, ${Object.keys(pinnedSlotMap).length} vị trí Pin, ${contacts.length} đầu cuối danh bạ).`
            );
        }, [
            bannerText,
            contacts,
            currentLayout,
            lastClockPayload,
            onUpdatePresets,
            pinnedSlotMap,
            presetName,
        ]);

        const handleExportPresets = useCallback(() => {
            const blob = new Blob([JSON.stringify(presets, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `pexip-meeting-presets-${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            URL.revokeObjectURL(url);
        }, [presets]);

        const handleImportPresets = useCallback(
            (e: ChangeEvent<HTMLInputElement>) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                    try {
                        const raw: unknown = JSON.parse(String(reader.result));
                        if (!Array.isArray(raw)) {
                            setPresetNotice('File JSON cấu hình không đúng định dạng danh sách.');
                            return;
                        }
                        const validPresets = raw.filter(isValidMeetingPreset);
                        if (validPresets.length === 0) {
                            setPresetNotice('Không có cấu hình hợp lệ nào trong file JSON.');
                            return;
                        }
                        onUpdatePresets((prev) => [...validPresets, ...prev].slice(0, 30));
                        setPresetNotice(`Đã nhập ${validPresets.length} cấu hình cuộc họp từ file JSON.`);
                    } catch {
                        setPresetNotice('File JSON cấu hình không hợp lệ.');
                    }
                };
                reader.readAsText(file);
                e.target.value = '';
            },
            [onUpdatePresets]
        );

        return (
            <div className="ops-subpanel p-3">
                <div className="flex items-center gap-2 flex-wrap">
                    <input
                        className="ops-input ops-input--sm flex-[1_1_220px]"
                        value={presetName}
                        onChange={(e) => setPresetName(e.target.value)}
                        placeholder="Tên mẫu cấu hình (VD: Họp Giao Ban Thứ 2 - 1:33)"
                    />
                    <button
                        type="button"
                        onClick={handleSavePreset}
                        className="ops-btn ops-btn--sm ops-btn--success"
                    >
                        <Save size={12} /> Lưu cấu hình hiện tại
                    </button>
                    {presets.length > 0 && (
                        <button
                            type="button"
                            onClick={handleExportPresets}
                            className="ops-btn ops-btn--sm"
                            title="Xuất danh sách cấu hình ra file JSON"
                        >
                            <Download size={12} /> Xuất JSON
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="ops-btn ops-btn--sm"
                        title="Nhập file JSON cấu hình cuộc họp"
                    >
                        <Upload size={12} /> Nhập JSON
                    </button>
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="application/json"
                        onChange={handleImportPresets}
                        className="hidden"
                    />
                </div>

                {presetNotice && (
                    <div className="mt-2 px-2.5 py-1.5 bg-[var(--badge-sky-bg)] border border-[var(--badge-sky-border)] text-[var(--badge-sky-text)] text-[11.5px]">
                        {presetNotice}
                    </div>
                )}

                {presets.length > 0 && (
                    <div className="flex flex-col gap-[7px] mt-2.5">
                        {presets.map((preset) => (
                            <div
                                key={preset.id}
                                className="flex items-center justify-between gap-2.5 flex-wrap px-[11px] py-[9px] bg-[var(--surface-card)] border border-[var(--border-subtle)]"
                            >
                                <div>
                                    <strong className="text-[12.5px] text-[var(--text-primary)]">
                                        {preset.name}
                                    </strong>
                                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                                        Layout:{' '}
                                        <b className="text-[var(--text-success)]">{preset.layout}</b> · Pin:{' '}
                                        {Object.keys(preset.pinnedSlotMap).length} ô · Danh bạ:{' '}
                                        {preset.dialContacts.length} · Lưu lúc {preset.savedAt}
                                    </div>
                                </div>
                                <div className="flex gap-1.5 flex-wrap">
                                    <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => onApplyPreset(preset, false)}
                                        className="ops-btn ops-btn--sm ops-btn--primary"
                                    >
                                        Nạp Layout &amp; Tham số
                                    </button>
                                    {preset.dialContacts.length > 0 && (
                                        <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() => onApplyPreset(preset, true)}
                                            className="ops-btn ops-btn--sm ops-btn--success"
                                        >
                                            Nạp + Mời {preset.dialContacts.length} đầu cuối
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() =>
                                            onUpdatePresets((prev) =>
                                                prev.filter((item) => item.id !== preset.id)
                                            )
                                        }
                                        className="ops-btn ops-btn--sm ops-btn--danger"
                                        title="Xóa preset"
                                    >
                                        <Trash2 size={12} />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        );
    }
);
