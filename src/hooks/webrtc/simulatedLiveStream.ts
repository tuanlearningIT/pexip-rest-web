import { useOpsStore } from '@/stores';
import type { PexipParticipant } from '@/types/layout';
import { safeTrim } from '@/utils/formatters';

export interface SimulatedLiveStreamHandle {
    stream: MediaStream;
    stop: () => void;
}

interface TileRect {
    x: number;
    y: number;
    w: number;
    h: number;
    main?: boolean;
}

const TILE_PALETTES = [
    ['#1e3a5f', '#0f2137'],
    ['#1e454d', '#0f272d'],
    ['#2b335c', '#151a33'],
    ['#3c2f54', '#1e172c'],
    ['#1f4338', '#0f241e'],
    ['#3d3524', '#1f1a11'],
    ['#2f3c4f', '#171e28'],
    ['#3a2a38', '#1d141c'],
] as const;

function computeTileRects(layout: string, width: number, height: number): TileRect[] {
    const pad = 4;
    const innerW = width - pad * 2;
    const innerH = height - pad * 2;
    const norm = safeTrim(layout).toLowerCase();

    if (norm === '1:0' || norm === 'ac') {
        return [{ x: pad, y: pad, w: innerW, h: innerH, main: true }];
    }
    if (norm === '1:1' || norm === '2:0') {
        const halfW = (innerW - pad) / 2;
        return [
            { x: pad, y: pad, w: halfW, h: innerH, main: true },
            { x: pad + halfW + pad, y: pad, w: halfW, h: innerH, main: true },
        ];
    }
    if (norm === '2x2' || norm === '4:0') {
        const cw = (innerW - pad) / 2;
        const ch = (innerH - pad) / 2;
        return [
            { x: pad, y: pad, w: cw, h: ch, main: true },
            { x: pad + cw + pad, y: pad, w: cw, h: ch },
            { x: pad, y: pad + ch + pad, w: cw, h: ch },
            { x: pad + cw + pad, y: pad + ch + pad, w: cw, h: ch },
        ];
    }
    if (norm === '3x3' || norm === '9:0') {
        const cw = (innerW - pad * 2) / 3;
        const ch = (innerH - pad * 2) / 3;
        const rects: TileRect[] = [];
        for (let r = 0; r < 3; r++) {
            for (let c = 0; c < 3; c++) {
                rects.push({
                    x: pad + c * (cw + pad),
                    y: pad + r * (ch + pad),
                    w: cw,
                    h: ch,
                    main: r === 0 && c === 0,
                });
            }
        }
        return rects;
    }

    // Default Vinteo / Pexip 1:7 L-shape: Main top-left (3x3), 3 right-column pips + 4 bottom-row pips
    const cw = (innerW - pad * 3) / 4;
    const ch = (innerH - pad * 3) / 4;
    return [
        { x: pad, y: pad, w: cw * 3 + pad * 2, h: ch * 3 + pad * 2, main: true },
        { x: pad, y: pad + 3 * (ch + pad), w: cw, h: ch },
        { x: pad + 1 * (cw + pad), y: pad + 3 * (ch + pad), w: cw, h: ch },
        { x: pad + 2 * (cw + pad), y: pad + 3 * (ch + pad), w: cw, h: ch },
        { x: pad + 3 * (cw + pad), y: pad + 3 * (ch + pad), w: cw, h: ch },
        { x: pad + 3 * (cw + pad), y: pad + 2 * (ch + pad), w: cw, h: ch },
        { x: pad + 3 * (cw + pad), y: pad + 1 * (ch + pad), w: cw, h: ch },
        { x: pad + 3 * (cw + pad), y: pad, w: cw, h: ch },
    ];
}

function getParticipantLabel(p: PexipParticipant | undefined, idx: number): string {
    if (!p) return `Ô #${idx + 1}`;
    return p.overlay_text || p.display_name || p.uri || `Điểm cầu #${idx + 1}`;
}

function getInitials(label: string): string {
    const tokens = safeTrim(label).split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return 'VC';
    if (tokens.length === 1) return tokens[0].slice(0, 2).toUpperCase();
    return `${tokens[0][0] ?? ''}${tokens[tokens.length - 1][0] ?? ''}`.toUpperCase();
}

function resolveStageParticipants(conferenceAlias: string): {
    roomTitle: string;
    layout: string;
    totalCount: number;
    stageList: PexipParticipant[];
} {
    const state = useOpsStore.getState();
    const normAlias = safeTrim(conferenceAlias).toLowerCase();
    const room = Object.values(state.openRooms).find(
        (r) => safeTrim(r.alias).toLowerCase() === normAlias
    );
    if (!room) {
        return { roomTitle: conferenceAlias, layout: '1:7', totalCount: 0, stageList: [] };
    }
    const pinnedBySlot = room.layoutSlots ?? {};
    const byUuid = new Map(room.participants.map((p) => [p.uuid, p]));
    const used = new Set<string>();
    const ordered: PexipParticipant[] = [];

    for (let i = 0; i < 16; i++) {
        const pinnedUuid = pinnedBySlot[i];
        if (pinnedUuid && byUuid.has(pinnedUuid) && !used.has(pinnedUuid)) {
            ordered.push(byUuid.get(pinnedUuid)!);
            used.add(pinnedUuid);
        }
    }
    for (const p of room.participants) {
        if (!used.has(p.uuid)) {
            ordered.push(p);
            used.add(p.uuid);
        }
        if (ordered.length >= 16) break;
    }

    return {
        roomTitle: room.label || room.alias,
        layout: room.layout || '1:7',
        totalCount: room.participants.length,
        stageList: ordered,
    };
}

/**
 * Tạo luồng video tổng hợp (MediaStream) từ HTML5 Canvas cho chế độ mô phỏng MCU,
 * giúp cửa sổ Live Monitor hiển thị hình ảnh hội nghị đa điểm trực quan thời gian thực.
 */
export function createSimulatedConferenceStream(params: {
    conferenceAlias: string;
}): SimulatedLiveStreamHandle {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    let frame = 0;
    let stopped = false;

    const renderFrame = () => {
        if (stopped || !ctx) return;
        frame += 1;

        const { roomTitle, layout, totalCount, stageList } = resolveStageParticipants(
            params.conferenceAlias
        );
        const W = canvas.width;
        const H = canvas.height;
        const headerH = 26;

        ctx.fillStyle = '#090d14';
        ctx.fillRect(0, 0, W, H);

        // Top HUD bar
        ctx.fillStyle = '#111827';
        ctx.fillRect(0, 0, W, headerH);
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(13, 13, 4, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = '600 11px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(`LIVE · ${roomTitle}`, 24, 13);

        const nowStr = new Date().toLocaleTimeString('vi-VN', { hour12: false });
        ctx.font = '500 10.5px ui-monospace, SFMono-Regular, monospace';
        ctx.fillStyle = '#94a3b8';
        ctx.textAlign = 'right';
        ctx.fillText(`${totalCount} điểm cầu · ${layout} · ${nowStr}`, W - 10, 13);

        // Render conference stage tiles
        const rects = computeTileRects(layout, W, H - headerH);
        rects.forEach((r, idx) => {
            const p = stageList[idx];
            const y = r.y + headerH;
            const palette = TILE_PALETTES[idx % TILE_PALETTES.length];
            const grad = ctx.createLinearGradient(r.x, y, r.x + r.w, y + r.h);
            grad.addColorStop(0, palette[0]);
            grad.addColorStop(1, palette[1]);
            ctx.fillStyle = grad;
            ctx.fillRect(r.x, y, r.w, r.h);

            // Subtle conference room studio backdrop lines
            ctx.strokeStyle = 'rgba(255,255,255,0.06)';
            ctx.lineWidth = 1;
            ctx.strokeRect(r.x + 0.5, y + 0.5, r.w - 1, r.h - 1);

            const isSpeaking = Boolean(p && Number(p.vad ?? 0) > 0);
            const isMuted = Boolean(p && (p.is_muted === 'YES' || p.is_client_muted));
            const label = getParticipantLabel(p, idx);

            // Avatar silhouette / emblem
            const cx = r.x + r.w / 2;
            const cy = y + r.h / 2 - (r.main ? 10 : 4);
            const radius = r.main ? Math.min(r.w, r.h) * 0.16 : Math.min(r.w, r.h) * 0.24;

            ctx.fillStyle = isSpeaking ? 'rgba(16, 185, 129, 0.22)' : 'rgba(255, 255, 255, 0.10)';
            ctx.beginPath();
            ctx.arc(cx, cy, radius * (isSpeaking ? 1.12 + Math.sin(frame * 0.4) * 0.06 : 1), 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = 'rgba(255, 255, 255, 0.20)';
            ctx.beginPath();
            ctx.arc(cx, cy, radius * 0.78, 0, Math.PI * 2);
            ctx.fill();

            ctx.font = `700 ${Math.max(9, Math.round(radius * 0.72))}px system-ui, sans-serif`;
            ctx.fillStyle = '#f1f5f9';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(getInitials(label), cx, cy + 0.5);

            // Animated audio bars for active speaker
            if (isSpeaking) {
                const barCount = 5;
                const barBaseY = y + r.h - (r.main ? 28 : 18);
                const startX = r.x + r.w - 30;
                for (let b = 0; b < barCount; b++) {
                    const barH = 4 + Math.abs(Math.sin(frame * 0.45 + b * 1.1)) * (r.main ? 14 : 8);
                    ctx.fillStyle = '#34d399';
                    ctx.fillRect(startX + b * 4.5, barBaseY - barH, 3, barH);
                }
            }

            // Active speaker border
            if (isSpeaking) {
                ctx.strokeStyle = '#10b981';
                ctx.lineWidth = r.main ? 2.5 : 2;
                ctx.strokeRect(r.x + 1, y + 1, r.w - 2, r.h - 2);
            }

            // Bottom overlay nameplate (Pexip-style dark bar)
            const plateH = r.main ? 22 : 15;
            ctx.fillStyle = 'rgba(2, 6, 23, 0.76)';
            ctx.fillRect(r.x, y + r.h - plateH, r.w, plateH);

            ctx.font = `${r.main ? '600 11px' : '500 9px'} system-ui, sans-serif`;
            ctx.fillStyle = '#f8fafc';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            const prefix = `#${idx + 1} `;
            const maxChars = r.main ? 42 : 16;
            const clipped = label.length > maxChars ? `${label.slice(0, maxChars - 1)}…` : label;
            ctx.fillText(`${prefix}${clipped}`, r.x + 6, y + r.h - plateH / 2);

            if (isMuted) {
                ctx.fillStyle = '#f87171';
                ctx.textAlign = 'right';
                ctx.font = `700 ${r.main ? '9.5px' : '8px'} ui-monospace, monospace`;
                ctx.fillText('MUTE', r.x + r.w - 5, y + r.h - plateH / 2);
            }
        });
    };

    renderFrame();
    const timer = window.setInterval(renderFrame, 120);
    const stream =
        typeof canvas.captureStream === 'function'
            ? canvas.captureStream(10)
            : new MediaStream();

    return {
        stream,
        stop: () => {
            if (stopped) return;
            stopped = true;
            window.clearInterval(timer);
            for (const track of stream.getTracks()) {
                track.stop();
            }
        },
    };
}
