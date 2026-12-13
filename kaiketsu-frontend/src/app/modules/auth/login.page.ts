import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Button } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Password } from 'primeng/password';
import { ApiError, ErrorCodes } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { FieldErrorComponent } from '../../shared/components/field-error.component';

const NOTICES: Record<string, { severity: 'info' | 'success' | 'warn'; text: string }> = {
  expired: { severity: 'warn', text: 'Your session has expired. Please sign in again.' },
  'signed-out': { severity: 'info', text: 'You were signed out.' },
  'company-inactive': { severity: 'warn', text: 'Your company account is not active. Contact your administrator.' },
  registered: { severity: 'success', text: 'Your company is registered. Sign in with the administrator account you just created.' },
  'password-reset': { severity: 'success', text: 'Your password has been reset. Sign in with your new password.' },
  'invite-accepted': { severity: 'success', text: 'Your account is ready. Sign in with your new password.' },
};

/** Only same-app paths: never redirect to another site after login. */
const safeReturnUrl = (url: string | undefined): string =>
  url && url.startsWith('/') && !url.startsWith('//') && !url.startsWith('/\\') ? url : '/';

@Component({
  selector: 'kai-login-page',
  imports: [ReactiveFormsModule, RouterLink, Button, InputText, Password, Message, FieldErrorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack" style="--gap: 1.75rem">
      <div class="stack" style="--gap: 0.4rem">
        <h1>Sign in</h1>
        <p class="muted" style="margin: 0">Welcome back. Sign in to your company workspace.</p>
      </div>

      @if (notice(); as n) {
        <p-message [severity]="n.severity">{{ n.text }}</p-message>
      }
      @if (error(); as e) {
        <p-message [severity]="e.is('AUTH_ACCOUNT_LOCKED') ? 'warn' : 'error'">{{ e.userMessage }}</p-message>
      }

      <form [formGroup]="form" (ngSubmit)="submit()" class="stack" style="--gap: 1.1rem" novalidate>
        <div class="field">
          <label for="email">Work email</label>
          <input pInputText id="email" type="email" formControlName="email" autocomplete="username" autofocus />
          <kai-field-error [control]="form.controls.email" label="Email" />
        </div>

        <div class="field">
          <div class="row" style="justify-content: space-between">
            <label for="password" style="font-size: 0.85rem; font-weight: 600">Password</label>
            <a routerLink="/forgot-password" class="small">Forgot password?</a>
          </div>
          <p-password
            inputId="password"
            formControlName="password"
            [feedback]="false"
            [toggleMask]="true"
            autocomplete="current-password"
            [fluid]="true"
          />
          <kai-field-error [control]="form.controls.password" label="Password" />
        </div>

        <p-button type="submit" label="Sign in" icon="pi pi-sign-in" [loading]="submitting()" [fluid]="true" />
      </form>

      <p class="muted small" style="margin: 0; text-align: center">
        New to Kaiketsu? <a routerLink="/register">Register your company</a>
      </p>
    </div>
  `,
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /** Query parameters, bound by the router. */
  readonly reason = input<string>();
  readonly returnUrl = input<string>();

  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email, Validators.maxLength(150)]],
    password: ['', [Validators.required, Validators.maxLength(200)]],
  });
  protected readonly submitting = signal(false);
  protected readonly error = signal<ApiError | null>(null);
  protected readonly notice = computed(() => {
    const reason = this.reason();
    return reason && !this.error() ? NOTICES[reason] : undefined;
  });

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.error.set(null);

    const { email, password } = this.form.getRawValue();
    this.auth.login(email, password).subscribe({
      next: () => void this.router.navigateByUrl(safeReturnUrl(this.returnUrl())),
      error: (error: unknown) => {
        const apiError = ApiError.from(error);
        this.error.set(apiError);
        this.submitting.set(false);
        if (apiError.is(ErrorCodes.AUTH_INVALID_CREDENTIALS)) {
          this.form.controls.password.reset();
        }
      },
    });
  }
}
