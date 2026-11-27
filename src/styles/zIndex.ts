// Tầng Z-Index chuẩn hóa cho inline CSSProperties (đồng bộ 1:1 với --z-* trong tokens.css).
export const Z_INDEX = {
    sticky: 10,
    bar: 30,
    footer: 40,
    topbar: 50,
    popover: 800,
    modal: 950,
    dialog: 1000,
} as const;
