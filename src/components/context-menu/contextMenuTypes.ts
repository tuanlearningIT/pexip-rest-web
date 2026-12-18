import type { ReactNode } from 'react';

export interface ContextMenuActionItem {
    kind?: 'action';
    id: string;
    label: string;
    icon?: ReactNode;
    hint?: string;
    hintClassName?: string;
    danger?: boolean;
    disabled?: boolean;
    tooltip?: string;
    onSelect?: () => void;
    children?: ContextMenuEntry[];
}

export interface ContextMenuDividerItem {
    kind: 'divider';
    id: string;
}

export interface ContextMenuHeaderItem {
    kind: 'header';
    id: string;
    label: string;
}

export type ContextMenuEntry =
    | ContextMenuActionItem
    | ContextMenuDividerItem
    | ContextMenuHeaderItem;

export interface ContextMenuState<T> {
    x: number;
    y: number;
    target: T;
}
