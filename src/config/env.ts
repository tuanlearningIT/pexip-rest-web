const metaEnv: Record<string, unknown> =
    (import.meta as { env?: Record<string, unknown> }).env ?? {};

export const ENV_CONFIG = {
    nodeIp: String(metaEnv.VITE_PEXIP_NODE_IP ?? ''),
    conferenceAlias: String(metaEnv.VITE_PEXIP_CONFERENCE_ALIAS ?? ''),
    displayName: String(metaEnv.VITE_PEXIP_DISPLAY_NAME ?? ''),
    mgmtIp: String(metaEnv.VITE_PEXIP_MGMT_IP ?? ''),
    mgmtUser: String(metaEnv.VITE_PEXIP_MGMT_USER ?? ''),
    fallbackNodes: String(metaEnv.VITE_PEXIP_FALLBACK_NODES ?? '')
        .split(',')
        .map((host) => (typeof host === 'string' ? host.trim() : ''))
        .filter(Boolean),
} as const;
