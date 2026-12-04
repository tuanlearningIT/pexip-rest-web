// Tô sáng từ khóa trong câu (khớp không phân biệt dấu: gõ "hop dong" vẫn tô "hợp đồng").

import type { CSSProperties, FC, ReactNode } from 'react';
import { highlightRanges } from '@contracts/textSearch';

const mark: CSSProperties = {
    backgroundColor: 'var(--badge-amber-bg)',
    color: 'var(--badge-amber-text)',
    borderRadius: 3,
    padding: '0 1px',
};

export const Highlight: FC<{ text: string; terms: string[] }> = ({ text, terms }) => {
    const ranges = terms.length ? highlightRanges(text, terms) : [];
    if (!ranges.length) return <>{text}</>;
    const parts: ReactNode[] = [];
    let last = 0;
    for (const [a, b] of ranges) {
        if (a > last) parts.push(text.slice(last, a));
        parts.push(<mark key={a} style={mark}>{text.slice(a, b)}</mark>);
        last = b;
    }
    if (last < text.length) parts.push(text.slice(last));
    return <>{parts}</>;
};
