import { DEFAULT_BRAND_ACCENT } from '@contracts/constants';
import type { BrandingConfig } from '@contracts/cluster';
import { ENV_CONFIG } from '@/config/env';
import type { AuthSlice, OpsSliceCreator } from './types';

export const DEFAULT_STORE_BRANDING: BrandingConfig = {
    appName: 'Pexip Ops Console',
    orgName: 'Trung tâm Điều hành Hội nghị Truyền hình',
    subtitle: 'Điều hành phòng họp đa luồng · Layout Pinning · Live Monitor · Dual-Stream Recording',
    accentColor: DEFAULT_BRAND_ACCENT,
    logoUrl: '',
    backgroundUrl: '',
    defaultIvrThemeId: null,
};

/**
 * AuthSlice — Chỉ lưu metadata phiên đăng nhập RBAC từ cookie HttpOnly (KHÔNG lưu password/token).
 */
export const createAuthSlice: OpsSliceCreator<AuthSlice> = (set) => ({
    booting: true,
    backendOnline: false,
    authDisabled: false,
    recorderEnabled: false,
    user: null,
    role: null,
    permissions: [],
    isAuthenticated: false,
    branding: DEFAULT_STORE_BRANDING,
    settings: { retentionMinutes: 30 },
    envHints: {
        nodeIp: ENV_CONFIG.nodeIp,
        conferenceAlias: ENV_CONFIG.conferenceAlias,
        displayName: ENV_CONFIG.displayName,
        mgmtIp: ENV_CONFIG.mgmtIp,
        mgmtUser: ENV_CONFIG.mgmtUser,
        fallbackNodes: ENV_CONFIG.fallbackNodes,
    },

    setBooting: (booting) => set({ booting }, false, 'auth/setBooting'),

    setAuthBootResult: ({
        backendOnline,
        authDisabled,
        recorderEnabled,
        user,
        permissions,
        branding,
    }) =>
        set(
            (state) => ({
                backendOnline,
                authDisabled,
                recorderEnabled,
                user,
                role: user?.role ?? null,
                permissions,
                isAuthenticated: Boolean(user),
                branding: branding ?? state.branding,
            }),
            false,
            'auth/setAuthBootResult'
        ),

    setAuthSession: (user, permissions) =>
        set(
            {
                user,
                role: user?.role ?? null,
                permissions,
                isAuthenticated: Boolean(user),
            },
            false,
            'auth/setAuthSession'
        ),

    clearAuthSession: () =>
        set(
            {
                user: null,
                role: null,
                permissions: [],
                isAuthenticated: false,
            },
            false,
            'auth/clearAuthSession'
        ),

    setBranding: (branding) => set({ branding }, false, 'auth/setBranding'),

    setSettings: (settings) => set({ settings }, false, 'auth/setSettings'),
});
