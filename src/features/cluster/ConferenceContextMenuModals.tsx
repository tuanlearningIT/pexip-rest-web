import { useRef, useState, type FC, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Info, Lock, MessageSquare, Radio, Trash2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useModalA11y } from '@/hooks/useModalA11y';
import { getIntlLocale } from '@/i18n';
import { opsApi } from '@/services';
import { Z_INDEX } from '@/styles/zIndex';
import type { ClusterRoomOverview } from '@/types/pexip';
import { coerceAliasList, getErrorMessage, safeTrim } from '@/utils/formatters';

interface ConferencePropertiesModalProps {
    room: ClusterRoomOverview;
    onOpenRoom: (room: ClusterRoomOverview) => void;
    onClose: () => void;
}

export const ConferencePropertiesModal: FC<ConferencePropertiesModalProps> = ({
    room,
    onOpenRoom,
    onClose,
}) => {
    const { t } = useTranslation();
    const dialogRef = useRef<HTMLDivElement | null>(null);
    useModalA11y(dialogRef, onClose, true);

    const startText = room.startTime
        ? new Date(room.startTime).toLocaleString(getIntlLocale(), { hour12: false })
        : t('cluster.propsModal.notActive');

    return createPortal(
        <div
            className="ops-modal-overlay"
            style={{ zIndex: Z_INDEX.dialog }}
            role="dialog"
            aria-modal="true"
            aria-label={t('cluster.propsModal.dialogAria', { name: room.name })}
        >
            <div
                ref={dialogRef}
                tabIndex={-1}
                onClick={(e) => e.stopPropagation()}
                className="ops-panel w-[430px] max-w-[94vw] max-h-[90vh] flex flex-col overflow-hidden outline-none"
            >
                <div className="rmx-pane-header h-[34px] px-3 shrink-0">
                    <span className="inline-flex items-center gap-1.5 font-bold">
                        <Info size={13} className="text-[var(--text-accent)]" />
                        {t('cluster.propsModal.headerTitle')}
                    </span>
                    <button
                        type="button"
                        className="ops-btn ops-btn--xs ops-btn--ghost"
                        onClick={onClose}
                        aria-label={t('common.close')}
                    >
                        <X size={13} />
                    </button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto p-3.5 flex flex-col gap-2.5 text-xs">
                    <div className="grid grid-cols-[125px_1fr] gap-y-1.5 gap-x-2">
                        <span className="text-[var(--text-muted)]">{t('cluster.propsModal.roomName')}</span>
                        <strong className="text-[var(--text-primary)]">{room.name}</strong>

                        <span className="text-[var(--text-muted)]">{t('cluster.propsModal.primaryAlias')}</span>
                        <span className="ops-mono text-[var(--text-accent)]">{room.primaryAlias}</span>

                        <span className="text-[var(--text-muted)]">{t('cluster.propsModal.aliasesList')}</span>
                        <span className="ops-mono text-[var(--text-secondary)] break-all">
                            {coerceAliasList(room.aliases).join(', ') || room.primaryAlias}
                        </span>

                        <span className="text-[var(--text-muted)]">{t('cluster.propsModal.status')}</span>
                        <span className="inline-flex items-center gap-1.5">
                            <span
                                className={`ops-badge ${
                                    room.isActive ? 'ops-badge--emerald' : ''
                                }`}
                            >
                                {room.isActive
                                    ? t('cluster.propsModal.statusOngoing')
                                    : t('cluster.propsModal.statusIdle')}
                            </span>
                            {room.isLocked && (
                                <span className="ops-badge ops-badge--amber inline-flex items-center gap-1">
                                    <Lock size={10} /> {t('cluster.propsModal.lockedBadge')}
                                </span>
                            )}
                            {room.isRecording && (
                                <span className="ops-badge ops-badge--red inline-flex items-center gap-1">
                                    <Radio size={10} /> {t('cluster.propsModal.recordingBadge')}
                                </span>
                            )}
                        </span>

                        <span className="text-[var(--text-muted)]">{t('cluster.propsModal.participantCount')}</span>
                        <strong className="ops-tabular text-[var(--text-primary)]">
                            {room.participantCount}
                        </strong>

                        <span className="text-[var(--text-muted)]">{t('cluster.propsModal.startedAt')}</span>
                        <span className="ops-tabular text-[var(--text-secondary)]">{startText}</span>

                        <span className="text-[var(--text-muted)]">{t('cluster.propsModal.serviceType')}</span>
                        <span className="ops-mono text-[var(--text-secondary)]">
                            {room.serviceType || 'conference'}
                        </span>
                    </div>
                </div>

                <div className="rmx-modal-footer justify-end gap-2">
                    <button type="button" className="ops-btn ops-btn--sm" onClick={onClose}>
                        {t('common.close')}
                    </button>
                    <button
                        type="button"
                        className="ops-btn ops-btn--sm ops-btn--primary"
                        onClick={() => {
                            onOpenRoom(room);
                            onClose();
                        }}
                    >
                        {t('cluster.propsModal.openConsoleBtn')}
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};

interface ConferenceBannerModalProps {
    room: ClusterRoomOverview;
    onClose: () => void;
    onSuccess?: (msg: string) => void;
}

export const ConferenceBannerModal: FC<ConferenceBannerModalProps> = ({
    room,
    onClose,
    onSuccess,
}) => {
    const { t } = useTranslation();
    const dialogRef = useRef<HTMLFormElement | null>(null);
    useModalA11y(dialogRef, onClose, true);
    const [text, setText] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const send = async (nextText: string) => {
        setBusy(true);
        setError(null);
        try {
            await opsApi.setConferenceBanner(room.primaryAlias, nextText);
            onSuccess?.(
                nextText
                    ? t('cluster.bannerModal.sentToast', { name: room.name })
                    : t('cluster.bannerModal.clearedToast', { name: room.name })
            );
            onClose();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    const handleSubmit = (e: FormEvent) => {
        e.preventDefault();
        void send(safeTrim(text));
    };

    return createPortal(
        <div
            className="ops-modal-overlay"
            style={{ zIndex: Z_INDEX.dialog }}
            role="dialog"
            aria-modal="true"
            aria-label={t('cluster.bannerModal.dialogAria', { name: room.name })}
        >
            <form
                ref={dialogRef}
                tabIndex={-1}
                onSubmit={handleSubmit}
                onClick={(e) => e.stopPropagation()}
                className="ops-panel w-[440px] max-w-[94vw] max-h-[90vh] flex flex-col overflow-hidden outline-none"
            >
                <div className="rmx-pane-header h-[34px] px-3 shrink-0">
                    <span className="inline-flex items-center gap-1.5 font-bold">
                        <MessageSquare size={13} className="text-[var(--text-accent)]" />
                        {t('cluster.bannerModal.headerTitle', { name: room.name })}
                    </span>
                    <button
                        type="button"
                        className="ops-btn ops-btn--xs ops-btn--ghost"
                        onClick={onClose}
                        aria-label={t('common.close')}
                    >
                        <X size={13} />
                    </button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto p-3.5 flex flex-col gap-2.5 text-xs">
                    <textarea
                        rows={3}
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        autoFocus
                        placeholder={t('cluster.bannerModal.placeholder')}
                        className="w-full px-2.5 py-2 border border-[var(--border-default)] bg-[var(--surface-input)] text-[var(--text-primary)] resize-y outline-none"
                    />
                    {error && <div className="ops-error-box">{error}</div>}
                </div>

                <div className="rmx-modal-footer justify-between gap-2">
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => void send('')}
                        className="ops-btn ops-btn--sm ops-btn--danger"
                    >
                        <Trash2 size={12} /> {t('cluster.bannerModal.clearCurrentBtn')}
                    </button>
                    <div className="flex gap-2">
                        <button type="button" className="ops-btn ops-btn--sm" onClick={onClose}>
                            {t('common.cancel')}
                        </button>
                        <button
                            type="submit"
                            disabled={busy || !safeTrim(text)}
                            className="ops-btn ops-btn--sm ops-btn--primary"
                        >
                            {t('cluster.bannerModal.showOnLayoutBtn')}
                        </button>
                    </div>
                </div>
            </form>
        </div>,
        document.body
    );
};
