// Bộ phát sự kiện WebSocket theo cơ chế diff (chỉ đẩy khi payload thay đổi) và thông báo Alert.

import { randomUUID } from 'node:crypto';
import type { Alert, ServerEvent } from '../../../shared/cluster.ts';

export class DiffEmitter {
  private sink: (e: ServerEvent) => void = () => {};
  private lastSent = new Map<string, string>();

  setSink(fn: (e: ServerEvent) => void) {
    this.sink = fn;
  }

  emit(e: ServerEvent) {
    this.sink(e);
  }

  hasChanged(key: string, value: unknown): boolean {
    const json = JSON.stringify(value);
    if (value !== null && this.lastSent.get(key) === json) return false;
    if (value === null) this.lastSent.delete(key);
    else this.lastSent.set(key, json);
    return true;
  }

  sendDiff(e: ServerEvent, key: string, value: unknown) {
    if (!this.hasChanged(key, value)) return;
    this.sink(e);
  }

  deleteKey(key: string) {
    this.lastSent.delete(key);
  }

  keys(): string[] {
    return [...this.lastSent.keys()];
  }

  alert(level: Alert['level'], text: string, extra: Partial<Alert> = {}) {
    this.sink({ type: 'alert', alert: { id: randomUUID(), time: Date.now(), level, text, ...extra } });
  }
}
