// Các Port (interface) theo kiến trúc Hexagonal cho Recorder — loại bỏ coupling hai chiều SipUa ↔ SessionManager.

import type { RecorderEvent, RecordingInfo } from '../../../shared/recording.ts';

export type RecorderEventEmitter = (e: RecorderEvent) => void;

export interface MediaCallHandle {
  readonly segmentIndex: number;
  applyOffer(offerSdp: string): Promise<string>;
  requestKeyframes(): void;
  stop(): Promise<string | null>;
}

export type InviteCheckResult = 'ok' | 'not_found' | 'busy';

export type BeginCallResult =
  | { ok: true; handle: MediaCallHandle }
  | { ok: false; reason: 'not_found' | 'busy' };

export interface SessionCallPort {
  checkInvite(sessionId: string): InviteCheckResult;
  beginCall(sessionId: string): BeginCallResult;
  endCall(sessionId: string, handle: MediaCallHandle, reason: string): Promise<void>;
  isSessionActive(sessionId: string): boolean;
}

export interface CallHangupPort {
  hangupSession(sessionId: string): Promise<void>;
}

export type SegmentFinalizer = (
  tsPath: string,
  mp4Path: string,
) => Promise<{ size: number; durationSec: number | null } | null>;

export type SessionCompositeBuilder = (
  dir: string,
  info: RecordingInfo,
) => Promise<void>;
