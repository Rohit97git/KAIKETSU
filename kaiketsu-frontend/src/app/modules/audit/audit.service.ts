import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { Page, PageQuery } from '../../core/api/api.models';
import { ApiService } from '../../core/api/api.service';

export interface AuditEntry {
  id: string;
  /** e.g. "user.status.changed" */
  action: string;
  entityType: string;
  entityId: string | null;
  /** User id of who did it; null for system actions. */
  actor: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  requestId: string | null;
  ip: string | null;
  createdAt: string;
}

export interface AuditQuery extends PageQuery {
  /** Prefix match: "user." finds every user action. */
  action?: string;
  entityType?: string;
  entityId?: string;
  actor?: string;
  from?: Date;
  to?: Date;
}

/** /api/v1/audit-logs: append-only, read-only. */
@Injectable({ providedIn: 'root' })
export class AuditService {
  private readonly api = inject(ApiService);

  list(query: AuditQuery = {}): Observable<Page<AuditEntry>> {
    return this.api.getPage<AuditEntry>('/audit-logs', { ...query });
  }
}

/** Plain-language labels for the actions the backend records. */
export const AUDIT_ACTION_LABELS: Record<string, string> = {
  'company.registered': 'Company registered',
  'company.updated': 'Company updated',
  'department.created': 'Department created',
  'department.updated': 'Department updated',
  'user.invited': 'User invited',
  'user.invite.resent': 'Invitation re-sent',
  'user.invite.accepted': 'Invitation accepted',
  'user.updated': 'Profile updated',
  'user.status.changed': 'Status changed',
  'user.roles.changed': 'Roles changed',
  'user.manager.changed': 'Manager changed',
  'user.archived': 'User archived',
  'role.created': 'Role created',
  'role.updated': 'Role updated',
  'role.deleted': 'Role deleted',
  'auth.password.changed': 'Password changed',
  'auth.password.reset': 'Password reset',
  'auth.logout_all': 'Signed out everywhere',
  'auth.refresh_token.reuse_detected': 'Session token reuse blocked',
};

export const auditActionLabel = (action: string): string =>
  AUDIT_ACTION_LABELS[action] ??
  action
    .split('.')
    .map((part) => part.replace(/_/g, ' '))
    .join(' › ');
