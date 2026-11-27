/// <reference types="vite/client" />

declare global {
    interface ImportMetaEnv {
        readonly VITE_PEXIP_NODE_IP?: string;
        readonly VITE_PEXIP_CONFERENCE_ALIAS?: string;
        readonly VITE_PEXIP_DISPLAY_NAME?: string;
        readonly VITE_PEXIP_HOST_PIN?: string;
        readonly VITE_PEXIP_MGMT_IP?: string;
        readonly VITE_PEXIP_MGMT_USER?: string;
        readonly VITE_PEXIP_MGMT_PASS?: string;
        readonly VITE_PEXIP_FALLBACK_NODES?: string;
    }

    interface ImportMeta {
        readonly env: ImportMetaEnv;
    }
}

export {};
