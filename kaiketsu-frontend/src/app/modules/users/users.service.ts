import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Page, PageQuery } from '../../core/api/api.models';
import { ApiService } from '../../core/api/api.service';
import { User, UserStatus } from '../../core/auth/auth.models';

export interface UserListQuery extends PageQuery {
  search?: string;
  status?: UserStatus;
  /** Role key, e.g. "MANAGER". */
  role?: string;
  /** Manager's user id: their direct reports. */
  manager?: string;
}

export interface InviteUserRequest {
  firstName: string;
  lastName: string;
  email: string;
  roleIds: string[];
  managerId?: string;
}

/** /api/v1/users. Every call is permission- and scope-checked by the backend. */
@Injectable({ providedIn: 'root' })
export class UsersService {
  private readonly api = inject(ApiService);

  list(query: UserListQuery = {}): Observable<Page<User>> {
    return this.api.getPage<User>('/users', { ...query });
  }

  /** Total count for a filter, without fetching the rows. */
  count(query: Omit<UserListQuery, 'page' | 'limit'> = {}): Observable<number> {
    return this.list({ ...query, limit: 1 }).pipe(map((page) => page.pagination.total));
  }

  get(id: string): Observable<User> {
    return this.api.get<User>(`/users/${id}`);
  }

  updateProfile(id: string, changes: { firstName?: string; lastName?: string }): Observable<User> {
    return this.api.patch<User>(`/users/${id}`, changes).pipe(map((res) => res.data));
  }

  invite(request: InviteUserRequest): Observable<User> {
    return this.api.post<User>('/users/invite', request).pipe(map((res) => res.data));
  }

  resendInvite(id: string): Observable<void> {
    return this.api.post<null>(`/users/${id}/resend-invite`).pipe(map(() => undefined));
  }

  updateStatus(id: string, status: Exclude<UserStatus, 'Invited'>): Observable<User> {
    return this.api.patch<User>(`/users/${id}/status`, { status }).pipe(map((res) => res.data));
  }

  updateRoles(id: string, roleIds: string[]): Observable<User> {
    return this.api.put<User>(`/users/${id}/roles`, { roleIds }).pipe(map((res) => res.data));
  }

  updateManager(id: string, managerId: string | null): Observable<User> {
    return this.api.patch<User>(`/users/${id}/manager`, { managerId }).pipe(map((res) => res.data));
  }

  archive(id: string): Observable<void> {
    return this.api.delete<null>(`/users/${id}`).pipe(map(() => undefined));
  }
}
