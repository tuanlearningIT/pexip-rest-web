import { useRef, type FC } from 'react';
import { Search, X } from 'lucide-react';

interface PaneSearchInputProps {
    value: string;
    onChange: (value: string) => void;
    placeholder: string;
    clearLabel: string;
}

/** Compact search box that sits in a pane header next to the title. */
export const PaneSearchInput: FC<PaneSearchInputProps> = ({ value, onChange, placeholder, clearLabel }) => {
    const inputRef = useRef<HTMLInputElement | null>(null);
    return (
        <div className="ops-search-box rmx-pane-search px-1.5">
            <Search size={11} color="var(--text-dim)" className="shrink-0" />
            <input
                ref={inputRef}
                className="ops-bare-input w-full bg-transparent text-[var(--text-primary)] text-[11px] font-normal"
                value={value}
                onChange={(e) => onChange(e.target.value)}
                placeholder={placeholder}
                aria-label={placeholder}
            />
            {value && (
                <button
                    type="button"
                    className="ops-search-clear"
                    onClick={() => {
                        onChange('');
                        inputRef.current?.focus();
                    }}
                    title={clearLabel}
                    aria-label={clearLabel}
                >
                    <X size={11} />
                </button>
            )}
        </div>
    );
};