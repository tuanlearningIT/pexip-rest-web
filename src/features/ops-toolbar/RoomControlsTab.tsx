import { memo, type FC } from 'react';
import { Lock, MicOff, Monitor, Unlock } from 'lucide-react';
import type { ActivePresenterInfo, ConferenceStatusState } from '@/types/pexip';

interface RoomControlsTabProps {
    busy: boolean;
    conferenceStatus: ConferenceStatusState;
    presenter: ActivePresenterInfo | null;
    onToggleLock: (lock: boolean) => void;
    onToggleMuteGuests: (mute: boolean) => void;
    onToggleGuestsCanPresent: (allow: boolean) => void;
    onStopPresentation: () => void;
}

export const RoomControlsTab: FC<RoomControlsTabProps> = memo(
    ({
        busy,
        conferenceStatus,
        presenter,
        onToggleLock,
        onToggleMuteGuests,
        onToggleGuestsCanPresent,
        onStopPresentation,
    }) => (
        <div className="ops-subpanel p-3">
            <div className="flex items-center gap-2 flex-wrap">
                <button
                    type="button"
                    disabled={busy}
                    onClick={() => onToggleLock(!conferenceStatus.locked)}
                    className={`ops-btn ops-btn--sm ${
                        conferenceStatus.locked
                            ? 'ops-btn--amber-soft !border-[var(--badge-amber-border)] !bg-[var(--badge-amber-bg)]'
                            : ''
                    }`}
                >
                    {conferenceStatus.locked ? <Lock size={12} /> : <Unlock size={12} />}
                    {conferenceStatus.locked ? 'Mở khóa phòng (Unlock)' : 'Khóa phòng (Lock)'}
                </button>

                <button
                    type="button"
                    disabled={busy}
                    onClick={() => onToggleMuteGuests(!conferenceStatus.guestsMuted)}
                    className={`ops-btn ops-btn--sm ${
                        conferenceStatus.guestsMuted
                            ? 'ops-btn--amber-soft !border-[var(--badge-amber-border)] !bg-[var(--badge-amber-bg)]'
                            : ''
                    }`}
                >
                    <MicOff size={12} />
                    {conferenceStatus.guestsMuted ? 'Bỏ tắt tiếng Guest' : 'Tắt tiếng tất cả Guest'}
                </button>

                <button
                    type="button"
                    disabled={busy}
                    onClick={() => onToggleGuestsCanPresent(!conferenceStatus.guestsCanPresent)}
                    className={`ops-btn ops-btn--sm ${
                        conferenceStatus.guestsCanPresent
                            ? 'ops-btn--emerald-soft !border-[var(--badge-emerald-border)] !bg-[var(--badge-emerald-bg)]'
                            : 'ops-btn--amber-soft !border-[var(--badge-amber-border)] !bg-[var(--badge-amber-bg)]'
                    }`}
                >
                    <Monitor size={12} />
                    {conferenceStatus.guestsCanPresent
                        ? 'Guest được chia sẻ (Đang bật)'
                        : 'Chặn Guest chia sẻ (Đang tắt)'}
                </button>

                {presenter ? (
                    <div className="inline-flex items-center gap-2 px-[9px] py-1 bg-[var(--badge-sky-bg)] border border-[var(--badge-sky-border)]">
                        <span className="text-[11.5px] text-[var(--badge-sky-text)]">
                            Đang chia sẻ: <b>{presenter.name}</b>
                        </span>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={onStopPresentation}
                            className="ops-btn ops-btn--xs ops-btn--red-soft"
                        >
                            Cắt chia sẻ
                        </button>
                    </div>
                ) : (
                    <span className="text-[11.5px] text-[var(--text-muted)]">
                        Hiện chưa có điểm cầu nào chia sẻ nội dung.
                    </span>
                )}
            </div>
        </div>
    )
);
