import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { Password } from 'primeng/password';
import { Observable, catchError, of } from 'rxjs';
import { ApiError, ErrorCodes } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { FieldErrorComponent } from '../../shared/components/field-error.component';
import { applyServerErrors } from '../../shared/forms/server-errors';
import { matchFields, passwordStrength } from '../../shared/forms/validators';

const COPY = {
  reset: {
    title: 'Set a new password',
    intro: 'Choose a new password for your account. You will be signed out on all other devices.',
    button: 'Reset password',
    reason: 'password-reset',
    restart: { text: 'Request a new link', link: '/forgot-password' },
  },
  invite: {
    title: 'Welcome to Kaiketsu',
    intro: 'You have been invited to your company workspace. Choose a password to activate your account.',
    button: 'Activate my account',
    reason: 'invite-accepted',
    restart: { text: 'Ask your administrator to resend the invitation.', link: null },
  },
} as const;

/** Lands here from the links in password-reset and invitation emails (?token=...). */
@Component({
  selector: 'kai-set-password-page',
  imports: [ReactiveFormsModule, RouterLink, Button, Password, Message, FieldErrorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack" style="--gap: 1.75rem">
      <div class="stack" style="--gap: 0.4rem">
        <h1>{{ copy().title }}</h1>
        <p class="muted" style="margin: 0">{{ copy().intro }}</p>
      </div>

      @if (!validToken()) {
        <p-message severity="error">
          This link is incomplete. Open it again from your email, or copy the whole link into the address bar.
        </p-message>
      } @else if (linkExpired()) {
        <p-message severity="warn">This link is invalid, has expired or was already used.</p-message>
        @if (copy().restart.link; as link) {
          <p-button [label]="copy().restart.text" [routerLink]="link" [fluid]="true" />
        } @else {
          <p class="muted" style="margin: 0">{{ copy().restart.text }}</p>
        }
      } @else {
        @if (error()) {
          <p-message severity="error">{{ error() }}</p-message>
        }
        <form [formGroup]="form" (ngSubmit)="submit()" class="stack" style="--gap: 1.1rem" novalidate>
          <div class="field">
            <label for="password">New password</label>
            <p-password inputId="password" formControlName="password" [toggleMask]="true" autocomplete="new-password" [fluid]="true" />
            <span class="hint">At least 8 characters, with a letter and a number.</span>
            <kai-field-error [control]="form.controls.password" label="Password" />
          </div>
          <div class="field">
            <label for="confirmPassword">Confirm password</label>
            <p-password
              inputId="confirmPassword"
              formControlName="confirmPassword"
              [feedback]="false"
              [toggleMask]="true"
              autocomplete="new-password"
              [fluid]="true"
            />
            <kai-field-error [control]="form.controls.confirmPassword" label="Confirmation" />
          </div>
          <p-button type="submit" [label]="copy().button" [loading]="submitting()" [fluid]="true" />
        </form>
      }

      <p class="muted small" style="margin: 0; text-align: center"><a routerLink="/login">Back to sign in</a></p>
    </div>
  `,
})
export class SetPasswordPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /** Route data and query parameter, bound by the router. */
  readonly mode = input<'reset' | 'invite'>('reset');
  readonly token = input<string>();

  protected readonly copy = computed(() => COPY[this.mode()]);
  protected readonly validToken = computed(() => (this.token()?.trim().length ?? 0) >= 20);
  protected readonly linkExpired = signal(false);
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = inject(NonNullableFormBuilder).group(
    {
      password: ['', [Validators.required, passwordStrength]],
      confirmPassword: ['', Validators.required],
    },
    { validators: matchFields('password', 'confirmPassword') },
  );

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.error.set(null);

    const token = this.token()!.trim();
    const { password } = this.form.getRawValue();
    const request: Observable<unknown> =
      this.mode() === 'invite' ? this.auth.acceptInvite(token, password) : this.auth.resetPassword(token, password);

    request.subscribe({
      next: () => {
        // Someone may still be signed in on this browser (possibly another account):
        // end that session so the next sign-in is the account that was just set up.
        const signOut = this.auth.isAuthenticated() ? this.auth.logout() : of(undefined);
        signOut.pipe(catchError(() => of(undefined))).subscribe(() => {
          void this.router.navigate(['/login'], { queryParams: { reason: this.copy().reason } });
        });
      },
      error: (error: unknown) => {
        this.submitting.set(false);
        const apiError = ApiError.from(error);
        if (apiError.is(ErrorCodes.AUTH_TOKEN_EXPIRED_OR_USED) || apiError.details.some((d) => d.path === 'token')) {
          this.linkExpired.set(true);
          return;
        }
        const unmatched = applyServerErrors(this.form, apiError);
        if (!apiError.details.length || unmatched.length) {
          this.error.set(unmatched.length ? unmatched.join('. ') : apiError.userMessage);
        }
      },
    });
  }
}
