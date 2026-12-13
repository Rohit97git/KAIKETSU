import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Button } from 'primeng/button';
import { IconField } from 'primeng/iconfield';
import { InputIcon } from 'primeng/inputicon';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { TableLazyLoadEvent, TableModule } from 'primeng/table';
import { Tag } from 'primeng/tag';
import { catchError, debounceTime, distinctUntilChanged, map, of, switchMap, tap } from 'rxjs';
import { ApiError } from '../../core/api/api-error';
import { Pagination } from '../../core/api/api.models';
import { USER_STATUSES, User, UserStatus } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { NotifyService } from '../../core/ui/notify.service';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { StatusTagComponent } from '../../shared/components/status-tag.component';
import { UserAvatarComponent } from '../../shared/components/user-avatar.component';
import { HasPermissionDirective } from '../../shared/directives/has-permission.directive';
import { KaiDatePipe } from '../../shared/pipes/kai-date.pipe';
import { Role, RolesService } from '../roles/roles.service';
import { InviteUserDialog } from './invite-user.dialog';
import { UserListQuery, UsersService } from './users.service';

const PAGE_SIZE = 20;

@Component({
  selector: 'kai-user-list-page',
  imports: [
    FormsModule,
    RouterLink,
    Button,
    IconField,
    InputIcon,
    InputText,
    Select,
    TableModule,
    Tag,
    PageHeaderComponent,
    StatusTagComponent,
    UserAvatarComponent,
    HasPermissionDirective,
    KaiDatePipe,
    InviteUserDialog,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './user-list.page.html',
  styles: `
    .filters {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
      padding: 1rem 1.25rem;
      border-bottom: 1px solid var(--kai-border);
    }
    .filters__search {
      flex: 1 1 18rem;
    }
    .filters p-select {
      width: 12rem;
    }
    .person {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      min-width: 0;
    }
    .person__name {
      font-weight: 600;
      color: var(--p-text-color);
      text-decoration: none;
    }
    .person__name:hover {
      text-decoration: underline;
    }
    .roles {
      display: flex;
      flex-wrap: wrap;
      gap: 0.3rem;
    }
  `,
})
export class UserListPage {
  private readonly users = inject(UsersService);
  private readonly rolesService = inject(RolesService);
  private readonly auth = inject(AuthService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);

  protected readonly teamOnly = computed(() => this.auth.permissions()['users.read'] === 'team');
  protected readonly canFilterByRole = computed(() => this.auth.can('roles.read'));

  /** Optional ?status= query parameter (dashboard links), bound by the router. */
  readonly statusParam = input<string | undefined>(undefined, { alias: 'status' });

  // Filters and paging. Changing a filter goes back to page 1.
  protected readonly search = signal('');
  protected readonly status = linkedSignal<UserStatus | null>(() => {
    const param = this.statusParam();
    return USER_STATUSES.includes(param as UserStatus) ? (param as UserStatus) : null;
  });
  protected readonly role = signal<string | null>(null);
  protected readonly page = signal(1);
  protected readonly sort = signal('-createdAt');
  private readonly reloadCount = signal(0);

  private readonly debouncedSearch = toSignal(
    toObservable(this.search).pipe(
      debounceTime(300),
      map((text) => text.trim()),
      distinctUntilChanged(),
      tap(() => this.page.set(1)),
    ),
    { initialValue: '' },
  );

  private readonly query = computed<UserListQuery & { reload: number }>(() => ({
    search: this.debouncedSearch() || undefined,
    status: this.status() ?? undefined,
    role: this.role() ?? undefined,
    page: this.page(),
    limit: PAGE_SIZE,
    sort: this.sort(),
    reload: this.reloadCount(),
  }));

  protected readonly rows = signal<User[]>([]);
  protected readonly pagination = signal<Pagination>({ page: 1, limit: PAGE_SIZE, total: 0, totalPages: 0 });
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly roles = signal<Role[]>([]);
  protected readonly inviteOpen = signal(false);
  protected readonly hasFilters = computed(() => !!(this.debouncedSearch() || this.status() || this.role()));

  protected readonly statusOptions = USER_STATUSES.map((status) => ({ label: status, value: status }));
  protected readonly roleOptions = computed(() => this.roles().map((role) => ({ label: role.name, value: role.key })));
  protected readonly pageSize = PAGE_SIZE;

  constructor() {
    toObservable(this.query)
      .pipe(
        distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
        tap(() => {
          this.loading.set(true);
          this.error.set(null);
        }),
        switchMap(({ reload: _reload, ...query }) =>
          this.users.list(query).pipe(
            catchError((error: unknown) => {
              this.error.set(ApiError.from(error).userMessage);
              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((page) => {
        if (page) {
          this.rows.set(page.items);
          this.pagination.set(page.pagination);
        }
        this.loading.set(false);
      });

    if (this.auth.can('roles.read')) {
      this.rolesService.list().subscribe({ next: (roles) => this.roles.set(roles), error: () => this.roles.set([]) });
    }
  }

  /** Paging and sorting from the table. */
  protected onLazyLoad(event: TableLazyLoadEvent): void {
    const rows = event.rows ?? PAGE_SIZE;
    this.page.set(Math.floor((event.first ?? 0) / rows) + 1);
    const field = typeof event.sortField === 'string' ? event.sortField : null;
    if (field) this.sort.set(`${event.sortOrder === -1 ? '-' : ''}${field}`);
  }

  protected setStatus(status: UserStatus | null): void {
    this.status.set(status);
    this.page.set(1);
  }

  protected setRole(role: string | null): void {
    this.role.set(role);
    this.page.set(1);
  }

  protected clearFilters(): void {
    this.search.set('');
    this.setStatus(null);
    this.setRole(null);
  }

  protected reload(): void {
    this.reloadCount.update((count) => count + 1);
  }

  protected open(user: User): void {
    void this.router.navigate(['/users', user.id]);
  }

  protected onInvited(user: User): void {
    this.notify.success(`Invitation sent to ${user.email}.`, 'Invited');
    this.reload();
  }
}
