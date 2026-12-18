// Tầng Z-Index chuẩn hóa cho inline CSSProperties (đồng bộ 1:1 với --z-* trong tokens.css).
export const Z_INDEX = {
    sticky: 10,
    bar: 30,
    footer: 40,
    topbar: 50,
    modal: 900,
    dialog: 1100,
    confirm: 1150,
    popover: 1200,
} as const;
