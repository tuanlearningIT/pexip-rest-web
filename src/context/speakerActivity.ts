// Lưu tín hiệu "đang nói" (vad trong sự kiện `stage` của Pexip Client API) theo thời gian, để gán người nói
// cho từng câu transcript trực tiếp: người nói lâu nhất trong khoảng thời gian của câu.

import type { PexipStageItem } from '@/types/layout';
import { opsApi } from '@/services/opsApi';
import { safeTrim } from '@/utils/formatters';

interface Sample {
    t: number;
    speaking: string[]; // uuid (chữ thường)
}

const KEEP_MS = 5 * 60_000;
const FALLBACK_LOOKBACK_MS = 4_000;
const history = new Map<string, Sample[]>();
const names = new Map<string, string>(); // uuid → tên hiển thị gần nhất
const soleUnmutedByAlias = new Map<string, string>(); // alias → tên điểm cầu duy nhất đang mở mic
const backendTargetByAlias = new Map<string, string>(); // alias → conferenceId đang ghi hình
const lastReportedByAlias = new Map<string, string>(); // alias → chữ ký danh sách tên đã gửi gần nhất

const key = (alias: unknown) => safeTrim(alias).toLowerCase();

function pushToBackend(aliasKey: string, speakerNames: string[], at: number) {
    const confId = backendTargetByAlias.get(aliasKey);
    if (!confId) return;
    const sig = speakerNames.join('\0');
    if (lastReportedByAlias.get(aliasKey) === sig) return;
    lastReportedByAlias.set(aliasKey, sig);
    void opsApi.reportSpeakerActivity(confId, speakerNames, at).catch(() => undefined);
}

/** Gắn/gỡ đích backend cho phòng đang ghi hình để đẩy timeline người nói (VAD) cho phụ đề & transcript offline. */
export function setSpeakerBackendTarget(alias: string, conferenceId: string | null) {
    if (!alias) return;
    const k = key(alias);
    if (!conferenceId) {
        backendTargetByAlias.delete(k);
        lastReportedByAlias.delete(k);
        return;
    }
    const prev = backendTargetByAlias.get(k);
    backendTargetByAlias.set(k, conferenceId);
    if (prev !== conferenceId) {
        lastReportedByAlias.delete(k);
        const list = history.get(k);
        const latest = list?.[list.length - 1];
        const initialNames = latest?.speaking.length
            ? latest.speaking.map((u) => names.get(u)).filter((x): x is string => Boolean(x))
            : [];
        if (initialNames.length) {
            pushToBackend(k, initialNames, Date.now());
        } else {
            const sole = soleUnmutedByAlias.get(k);
            if (sole) pushToBackend(k, [sole], Date.now());
        }
    }
}

/** Gọi mỗi khi nhận sự kiện `stage`. */
export function recordStageActivity(alias: string, stage: readonly PexipStageItem[]) {
    if (!alias) return;
    const k = key(alias);
    const list = history.get(k) ?? [];
    const speaking = stage
        .filter((s) => safeTrim(s.participant_uuid) && Number(s.vad ?? 0) > 0)
        .map((s) => safeTrim(s.participant_uuid).toLowerCase());
    const now = Date.now();
    const last = list[list.length - 1];
    if (!last || last.speaking.join() !== speaking.join()) {
        list.push({ t: now, speaking });
        const speakerNames = speaking.map((u) => names.get(u)).filter((x): x is string => Boolean(x));
        pushToBackend(k, speakerNames, now);
    }
    while (list.length && list[0].t < now - KEEP_MS) list.shift();
    history.set(k, list);
}

/** Cập nhật tên hiển thị (danh sách điểm cầu của phiên Client API). */
export function rememberParticipantNames(
    list: readonly { uuid: string; display_name: string; is_muted?: string; is_client_muted?: boolean; service_type?: string }[],
    conferenceAlias?: string
) {
    const unmutedNames: string[] = [];
    for (const p of list) {
        const uuidNorm = safeTrim(p.uuid).toLowerCase();
        if (uuidNorm && p.display_name) {
            names.set(uuidNorm, p.display_name);
            const muted = p.is_muted === 'YES' || Boolean(p.is_client_muted);
            if (!muted && p.service_type !== 'connecting') {
                unmutedNames.push(p.display_name);
            }
        }
    }
    if (conferenceAlias) {
        const k = key(conferenceAlias);
        if (unmutedNames.length === 1) soleUnmutedByAlias.set(k, unmutedNames[0]);
        else soleUnmutedByAlias.delete(k);
    }
}

/** Người nói chính trong khoảng [from, to] (ms); undefined nếu không rõ. */
export function attributeSpeaker(alias: string, from: number, to: number): string | undefined {
    const k = key(alias);
    const list = history.get(k);
    if (list?.length) {
        const total = new Map<string, number>();
        for (let i = 0; i < list.length; i++) {
            const a = Math.max(from, list[i].t);
            const b = Math.min(to, i + 1 < list.length ? list[i + 1].t : Date.now());
            if (b <= a) continue;
            for (const u of list[i].speaking) total.set(u, (total.get(u) ?? 0) + (b - a));
        }
        let best: string | undefined;
        let bestMs = 0;
        for (const [u, ms] of total) {
            if (ms > bestMs) {
                best = u;
                bestMs = ms;
            }
        }
        // Nới ngưỡng xuống 15% để câu nói ngắn vẫn gắn đúng tên người nói
        if (best && bestMs >= (to - from) * 0.15) {
            const name = names.get(best);
            if (name) return name;
        }
        // Fallback: nếu không khớp chính xác do lệch độ trễ VAD, lấy người vừa nói gần nhất trong 4s trước đó
        for (let i = list.length - 1; i >= 0; i--) {
            if (list[i].t <= to && list[i].t >= from - FALLBACK_LOOKBACK_MS && list[i].speaking.length > 0) {
                const name = names.get(list[i].speaking[0]);
                if (name) return name;
            }
        }
    }
    return soleUnmutedByAlias.get(k);
}
