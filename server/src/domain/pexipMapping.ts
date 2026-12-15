// Ánh xạ thuần (pure) dữ liệu Status / Configuration API của Pexip Infinity v42 sang kiểu dùng chung.

import { isInternalCallTag, PEXIP_DEVICES_GROUP_ID } from '../../../shared/constants.ts';
import type {
  AddressEntry,
  CallState,
  ConferencingNode,
  OpsParticipant,
  Protocol,
  Registration,
  Role,
} from '../../../shared/cluster.ts';

export interface PexConference {
  id: string;
  name: string;
  service_type: string;
  start_time?: string;
  is_locked?: boolean;
  guests_muted?: boolean;
  is_started?: boolean;
  tag?: string;
}

export interface PexParticipant {
  id: string;
  conference: string;
  conference_id?: string;
  display_name?: string;
  source_alias?: string;
  destination_alias?: string;
  remote_address?: string;
  protocol?: string;
  role?: string;
  call_direction?: string;
  service_type?: string;
  is_muted?: boolean;
  is_video_muted?: boolean;
  is_presenting?: boolean;
  is_streaming?: boolean;
  connect_time?: string;
  rx_bandwidth?: number;
  tx_bandwidth?: number;
  media_node?: string;
  signalling_node?: string;
  vendor?: string;
  call_quality?: string;
  call_tag?: string;
  system_location?: string;
}

export interface PexMediaStream {
  participant?: string;
  stream_type?: string;
  tx_bitrate?: number;
  rx_bitrate?: number;
  tx_packet_loss?: number;
  rx_packet_loss?: number;
  tx_jitter?: number;
  rx_jitter?: number;
  tx_codec?: string;
  rx_codec?: string;
  tx_resolution?: string;
  rx_resolution?: string;
}

export interface PexWorker {
  id: string | number;
  name: string;
  system_location?: string;
  node_type?: string;
  type?: string;
  maintenance_mode?: boolean;
  media_load?: number;
  primary_ip?: string;
  address?: string;
  ip_address?: string;
}

export interface PexRegistration {
  alias: string;
  protocol?: string;
  remote_address?: string;
  node?: string;
  username?: string;
}

export interface PexDevice {
  id: number | string;
  alias: string;
  description?: string;
  username?: string;
  enable_sip?: boolean;
  enable_h323?: boolean;
  enable_infinity_connect_non_sso?: boolean;
  enable_infinity_connect_sso?: boolean;
  enable_standard_sso?: boolean;
  tag?: string;
}

export interface PexConferenceConfig {
  id: number;
  name: string;
  description?: string;
  service_type: string;
  pin?: string;
  guest_pin?: string;
  allow_guests?: boolean;
  host_view?: string;
  guest_view?: string;
  enable_chat?: string;
  max_callrate_in?: number | null;
  max_callrate_out?: number | null;
  ivr_theme?: string | null;
  tag?: string;
  aliases?: Array<{ alias: string } | string>;
}

export function pexTime(s?: string): number {
  if (!s) return Date.now();
  const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
  return Number.isNaN(t) ? Date.now() : t;
}

export function mapProtocol(p?: string): Protocol {
  switch ((p ?? '').toLowerCase()) {
    case 'h323': return 'h323';
    case 'webrtc': case 'api': return 'webrtc';
    case 'rtmp': return 'rtmp';
    case 'mssip': return 'mssip';
    default: return 'sip';
  }
}

function qualityToLoss(q?: string): number {
  if (!q) return 0;
  if (q.startsWith('2')) return 2;
  if (q.startsWith('3')) return 6;
  if (q.startsWith('4')) return 12;
  return 0;
}

function mapState(service?: string): CallState {
  switch (service) {
    case 'connecting': return 'connecting';
    case 'waiting_room': case 'ivr': return 'waiting';
    default: return 'connected';
  }
}

const HOST_VIEW: Record<string, string> = {
  one_main_zero_pips: '1:0',
  one_main_seven_pips: '1:7',
  one_main_twentyone_pips: '1:21',
  two_mains_twentyone_pips: '2:21',
  four_mains_zero_pips: '2x2',
  one_main_one_pip: '1:1',
  one_main_nine_around: 'one_main_nine_around',
  one_main_twelve_around: 'one_main_twelve_around',
  two_mains_eight_around: 'two_mains_eight_around',
  nine_mains_zero_pips: '3x3',
  sixteen_mains_zero_pips: '4x4',
  twentyfive_mains_zero_pips: '5x5',
  one_main_thirtythree_pips: '1:33',
  ac: 'ac',
};

export const layoutFromHostView = (v?: string): string =>
  (v && (HOST_VIEW[v] ?? (v.includes(':') || v.includes('x') ? v : undefined))) || '1:7';

export function extractAliasStrings(aliases?: PexConferenceConfig['aliases']): string[] {
  if (!Array.isArray(aliases)) return [];
  const out: string[] = [];
  for (const a of aliases) {
    if (typeof a === 'string') {
      const t = a.trim();
      if (t && !t.startsWith('/api/')) out.push(t);
    } else if (a && typeof a.alias === 'string' && a.alias.trim()) {
      out.push(a.alias.trim());
    }
  }
  return out;
}

export function mapParticipant(
  p: PexParticipant,
  conferenceId: string,
  nodeName: (ip?: string) => string,
  videoMuted: boolean,
): OpsParticipant {
  const direction = p.call_direction === 'out' ? 'out' : 'in';
  const remote = (direction === 'out' ? p.destination_alias : p.source_alias) || p.remote_address || p.display_name || '';
  const role: Role = p.role === 'chair' ? 'chair' : 'guest';
  const isApiNoMedia = (p.protocol ?? '').toLowerCase() === 'api' && (p.rx_bandwidth ?? 0) === 0 && (p.tx_bandwidth ?? 0) === 0;
  return {
    id: p.id,
    conferenceId,
    displayName: p.display_name || remote,
    alias: remote,
    protocol: mapProtocol(p.protocol),
    role,
    state: mapState(p.service_type),
    direction,
    audioMuted: !!p.is_muted,
    videoMuted: p.is_video_muted ?? videoMuted,
    presenting: !!p.is_presenting,
    isStreaming: !!p.is_streaming,
    connectTime: pexTime(p.connect_time),
    rxBitrate: Math.round(p.rx_bandwidth ?? 0),
    txBitrate: Math.round(p.tx_bandwidth ?? 0),
    packetLoss: qualityToLoss(p.call_quality),
    vendor: p.vendor ?? '',
    node: nodeName(p.media_node || p.signalling_node),
    // Lọc các phiên điều khiển nội bộ (pexip-ops-console, ops-control) + API-only bots không có media
    isControlSession: isInternalCallTag(p.call_tag) || isApiNoMedia,
  };
}

export const workerIp = (w: PexWorker): string => w.primary_ip ?? w.address ?? w.ip_address ?? '';

export function mapNode(w: PexWorker, resolvedIp?: string): ConferencingNode {
  const t = `${w.node_type ?? w.type ?? ''}`.toLowerCase();
  return {
    id: String(w.id),
    name: w.name,
    ip: resolvedIp || workerIp(w) || undefined,
    location: w.system_location ?? '',
    role: t.includes('prox') ? 'proxying' : 'transcoding',
    mediaLoad: Math.round(Number(w.media_load ?? 0)),
    maintenance: !!w.maintenance_mode,
  };
}

export function mapRegistration(r: PexRegistration, nodeName: (ip?: string) => string): Registration {
  const proto = mapProtocol(r.protocol);
  return {
    alias: r.alias,
    protocol: proto === 'h323' ? 'h323' : proto === 'webrtc' ? 'webrtc' : 'sip',
    displayName: r.username || r.alias,
    remoteAddress: r.remote_address ?? '',
    node: nodeName(r.node),
  };
}

export function mapDevice(d: PexDevice, registered: Map<string, Registration>): AddressEntry {
  const reg = registered.get(d.alias);
  const protocol: Protocol = reg?.protocol === 'h323' ? 'h323'
    : reg?.protocol === 'sip' ? 'sip'
    : d.enable_sip ? 'sip'
    : d.enable_h323 ? 'h323'
    : 'auto';
  return {
    id: `dev-${d.id}`,
    groupId: PEXIP_DEVICES_GROUP_ID,
    name: d.description?.trim() || d.username || d.alias,
    alias: d.alias,
    protocol,
    defaultRole: 'guest',
    source: 'pexip',
  };
}

function pickNumericField(o: Record<string, unknown>, keys: readonly string[]): number {
  for (const key of keys) {
    const raw = o[key];
    if (raw === undefined || raw === null || raw === '') continue;
    const val = Number(raw);
    if (Number.isFinite(val) && val >= 0) return val;
  }
  return 0;
}

const PORT_TOTAL_KEYS = ['port_total', 'total_ports', 'ports_total', 'video_total', 'concurrent_total'] as const;
const PORT_USED_KEYS = ['port_count', 'used_ports', 'ports_used', 'ports_in_use', 'video_count', 'concurrent_count'] as const;
const AUDIO_TOTAL_KEYS = ['audio_total', 'audio_ports_total'] as const;
const AUDIO_USED_KEYS = ['audio_count', 'audio_ports_used'] as const;

export function mapLicense(
  input: Record<string, unknown> | readonly Record<string, unknown>[] | null | undefined,
) {
  let rows: Record<string, unknown>[] = [];
  if (Array.isArray(input)) {
    rows = input.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'));
  } else if (input && typeof input === 'object') {
    const wrapped = (input as Record<string, unknown>).objects;
    if (Array.isArray(wrapped)) {
      rows = wrapped.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'));
    } else {
      rows = [input as Record<string, unknown>];
    }
  }

  let portsTotal = 0;
  let portsUsed = 0;
  let audioTotal = 0;
  let audioUsed = 0;
  for (const row of rows) {
    portsTotal += pickNumericField(row, PORT_TOTAL_KEYS);
    portsUsed += pickNumericField(row, PORT_USED_KEYS);
    audioTotal += pickNumericField(row, AUDIO_TOTAL_KEYS);
    audioUsed += pickNumericField(row, AUDIO_USED_KEYS);
  }
  return { portsTotal, portsUsed, audioTotal, audioUsed };
}
