import { memo, useEffect, useMemo, useRef, useState, type FC } from 'react';
import { BookOpen, Search } from 'lucide-react';
import type { ApiEndpointDef } from '@/types/pexip';

interface EndpointListProps {
    endpoints: ApiEndpointDef[];
    selectedApi: ApiEndpointDef;
    onSelect: (ep: ApiEndpointDef) => void;
}

const METHOD_BADGE_CLASS: Record<ApiEndpointDef['method'], string> = {
    GET: 'ops-badge--sky',
    POST: 'ops-badge--emerald',
    PATCH: 'ops-badge--amber',
    DELETE: 'ops-badge--red',
};

const EndpointListComponent: FC<EndpointListProps> = ({ endpoints, selectedApi, onSelect }) => {
    const [search, setSearch] = useState('');
    const listContainerRef = useRef<HTMLDivElement | null>(null);
    const selectedItemRef = useRef<HTMLDivElement | null>(null);

    const filteredEndpoints = useMemo(() => {
        const kw = search.trim().toLowerCase();
        if (!kw) return endpoints;
        return endpoints.filter(
            (ep) =>
                ep.path.toLowerCase().includes(kw) ||
                ep.description.toLowerCase().includes(kw) ||
                ep.group.toLowerCase().includes(kw) ||
                ep.method.toLowerCase().includes(kw)
        );
    }, [endpoints, search]);

    useEffect(() => {
        const container = listContainerRef.current;
        const item = selectedItemRef.current;
        if (!container || !item) return;

        const itemTop = item.offsetTop;
        const itemBottom = itemTop + item.offsetHeight;
        const viewTop = container.scrollTop;
        const viewBottom = viewTop + container.clientHeight;

        if (itemTop < viewTop) {
            container.scrollTo({ top: Math.max(0, itemTop - 8), behavior: 'smooth' });
        } else if (itemBottom > viewBottom) {
            container.scrollTo({ top: itemBottom - container.clientHeight + 8, behavior: 'smooth' });
        }
    }, [selectedApi.path, selectedApi.method]);

    return (
        <div className="ops-subpanel p-3 flex flex-col gap-[9px]">
            <div className="flex justify-between items-center pb-2 border-b border-[var(--border-subtle)]">
                <div className="inline-flex items-center gap-[7px]">
                    <BookOpen size={13} className="text-[var(--text-accent)]" />
                    <h3 className="text-[13px] font-bold m-0 text-[var(--text-primary)]">Endpoints v42</h3>
                </div>
                <span className="ops-badge ops-tabular">
                    {filteredEndpoints.length}/{endpoints.length}
                </span>
            </div>

            <div className="ops-search-box h-[30px] mb-2">
                <Search size={12} className="text-[var(--text-dim)] shrink-0" />
                <input
                    className="ops-bare-input flex-1 min-w-0 bg-transparent border-0 text-[var(--text-primary)] text-[11.5px] outline-none"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Lọc endpoint, method, nhóm..."
                />
            </div>

            <div ref={listContainerRef} className="relative max-h-[400px] overflow-y-auto pr-0.5">
                {filteredEndpoints.map((ep) => {
                    const isSelected = selectedApi.path === ep.path && selectedApi.method === ep.method;
                    return (
                        <div
                            key={`${ep.method}:${ep.path}`}
                            ref={isSelected ? selectedItemRef : null}
                            className={`ops-endpoint-item px-2.5 py-2 border mb-1.5 cursor-pointer ${
                                isSelected
                                    ? 'ops-endpoint-item--active border-[var(--badge-sky-border)]'
                                    : 'border-[var(--border-subtle)]'
                            }`}
                            onClick={() => onSelect(ep)}
                        >
                            <div className="flex justify-between items-center gap-1.5">
                                <span className={`ops-badge ${METHOD_BADGE_CLASS[ep.method]} text-[9.5px] px-1.5 py-[1px]`}>
                                    {ep.method}
                                </span>
                                <span className="text-[10px] text-[var(--text-dim)] font-semibold">
                                    {ep.group}
                                </span>
                            </div>
                            <div className="ops-mono text-[11.5px] text-[var(--text-primary)] mt-[5px] break-all">
                                {ep.path}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)] mt-[3px] leading-[1.35]">
                                {ep.description}
                            </div>
                        </div>
                    );
                })}
                {filteredEndpoints.length === 0 && (
                    <div className="text-[12px] text-[var(--text-dim)] text-center p-4">
                        Không tìm thấy endpoint phù hợp.
                    </div>
                )}
            </div>
        </div>
    );
};

export const EndpointList = memo(EndpointListComponent);
