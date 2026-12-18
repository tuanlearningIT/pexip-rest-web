import { memo, useMemo, useState, type FC } from 'react';
import { Grid2x2, Loader2, RotateCcw, Save } from 'lucide-react';
import { applyPersonalVideoMixApi, deletePersonalVideoMixApi } from '@/services';
import type { PexipParticipant } from '@/types/layout';
import { buildDynamicPinningPayload } from '@/utils/layout';

export interface PersonalLayoutPresetOption {
    value: string;
    label: string;
    slots: number;
    cols: number;
}

export const PERSONAL_LAYOUT_OPTIONS: readonly PersonalLayoutPresetOption[] = [
    { value: '1:0', label: '1:0 (Toàn màn hình)', slots: 1, cols: 1 },
    { value: '1:1', label: '1:1 (2 ô ngang)', slots: 2, cols: 2 },
    { value: '2x2', label: '2x2 (4 ô đều)', slots: 4, cols: 2 },
    { value: '1:7', label: '1:7 (1 chính + 7 phụ)', slots: 8, cols: 4 },
    { value: '3x3', label: '3x3 (9 ô đều)', slots: 9, cols: 3 },
];

export function assignUniquePersonalSlot(
    currentMap: Record<number, string>,
    slotIndex: number,
    participantUuid: string
): Record<number, string> {
    const next: Record<number, string> = {};
    for (const [idxStr, existingUuid] of Object.entries(currentMap)) {
        const idx = Number(idxStr);
        if (idx === slotIndex) continue;
        if (participantUuid && existingUuid === participantUuid) continue;
        next[idx] = existingUuid;
    }
    if (participantUuid) {
        next[slotIndex] = participantUuid;
    }
    return next;
}

export function sanitizeSlotMapForHideSelf(
    currentMap: Record<number, string>,
    selfUuid: string,
    hideSelf: boolean
): Record<number, string> {
    if (!hideSelf) return currentMap;
    const next: Record<number, string> = {};
    for (const [idxStr, uuid] of Object.entries(currentMap)) {
        if (uuid !== selfUuid) next[Number(idxStr)] = uuid;
    }
    return next;
}

interface ParticipantPersonalLayoutSectionProps {
    participant: PexipParticipant;
    allParticipants: PexipParticipant[];
    nodeAddress: string;
    conferenceAlias: string;
    token: string;
}

const ParticipantPersonalLayoutSectionComponent: FC<ParticipantPersonalLayoutSectionProps> = ({
    participant,
    allParticipants,
    nodeAddress,
    conferenceAlias,
    token,
}) => {
    const [layout, setLayout] = useState<string>('2x2');
    const [hideSelf, setHideSelf] = useState<boolean>(true);
    const [slotMap, setSlotMap] = useState<Record<number, string>>({});
    const [focusedSlot, setFocusedSlot] = useState<number>(0);
    const [saving, setSaving] = useState<boolean>(false);
    const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

    const activeOption = useMemo(
        () => PERSONAL_LAYOUT_OPTIONS.find((o) => o.value === layout) ?? PERSONAL_LAYOUT_OPTIONS[2],
        [layout]
    );

    const selectableParticipants = useMemo(
        () =>
            hideSelf
                ? allParticipants.filter((item) => item.uuid !== participant.uuid)
                : allParticipants,
        [allParticipants, hideSelf, participant.uuid]
    );

    const nameByUuid = useMemo(() => {
        const map = new Map<string, string>();
        for (const item of allParticipants) {
            map.set(item.uuid, item.overlay_text || item.display_name || item.uri || item.uuid);
        }
        return map;
    }, [allParticipants]);

    const handleToggleHideSelf = (checked: boolean) => {
        setHideSelf(checked);
        setSlotMap((prev) => sanitizeSlotMapForHideSelf(prev, participant.uuid, checked));
        setFeedback(null);
    };

    const handleChangeLayout = (nextLayout: string) => {
        setLayout(nextLayout);
        const opt = PERSONAL_LAYOUT_OPTIONS.find((o) => o.value === nextLayout);
        const maxSlots = opt?.slots ?? 4;
        setSlotMap((prev) => {
            const trimmed: Record<number, string> = {};
            for (const [k, v] of Object.entries(prev)) {
                const idx = Number(k);
                if (idx < maxSlots) trimmed[idx] = v;
            }
            return trimmed;
        });
        setFocusedSlot(0);
        setFeedback(null);
    };

    const handleSave = async () => {
        if (!token || !nodeAddress || !conferenceAlias || saving) return;
        setSaving(true);
        setFeedback(null);
        try {
            const hasPins = Object.keys(slotMap).length > 0;
            const pinningPayload = hasPins
                ? buildDynamicPinningPayload(slotMap, activeOption.slots - 1).dynamic_pinning_config
                : undefined;
            const res = await applyPersonalVideoMixApi({
                nodeAddress,
                conferenceAlias,
                token,
                participantUuid: participant.uuid,
                transformLayout: {
                    layout,
                    enable_overlay_text: true,
                    enable_active_speaker_indication: true,
                    ...(pinningPayload
                        ? { dynamic_pinning_config: { ...pinningPayload, remove_self: hideSelf } }
                        : {}),
                },
            });
            setFeedback(
                res.ok
                    ? { kind: 'ok', text: `Đã áp dụng bố cục riêng ${layout} (video_mixes v42).` }
                    : { kind: 'err', text: res.message || 'Không thể lưu bố cục riêng.' }
            );
        } finally {
            setSaving(false);
        }
    };

    const handleResetAuto = async () => {
        if (!token || !nodeAddress || !conferenceAlias || saving) return;
        setSaving(true);
        setFeedback(null);
        try {
            const res = await deletePersonalVideoMixApi({
                nodeAddress,
                conferenceAlias,
                token,
                participantUuid: participant.uuid,
            });
            setSlotMap({});
            setFocusedSlot(0);
            setFeedback(
                res.ok
                    ? { kind: 'ok', text: 'Đã đặt lại về bố cục tự động của phòng (main).' }
                    : { kind: 'err', text: res.message || 'Không thể đặt lại bố cục.' }
            );
        } finally {
            setSaving(false);
        }
    };

    const gridColsClass =
        activeOption.cols === 1
            ? 'grid-cols-1'
            : activeOption.cols === 2
              ? 'grid-cols-2'
              : activeOption.cols === 3
                ? 'grid-cols-3'
                : 'grid-cols-4';

    return (
        <div className="ops-subpanel p-2.5 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
                <strong className="inline-flex items-center gap-1.5 text-[var(--text-primary)]">
                    <Grid2x2 size={13} className="text-[var(--text-accent)]" aria-hidden="true" />
                    Bố cục riêng điểm cầu (Personal Layout · v42)
                </strong>
                <select
                    className="ops-select ops-select--sm"
                    value={layout}
                    disabled={saving}
                    onChange={(e) => handleChangeLayout(e.target.value)}
                    aria-label="Chọn bố cục riêng cho điểm cầu"
                >
                    {PERSONAL_LAYOUT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                            {opt.label}
                        </option>
                    ))}
                </select>
            </div>

            {/* Bản đồ lưới mini #1..#N tương tác: bấm để chọn nhanh ô cấu hình */}
            <div className={`grid ${gridColsClass} gap-1`} role="group" aria-label="Bản đồ lưới bố cục riêng">
                {Array.from({ length: activeOption.slots }, (_, idx) => {
                    const assignedUuid = slotMap[idx];
                    const assignedName = assignedUuid ? nameByUuid.get(assignedUuid) : '';
                    const isFocused = focusedSlot === idx;
                    return (
                        <button
                            key={idx}
                            type="button"
                            disabled={saving}
                            onClick={() => setFocusedSlot(idx)}
                            className={`px-1.5 py-1 border text-left text-[10.5px] cursor-pointer transition-colors ${
                                isFocused
                                    ? 'bg-[var(--badge-sky-bg)] border-[var(--accent-primary)] text-[var(--text-primary)]'
                                    : assignedUuid
                                      ? 'bg-[var(--surface-card)] border-[var(--border-strong)] text-[var(--text-primary)]'
                                      : 'bg-[var(--surface-sub)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                            }`}
                            title={assignedName ? `Ô #${idx + 1}: ${assignedName}` : `Ô #${idx + 1}: Tự động`}
                        >
                            <div className="font-bold ops-tabular text-[10px] text-[var(--text-accent)]">
                                #{idx + 1}
                            </div>
                            <div className="truncate">{assignedName || 'Tự động'}</div>
                        </button>
                    );
                })}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
                <label className="text-[11px] font-semibold text-[var(--text-secondary)] shrink-0">
                    Ô #{focusedSlot + 1}:
                </label>
                <select
                    className="ops-select ops-select--sm flex-1 min-w-[160px]"
                    disabled={saving}
                    value={slotMap[focusedSlot] ?? ''}
                    onChange={(e) => {
                        setSlotMap((prev) => assignUniquePersonalSlot(prev, focusedSlot, e.target.value));
                        setFeedback(null);
                    }}
                    aria-label={`Chọn điểm cầu hiển thị ở ô #${focusedSlot + 1}`}
                >
                    <option value="">-- Tự động theo Active Speaker --</option>
                    {selectableParticipants.map((item) => {
                        const label = item.overlay_text || item.display_name || item.uri || item.uuid;
                        return (
                            <option key={item.uuid} value={item.uuid}>
                                {label}
                            </option>
                        );
                    })}
                </select>
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-[var(--border-subtle)]">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none">
                    <input
                        type="checkbox"
                        checked={hideSelf}
                        disabled={saving}
                        onChange={(e) => handleToggleHideSelf(e.target.checked)}
                        className="w-[13px] h-[13px] accent-[var(--accent-primary)]"
                    />
                    Ẩn hình chính điểm cầu này (remove_self)
                </label>

                <div className="inline-flex items-center gap-1.5">
                    <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleResetAuto()}
                        className="ops-btn ops-btn--xs"
                    >
                        <RotateCcw size={11} aria-hidden="true" />
                        Đặt lại tự động
                    </button>
                    <button
                        type="button"
                        disabled={saving || !token}
                        onClick={() => void handleSave()}
                        className="ops-btn ops-btn--xs ops-btn--primary"
                    >
                        {saving ? (
                            <Loader2 size={11} className="ops-spin" aria-hidden="true" />
                        ) : (
                            <Save size={11} aria-hidden="true" />
                        )}
                        Lưu bố cục riêng
                    </button>
                </div>
            </div>

            {feedback && (
                <div
                    role="status"
                    className={`px-2 py-1 text-[11px] border ${
                        feedback.kind === 'ok'
                            ? 'bg-[var(--badge-emerald-bg)] border-[var(--badge-emerald-border)] text-[var(--badge-emerald-text)]'
                            : 'bg-[var(--badge-red-bg)] border-[var(--badge-red-border)] text-[var(--badge-red-text)]'
                    }`}
                >
                    {feedback.text}
                </div>
            )}
        </div>
    );
};

export const ParticipantPersonalLayoutSection = memo(ParticipantPersonalLayoutSectionComponent);
