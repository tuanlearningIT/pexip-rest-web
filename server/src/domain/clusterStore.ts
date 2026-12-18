// Kho trạng thái runtime trong bộ nhớ dùng chung giữa các Application Service của server.
// Chứa toàn bộ bản đồ cuộc họp, điểm cầu (live / pending / kept), cache cấu hình VMR, worker node.

import { normalizeEndpointAlias, PEXIP_DEVICES_GROUP_ID } from '../../../shared/constants.ts';
import type {
  AddressEntry,
  AddressGroup,
  Conference,
  ConferenceRecordingState,
  DialTarget,
  LicenseStatus,
  OpsParticipant,
  Platform,
  Protocol,
  Registration,
  Role,
} from '../../../shared/cluster.ts';
import { OpsError } from './errors.ts';
import {
  extractAliasStrings,
  mapNode,
  workerIp,
  type PexConferenceConfig,
  type PexParticipant,
  type PexWorker,
} from './pexipMapping.ts';

export const PLATFORM_ID = 'pexip';
export const DEVICES_GROUP: AddressGroup = { id: PEXIP_DEVICES_GROUP_ID, name: 'Thiết bị Pexip' };

export interface DialMeta {
  conferenceName: string;
  alias: string;
  protocol: Protocol;
  displayName: string;
  role: Role;
  dtmf?: string;
  source?: DialTarget['source'];
  callType?: 'video' | 'audio';
  createdAt: number;
  seen: boolean;
}

export interface TransferMark {
  id: string;
  alias: string;
  normAlias: string;
  targetAlias: string;
  at: number;
}

export interface ConfExtra {
  layout?: string;
  pins: (string | null)[];
  recording: ConferenceRecordingState | null;
}

export interface ClusterStoreInit {
  platformName: string;
  managementNode: string;
  fallbackNodes: string[];
  dialLocation: string;
}

export class ClusterRuntimeStore {
  platform: Platform;
  conferences = new Map<string, Conference>();
  confByName = new Map<string, Conference>();
  live = new Map<string, OpsParticipant>();
  livePex = new Map<string, PexParticipant>();
  kept = new Map<string, OpsParticipant>();
  pending = new Map<string, OpsParticipant>();
  dialMeta = new Map<string, DialMeta>();
  extras = new Map<string, ConfExtra>();
  videoMuted = new Set<string>();
  operatorDisconnected = new Set<string>();
  disconnectReasons = new Map<string, string>();
  recentlyTransferred = new Map<string, TransferMark>();
  recentlyTransferredByAlias = new Map<string, TransferMark>();
  registrations: Registration[] = [];
  devices: AddressEntry[] = [];
  devicesWarned = false;
  license: LicenseStatus = { portsTotal: 0, portsUsed: 0, audioTotal: 0, audioUsed: 0 };
  configCache = new Map<string, PexConferenceConfig>();
  configAt = 0;
  workers: PexWorker[] = [];
  workerIps = new Map<string, string>();
  workersAt = 0;
  slowStatusAt = 0;
  lastError = '';

  constructor(private readonly init: ClusterStoreInit) {
    this.platform = {
      id: PLATFORM_ID,
      name: init.platformName,
      managementNode: init.managementNode,
      version: '',
      connected: false,
      nodes: [],
    };
  }

  allParticipants(): OpsParticipant[] {
    return [...this.live.values(), ...this.pending.values(), ...this.kept.values()];
  }

  nodeName = (ip?: string): string => {
    if (!ip) return '';
    for (const [name, addr] of this.workerIps) if (addr === ip) return name;
    return ip;
  };

  extra(name: string): ConfExtra {
    let e = this.extras.get(name);
    if (!e) {
      e = { pins: [], recording: null };
      this.extras.set(name, e);
    }
    return e;
  }

  primaryAlias(cfg?: PexConferenceConfig): string | undefined {
    const aliases = extractAliasStrings(cfg?.aliases);
    return aliases.find((a) => !a.includes('##') && !a.includes('@')) ?? aliases[0];
  }

  /** Tìm cuộc họp đang hoạt động theo id, tên VMR hoặc bất kỳ alias nào (không phân biệt hoa/thường). */
  findConference(idOrAlias: string): Conference | undefined {
    const direct = this.conferences.get(idOrAlias) ?? this.confByName.get(idOrAlias);
    if (direct) return direct;
    const norm = idOrAlias.trim().toLowerCase();
    for (const c of this.conferences.values()) {
      if (c.alias.toLowerCase() === norm || c.name.toLowerCase() === norm) return c;
      const cfg = this.configCache.get(c.name);
      if (cfg && extractAliasStrings(cfg.aliases).some((a) => a.toLowerCase() === norm)) return c;
    }
    return undefined;
  }

  requireConference(idOrAlias: string): Conference {
    const c = this.findConference(idOrAlias);
    if (!c) throw new OpsError(`Cuộc họp "${idOrAlias}" hiện chưa hoạt động`);
    return c;
  }

  findConfigByAliasOrName(aliasOrName: string): PexConferenceConfig | undefined {
    const direct = this.configCache.get(aliasOrName);
    if (direct) return direct;
    const norm = aliasOrName.trim().toLowerCase();
    for (const cfg of this.configCache.values()) {
      if (cfg.name.toLowerCase() === norm) return cfg;
      if (extractAliasStrings(cfg.aliases).some((a) => a.toLowerCase() === norm)) return cfg;
    }
    return undefined;
  }

  resolveTransferTarget(idOrAliasOrName: string): {
    alias: string;
    name?: string;
    pin?: string;
    guestPin?: string;
    allowGuests?: boolean;
  } {
    const raw = idOrAliasOrName.trim();
    const active = this.findConference(raw);
    if (active) {
      const cfg = this.configCache.get(active.name);
      return {
        alias: active.alias,
        name: active.name,
        pin: cfg?.pin,
        guestPin: cfg?.guest_pin,
        allowGuests: cfg?.allow_guests,
      };
    }
    const cfg = this.findConfigByAliasOrName(raw);
    if (cfg) {
      return {
        alias: this.primaryAlias(cfg) ?? cfg.name,
        name: cfg.name,
        pin: cfg.pin,
        guestPin: cfg.guest_pin,
        allowGuests: cfg.allow_guests,
      };
    }
    return { alias: raw };
  }

  markTransferred(id: string, alias: string, targetAlias: string, now = Date.now()): void {
    const normAlias = normalizeEndpointAlias(alias);
    const mark: TransferMark = { id, alias, normAlias, targetAlias, at: now };
    if (id) this.recentlyTransferred.set(id, mark);
    if (normAlias) this.recentlyTransferredByAlias.set(normAlias, mark);
  }

  isRecentlyTransferred(id: string, alias?: string, now = Date.now(), maxAgeMs = 45_000): boolean {
    const byId = id ? this.recentlyTransferred.get(id) : undefined;
    if (byId && now - byId.at <= maxAgeMs) return true;
    const normAlias = normalizeEndpointAlias(alias);
    if (normAlias) {
      const byAlias = this.recentlyTransferredByAlias.get(normAlias);
      if (byAlias && now - byAlias.at <= maxAgeMs) return true;
    }
    return false;
  }

  pruneRecentlyTransferred(now = Date.now(), maxAgeMs = 45_000): void {
    for (const [id, mark] of this.recentlyTransferred) {
      if (now - mark.at > maxAgeMs) this.recentlyTransferred.delete(id);
    }
    for (const [alias, mark] of this.recentlyTransferredByAlias) {
      if (now - mark.at > maxAgeMs) this.recentlyTransferredByAlias.delete(alias);
    }
  }

  transcodingNodes(): PexWorker[] {
    return this.workers.filter((w) => {
      const n = mapNode(w);
      return !n.maintenance && n.role === 'transcoding';
    });
  }

  nodeForConference(c?: Conference): string {
    if (c) {
      for (const p of this.livePex.values()) {
        if (p.conference === c.name && (p.media_node || p.signalling_node)) return (p.media_node || p.signalling_node)!;
      }
    }
    const w = this.transcodingNodes()[0] ?? this.workers[0];
    const ip = w && (this.workerIps.get(w.name) ?? workerIp(w));
    if (ip) return ip;
    if (this.init.fallbackNodes.length > 0) return this.init.fallbackNodes[0];
    throw new Error('Không tìm thấy Conferencing Node nào đang hoạt động');
  }

  dialLocation(conferenceName?: string): string {
    if (this.init.dialLocation) return this.init.dialLocation;
    for (const p of this.livePex.values()) if (p.conference === conferenceName && p.system_location) return p.system_location;
    const loc = this.transcodingNodes()[0]?.system_location;
    if (!loc) throw new OpsError('Chưa xác định được system location để gọi ra (đặt PEXIP_DIAL_LOCATION)');
    return loc;
  }
}
