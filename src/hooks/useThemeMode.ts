import { useCallback, useEffect, useState } from 'react';
import { safeTrim } from '@/utils/formatters';

export type ThemeMode = 'dark' | 'light';

const THEME_STORAGE_KEY = 'pexip_ops_theme_v2';

function loadInitialTheme(): ThemeMode {
    try {
        const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
        if (saved === 'light' || saved === 'dark') return saved;
    } catch {
        // Bỏ qua nếu localStorage bị chặn
    }
    return 'light';
}

export function useThemeMode() {
    const [theme, setTheme] = useState<ThemeMode>(loadInitialTheme);

    useEffect(() => {
        document.documentElement.setAttribute('data-theme', theme);
        const metaTheme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
        if (metaTheme) {
            const surfaceBase = safeTrim(
                getComputedStyle(document.documentElement).getPropertyValue('--surface-base')
            );
            if (surfaceBase) metaTheme.content = surfaceBase;
        }
        try {
            window.localStorage.setItem(THEME_STORAGE_KEY, theme);
        } catch {
            // Bỏ qua
        }
    }, [theme]);

    const toggleTheme = useCallback(() => {
        setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
    }, []);

    return { theme, setTheme, toggleTheme };
}
