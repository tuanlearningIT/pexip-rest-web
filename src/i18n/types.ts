export type AppLocale = 'vi' | 'en';

export type DeepTranslationShape<T> = {
    [K in keyof T]: T[K] extends string ? string : DeepTranslationShape<T[K]>;
};
