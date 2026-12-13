import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { MultiSelect } from 'primeng/multiselect';
import { ApiError, ErrorCodes } from '../../core/api/api-error';
import { User, coversGrants } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { FieldErrorComponent } from '../../shared/components/field-error.component';
import { UserPickerComponent } from '../../shared/components/user-picker.component';
import { applyServerErrors } from '../../shared/forms/server-errors';
import { Role } from '../roles/roles.service';
import { UsersService } from './users.service';

@Component({
  selector: 'kai-invite-user-dialog',
  imports: [ReactiveFormsModule, Button, Dialog, InputText, Message, MultiSelect, FieldErrorComponent, UserPickerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p-dialog
      header="Invite a person"
      [visible]="visible()"
      (visibleChange)="visible.set($event)"
      [modal]="true"
      [draggable]="false"
      [style]="{ width: 'min(36rem, 94vw)' }"
      (onHide)="reset()"
    >
      <p class="muted" style="margin-top: 0">
        They get an email with a link to set their password. Until then their status is <strong>Invited</strong>.
      </p>

      @if (error()) {
        <p-message severity="error" [style]="{ marginBottom: '1rem' }">{{ error() }}</p-message>
      }

      <form [formGroup]="form" (ngSubmit)="submit()" class="form-grid" novalidate>
        <div class="field">
          <label for="invite-first">First name</label>
          <input pInputText id="invite-first" formControlName="firstName" />
          <kai-field-error [control]="form.controls.firstName" label="First name" />
        </div>
        <div class="field">
          <label for="invite-last">Last name</label>
          <input pInputText id="invite-last" formControlName="lastName" />
          <kai-field-error [control]="form.controls.lastName" label="Last name" />
        </div>
        <div class="field span-all">
          <label for="invite-email">Work email</label>
          <input pInputText id="invite-email" type="email" formControlName="email" />
          <kai-field-error [control]="form.controls.email" label="Email" />
        </div>
        <div class="field span-all">
          <label for="invite-roles">Roles</label>
          <p-multiselect
            inputId="invite-roles"
            formControlName="roleIds"
            [options]="roleOptions()"
            optionLabel="label"
            optionValue="value"
            optionDisabled="disabled"
            display="chip"
            placeholder="Choose roles"
            appendTo="body"
            [fluid]="true"
          />
          <span class="hint">Roles you cannot grant (they exceed your own access) are disabled.</span>
          <kai-field-error [control]="form.controls.roleIds" label="Roles" />
        </div>
        <div class="field span-all">
          <label for="invite-manager">Reporting manager <span class="muted">(optional)</span></label>
          <kai-user-picker inputId="invite-manager" [(value)]="manager" />
        </div>
        <!-- Inside the form (not the dialog footer) so the submit button submits it. -->
        <div class="form-actions span-all" style="margin-top: 0.5rem">
          <p-button label="Cancel" severity="secondary" [text]="true" (onClick)="visible.set(false)" />
          <p-button type="submit" label="Send invitation" icon="pi pi-send" [loading]="submitting()" />
        </div>
      </form>
    </p-dialog>
  `,
})
export class InviteUserDialog {
  private readonly users = inject(UsersService);
  private readonly auth = inject(AuthService);

  readonly visible = model(false);
  readonly roles = input<Role[]>([]);
  readonly invited = output<User>();

  protected readonly form = inject(NonNullableFormBuilder).group({
    firstName: ['', [Validators.required, Validators.maxLength(50)]],
    lastName: ['', [Validators.required, Validators.maxLength(50)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(150)]],
    roleIds: [[] as string[], [Validators.required]],
  });
  protected readonly manager = signal<User | null>(null);
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly roleOptions = computed(() =>
    this.roles().map((role) => ({
      label: role.name,
      value: role.id,
      disabled: !coversGrants(this.auth.permissions(), role.permissions),
    })),
  );

  constructor() {
    // Most people are invited as employees: preselect that role when the dialog opens.
    effect(() => {
      if (!this.visible()) return;
      const employee = this.roles().find((role) => role.key === 'EMPLOYEE' && role.isSystem);
      const roleIds = this.form.controls.roleIds;
      if (employee && roleIds.value.length === 0 && !roleIds.dirty) roleIds.setValue([employee.id]);
    });
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.error.set(null);

    const values = this.form.getRawValue();
    this.users.invite({ ...values, managerId: this.manager()?.id }).subscribe({
      next: (user) => {
        this.submitting.set(false);
        this.invited.emit(user);
        this.visible.set(false);
      },
      error: (error: unknown) => {
        this.submitting.set(false);
        const apiError = ApiError.from(error);
        if (apiError.is(ErrorCodes.CONFLICT, ErrorCodes.DUPLICATE_KEY)) {
          this.form.controls.email.setErrors({ server: apiError.message });
          return;
        }
        const unmatched = applyServerErrors(this.form, apiError, { managerId: 'manager' });
        if (!apiError.details.length || unmatched.length) {
          this.error.set(unmatched.length ? unmatched.join('. ') : apiError.userMessage);
        }
      },
    });
  }

  reset(): void {
    this.form.reset({ firstName: '', lastName: '', email: '', roleIds: [] });
    this.manager.set(null);
    this.error.set(null);
  }
}
