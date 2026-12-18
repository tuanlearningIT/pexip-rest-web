import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { vi } from './locales/vi';
import type { AppLocale } from './types';

export type { AppLocale, DeepTranslationShape } from './types';

const LOCALE_STORAGE_KEY = 'pexip_ops_locale_v1';

function readStoredLocale(): AppLocale {
    if (typeof window === 'undefined') return 'vi';
    try {
        const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
        if (saved === 'en' || saved === 'vi') return saved;
    } catch {
        // Ignore restricted storage
    }
    return 'vi';
}

function syncDocumentLocale(locale: AppLocale): void {
    if (typeof document !== 'undefined') {
        document.documentElement.lang = locale;
    }
}

let enLoadPromise: Promise<void> | null = null;

async function ensureLocaleLoaded(locale: AppLocale): Promise<void> {
    if (locale === 'vi' || i18next.hasResourceBundle('en', 'translation')) return;
    if (!enLoadPromise) {
        enLoadPromise = import('./locales/en')
            .then(({ en }) => {
                i18next.addResourceBundle('en', 'translation', en, true, true);
            })
            .catch((err) => {
                enLoadPromise = null;
                throw err;
            });
    }
    await enLoadPromise;
}

const initialLocale = readStoredLocale();
syncDocumentLocale(initialLocale);

void i18next.use(initReactI18next).init({
    resources: {
        vi: { translation: vi },
    },
    lng: 'vi',
    fallbackLng: 'vi',
    interpolation: {
        escapeValue: false,
    },
    react: {
        useSuspense: false,
    },
});

export const i18nReady: Promise<void> =
    initialLocale === 'en'
        ? ensureLocaleLoaded('en')
              .then(() => i18next.changeLanguage('en'))
              .then(() => undefined)
              .catch(() => undefined)
        : Promise.resolve();

export function getAppLocale(): AppLocale {
    return i18next.language === 'en' ? 'en' : 'vi';
}

export function getIntlLocale(locale: AppLocale = getAppLocale()): string {
    return locale === 'en' ? 'en-US' : 'vi-VN';
}

export async function setAppLocale(locale: AppLocale): Promise<void> {
    syncDocumentLocale(locale);
    if (typeof window !== 'undefined') {
        try {
            window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
        } catch {
            // Ignore restricted storage
        }
    }
    await ensureLocaleLoaded(locale);
    if (i18next.language !== locale) {
        await i18next.changeLanguage(locale);
    }
}

export function translateUserRole(role?: string | null, fallback?: string): string {
    if (!role) return fallback ?? '';
    const key = `roles.${role}`;
    if (i18next.exists(key)) return i18next.t(key);
    return fallback ?? role;
}

export { i18next as i18n };
export default i18next;
