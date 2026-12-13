import { Injectable, inject } from '@angular/core';
import { Observable, map, shareReplay } from 'rxjs';
import { ApiService } from '../../core/api/api.service';
import { Permission, Scope } from '../../core/auth/auth.models';

export interface PermissionDefinition {
  key: Permission;
  description: string;
  scopes: Scope[];
}

export interface Role {
  id: string;
  key: string;
  name: string;
  description: string;
  /** Grants: "<permission>:<scope>", e.g. "users.read:team". */
  permissions: string[];
  isSystem: boolean;
  userCount?: number;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface RoleInput {
  name: string;
  description?: string;
  permissions: string[];
}

/** /api/v1/roles and /api/v1/permissions. */
@Injectable({ providedIn: 'root' })
export class RolesService {
  private readonly api = inject(ApiService);

  // The permission catalog is fixed per deployment, so fetch it once.
  private readonly catalog$ = this.api.get<PermissionDefinition[]>('/permissions').pipe(shareReplay({ bufferSize: 1, refCount: false }));

  permissions(): Observable<PermissionDefinition[]> {
    return this.catalog$;
  }

  list(): Observable<Role[]> {
    return this.api.get<Role[]>('/roles');
  }

  get(id: string): Observable<Role> {
    return this.api.get<Role>(`/roles/${id}`);
  }

  create(input: RoleInput & { key: string }): Observable<Role> {
    return this.api.post<Role>('/roles', input).pipe(map((res) => res.data));
  }

  /** `version` is the one last read: a stale version gets 409 CONCURRENT_MODIFICATION. */
  update(id: string, version: number, input: Partial<RoleInput>): Observable<Role> {
    return this.api.patch<Role>(`/roles/${id}`, { version, ...input }).pipe(map((res) => res.data));
  }

  delete(id: string): Observable<void> {
    return this.api.delete<null>(`/roles/${id}`).pipe(map(() => undefined));
  }
}

/** ["users.read:team", ...] -> { "users.read": "team", ... } */
export const grantsToMap = (grants: string[]): Partial<Record<Permission, Scope>> => {
  const map: Partial<Record<Permission, Scope>> = {};
  for (const grant of grants) {
    const [permission, scope] = grant.split(':') as [Permission, Scope];
    map[permission] = scope;
  }
  return map;
};

export const mapToGrants = (map: Partial<Record<Permission, Scope | null>>): string[] =>
  Object.entries(map)
    .filter(([, scope]) => !!scope)
    .map(([permission, scope]) => `${permission}:${scope}`)
    .sort();
