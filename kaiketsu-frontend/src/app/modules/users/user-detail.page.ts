import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MenuItem } from 'primeng/api';
import { Button } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Menu } from 'primeng/menu';
import { MultiSelect } from 'primeng/multiselect';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { Observable } from 'rxjs';
import { ApiError, ErrorCodes } from '../../core/api/api-error';
import { User, UserStatus, coversGrants } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { NotifyService } from '../../core/ui/notify.service';
import { FieldErrorComponent } from '../../shared/components/field-error.component';
import { StatusTagComponent } from '../../shared/components/status-tag.component';
import { UserAvatarComponent } from '../../shared/components/user-avatar.component';
import { UserPickerComponent } from '../../shared/components/user-picker.component';
import { applyServerErrors } from '../../shared/forms/server-errors';
import { KaiDatePipe } from '../../shared/pipes/kai-date.pipe';
import { AuditEntry, AuditService, auditActionLabel } from '../audit/audit.service';
import { Role, RolesService } from '../roles/roles.service';
import { UsersService } from './users.service';

type ManagedStatus = Exclude<UserStatus, 'Invited'>;

const STATUS_ACTIONS: { status: ManagedStatus; label: string; icon: string; confirm: string }[] = [
  { status: 'Active', label: 'Reactivate', icon: 'pi pi-check-circle', confirm: 'They will be able to sign in again.' },
  { status: 'Inactive', label: 'Deactivate', icon: 'pi pi-pause-circle', confirm: 'They will be signed out everywhere and cannot sign in until reactivated.' },
  { status: 'Suspended', label: 'Suspend', icon: 'pi pi-ban', confirm: 'They will be signed out everywhere immediately and cannot sign in until reactivated.' },
  { status: 'Left', label: 'Mark as left', icon: 'pi pi-sign-out', confirm: 'They will be signed out everywhere. Use this when someone leaves the company.' },
];

@Component({
  selector: 'kai-user-detail-page',
  imports: [
    FormsModule,
    ReactiveFormsModule,
    RouterLink,
    Button,
    InputText,
    Menu,
    MultiSelect,
    Skeleton,
    Tag,
    FieldErrorComponent,
    StatusTagComponent,
    UserAvatarComponent,
    UserPickerComponent,
    KaiDatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './user-detail.page.html',
  styleUrl: './user-detail.page.scss',
})
export class UserDetailPage {
  private readonly users = inject(UsersService);
  private readonly rolesService = inject(RolesService);
  private readonly auditService = inject(AuditService);
  private readonly auth = inject(AuthService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);

  /** Route parameter. */
  readonly id = input.required<string>();

  protected readonly user = signal<User | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly manager = signal<User | null>(null);
  protected readonly managerHidden = signal(false);
  protected readonly roles = signal<Role[]>([]);
  protected readonly history = signal<AuditEntry[]>([]);
  protected readonly busy = signal<string | null>(null);

  protected readonly editingProfile = signal(false);
  protected readonly editingRoles = signal(false);
  protected readonly editingManager = signal(false);
  protected readonly selectedRoleIds = signal<string[]>([]);
  protected readonly selectedManager = signal<User | null>(null);

  protected readonly profileForm = inject(NonNullableFormBuilder).group({
    firstName: ['', [Validators.required, Validators.maxLength(50)]],
    lastName: ['', [Validators.required, Validators.maxLength(50)]],
  });

  protected readonly isSelf = computed(() => this.user()?.id === this.auth.user()?.id);
  protected readonly canManage = computed(() => this.auth.can('users.manage', 'company') && !this.isSelf());
  protected readonly canEditProfile = computed(() => {
    const user = this.user();
    const scope = this.auth.permissions()['users.update'];
    if (!user || !scope) return false;
    if (scope === 'company' || this.isSelf()) return true;
    return scope === 'team' && user.manager === this.auth.user()?.id;
  });
  protected readonly canResendInvite = computed(() => this.user()?.status === 'Invited' && this.auth.can('users.invite', 'company'));
  protected readonly canReadAudit = computed(() => this.auth.can('audit.read', 'company'));

  protected readonly roleOptions = computed(() =>
    this.roles().map((role) => ({
      label: role.name,
      value: role.id,
      disabled: !coversGrants(this.auth.permissions(), role.permissions),
    })),
  );

  protected readonly statusMenu = computed<MenuItem[]>(() => {
    const user = this.user();
    if (!user) return [];
    return STATUS_ACTIONS.filter(
      (action) => action.status !== user.status && !(user.status === 'Invited' && action.status === 'Active'),
    ).map((action) => ({
      label: action.label,
      icon: action.icon,
      command: () => void this.changeStatus(action.status, action.label, action.confirm),
    }));
  });

  protected readonly actionLabel = auditActionLabel;

  constructor() {
    // Reload when the route id changes (and only then).
    effect(() => {
      const id = this.id();
      untracked(() => this.load(id));
    });
  }

  protected load(id: string): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.users.get(id).subscribe({
      next: (user) => {
        this.setUser(user);
        this.loading.set(false);
        this.loadHistory(user.id);
      },
      error: (error: unknown) => {
        const apiError = ApiError.from(error);
        this.loadError.set(apiError.is(ErrorCodes.NOT_FOUND) ? 'This person does not exist, or is not visible to you.' : apiError.userMessage);
        this.loading.set(false);
      },
    });

    if (this.auth.can('roles.read') && this.auth.can('users.manage', 'company')) {
      this.rolesService.list().subscribe({ next: (roles) => this.roles.set(roles), error: () => undefined });
    }
  }

  // Profile ---------------------------------------------------------------------

  protected startEditProfile(): void {
    const user = this.user()!;
    this.profileForm.reset({ firstName: user.firstName, lastName: user.lastName });
    this.editingProfile.set(true);
  }

  protected saveProfile(): void {
    if (this.profileForm.invalid) {
      this.profileForm.markAllAsTouched();
      return;
    }
    const user = this.user()!;
    this.run('profile', this.users.updateProfile(user.id, this.profileForm.getRawValue()), 'Profile updated.', () =>
      this.editingProfile.set(false),
    ).catch((error: unknown) => {
      // Field errors show next to the fields; anything else as a toast.
      const unmatched = applyServerErrors(this.profileForm, error);
      const hasFieldErrors = ApiError.from(error).details.length > 0;
      if (!hasFieldErrors || unmatched.length) this.notify.error(error, 'Could not update the profile');
    });
  }

  // Roles -----------------------------------------------------------------------

  protected startEditRoles(): void {
    this.selectedRoleIds.set(this.user()!.roles.map((role) => role.id));
    this.editingRoles.set(true);
  }

  protected saveRoles(): void {
    if (this.selectedRoleIds().length === 0) {
      this.notify.info('A person needs at least one role.');
      return;
    }
    this.run('roles', this.users.updateRoles(this.user()!.id, this.selectedRoleIds()), 'Roles updated. They apply immediately.', () =>
      this.editingRoles.set(false),
    ).catch((error: unknown) => this.notify.error(error, 'Could not change roles'));
  }

  // Manager ---------------------------------------------------------------------

  protected startEditManager(): void {
    this.selectedManager.set(this.manager());
    this.editingManager.set(true);
  }

  protected saveManager(): void {
    const managerId = this.selectedManager()?.id ?? null;
    this.run('manager', this.users.updateManager(this.user()!.id, managerId), 'Reporting manager updated.', () =>
      this.editingManager.set(false),
    ).catch((error: unknown) => this.notify.error(error, 'Could not change the manager'));
  }

  // Lifecycle actions -------------------------------------------------------------

  protected async changeStatus(status: ManagedStatus, label: string, consequence: string): Promise<void> {
    const user = this.user()!;
    const ok = await this.notify.confirm({
      header: `${label} ${user.fullName}?`,
      message: consequence,
      acceptLabel: label,
      danger: status !== 'Active',
    });
    if (!ok) return;
    this.run('status', this.users.updateStatus(user.id, status), `${user.fullName} is now ${status}.`).catch((error: unknown) =>
      this.notify.error(error, 'Could not change the status'),
    );
  }

  protected resendInvite(): void {
    const user = this.user()!;
    this.busy.set('invite');
    this.users.resendInvite(user.id).subscribe({
      next: () => {
        this.busy.set(null);
        this.notify.success(`A new invitation was sent to ${user.email}. Earlier links no longer work.`);
        this.loadHistory(user.id);
      },
      error: (error: unknown) => {
        this.busy.set(null);
        this.notify.error(error, 'Could not resend the invitation');
      },
    });
  }

  protected async archive(): Promise<void> {
    const user = this.user()!;
    const ok = await this.notify.confirm({
      header: `Archive ${user.fullName}?`,
      message:
        'They are signed out everywhere and removed from the directory. Their history (audit trail, approvals) is kept. This cannot be undone from the app.',
      acceptLabel: 'Archive',
      danger: true,
    });
    if (!ok) return;
    this.busy.set('archive');
    this.users.archive(user.id).subscribe({
      next: () => {
        this.notify.success(`${user.fullName} was archived.`);
        void this.router.navigate(['/users']);
      },
      error: (error: unknown) => {
        this.busy.set(null);
        this.notify.error(error, 'Could not archive');
      },
    });
  }

  // -----------------------------------------------------------------------------

  private setUser(user: User): void {
    this.user.set(user);
    if (this.isSelf()) this.auth.updateUser(user);
    this.loadManager(user.manager);
  }

  private loadManager(managerId: string | null): void {
    this.managerHidden.set(false);
    if (!managerId) {
      this.manager.set(null);
      return;
    }
    if (this.manager()?.id === managerId) return;
    this.users.get(managerId).subscribe({
      next: (manager) => this.manager.set(manager),
      // Someone with "own" or "team" scope may not be allowed to see their manager's record.
      error: () => {
        this.manager.set(null);
        this.managerHidden.set(true);
      },
    });
  }

  private loadHistory(userId: string): void {
    if (!this.canReadAudit()) return;
    this.auditService.list({ entityType: 'User', entityId: userId, limit: 8, sort: '-createdAt' }).subscribe({
      next: (page) => this.history.set(page.items),
      error: () => this.history.set([]),
    });
  }

  /** Runs an update that returns the user, refreshing the page state on success. */
  private run(key: string, request: Observable<User>, successMessage: string, onSuccess?: () => void): Promise<void> {
    this.busy.set(key);
    return new Promise((resolve, reject) => {
      request.subscribe({
        next: (user) => {
          this.busy.set(null);
          this.setUser(user);
          this.loadHistory(user.id);
          this.notify.success(successMessage);
          onSuccess?.();
          resolve();
        },
        error: (error: unknown) => {
          this.busy.set(null);
          reject(error);
        },
      });
    });
  }
}
