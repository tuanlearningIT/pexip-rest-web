export const ENV_CONFIG = {
    nodeIp: String(import.meta.env.VITE_PEXIP_NODE_IP ?? ''),
    conferenceAlias: String(import.meta.env.VITE_PEXIP_CONFERENCE_ALIAS ?? ''),
    displayName: String(import.meta.env.VITE_PEXIP_DISPLAY_NAME ?? ''),
    mgmtIp: String(import.meta.env.VITE_PEXIP_MGMT_IP ?? ''),
    mgmtUser: String(import.meta.env.VITE_PEXIP_MGMT_USER ?? ''),
    fallbackNodes: String(import.meta.env.VITE_PEXIP_FALLBACK_NODES ?? '')
        .split(',')
        .map((host) => host.trim())
        .filter(Boolean),
} as const;
