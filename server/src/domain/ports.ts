// Các Port (interface) của tầng Domain theo kiến trúc Hexagonal.

import type {
  AddressEntry,
  AddressGroup,
  BrandingConfig,
  ConferenceTemplate,
  OpsSettings,
  ScheduledMeeting,
} from '../../../shared/cluster.ts';

export interface StoreData {
  settings: OpsSettings;
  branding: BrandingConfig;
  addressGroups: AddressGroup[];
  addressEntries: AddressEntry[];
  templates: ConferenceTemplate[];
  schedules: ScheduledMeeting[];
}

export interface OpsRepository {
  read(): StoreData;
  saveSettings(s: OpsSettings): void;
  saveBranding(b: BrandingConfig): BrandingConfig;
  upsertGroup(g: AddressGroup): AddressGroup;
  deleteGroup(id: string): boolean;
  upsertAddress(e: AddressEntry): AddressEntry;
  deleteAddress(id: string): boolean;
  upsertTemplate(t: ConferenceTemplate): ConferenceTemplate;
  deleteTemplate(id: string): boolean;
  listSchedules(): ScheduledMeeting[];
  upsertSchedule(s: ScheduledMeeting): ScheduledMeeting;
  deleteSchedule(id: string): boolean;
}

export interface BrandingLogoStore {
  saveLogoDataUrl(dataUrl: string): string;
  saveBackgroundDataUrl?(dataUrl: string): string;
  resolveLogoPath(filename: string): string | null;
}
