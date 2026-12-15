import { QueryClient } from '@tanstack/react-query';

/**
 * Shared TanStack Query client for all REST server-state domains.
 * Exported directly so non-React modules (e.g. WebSocket `/ws` bridge)
 * can invoke `queryClient.invalidateQueries(...)` immediately on server events.
 */
export const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: 20_000,
            gcTime: 5 * 60_000,
            retry: 1,
            refetchOnWindowFocus: false,
        },
        mutations: {
            retry: 0,
        },
    },
});
