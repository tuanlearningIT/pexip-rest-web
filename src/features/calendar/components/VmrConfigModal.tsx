import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FC } from 'react';
import { Save, Server, X } from 'lucide-react';
import { SmartLayoutPicker } from '@/components/SmartLayoutPicker';
import { useModalA11y } from '@/hooks/useModalA11y';
import type {
    PexipDefaultLayout,
    PexipSystemLocation,
    VmrResource,
} from '@/types/pexipCalendar';
import {
    getCustomLayoutsVersion,
    getSelectableLayoutOptions,
    subscribeCustomLayouts,
    syncCustomLayoutsFromBackend,
} from '@/utils/layout';
import { safeTrim } from '@/utils/formatters';

interface VmrConfigModalProps {
    vmr: VmrResource;
    systemLocations: readonly PexipSystemLocation[];
    onSave: (vmrId: string, patch: Partial<VmrResource>) => void;
    onClose: () => void;
}

export const VmrConfigModal: FC<VmrConfigModalProps> = ({ vmr, systemLocations, onSave, onClose }) => {
    const locationOptions = useMemo(() => {
        const set = new Set<string>(systemLocations.length > 0 ? systemLocations : ['Default']);
        if (vmr.systemLocation) set.add(vmr.systemLocation);
        return Array.from(set);
    }, [systemLocations, vmr.systemLocation]);
    const [name, setName] = useState(vmr.name);
    const [alias, setAlias] = useState(vmr.alias);
    const [defaultLayout, setDefaultLayout] = useState<PexipDefaultLayout>(vmr.defaultLayout);
    const [systemLocation, setSystemLocation] = useState<PexipSystemLocation>(
        vmr.systemLocation || locationOptions[0] || 'Default'
    );
    const [maxBandwidthKbps, setMaxBandwidthKbps] = useState(vmr.maxBandwidthKbps);
    const customLayoutsVersion = useSyncExternalStore(
        subscribeCustomLayouts,
        getCustomLayoutsVersion,
        getCustomLayoutsVersion
    );
    useEffect(() => {
        void syncCustomLayoutsFromBackend();
    }, []);
    const layoutOptions = useMemo(() => {
        void customLayoutsVersion;
        return getSelectableLayoutOptions(defaultLayout);
    }, [customLayoutsVersion, defaultLayout]);

    const dialogRef = useRef<HTMLDivElement>(null);
    useModalA11y(dialogRef, onClose, true);

    return (
        <div
            className="fixed inset-0 z-[var(--z-modal)] bg-[var(--surface-overlay)] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label={`Cấu hình VMR ${vmr.alias}`}
        >
            <div
                ref={dialogRef}
                tabIndex={-1}
                className="w-full max-w-md bg-[var(--cal-modal)] border border-[var(--cal-modal-border)] shadow-2xl flex flex-col"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="px-4 py-3 border-b border-[var(--cal-border)] flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <Server size={14} className="text-[var(--cal-accent-bg)]" aria-hidden="true" />
                        <strong className="text-sm text-[var(--cal-text)]">
                            Cấu hình VMR · {vmr.alias}
                        </strong>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Đóng cấu hình VMR"
                        className="w-7 h-7 p-0 inline-flex items-center justify-center border border-[var(--cal-border)] bg-transparent text-[var(--cal-text-muted)] cursor-pointer"
                    >
                        <X size={13} aria-hidden="true" />
                    </button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-3 text-xs">
                    <label className="flex flex-col gap-1">
                        <span className="font-semibold text-[var(--cal-text-secondary)]">Tên phòng VMR</span>
                        <input
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                        />
                    </label>
                    <label className="flex flex-col gap-1">
                        <span className="font-semibold text-[var(--cal-text-secondary)]">Alias VMR</span>
                        <input
                            value={alias}
                            onChange={(e) => setAlias(e.target.value)}
                            className="h-8 px-2 font-mono bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                        />
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                        <div className="flex flex-col gap-1">
                            <span className="font-semibold text-[var(--cal-text-secondary)]">Default Layout</span>
                            <SmartLayoutPicker
                                busy={false}
                                currentLayout={defaultLayout}
                                quickLayouts={layoutOptions}
                                onSelectLayout={setDefaultLayout}
                                align="left"
                                fullWidth
                            />
                        </div>
                        <label className="flex flex-col gap-1">
                            <span className="font-semibold text-[var(--cal-text-secondary)]">System Location</span>
                            <select
                                value={systemLocation}
                                onChange={(e) => setSystemLocation(e.target.value as PexipSystemLocation)}
                                className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                            >
                                {locationOptions.map((loc) => (
                                    <option key={loc} value={loc}>{loc}</option>
                                ))}
                            </select>
                        </label>
                    </div>
                    <label className="flex flex-col gap-1">
                        <span className="font-semibold text-[var(--cal-text-secondary)]">Max Bandwidth (kbps)</span>
                        <select
                            value={maxBandwidthKbps}
                            onChange={(e) => setMaxBandwidthKbps(Number(e.target.value))}
                            className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                        >
                            {[1024, 1536, 2048, 4096, 6144].map((bw) => (
                                <option key={bw} value={bw}>{bw} kbps</option>
                            ))}
                        </select>
                    </label>
                </div>

                <div className="rmx-modal-footer justify-end gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="h-8 px-3 border border-[var(--cal-border)] bg-transparent text-xs text-[var(--cal-text-secondary)] cursor-pointer"
                    >
                        Hủy
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            onSave(vmr.id, {
                                name: safeTrim(name) || vmr.name,
                                alias: safeTrim(alias) || vmr.alias,
                                defaultLayout,
                                systemLocation,
                                maxBandwidthKbps,
                            });
                            onClose();
                        }}
                        className="h-8 px-3 inline-flex items-center gap-1.5 bg-[var(--cal-accent-bg)] text-[var(--cal-accent-fg)] border-0 text-xs font-bold cursor-pointer"
                    >
                        <Save size={12} /> Lưu VMR
                    </button>
                </div>
            </div>
        </div>
    );
};
