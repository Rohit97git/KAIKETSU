import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Button } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { ApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { FieldErrorComponent } from '../../shared/components/field-error.component';

@Component({
  selector: 'kai-forgot-password-page',
  imports: [ReactiveFormsModule, RouterLink, Button, InputText, Message, FieldErrorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack" style="--gap: 1.75rem">
      <div class="stack" style="--gap: 0.4rem">
        <h1>Forgot your password?</h1>
        <p class="muted" style="margin: 0">Enter your work email and we will send you a link to set a new one.</p>
      </div>

      @if (sentTo(); as email) {
        <p-message severity="success">
          If an account exists for <strong>{{ email }}</strong>, a reset link is on its way. It is valid for 30 minutes.
        </p-message>
        <p-button label="Back to sign in" icon="pi pi-arrow-left" routerLink="/login" [outlined]="true" [fluid]="true" />
      } @else {
        @if (error()) {
          <p-message severity="error">{{ error() }}</p-message>
        }
        <form [formGroup]="form" (ngSubmit)="submit()" class="stack" style="--gap: 1.1rem" novalidate>
          <div class="field">
            <label for="email">Work email</label>
            <input pInputText id="email" type="email" formControlName="email" autocomplete="username" autofocus />
            <kai-field-error [control]="form.controls.email" label="Email" />
          </div>
          <p-button type="submit" label="Send reset link" icon="pi pi-envelope" [loading]="submitting()" [fluid]="true" />
        </form>
        <p class="muted small" style="margin: 0; text-align: center">
          Remembered it? <a routerLink="/login">Sign in</a>
        </p>
      }
    </div>
  `,
})
export class ForgotPasswordPage {
  private readonly auth = inject(AuthService);

  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email, Validators.maxLength(150)]],
  });
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly sentTo = signal<string | null>(null);

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.error.set(null);

    const { email } = this.form.getRawValue();
    // The API answers the same whether or not the email exists, so this reveals nothing.
    this.auth.forgotPassword(email).subscribe({
      next: () => this.sentTo.set(email),
      error: (error: unknown) => {
        this.error.set(ApiError.from(error).userMessage);
        this.submitting.set(false);
      },
    });
  }
}
