// Cổng Application cho Audit Log để tầng HTTP không import trực tiếp infra/storage.

export { audit, flushAudit, readAudit, type AuditQuery } from '../infra/storage/auditLog.ts';
