// Kho transcript trực tiếp theo cuộc họp, nhận sự kiện WebSocket `live_transcript` / `live_transcript_status`
// và nạp lịch sử qua REST khi mở màn hình. Dùng chung cho mọi tab phòng.

import { useEffect, useSyncExternalStore } from 'react';
import { DEFAULT_LIVE_CAPTION_OPTIONS, type LiveCaptionState, type ServerEvent } from '@contracts/cluster';
import type { LiveCue, LiveTranscriptStatus } from '@contracts/recording';
import { opsApi } from '@/services';
import { attributeSpeaker } from './speakerActivity';

export interface LiveLine extends LiveCue {
    /** Giờ (theo đồng hồ trình duyệt) lúc câu bắt đầu / kết thúc. */
    localAt: number;
    localEndAt: number;
    /** Người nói (ước lượng theo tín hiệu "đang nói" của Pexip), nếu xác định được. */
    speaker?: string;
    /** Giờ trình duyệt nhận được câu. */
    receivedAt: number;
}

export interface LiveRoom {
    sessionId: string | null;
    status: LiveTranscriptStatus;
    lines: LiveLine[];
    loaded: boolean;
    /** Phụ đề trên layout cuộc họp. */
    captions: LiveCaptionState;
}

const MAX_LINES = 1000;
const EMPTY: LiveRoom = {
    sessionId: null,
    status: { state: 'off' },
    lines: [],
    loaded: false,
    captions: { enabled: false, options: DEFAULT_LIVE_CAPTION_OPTIONS },
};

const rooms = new Map<string, LiveRoom>();
/** Bí danh phòng (alias) theo id cuộc họp — để gán người nói theo đúng phòng. */
const aliasOf = new Map<string, string>();
const listeners = new Set<() => void>();
let browserSkewMs = 0;

function notify() {
    for (const l of listeners) l();
}

function toLine(conferenceId: string, cue: LiveCue, serverSkewMs: number, receivedAt: number, speakerLookup: boolean): LiveLine {
    const shift = serverSkewMs + browserSkewMs;
    const localAt = cue.at + shift;
    const localEndAt = cue.endAt + shift;
    const alias = aliasOf.get(conferenceId);
    const speaker = speakerLookup && alias ? attributeSpeaker(alias, localAt, localEndAt) : undefined;
    return { ...cue, localAt, localEndAt, speaker, receivedAt };
}

function update(conferenceId: string, fn: (r: LiveRoom) => LiveRoom) {
    rooms.set(conferenceId, fn(rooms.get(conferenceId) ?? EMPTY));
    notify();
}

/** Gọi từ bộ xử lý sự kiện WebSocket. */
export function handleLiveTranscriptEvent(e: ServerEvent) {
    if (e.type === 'live_transcript') {
        update(e.conferenceId, (r) => {
            const fresh = r.sessionId !== e.sessionId;
            const lines = fresh ? [] : r.lines;
            if (lines.some((l) => l.id === e.cue.id)) return r;
            const next = [...lines, toLine(e.conferenceId, e.cue, e.serverSkewMs, Date.now(), true)];
            return {
                ...r,
                sessionId: e.sessionId,
                lines: next.length > MAX_LINES ? next.slice(-MAX_LINES) : next,
                status: r.status.state === 'starting' || r.status.state === 'off' ? { ...r.status, state: 'on' } : r.status,
            };
        });
    } else if (e.type === 'live_caption_state') {
        update(e.conferenceId, (r) => ({ ...r, captions: e.state }));
    } else if (e.type === 'live_transcript_status') {
        update(e.conferenceId, (r) => ({
            ...r,
            sessionId: e.sessionId,
            lines: r.sessionId && r.sessionId !== e.sessionId ? [] : r.lines,
            status: e.status,
        }));
    }
}

async function load(conferenceId: string) {
    try {
        const snap = await opsApi.getLiveTranscript(conferenceId);
        browserSkewMs = snap.browserSkewMs;
        update(conferenceId, (r) => {
            // Giữ các câu đã nhận qua WebSocket trong lúc chờ (kèm người nói đã gán)
            const known = new Map(r.sessionId === snap.sessionId ? r.lines.map((l) => [l.id, l]) : []);
            const lines = snap.cues.map((c) => known.get(c.id) ?? toLine(conferenceId, c, snap.serverSkewMs, 0, false));
            for (const l of known.values()) if (!lines.some((x) => x.id === l.id)) lines.push(l);
            lines.sort((a, b) => a.at - b.at);
            return {
                sessionId: snap.sessionId,
                status: r.sessionId === snap.sessionId && r.loaded ? r.status : snap.status,
                lines,
                loaded: true,
                captions: snap.captions ?? r.captions,
            };
        });
    } catch {
        update(conferenceId, (r) => ({ ...r, loaded: true }));
    }
}

function subscribe(l: () => void) {
    listeners.add(l);
    return () => {
        listeners.delete(l);
    };
}

/** Transcript trực tiếp của một cuộc họp (tự nạp lịch sử khi mở). */
export function useLiveTranscript(conferenceId: string | undefined, conferenceAlias: string): LiveRoom {
    useEffect(() => {
        if (!conferenceId) return;
        aliasOf.set(conferenceId, conferenceAlias);
        void load(conferenceId);
    }, [conferenceId, conferenceAlias]);
    return useSyncExternalStore(
        subscribe,
        () => (conferenceId ? rooms.get(conferenceId) ?? EMPTY : EMPTY),
        () => EMPTY
    );
}

/** Cập nhật trạng thái phụ đề ngay sau khi gọi API (không chờ WebSocket). */
export function setCaptionState(conferenceId: string, state: LiveCaptionState) {
    update(conferenceId, (r) => ({ ...r, captions: state }));
}

/** Nạp lại lịch sử (vd sau khi WebSocket kết nối lại). */
export function reloadLiveTranscript(conferenceId: string) {
    void load(conferenceId);
}
