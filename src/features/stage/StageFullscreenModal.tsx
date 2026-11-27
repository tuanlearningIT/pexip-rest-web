import type { CSSProperties, FC, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Minimize2 } from 'lucide-react';
import { Z_INDEX } from '@/styles/zIndex';

interface StageFullscreenModalProps {
    slotCount: number;
    canDrag: boolean;
    canvasW: number;
    canvasH: number;
    onClose: () => void;
    children: ReactNode;
}

export const StageFullscreenModal: FC<StageFullscreenModalProps> = ({
    slotCount,
    canDrag,
    canvasW,
    canvasH,
    onClose,
    children,
}) => {
    if (typeof document === 'undefined') return null;
    const ratio = canvasW / canvasH;

    return createPortal(
        <div
            style={styles.fullscreenBackdrop}
            onClick={onClose}
            role="dialog"
            aria-modal="true"
            aria-label="Sân khấu tỷ lệ thực toàn màn hình"
        >
            <div style={styles.fullscreenSheet} onClick={(e) => e.stopPropagation()}>
                <div style={styles.fullscreenHeader}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <strong style={{ fontSize: 13.5, color: 'var(--text-primary)' }}>
                            Sân khấu tỷ lệ thực · {slotCount} ô
                        </strong>
                        <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {canDrag
                                ? 'Kéo thả ô để ghim vị trí MCU · Nhấn Esc để thu nhỏ'
                                : 'Nhấn Esc để thu nhỏ'}
                        </span>
                    </div>
                    <button type="button" onClick={onClose} className="ops-btn ops-btn--sm">
                        <Minimize2 size={13} /> Thu nhỏ (Esc)
                    </button>
                </div>
                <div style={styles.fullscreenBody}>
                    <div
                        style={{
                            position: 'relative',
                            width: `min(100%, calc((100vh - 104px) * ${ratio.toFixed(4)}))`,
                            aspectRatio: `${canvasW} / ${canvasH}`,
                            backgroundColor: 'var(--surface-stage)',
                            borderRadius: 12,
                            border: '1px solid var(--border-strong)',
                            boxShadow: 'var(--shadow-popover)',
                            overflow: 'hidden',
                        }}
                    >
                        {children}
                    </div>
                </div>
            </div>
        </div>,
        document.body
    );
};

const styles: Record<string, CSSProperties> = {
    fullscreenBackdrop: {
        position: 'fixed',
        inset: 0,
        zIndex: Z_INDEX.modal,
        backgroundColor: 'var(--surface-overlay)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
    },
    fullscreenSheet: {
        width: '100%',
        height: '100%',
        maxWidth: 1680,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: 14,
        borderRadius: 14,
        backgroundColor: 'var(--surface-panel)',
        border: '1px solid var(--border-strong)',
        boxShadow: 'var(--shadow-popover)',
    },
    fullscreenHeader: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        flexWrap: 'wrap',
        flexShrink: 0,
    },
    fullscreenBody: {
        flex: 1,
        minHeight: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
    },
};
