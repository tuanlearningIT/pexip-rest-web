const RAW_DISPLAY_NAME = String(import.meta.env.VITE_PEXIP_DISPLAY_NAME ?? '').trim();

export const ENV_CONFIG = {
    nodeIp: String(import.meta.env.VITE_PEXIP_NODE_IP ?? ''),
    conferenceAlias: String(import.meta.env.VITE_PEXIP_CONFERENCE_ALIAS ?? ''),
    displayName:
        !RAW_DISPLAY_NAME || RAW_DISPLAY_NAME === 'Ops_Backend_Commander'
            ? 'Meeting_Operator'
            : RAW_DISPLAY_NAME,
    hostPin: String(import.meta.env.VITE_PEXIP_HOST_PIN ?? ''),
    mgmtIp: String(import.meta.env.VITE_PEXIP_MGMT_IP ?? ''),
    mgmtUser: String(import.meta.env.VITE_PEXIP_MGMT_USER ?? ''),
    mgmtPass: String(import.meta.env.VITE_PEXIP_MGMT_PASS ?? ''),
    fallbackNodes: String(import.meta.env.VITE_PEXIP_FALLBACK_NODES ?? '')
        .split(',')
        .map((host) => host.trim())
        .filter(Boolean),
} as const;
