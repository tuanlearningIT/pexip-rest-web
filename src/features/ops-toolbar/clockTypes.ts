// Shared types và constants cho ClockTab — tách riêng để tránh vi phạm react-refresh/only-export-components

export type ClockMode = 'remaining' | 'elapsed' | 'time';

export interface ClockDraftState {
    mode: ClockMode;
    minutes: string;
    seconds: string;
    prefix: string;
    suffix: string;
    timezone: string;
    showDate: boolean;
}

export const DEFAULT_CLOCK_DRAFT: ClockDraftState = {
    mode: 'remaining',
    minutes: '5',
    seconds: '0',
    prefix: '',
    suffix: '',
    timezone: 'Asia/Ho_Chi_Minh',
    showDate: true,
};
