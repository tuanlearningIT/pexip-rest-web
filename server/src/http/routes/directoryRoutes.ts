// Nhóm route quản trị Danh bạ, Mẫu cuộc họp dùng chung và Branding.

import type { AddressEntry, ConferenceTemplate, Protocol } from '../../../../shared/cluster.ts';
import { audit } from '../../application/auditService.ts';
import type { OpsState } from '../../application/opsState.ts';
import type { ApiRouter } from '../router.ts';
import { PROTOCOLS } from '../validators.ts';

export function registerDirectoryRoutes(router: ApiRouter, state: OpsState) {
  router.route('POST', '/api/address-groups', 'console', (c) => {
    const g = state.upsertAddressGroup({
      id: typeof c.body.id === 'string' ? c.body.id : '',
      name: String(c.body.name ?? ''),
    });
    audit({ user: c.user!.username, action: 'addressbook.group_save', target: g.name, ip: c.ip });
    return g;
  });

  router.route('DELETE', '/api/address-groups/:id', 'console', (c) => {
    state.deleteAddressGroup(c.params.id);
    audit({ user: c.user!.username, action: 'addressbook.group_delete', target: c.params.id, ip: c.ip });
    return { ok: true };
  });

  router.route('POST', '/api/address-entries', 'console', (c) => {
    const proto = PROTOCOLS.includes(c.body.protocol as Protocol) ? (c.body.protocol as Protocol) : 'sip';
    const entry: AddressEntry = {
      id: typeof c.body.id === 'string' ? c.body.id : '',
      groupId: typeof c.body.groupId === 'string' ? c.body.groupId : 'g-guest',
      name: String(c.body.name ?? ''),
      alias: String(c.body.alias ?? ''),
      protocol: proto,
      defaultRole: c.body.defaultRole === 'chair' ? 'chair' : 'guest',
      source: c.body.source === 'guest' ? 'guest' : 'local',
      dtmf: typeof c.body.dtmf === 'string' && c.body.dtmf ? c.body.dtmf : undefined,
    };
    const saved = state.upsertAddressEntry(entry);
    audit({ user: c.user!.username, action: 'addressbook.entry_save', target: saved.name, detail: saved.alias, ip: c.ip });
    return saved;
  });

  router.route('DELETE', '/api/address-entries/:id', 'console', (c) => {
    state.deleteAddressEntry(c.params.id);
    audit({ user: c.user!.username, action: 'addressbook.entry_delete', target: c.params.id, ip: c.ip });
    return { ok: true };
  });

  router.route('GET', '/api/templates', 'console', () => state.listTemplates());

  router.route('POST', '/api/templates', 'console', (c) => {
    const tpl: ConferenceTemplate = {
      id: typeof c.body.id === 'string' ? c.body.id : '',
      name: String(c.body.name ?? ''),
      vmrAlias: String(c.body.vmrAlias ?? ''),
      layout: typeof c.body.layout === 'string' && c.body.layout ? c.body.layout : '1:7',
      pinnedSlotMap:
        c.body.pinnedSlotMap && typeof c.body.pinnedSlotMap === 'object'
          ? (c.body.pinnedSlotMap as Record<number, string>)
          : undefined,
      bannerText: typeof c.body.bannerText === 'string' ? c.body.bannerText : undefined,
      clockPayload:
        c.body.clockPayload && typeof c.body.clockPayload === 'object'
          ? (c.body.clockPayload as Record<string, unknown>)
          : null,
      participantIds: Array.isArray(c.body.participantIds) ? (c.body.participantIds as string[]) : [],
      record: Boolean(c.body.record),
    };
    const saved = state.upsertTemplate(tpl);
    audit({ user: c.user!.username, action: 'template.save', target: saved.name, detail: saved.vmrAlias, ip: c.ip });
    return saved;
  });

  router.route('DELETE', '/api/templates/:id', 'console', (c) => {
    state.deleteTemplate(c.params.id);
    audit({ user: c.user!.username, action: 'template.delete', target: c.params.id, ip: c.ip });
    return { ok: true };
  });

  router.route('GET', '/api/branding', null, () => state.getBranding());

  router.route('PATCH', '/api/branding', 'admin', (c) => {
    const saved = state.updateBrandingFromPayload(c.body);
    audit({ user: c.user!.username, action: 'branding.update', target: saved.appName, ip: c.ip });
    return saved;
  });
}
