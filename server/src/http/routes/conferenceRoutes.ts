// Nhóm route điều khiển cuộc họp, điểm cầu, ghi hình phiên họp, khởi chạy mẫu và cài đặt.

import { audit } from '../../application/auditService.ts';
import type { OpsState } from '../../application/opsState.ts';
import { BadRequestError } from '../../domain/errors.ts';
import type { ApiRouter } from '../router.ts';
import { parseBool, parseIds, parseTargets } from '../validators.ts';

const MAX_SPEAKER_NAMES = 64;

export function registerConferenceRoutes(router: ApiRouter, state: OpsState) {
  router.postConsole('/api/conferences/:id/dial', (p, b) => state.dial(p.id, parseTargets(b.targets)));
  router.postConsole('/api/conferences/:id/invite', (p, b) => state.invite(p.id, parseTargets(b.targets), b.saveToGuests === true));
  router.postConsole('/api/conferences/:id/lock', (p, b) => state.setLocked(p.id, parseBool(b.locked, 'locked')));
  router.postConsole('/api/conferences/:id/mute-guests', (p, b) => state.setGuestsMuted(p.id, parseBool(b.muted, 'muted')));
  router.postConsole('/api/conferences/:id/message', (p, b) =>
    state.setBannerMessage(p.id, typeof b.text === 'string' ? b.text : ''),
  );
  router.postConsole('/api/conferences/:id/recording/start', (p, b, c) =>
    state.startRecording(
      p.id,
      c.user!.displayName || c.user!.username,
      typeof b.currentLayout === 'string' ? b.currentLayout : undefined,
    ),
  );
  router.postConsole('/api/conferences/:id/recording/stop', (p, b) =>
    state.stopRecording(p.id, typeof b.currentLayout === 'string' ? b.currentLayout : undefined),
  );
  router.postConsole('/api/conferences/:id/end', (p) => state.endConference(p.id));
  router.route('GET', '/api/conferences/:id/live-transcript', 'console', (c) => state.liveTranscript(c.params.id));
  router.postConsole('/api/conferences/:id/live-captions', (p, b, c) =>
    state.configureCaptions(
      p.id,
      parseBool(b.enabled, 'enabled'),
      b.options && typeof b.options === 'object' ? (b.options as Record<string, unknown>) : undefined,
      c.user!.displayName || c.user!.username,
    ),
  );
  router.route('POST', '/api/conferences/:id/speaker-activity', 'console', (c) => {
    const speakers = Array.isArray(c.body.speakers)
      ? c.body.speakers
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .map((x) => x.trim().slice(0, 120))
          .slice(0, MAX_SPEAKER_NAMES)
      : [];
    const at = typeof c.body.at === 'number' && Number.isFinite(c.body.at) ? c.body.at : undefined;
    return state.recordSpeakerActivity(c.params.id, speakers, at);
  });

  router.postConsole('/api/participants/disconnect', (_, b) => state.disconnect(parseIds(b.participantIds)));
  router.postConsole('/api/participants/reconnect', (_, b) => state.reconnect(parseIds(b.participantIds)));
  router.postConsole('/api/participants/remove', (_, b) => state.removeFromList(parseIds(b.participantIds)));
  router.postConsole('/api/participants/transfer', (_, b) => {
    if (typeof b.targetConferenceId !== 'string') throw new BadRequestError('Thiếu targetConferenceId');
    const role = b.role === 'chair' ? 'chair' : b.role === 'guest' ? 'guest' : undefined;
    return state.transfer(parseIds(b.participantIds), b.targetConferenceId, role);
  });
  router.postConsole('/api/participants/audio-mute', (_, b) => state.setAudioMute(parseIds(b.participantIds), parseBool(b.muted, 'muted')));
  router.postConsole('/api/participants/video-mute', (_, b) => state.setVideoMute(parseIds(b.participantIds), parseBool(b.muted, 'muted')));
  router.postConsole('/api/participants/role', (_, b) => state.setRole(parseIds(b.participantIds), b.role === 'chair' ? 'chair' : 'guest'));

  router.postConsole('/api/templates/:id/start', (p, _b, c) =>
    state.startFromTemplate(p.id, c.user!.displayName || c.user!.username),
  );
  router.route('POST', '/api/settings', 'admin', (c) => {
    const retentionMinutes = Number(c.body.retentionMinutes);
    if (!Number.isFinite(retentionMinutes) || retentionMinutes < 0 || retentionMinutes > 1440) {
      throw new BadRequestError('retentionMinutes phải nằm trong khoảng 0..1440 phút');
    }
    const normalized = Math.round(retentionMinutes);
    const result = state.saveSettings({ retentionMinutes: normalized });
    audit({
      user: c.user!.username,
      action: 'settings.update',
      target: 'settings',
      detail: `retentionMinutes=${normalized}`,
      ip: c.ip,
    });
    return result;
  });
}
