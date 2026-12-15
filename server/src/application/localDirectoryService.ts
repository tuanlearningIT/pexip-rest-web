// Dịch vụ quản lý dữ liệu nội bộ (Settings, Branding + Logo, Danh bạ, Mẫu cuộc họp) kèm phát sự kiện WS.

import { GUEST_GROUP_ID, PEXIP_DEVICES_GROUP_ID } from '../../../shared/constants.ts';
import type {
  AddressEntry,
  AddressGroup,
  BrandingConfig,
  ConferenceTemplate,
  OpsSettings,
} from '../../../shared/cluster.ts';
import { DEVICES_GROUP } from '../domain/clusterStore.ts';
import type { DiffEmitter } from '../domain/diffEmitter.ts';
import { OpsError } from '../domain/errors.ts';
import type { BrandingLogoStore, OpsRepository } from '../domain/ports.ts';

export class LocalDirectoryService {
  constructor(
    private readonly repo: OpsRepository,
    private readonly emitter: DiffEmitter,
    private readonly logoStore: BrandingLogoStore,
  ) {}

  saveSettings(s: OpsSettings) {
    const n = Math.round(Number(s.retentionMinutes));
    if (!Number.isFinite(n) || n < 0 || n > 1440) throw new OpsError('retentionMinutes phải từ 0 đến 1440');
    this.repo.saveSettings({ retentionMinutes: n });
    this.emitter.emit({ type: 'settings', settings: { retentionMinutes: n } });
  }

  saveBranding(b: BrandingConfig): BrandingConfig {
    const saved = this.repo.saveBranding(b);
    this.emitter.emit({ type: 'branding', branding: saved });
    return saved;
  }

  getBranding(): BrandingConfig {
    return this.repo.read().branding;
  }

  resolveBrandingLogoPath(filename: string): string | null {
    return this.logoStore.resolveLogoPath(filename);
  }

  updateBrandingFromPayload(body: Record<string, unknown>): BrandingConfig {
    const current = this.getBranding();
    let logoUrl = current.logoUrl;
    if (typeof body.logoUrl === 'string') {
      const trimmed = body.logoUrl.trim();
      if (trimmed === '' || trimmed.startsWith('/api/branding/logo/')) {
        logoUrl = trimmed;
      } else {
        let parsed: URL;
        try {
          parsed = new URL(trimmed);
        } catch {
          throw new OpsError('URL logo không hợp lệ');
        }
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          throw new OpsError('URL logo chỉ hỗ trợ http:// hoặc https://');
        }
        logoUrl = trimmed;
      }
    }
    if (typeof body.logoDataUrl === 'string' && body.logoDataUrl.startsWith('data:image/')) {
      logoUrl = this.logoStore.saveLogoDataUrl(body.logoDataUrl);
    }

    let backgroundUrl = current.backgroundUrl ?? '';
    if (typeof body.backgroundUrl === 'string') {
      const trimmedBg = body.backgroundUrl.trim();
      if (trimmedBg === '' || trimmedBg.startsWith('/api/branding/logo/')) {
        backgroundUrl = trimmedBg;
      } else {
        let parsedBg: URL;
        try {
          parsedBg = new URL(trimmedBg);
        } catch {
          throw new OpsError('URL hình nền không hợp lệ');
        }
        if (parsedBg.protocol !== 'http:' && parsedBg.protocol !== 'https:') {
          throw new OpsError('URL hình nền chỉ hỗ trợ http:// hoặc https://');
        }
        backgroundUrl = trimmedBg;
      }
    }
    if (
      typeof body.backgroundDataUrl === 'string' &&
      body.backgroundDataUrl.startsWith('data:image/') &&
      this.logoStore.saveBackgroundDataUrl
    ) {
      backgroundUrl = this.logoStore.saveBackgroundDataUrl(body.backgroundDataUrl);
    }

    return this.saveBranding({
      appName: typeof body.appName === 'string' && body.appName.trim() ? body.appName.trim().slice(0, 80) : current.appName,
      orgName: typeof body.orgName === 'string' ? body.orgName.trim().slice(0, 100) : current.orgName,
      subtitle: typeof body.subtitle === 'string' ? body.subtitle.trim().slice(0, 160) : current.subtitle,
      accentColor: typeof body.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.accentColor) ? body.accentColor : current.accentColor,
      logoUrl,
      backgroundUrl,
      defaultIvrThemeId:
        body.defaultIvrThemeId !== undefined
          ? (body.defaultIvrThemeId ? Number(body.defaultIvrThemeId) : null)
          : current.defaultIvrThemeId,
    });
  }

  upsertAddressGroup(g: AddressGroup): AddressGroup {
    const trimmedName = g.name.trim();
    if (!trimmedName) throw new OpsError('Tên nhóm danh bạ không được trống');
    const id = g.id?.trim() ?? '';
    if (id === PEXIP_DEVICES_GROUP_ID) {
      throw new OpsError('Nhóm Thiết bị Pexip được đồng bộ tự động (chỉ đọc)');
    }

    const saved = this.repo.upsertGroup({
      id,
      name: trimmedName,
    });
    this.emitter.emit({ type: 'address_groups', groups: [...this.repo.read().addressGroups, DEVICES_GROUP] });
    return saved;
  }

  deleteAddressGroup(id: string) {
    if (id === GUEST_GROUP_ID || id === PEXIP_DEVICES_GROUP_ID) {
      throw new OpsError('Không thể xóa nhóm hệ thống mặc định');
    }
    const beforeSnapshot = this.repo.read();
    const affectedEntryIds = new Set(
      beforeSnapshot.addressEntries.filter((entry) => entry.groupId === id).map((entry) => entry.id),
    );
    if (!this.repo.deleteGroup(id)) throw new OpsError('Không thể xóa nhóm này');
    const afterSnapshot = this.repo.read();
    this.emitter.emit({ type: 'address_groups', groups: [...afterSnapshot.addressGroups, DEVICES_GROUP] });
    if (affectedEntryIds.size > 0) {
      for (const entry of afterSnapshot.addressEntries) {
        if (affectedEntryIds.has(entry.id)) {
          this.emitter.emit({ type: 'address_upsert', entry });
        }
      }
    }
  }

  upsertAddressEntry(e: AddressEntry): AddressEntry {
    if (!e.name.trim() || !e.alias.trim()) throw new OpsError('Thiếu tên hoặc địa chỉ đầu cuối');
    if (e.groupId === PEXIP_DEVICES_GROUP_ID) {
      throw new OpsError('Không thể lưu mục vào nhóm Thiết bị Pexip (chỉ đọc)');
    }
    const saved = this.repo.upsertAddress(e);
    this.emitter.emit({ type: 'address_upsert', entry: saved });
    return saved;
  }

  deleteAddressEntry(id: string) {
    if (!this.repo.deleteAddress(id)) throw new OpsError('Không tìm thấy mục danh bạ để xóa');
    this.emitter.emit({ type: 'address_remove', id });
  }

  listTemplates(): ConferenceTemplate[] {
    return this.repo.read().templates;
  }

  upsertTemplate(t: ConferenceTemplate): ConferenceTemplate {
    if (!t.name.trim() || !t.vmrAlias.trim()) throw new OpsError('Thiếu tên mẫu hoặc alias VMR');
    const saved = this.repo.upsertTemplate(t);
    this.emitter.emit({ type: 'templates', templates: this.repo.read().templates });
    return saved;
  }

  deleteTemplate(id: string) {
    if (!this.repo.deleteTemplate(id)) throw new OpsError('Không tìm thấy mẫu cuộc họp');
    this.emitter.emit({ type: 'templates', templates: this.repo.read().templates });
  }
}
