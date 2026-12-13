import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Button } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { SelectButton } from 'primeng/selectbutton';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { Textarea } from 'primeng/textarea';
import { forkJoin, of } from 'rxjs';
import { ApiError, ErrorCodes } from '../../core/api/api-error';
import { Permission, SCOPE_RANK, Scope } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { NotifyService } from '../../core/ui/notify.service';
import { FieldErrorComponent } from '../../shared/components/field-error.component';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { applyServerErrors } from '../../shared/forms/server-errors';
import { ROLE_KEY_PATTERN } from '../../shared/forms/validators';
import { PermissionDefinition, Role, RolesService, grantsToMap, mapToGrants } from './roles.service';

const AREA_LABELS: Record<string, string> = {
  company: 'Company',
  users: 'People',
  roles: 'Roles & permissions',
  audit: 'Audit',
};

const SCOPE_LABELS: Record<Scope, string> = { own: 'Own', team: 'Team', company: 'Company' };
const SCOPE_HINT = 'Own: only their own record. Team: themselves and their direct reports. Company: everyone.';

interface ScopeOption {
  label: string;
  value: Scope | null;
  disabled: boolean;
}

interface PermissionRow {
  key: Permission;
  description: string;
  options: ScopeOption[];
}

/** "Display name" -> "DISPLAY_NAME" */
const keyFromName = (name: string): string =>
  name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^[^A-Z]+/, '')
    .replace(/_+$/, '')
    .slice(0, 40);

/** /roles/new (optionally ?from=<roleId> to start from a copy) and /roles/:id. */
@Component({
  selector: 'kai-role-editor-page',
  imports: [
    FormsModule,
    ReactiveFormsModule,
    RouterLink,
    Button,
    InputText,
    Message,
    SelectButton,
    Skeleton,
    Tag,
    Textarea,
    FieldErrorComponent,
    PageHeaderComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './role-editor.page.html',
  styleUrl: './role-editor.page.scss',
})
export class RoleEditorPage {
  private readonly rolesService = inject(RolesService);
  private readonly auth = inject(AuthService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);

  /** Route parameter (absent on /roles/new) and query parameter. */
  readonly id = input<string>();
  readonly from = input<string>();

  protected readonly role = signal<Role | null>(null);
  protected readonly catalog = signal<PermissionDefinition[]>([]);
  protected readonly grants = signal<Partial<Record<Permission, Scope | null>>>({});
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly deleting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly stale = signal(false);
  protected readonly scopeHint = SCOPE_HINT;

  protected readonly form = inject(NonNullableFormBuilder).group({
    key: ['', [Validators.required, Validators.pattern(ROLE_KEY_PATTERN)]],
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(60)]],
    description: ['', Validators.maxLength(250)],
  });

  protected readonly isNew = computed(() => !this.id());
  protected readonly canManage = computed(() => this.auth.can('roles.manage'));
  protected readonly readOnly = computed(() => !this.canManage() || !!this.role()?.isSystem);

  /** Permission rows grouped by area, with the scopes this user may grant enabled. */
  protected readonly groups = computed(() => {
    const held = this.auth.permissions();
    const groups = new Map<string, PermissionRow[]>();
    for (const definition of this.catalog()) {
      const area = definition.key.split('.')[0];
      const heldScope = held[definition.key];
      const single = definition.scopes.length === 1;
      const options: ScopeOption[] = [
        { label: 'None', value: null, disabled: false },
        ...definition.scopes.map((scope) => ({
          label: single ? 'Allowed' : SCOPE_LABELS[scope],
          value: scope,
          // The API refuses grants wider than your own access.
          disabled: !heldScope || SCOPE_RANK[heldScope] < SCOPE_RANK[scope],
        })),
      ];
      const rows = groups.get(area) ?? [];
      rows.push({ key: definition.key, description: definition.description, options });
      groups.set(area, rows);
    }
    return [...groups.entries()].map(([area, rows]) => ({ label: AREA_LABELS[area] ?? area, rows }));
  });

  protected readonly grantCount = computed(() => mapToGrants(this.grants()).length);

  constructor() {
    effect(() => {
      const id = this.id();
      const from = this.from();
      untracked(() => this.load(id, from));
    });

    // Suggest a key from the name while creating, until the key is typed by hand.
    this.form.controls.name.valueChanges.pipe(takeUntilDestroyed()).subscribe((name) => {
      const key = this.form.controls.key;
      if (this.isNew() && !key.dirty) key.setValue(keyFromName(name));
    });
  }

  protected load(id: string | undefined, from: string | undefined): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.stale.set(false);
    const source = id ?? from;

    forkJoin({
      catalog: this.rolesService.permissions(),
      role: source ? this.rolesService.get(source) : of(null),
    }).subscribe({
      next: ({ catalog, role }) => {
        this.catalog.set(catalog);
        if (id && role) {
          this.role.set(role);
          this.form.reset({ key: role.key, name: role.name, description: role.description ?? '' });
          this.form.controls.key.disable();
          this.grants.set(grantsToMap(role.permissions));
        } else {
          // New role, possibly starting from a copy of another one.
          this.role.set(null);
          this.form.controls.key.enable();
          this.form.reset({
            key: role ? keyFromName(`${role.key}_COPY`) : '',
            name: role ? `${role.name} (copy)` : '',
            description: role?.description ?? '',
          });
          this.grants.set(role ? grantsToMap(role.permissions) : {});
        }
        if (this.readOnly()) this.form.disable();
        else this.form.enable({ emitEvent: false });
        if (id) this.form.controls.key.disable();
        this.loading.set(false);
      },
      error: (error: unknown) => {
        const apiError = ApiError.from(error);
        this.loadError.set(apiError.is(ErrorCodes.NOT_FOUND, ErrorCodes.INVALID_ID) ? 'This role does not exist.' : apiError.userMessage);
        this.loading.set(false);
      },
    });
  }

  protected setGrant(permission: Permission, scope: Scope | null): void {
    this.grants.update((grants) => ({ ...grants, [permission]: scope }));
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set(null);

    const { key, name, description } = this.form.getRawValue();
    const permissions = mapToGrants(this.grants());
    const role = this.role();
    const request = role
      ? this.rolesService.update(role.id, role.version, { name, description, permissions })
      : this.rolesService.create({ key: key.toUpperCase(), name, description: description || undefined, permissions });

    request.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.notify.success(role ? 'Role saved. Changes apply to its holders immediately.' : `Role "${saved.name}" created.`);
        if (role) {
          this.role.set(saved);
          this.form.markAsPristine();
        } else {
          void this.router.navigate(['/roles', saved.id], { replaceUrl: true });
        }
      },
      error: (error: unknown) => {
        this.saving.set(false);
        const apiError = ApiError.from(error);
        if (apiError.is(ErrorCodes.CONCURRENT_MODIFICATION)) {
          this.stale.set(true);
          return;
        }
        if (apiError.is(ErrorCodes.CONFLICT, ErrorCodes.DUPLICATE_KEY) && /key/i.test(apiError.message)) {
          this.form.controls.key.setErrors({ server: apiError.message });
          this.form.controls.key.markAsTouched();
          return;
        }
        const unmatched = applyServerErrors(this.form, apiError);
        if (!apiError.details.length || unmatched.length) {
          this.error.set(unmatched.length ? unmatched.join('. ') : apiError.userMessage);
        }
      },
    });
  }

  protected async remove(): Promise<void> {
    const role = this.role();
    if (!role) return;
    const ok = await this.notify.confirm({
      header: `Delete "${role.name}"?`,
      message: 'This cannot be undone. A role that is still assigned to anyone cannot be deleted.',
      acceptLabel: 'Delete role',
      danger: true,
    });
    if (!ok) return;

    this.deleting.set(true);
    this.rolesService.delete(role.id).subscribe({
      next: () => {
        this.notify.success(`Role "${role.name}" deleted.`);
        void this.router.navigate(['/roles']);
      },
      error: (error: unknown) => {
        this.deleting.set(false);
        this.notify.error(error, 'Could not delete the role');
      },
    });
  }

  protected reloadLatest(): void {
    this.load(this.id(), undefined);
  }
}
