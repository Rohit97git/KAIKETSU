import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Button } from 'primeng/button';
import { Divider } from 'primeng/divider';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Password } from 'primeng/password';
import { switchMap, tap } from 'rxjs';
import { ApiError, ErrorCodes } from '../../core/api/api-error';
import { RegisterCompanyRequest } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { FieldErrorComponent } from '../../shared/components/field-error.component';
import { applyServerErrors } from '../../shared/forms/server-errors';
import { COMPANY_CODE_PATTERN, matchFields, passwordStrength } from '../../shared/forms/validators';

/** "Acme Software Pvt Ltd" -> "ACME-SOFTWARE" */
const suggestCode = (name: string): string =>
  name
    .toUpperCase()
    .replace(/\b(PVT|PRIVATE|LTD|LIMITED|LLC|INC|CORP|CO|THE)\b\.?/g, '')
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20)
    .replace(/-+$/g, '');

@Component({
  selector: 'kai-register-page',
  imports: [ReactiveFormsModule, RouterLink, Button, Divider, InputText, Password, Message, FieldErrorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack" style="--gap: 1.5rem">
      <div class="stack" style="--gap: 0.4rem">
        <h1>Register your company</h1>
        <p class="muted" style="margin: 0">Create your workspace and its first administrator account.</p>
      </div>

      @if (error()) {
        <p-message severity="error">{{ error() }}</p-message>
      }

      <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <h3 class="section-title">Company</h3>
        <div class="form-grid">
          <div class="field span-all">
            <label for="companyName">Company name</label>
            <input pInputText id="companyName" formControlName="companyName" autocomplete="organization" />
            <kai-field-error [control]="form.controls.companyName" label="Company name" />
          </div>
          <div class="field">
            <label for="companyCode">Company code</label>
            <input pInputText id="companyCode" formControlName="companyCode" class="mono" style="text-transform: uppercase" />
            <span class="hint">Short unique ID, e.g. ACME. Cannot be changed later.</span>
            <kai-field-error [control]="form.controls.companyCode" label="Company code" />
          </div>
          <div class="field">
            <label for="industry">Industry <span class="muted">(optional)</span></label>
            <input pInputText id="industry" formControlName="industry" placeholder="IT services" />
            <kai-field-error [control]="form.controls.industry" label="Industry" />
          </div>
          <div class="field">
            <label for="companyEmail">Company email <span class="muted">(optional)</span></label>
            <input pInputText id="companyEmail" type="email" formControlName="companyEmail" />
            <kai-field-error [control]="form.controls.companyEmail" label="Company email" />
          </div>
          <div class="field">
            <label for="companyPhone">Phone <span class="muted">(optional)</span></label>
            <input pInputText id="companyPhone" type="tel" formControlName="companyPhone" />
            <kai-field-error [control]="form.controls.companyPhone" label="Phone" />
          </div>
        </div>

        <p-divider />

        <h3 class="section-title">Your administrator account</h3>
        <div class="form-grid">
          <div class="field">
            <label for="firstName">First name</label>
            <input pInputText id="firstName" formControlName="firstName" autocomplete="given-name" />
            <kai-field-error [control]="form.controls.firstName" label="First name" />
          </div>
          <div class="field">
            <label for="lastName">Last name</label>
            <input pInputText id="lastName" formControlName="lastName" autocomplete="family-name" />
            <kai-field-error [control]="form.controls.lastName" label="Last name" />
          </div>
          <div class="field span-all">
            <label for="email">Work email</label>
            <input pInputText id="email" type="email" formControlName="email" autocomplete="email" />
            <span class="hint">You will sign in with this email.</span>
            <kai-field-error [control]="form.controls.email" label="Email" />
          </div>
          <div class="field">
            <label for="password">Password</label>
            <p-password inputId="password" formControlName="password" [toggleMask]="true" autocomplete="new-password" [fluid]="true" />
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
          <p class="hint span-all muted small" style="margin: 0">
            At least 8 characters, with a letter and a number.
          </p>
        </div>

        <p-button
          type="submit"
          label="Create workspace"
          icon="pi pi-arrow-right"
          iconPos="right"
          [loading]="submitting()"
          [fluid]="true"
          styleClass="register-submit"
        />
      </form>

      <p class="muted small" style="margin: 0; text-align: center">
        Already registered? <a routerLink="/login">Sign in</a>
      </p>
    </div>
  `,
  styles: `
    .section-title {
      margin-bottom: 1rem;
      font-size: 0.8rem;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--kai-text-subtle);
    }
    :host ::ng-deep .register-submit {
      margin-top: 1.5rem;
    }
  `,
})
export class RegisterPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly form = inject(NonNullableFormBuilder).group(
    {
      companyName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(150)]],
      companyCode: ['', [Validators.required, Validators.pattern(COMPANY_CODE_PATTERN)]],
      industry: ['', Validators.maxLength(100)],
      companyEmail: ['', [Validators.email, Validators.maxLength(150)]],
      companyPhone: ['', Validators.maxLength(30)],
      firstName: ['', [Validators.required, Validators.maxLength(50)]],
      lastName: ['', [Validators.required, Validators.maxLength(50)]],
      email: ['', [Validators.required, Validators.email, Validators.maxLength(150)]],
      password: ['', [Validators.required, passwordStrength]],
      confirmPassword: ['', Validators.required],
    },
    { validators: matchFields('password', 'confirmPassword') },
  );
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    // Suggest a code from the company name until the person types their own.
    this.form.controls.companyName.valueChanges.pipe(takeUntilDestroyed()).subscribe((name) => {
      const code = this.form.controls.companyCode;
      if (!code.dirty) code.setValue(suggestCode(name));
    });
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.error.set(null);

    const { confirmPassword: _confirm, ...values } = this.form.getRawValue();
    // Optional fields are sent only when filled in.
    const request: RegisterCompanyRequest = {
      ...values,
      companyCode: values.companyCode.toUpperCase(),
      companyEmail: values.companyEmail || undefined,
      companyPhone: values.companyPhone || undefined,
      industry: values.industry || undefined,
    };

    let registered = false;
    this.auth
      .register(request)
      .pipe(
        tap(() => (registered = true)),
        // Sign the new administrator straight in.
        switchMap(() => this.auth.login(request.email, request.password)),
      )
      .subscribe({
        next: () => void this.router.navigateByUrl('/'),
        error: (error: unknown) => {
          this.submitting.set(false);
          if (registered) {
            // The company exists; only the automatic sign-in failed.
            void this.router.navigate(['/login'], { queryParams: { reason: 'registered' } });
            return;
          }
          this.showError(ApiError.from(error));
        },
      });
  }

  private showError(apiError: ApiError): void {
    if (apiError.is(ErrorCodes.CONFLICT, ErrorCodes.DUPLICATE_KEY)) {
      const field = /company code/i.test(apiError.message) ? 'companyCode' : /email/i.test(apiError.message) ? 'email' : null;
      if (field) {
        this.form.controls[field].setErrors({ server: apiError.message });
        this.form.controls[field].markAsTouched();
        return;
      }
    }
    const unmatched = applyServerErrors(this.form, apiError);
    if (!apiError.details.length || unmatched.length) {
      this.error.set(unmatched.length ? unmatched.join('. ') : apiError.userMessage);
    }
  }
}
