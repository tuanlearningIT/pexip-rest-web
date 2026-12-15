// Kho lưu trữ nghiệp vụ tập trung (danh bạ, khách mời, mẫu cuộc họp, lịch họp, branding, cài đặt).
// Lưu nguyên tử ra JSON (DATA_DIR/store.json) sau interface OpsRepository
// để có thể thay thế bằng PostgreSQL / SQLite mà không sửa tầng dịch vụ.

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { GUEST_GROUP_ID } from '../../../../shared/constants.ts';
import { atomicWriteJsonAsync, atomicWriteJsonSync } from '../../../../shared/node/fs.ts';
import type {
  AddressEntry,
  AddressGroup,
  BrandingConfig,
  ConferenceTemplate,
  OpsSettings,
  ScheduledMeeting,
} from '../../../../shared/cluster.ts';
import { config } from '../../config.ts';
import type { OpsRepository, StoreData } from '../../domain/ports.ts';

export type { OpsRepository, StoreData };

const DEFAULT_BRANDING: BrandingConfig = {
  appName: 'Pexip Ops Console',
  orgName: 'Trung tâm Điều hành Hội nghị Truyền hình',
  subtitle: 'Điều hành phòng họp đa luồng · Layout Pinning · Live Monitor · Dual-Stream Recording',
  accentColor: '#38BDF8',
  logoUrl: '',
  backgroundUrl: '',
  defaultIvrThemeId: null,
};

const initial: StoreData = {
  settings: { retentionMinutes: 30 },
  branding: { ...DEFAULT_BRANDING },
  addressGroups: [{ id: GUEST_GROUP_ID, name: 'Khách mời' }],
  addressEntries: [],
  templates: [],
  schedules: [],
};

export class JsonFileRepository implements OpsRepository {
  private file: string;
  private data: StoreData;
  private writeChain: Promise<void> = Promise.resolve();
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private dirty = false;
  private flushDelayMs: number;

  constructor(filePath = join(config.dataDir, 'store.json'), flushDelayMs = 120) {
    this.file = filePath;
    this.flushDelayMs = Math.max(0, flushDelayMs);
    mkdirSync(join(this.file, '..'), { recursive: true });
    let existed = false;
    if (existsSync(this.file)) {
      existed = true;
      const parsed = JSON.parse(readFileSync(this.file, 'utf8')) as Partial<StoreData>;
      this.data = {
        ...structuredClone(initial),
        ...parsed,
        settings: { ...initial.settings, ...(parsed.settings ?? {}) },
        branding: { ...DEFAULT_BRANDING, ...(parsed.branding ?? {}) },
        addressGroups: Array.isArray(parsed.addressGroups) ? parsed.addressGroups : structuredClone(initial.addressGroups),
        addressEntries: Array.isArray(parsed.addressEntries) ? parsed.addressEntries : [],
        templates: Array.isArray(parsed.templates) ? parsed.templates : [],
        schedules: Array.isArray(parsed.schedules) ? parsed.schedules : [],
      };
    } else {
      this.data = structuredClone(initial);
    }
    if (!this.data.addressGroups.some((g) => g.id === GUEST_GROUP_ID)) {
      this.data.addressGroups.unshift({ id: GUEST_GROUP_ID, name: 'Khách mời' });
    }
    if (!existed) {
      atomicWriteJsonSync(this.file, this.data);
    } else {
      this.flush();
    }
  }

  private enqueueWrite() {
    if (!this.dirty) return;
    this.dirty = false;
    const snapshot = structuredClone(this.data);
    this.writeChain = this.writeChain
      .then(() => atomicWriteJsonAsync(this.file, snapshot))
      .catch((err) => {
        console.error('[store] Lỗi ghi store.json:', (err as Error).message);
      });
  }

  private flush() {
    this.dirty = true;
    if (this.flushDelayMs === 0) {
      this.enqueueWrite();
      return;
    }
    if (this.flushTimer !== null) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      this.enqueueWrite();
    }, this.flushDelayMs);
    this.flushTimer.unref?.();
  }

  async waitForPendingWrites(): Promise<void> {
    if (this.flushTimer !== null) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    this.enqueueWrite();
    await this.writeChain;
  }

  read(): StoreData {
    return structuredClone(this.data);
  }

  saveSettings(s: OpsSettings) {
    this.data.settings = { ...s };
    this.flush();
  }

  saveBranding(b: BrandingConfig): BrandingConfig {
    this.data.branding = { ...DEFAULT_BRANDING, ...this.data.branding, ...b };
    this.flush();
    return structuredClone(this.data.branding);
  }

  upsertGroup(g: AddressGroup): AddressGroup {
    const group: AddressGroup = {
      id: g.id || `g-${randomUUID().slice(0, 8)}`,
      name: g.name.trim(),
    };
    const idx = this.data.addressGroups.findIndex((x) => x.id === group.id);
    if (idx >= 0) this.data.addressGroups[idx] = group;
    else this.data.addressGroups.push(group);
    this.flush();
    return structuredClone(group);
  }

  deleteGroup(id: string): boolean {
    if (id === GUEST_GROUP_ID) return false;
    const target = this.data.addressGroups.find((g) => g.id === id);
    if (!target) return false;
    this.data.addressGroups = this.data.addressGroups.filter((g) => g.id !== id);
    for (const entry of this.data.addressEntries) {
      if (entry.groupId === id) {
        entry.groupId = GUEST_GROUP_ID;
        entry.source = 'guest';
      }
    }
    this.flush();
    return true;
  }

  upsertAddress(e: AddressEntry): AddressEntry {
    const entry: AddressEntry = { ...e, id: e.id || randomUUID() };
    const i = this.data.addressEntries.findIndex((x) => x.id === entry.id);
    if (i >= 0) this.data.addressEntries[i] = entry;
    else this.data.addressEntries.push(entry);
    this.flush();
    return structuredClone(entry);
  }

  deleteAddress(id: string): boolean {
    const before = this.data.addressEntries.length;
    this.data.addressEntries = this.data.addressEntries.filter((x) => x.id !== id);
    if (this.data.addressEntries.length === before) return false;
    for (const tpl of this.data.templates) {
      tpl.participantIds = tpl.participantIds.filter((pid) => pid !== id);
    }
    this.flush();
    return true;
  }

  upsertTemplate(t: ConferenceTemplate): ConferenceTemplate {
    const tpl: ConferenceTemplate = { ...t, id: t.id || `tpl-${randomUUID().slice(0, 8)}`, updatedAt: Date.now() };
    const i = this.data.templates.findIndex((x) => x.id === tpl.id);
    if (i >= 0) this.data.templates[i] = tpl;
    else this.data.templates.push(tpl);
    this.flush();
    return structuredClone(tpl);
  }

  deleteTemplate(id: string): boolean {
    const before = this.data.templates.length;
    this.data.templates = this.data.templates.filter((x) => x.id !== id);
    if (this.data.templates.length === before) return false;
    this.flush();
    return true;
  }

  listSchedules(): ScheduledMeeting[] {
    return structuredClone(this.data.schedules);
  }

  upsertSchedule(s: ScheduledMeeting): ScheduledMeeting {
    const item: ScheduledMeeting = { ...s, id: s.id || `sch-${randomUUID().slice(0, 8)}` };
    const i = this.data.schedules.findIndex((x) => x.id === item.id);
    if (i >= 0) this.data.schedules[i] = item;
    else this.data.schedules.push(item);
    this.flush();
    return structuredClone(item);
  }

  deleteSchedule(id: string): boolean {
    const before = this.data.schedules.length;
    this.data.schedules = this.data.schedules.filter((x) => x.id !== id);
    if (this.data.schedules.length === before) return false;
    this.flush();
    return true;
  }
}
