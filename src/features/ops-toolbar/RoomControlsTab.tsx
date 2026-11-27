import { memo, type CSSProperties, type FC } from 'react';
import { Lock, MicOff, Monitor, Unlock } from 'lucide-react';
import type { ActivePresenterInfo, ConferenceStatusState } from '../../types/pexip';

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
        <div className="ops-subpanel" style={styles.sectionBox}>
            <div style={styles.inlineRow}>
                <button
                    type="button"
                    disabled={busy}
                    onClick={() => onToggleLock(!conferenceStatus.locked)}
                    className={`ops-btn ops-btn--sm ${conferenceStatus.locked ? 'ops-btn--amber' : ''}`}
                >
                    {conferenceStatus.locked ? <Lock size={12} /> : <Unlock size={12} />}
                    {conferenceStatus.locked ? 'Mở khóa phòng (Unlock)' : 'Khóa phòng (Lock)'}
                </button>

                <button
                    type="button"
                    disabled={busy}
                    onClick={() => onToggleMuteGuests(!conferenceStatus.guestsMuted)}
                    className={`ops-btn ops-btn--sm ${
                        conferenceStatus.guestsMuted ? 'ops-btn--danger' : ''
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
                        conferenceStatus.guestsCanPresent ? 'ops-btn--success' : 'ops-btn--amber'
                    }`}
                >
                    <Monitor size={12} />
                    {conferenceStatus.guestsCanPresent
                        ? 'Guest được chia sẻ (Đang bật)'
                        : 'Chặn Guest chia sẻ (Đang tắt)'}
                </button>

                {presenter ? (
                    <div style={styles.presenterBox}>
                        <span style={{ fontSize: 11.5, color: 'var(--badge-sky-text)' }}>
                            Đang chia sẻ: <b>{presenter.name}</b>
                        </span>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={onStopPresentation}
                            className="ops-btn ops-btn--xs ops-btn--danger"
                        >
                            Cắt chia sẻ
                        </button>
                    </div>
                ) : (
                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        Hiện chưa có điểm cầu nào chia sẻ nội dung.
                    </span>
                )}
            </div>
        </div>
    )
);

const styles: Record<string, CSSProperties> = {
    sectionBox: { padding: 12 },
    inlineRow: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
    presenterBox: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        padding: '4px 9px',
        borderRadius: 'var(--radius-md)',
        backgroundColor: 'var(--badge-sky-bg)',
        border: '1px solid var(--badge-sky-border)',
    },
};
