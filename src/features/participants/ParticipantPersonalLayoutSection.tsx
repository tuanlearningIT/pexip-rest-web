import { memo, useMemo, useState, type FC } from 'react';
import { Grid2x2, Loader2, RotateCcw, Save } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { applyPersonalVideoMixApi, deletePersonalVideoMixApi } from '@/services';
import type { PexipParticipant } from '@/types/layout';
import { buildDynamicPinningPayload } from '@/utils/layout';
import {
    assignUniquePersonalSlot,
    PERSONAL_LAYOUT_OPTIONS,
    sanitizeSlotMapForHideSelf,
} from './personalLayoutHelpers';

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
    const { t } = useTranslation();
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

    const eligibilityBlockReason = useMemo(() => {
        if (participant.can_receive_personal_mix === false) {
            return t('participants.personalLayout.unsupportedPolicyNotice');
        }
        if (
            participant.service_type === 'waiting_room' ||
            participant.service_type === 'ivr' ||
            participant.service_type === 'connecting'
        ) {
            return t('participants.personalLayout.waitingNotice');
        }
        if (participant.is_audio_only_call === 'YES' || participant.has_media === false) {
            return t('participants.personalLayout.audioOnlyNotice');
        }
        return null;
    }, [participant.can_receive_personal_mix, participant.has_media, participant.is_audio_only_call, participant.service_type, t]);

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
        if (!token || !nodeAddress || !conferenceAlias || saving || eligibilityBlockReason) return;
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
                    ? { kind: 'ok', text: t('participants.personalLayout.appliedSuccess', { layout }) }
                    : { kind: 'err', text: res.message || t('participants.personalLayout.saveError') }
            );
        } finally {
            setSaving(false);
        }
    };

    const handleResetAuto = async () => {
        if (!token || !nodeAddress || !conferenceAlias || saving || eligibilityBlockReason) return;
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
                    ? { kind: 'ok', text: t('participants.personalLayout.resetSuccess') }
                    : { kind: 'err', text: res.message || t('participants.personalLayout.resetError') }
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

    const controlsDisabled = saving || Boolean(eligibilityBlockReason);

    return (
        <div className="ops-subpanel p-2.5 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
                <strong className="inline-flex items-center gap-1.5 text-[var(--text-primary)]">
                    <Grid2x2 size={13} className="text-[var(--text-accent)]" aria-hidden="true" />
                    {t('participants.personalLayout.title')}
                </strong>
                <select
                    className="ops-select ops-select--sm"
                    value={layout}
                    disabled={controlsDisabled}
                    onChange={(e) => handleChangeLayout(e.target.value)}
                    aria-label={t('participants.personalLayout.selectAria')}
                >
                    {PERSONAL_LAYOUT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                            {t(`participants.personalLayout.presets.${opt.value}`, opt.label)}
                        </option>
                    ))}
                </select>
            </div>

            {eligibilityBlockReason && (
                <div className="px-2 py-1.5 text-[11px] border bg-[var(--badge-amber-bg)] border-[var(--badge-amber-border)] text-[var(--badge-amber-text)] leading-relaxed">
                    {eligibilityBlockReason}
                </div>
            )}

            {/* Bản đồ lưới mini #1..#N tương tác: bấm để chọn nhanh ô cấu hình */}
            <div
                className={`grid ${gridColsClass} gap-1`}
                role="group"
                aria-label={t('participants.personalLayout.gridAria')}
            >
                {Array.from({ length: activeOption.slots }, (_, idx) => {
                    const assignedUuid = slotMap[idx];
                    const assignedName = assignedUuid ? nameByUuid.get(assignedUuid) : '';
                    const isFocused = focusedSlot === idx;
                    return (
                        <button
                            key={idx}
                            type="button"
                            disabled={controlsDisabled}
                            onClick={() => setFocusedSlot(idx)}
                            className={`px-1.5 py-1 border text-left text-[10.5px] transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                                controlsDisabled ? '' : 'cursor-pointer'
                            } ${
                                isFocused
                                    ? 'bg-[var(--badge-sky-bg)] border-[var(--accent-primary)] text-[var(--text-primary)]'
                                    : assignedUuid
                                      ? 'bg-[var(--surface-card)] border-[var(--border-strong)] text-[var(--text-primary)]'
                                      : 'bg-[var(--surface-sub)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                            }`}
                            title={
                                assignedName
                                    ? t('participants.personalLayout.slotAssignedTitle', {
                                          slot: idx + 1,
                                          name: assignedName,
                                      })
                                    : t('participants.personalLayout.slotAutoTitle', {
                                          slot: idx + 1,
                                      })
                            }
                        >
                            <div className="font-bold ops-tabular text-[10px] text-[var(--text-accent)]">
                                #{idx + 1}
                            </div>
                            <div className="truncate">
                                {assignedName || t('participants.personalLayout.autoShort')}
                            </div>
                        </button>
                    );
                })}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
                <label className="text-[11px] font-semibold text-[var(--text-secondary)] shrink-0">
                    {t('participants.personalLayout.slotLabel', { slot: focusedSlot + 1 })}
                </label>
                <select
                    className="ops-select ops-select--sm flex-1 min-w-[160px]"
                    disabled={controlsDisabled}
                    value={slotMap[focusedSlot] ?? ''}
                    onChange={(e) => {
                        setSlotMap((prev) => assignUniquePersonalSlot(prev, focusedSlot, e.target.value));
                        setFeedback(null);
                    }}
                    aria-label={t('participants.personalLayout.slotSelectAria', {
                        slot: focusedSlot + 1,
                    })}
                >
                    <option value="">{t('participants.personalLayout.autoSpeakerOption')}</option>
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
                <label
                    className={`inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] select-none ${
                        controlsDisabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                    }`}
                >
                    <input
                        type="checkbox"
                        checked={hideSelf}
                        disabled={controlsDisabled}
                        onChange={(e) => handleToggleHideSelf(e.target.checked)}
                        className="w-[13px] h-[13px] accent-[var(--accent-primary)]"
                    />
                    {t('participants.personalLayout.hideSelfLabel')}
                </label>

                <div className="inline-flex items-center gap-1.5">
                    <button
                        type="button"
                        disabled={controlsDisabled}
                        onClick={() => void handleResetAuto()}
                        className="ops-btn ops-btn--xs"
                    >
                        <RotateCcw size={11} aria-hidden="true" />
                        {t('participants.personalLayout.resetAutoBtn')}
                    </button>
                    <button
                        type="button"
                        disabled={controlsDisabled || !token}
                        onClick={() => void handleSave()}
                        className="ops-btn ops-btn--xs ops-btn--primary"
                    >
                        {saving ? (
                            <Loader2 size={11} className="ops-spin" aria-hidden="true" />
                        ) : (
                            <Save size={11} aria-hidden="true" />
                        )}
                        {t('participants.personalLayout.saveBtn')}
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
