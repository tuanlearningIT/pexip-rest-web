// Tách logic thông báo & audit cho các sự kiện chốt bản ghi và transcript từ Recorder.

import type { RecorderEvent } from '../../../shared/recording.ts';
import type { DiffEmitter } from '../domain/diffEmitter.ts';
import { audit } from './auditService.ts';

type FinalizedEvent = Extract<RecorderEvent, { type: 'finalized' }>;
type TranscriptStateEvent = Extract<RecorderEvent, { type: 'transcript_state' }>;

export function notifyFinalizedRecording(emitter: DiffEmitter, e: FinalizedEvent): void {
  const r = e.recording;
  const mins = Math.round(r.durationSec / 60);
  emitter.alert(
    r.state === 'error' ? 'error' : 'info',
    `Đã lưu bản ghi "${r.title}" (${mins} phút${r.hasSlides ? ', có trình chiếu riêng' : ''})${r.error ? ` — ${r.error}` : ''}`,
  );
  audit({
    user: 'system',
    action: 'recording.saved',
    target: r.id,
    detail: `${r.conferenceName}, ${r.durationSec}s, ${r.segments.length} đoạn`,
  });
}

export function notifyTranscriptStateEvent(
  emitter: DiffEmitter,
  lastTranscriptNotice: Map<string, string>,
  e: TranscriptStateEvent,
): void {
  const t = e.transcript;
  const s = e.summary;
  const key = `${e.sessionId}:${t.state}:${s?.state ?? ''}`;
  if (lastTranscriptNotice.get(e.sessionId) === key) return;
  lastTranscriptNotice.set(e.sessionId, key);

  if (t.state === 'error') {
    emitter.alert('error', `Không tạo được transcript "${e.title}": ${t.error ?? ''}`);
    audit({ user: 'system', action: 'recording.transcript_failed', target: e.sessionId, detail: t.error ?? '' });
  } else if (t.state === 'done' && (!s || s.state === 'pending' || s.state === 'running')) {
    if (t.progress === 100 && s?.state !== 'running') {
      emitter.alert(
        'info',
        `Đã có transcript "${e.title}" (${t.cues ?? 0} câu)${s?.state === 'pending' ? ' — đang tóm tắt…' : ''}`,
      );
      audit({
        user: 'system',
        action: 'recording.transcribed',
        target: e.sessionId,
        detail: `${t.cues ?? 0} câu, ${t.engine ?? ''}`,
      });
    }
  } else if (t.state === 'done' && s?.state === 'done') {
    emitter.alert('info', `Đã tóm tắt cuộc họp "${e.title}"`);
    audit({ user: 'system', action: 'recording.summarized', target: e.sessionId, detail: s.engine ?? '' });
  } else if (t.state === 'done' && s?.state === 'error') {
    emitter.alert('warning', `Không tóm tắt được "${e.title}": ${s.error ?? ''}`);
    audit({ user: 'system', action: 'recording.summary_failed', target: e.sessionId, detail: s.error ?? '' });
  } else if (t.state === 'done' && (!s || s.state === 'disabled')) {
    emitter.alert('info', `Đã có transcript "${e.title}" (${t.cues ?? 0} câu)`);
    audit({
      user: 'system',
      action: 'recording.transcribed',
      target: e.sessionId,
      detail: `${t.cues ?? 0} câu, ${t.engine ?? ''}`,
    });
  }
  if (lastTranscriptNotice.size > 500) lastTranscriptNotice.clear();
}
