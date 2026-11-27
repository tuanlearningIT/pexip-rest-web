import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type FC } from 'react';
import { BookOpen, Search } from 'lucide-react';
import type { ApiEndpointDef } from '../../types/pexip';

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
        <div className="ops-subpanel" style={styles.panel}>
            <div style={styles.headerRow}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                    <BookOpen size={13} color="var(--text-accent)" />
                    <h3 style={styles.panelTitle}>Endpoints v42</h3>
                </div>
                <span className="ops-badge ops-tabular">
                    {filteredEndpoints.length}/{endpoints.length}
                </span>
            </div>

            <div className="ops-search-box" style={{ height: 30, marginBottom: 8 }}>
                <Search size={12} color="var(--text-dim)" style={{ flexShrink: 0 }} />
                <input
                    className="ops-bare-input"
                    style={styles.searchInput}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Lọc endpoint, method, nhóm..."
                />
            </div>

            <div
                ref={listContainerRef}
                style={{ position: 'relative', maxHeight: 400, overflowY: 'auto', paddingRight: 2 }}
            >
                {filteredEndpoints.map((ep) => {
                    const isSelected = selectedApi.path === ep.path && selectedApi.method === ep.method;
                    return (
                        <div
                            key={`${ep.method}:${ep.path}`}
                            ref={isSelected ? selectedItemRef : null}
                            className="ops-endpoint-item"
                            onClick={() => onSelect(ep)}
                            style={{
                                ...styles.apiItem,
                                backgroundColor: isSelected
                                    ? 'var(--surface-endpoint-active)'
                                    : 'var(--surface-endpoint-idle)',
                                borderColor: isSelected
                                    ? 'var(--badge-sky-border)'
                                    : 'var(--border-subtle)',
                            }}
                        >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                                <span
                                    className={`ops-badge ${METHOD_BADGE_CLASS[ep.method]}`}
                                    style={{ fontSize: 9.5, padding: '1px 6px' }}
                                >
                                    {ep.method}
                                </span>
                                <span style={{ fontSize: 10, color: 'var(--text-dim)', fontWeight: 600 }}>
                                    {ep.group}
                                </span>
                            </div>
                            <div className="ops-mono" style={styles.pathText}>
                                {ep.path}
                            </div>
                            <div style={styles.descText}>{ep.description}</div>
                        </div>
                    );
                })}
                {filteredEndpoints.length === 0 && (
                    <div style={{ fontSize: 12, color: 'var(--text-dim)', textAlign: 'center', padding: 16 }}>
                        Không tìm thấy endpoint phù hợp.
                    </div>
                )}
            </div>
        </div>
    );
};

export const EndpointList = memo(EndpointListComponent);

const styles: Record<string, CSSProperties> = {
    panel: { padding: 12, display: 'flex', flexDirection: 'column', gap: 9 },
    headerRow: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingBottom: 8,
        borderBottom: '1px solid var(--border-subtle)',
    },
    panelTitle: { fontSize: 13, fontWeight: 700, margin: 0, color: 'var(--text-primary)' },
    searchWrap: {
        height: 31,
        display: 'flex',
        alignItems: 'center',
        gap: 7,
        backgroundColor: 'var(--surface-input)',
        border: '1px solid var(--border-default)',
        borderRadius: 7,
        padding: '0 9px',
    },
    searchInput: {
        flex: 1,
        minWidth: 0,
        backgroundColor: 'transparent',
        border: 'none',
        color: 'var(--text-primary)',
        fontSize: 11.5,
        outline: 'none',
    },
    apiItem: {
        padding: '8px 10px',
        borderRadius: 8,
        border: '1px solid var(--border-subtle)',
        marginBottom: 6,
        cursor: 'pointer',
    },
    pathText: { fontSize: 11.5, color: 'var(--text-primary)', marginTop: 5, wordBreak: 'break-all' },
    descText: { fontSize: 11, color: 'var(--text-muted)', marginTop: 3, lineHeight: 1.35 },
};
