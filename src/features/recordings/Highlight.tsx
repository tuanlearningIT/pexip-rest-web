// Tô sáng từ khóa trong câu (khớp không phân biệt dấu: gõ "hop dong" vẫn tô "hợp đồng").

import type { FC, ReactNode } from 'react';
import { highlightRanges } from '@contracts/textSearch';

export const Highlight: FC<{ text: string; terms: string[] }> = ({ text, terms }) => {
    const ranges = terms.length ? highlightRanges(text, terms) : [];
    if (!ranges.length) return <>{text}</>;
    const parts: ReactNode[] = [];
    let last = 0;
    for (const [a, b] of ranges) {
        if (a > last) parts.push(text.slice(last, a));
        parts.push(
            <mark
                key={a}
                className="bg-[var(--badge-amber-bg)] text-[var(--badge-amber-text)] px-[1px]"
            >
                {text.slice(a, b)}
            </mark>
        );
        last = b;
    }
    if (last < text.length) parts.push(text.slice(last));
    return <>{parts}</>;
};
