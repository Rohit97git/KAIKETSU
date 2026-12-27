import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { Button } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Password } from 'primeng/password';
import { TableLazyLoadEvent, TableModule } from 'primeng/table';
import { Tab, TabList, TabPanel, TabPanels, Tabs } from 'primeng/tabs';
import { Tag } from 'primeng/tag';
import { ApiError, ErrorCodes } from '../../core/api/api-error';
import { ApiService } from '../../core/api/api.service';
import { LoginHistoryEntry } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { NotifyService } from '../../core/ui/notify.service';
import { FieldErrorComponent } from '../../shared/components/field-error.component';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { applyServerErrors } from '../../shared/forms/server-errors';
import { matchFields, passwordStrength } from '../../shared/forms/validators';
import { KaiDatePipe } from '../../shared/pipes/kai-date.pipe';
import { UsersService } from '../users/users.service';

const HISTORY_PAGE = 10;

const FAILURE_REASONS: Record<string, string> = {
  invalid_password: 'Wrong password',
  locked: 'Account locked',
  unknown_email: 'Unknown email',
  company_inactive: 'Company inactive',
};

/** "Mozilla/5.0 (Windows NT 10.0...) Chrome/131" -> "Chrome on Windows" */
export const describeDevice = (userAgent: string | null): string => {
  if (!userAgent) return 'Unknown device';
  const browser =
    /Edg\//.test(userAgent) ? 'Edge'
    : /OPR\//.test(userAgent) ? 'Opera'
    : /Firefox\//.test(userAgent) ? 'Firefox'
    : /Chrome\//.test(userAgent) ? 'Chrome'
    : /Safari\//.test(userAgent) ? 'Safari'
    : null;
  const os =
    /Windows/.test(userAgent) ? 'Windows'
    : /Android/.test(userAgent) ? 'Android'
    : /iPhone|iPad/.test(userAgent) ? 'iOS'
    : /Mac OS X/.test(userAgent) ? 'macOS'
    : /Linux/.test(userAgent) ? 'Linux'
    : null;
  if (browser && os) return `${browser} on ${os}`;
  return browser ?? os ?? userAgent.slice(0, 40);
};

@Component({
  selector: 'kai-account-page',
  imports: [
    ReactiveFormsModule,
    Button,
    InputText,
    Password,
    TableModule,
    Tabs,
    TabList,
    Tab,
    TabPanels,
    TabPanel,
    Tag,
    FieldErrorComponent,
    PageHeaderComponent,
    KaiDatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './account.page.html',
  styles: `
    .panel {
      max-width: 40rem;
    }
    .danger-zone {
      border-color: color-mix(in srgb, var(--p-red-500) 35%, var(--kai-border));
    }
  `,
})
export class AccountPage {
  private readonly auth = inject(AuthService);
  private readonly users = inject(UsersService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly user = this.auth.user;
  protected readonly tab = signal<string | number>('profile');

  protected readonly profileForm = this.fb.group({
    firstName: [this.auth.user()?.firstName ?? '', [Validators.required, Validators.maxLength(50)]],
    lastName: [this.auth.user()?.lastName ?? '', [Validators.required, Validators.maxLength(50)]],
  });
  protected readonly savingProfile = signal(false);

  protected readonly passwordForm = this.fb.group(
    {
      currentPassword: ['', Validators.required],
      newPassword: ['', [Validators.required, passwordStrength]],
      confirmPassword: ['', Validators.required],
    },
    { validators: matchFields('newPassword', 'confirmPassword') },
  );
  protected readonly changingPassword = signal(false);
  protected readonly signingOutAll = signal(false);

  protected readonly history = signal<LoginHistoryEntry[]>([]);
  protected readonly historyTotal = signal(0);
  protected readonly historyLoading = signal(false);
  protected readonly historyPage = HISTORY_PAGE;
  protected readonly device = describeDevice;
  private readonly api = inject(ApiService);
  protected readonly sessions = signal<{id:string;device:string;ip:string;current:boolean;lastRefresh:string}[]>([]);
  protected loadSessions() {
    this.api.get<ReturnType<typeof this.sessions>>('/auth/sessions').subscribe({
      next: rows=>this.sessions.set(rows), error:e=>this.notify.error(e)
    });
  }
  protected async revoke(id:string) {
    if(!await this.notify.confirm({header:'Sign out this device?',message:'It will need to sign in again.',acceptLabel:'Sign out'})) return;
    this.api.delete('/auth/sessions/'+id).subscribe({
      next:()=>{this.loadSessions();this.notify.success('Device signed out.')},error:e=>this.notify.error(e)
    });
  }

  saveProfile(): void {
    if (this.profileForm.invalid) {
      this.profileForm.markAllAsTouched();
      return;
    }
    const me = this.user()!;
    this.savingProfile.set(true);
    this.users.updateProfile(me.id, this.profileForm.getRawValue()).subscribe({
      next: (user) => {
        this.savingProfile.set(false);
        this.auth.updateUser(user);
        this.profileForm.markAsPristine();
        this.notify.success('Your name was updated.');
      },
      error: (error: unknown) => {
        this.savingProfile.set(false);
        const unmatched = applyServerErrors(this.profileForm, error);
        if (!ApiError.from(error).details.length || unmatched.length) this.notify.error(error, 'Could not save');
      },
    });
  }

  changePassword(): void {
    if (this.passwordForm.invalid) {
      this.passwordForm.markAllAsTouched();
      return;
    }
    const { currentPassword, newPassword } = this.passwordForm.getRawValue();
    this.changingPassword.set(true);
    this.auth.changePassword(currentPassword, newPassword).subscribe({
      next: () => {
        this.changingPassword.set(false);
        this.passwordForm.reset();
        this.notify.success('Password changed. You stay signed in here; other devices were signed out.');
      },
      error: (error: unknown) => {
        this.changingPassword.set(false);
        const apiError = ApiError.from(error);
        if (apiError.is(ErrorCodes.AUTH_WRONG_PASSWORD)) {
          this.passwordForm.controls.currentPassword.setErrors({ server: apiError.message });
          return;
        }
        if (/different/i.test(apiError.message)) {
          this.passwordForm.controls.newPassword.setErrors({ server: apiError.message });
          return;
        }
        const unmatched = applyServerErrors(this.passwordForm, apiError);
        if (!apiError.details.length || unmatched.length) this.notify.error(apiError, 'Could not change the password');
      },
    });
  }

  async signOutEverywhere(): Promise<void> {
    const ok = await this.notify.confirm({
      header: 'Sign out on every device?',
      message: 'Every session ends immediately, including this one. You will need to sign in again.',
      acceptLabel: 'Sign out everywhere',
      danger: true,
    });
    if (!ok) return;
    this.signingOutAll.set(true);
    this.auth.logoutAll().subscribe({
      next: () => void this.router.navigate(['/login'], { queryParams: { reason: 'signed-out' } }),
      error: (error: unknown) => {
        this.signingOutAll.set(false);
        this.notify.error(error, 'Could not sign out everywhere');
      },
    });
  }

  loadHistory(event: TableLazyLoadEvent): void {
    this.loadSessions();
    const rows = event.rows ?? HISTORY_PAGE;
    const page = Math.floor((event.first ?? 0) / rows) + 1;
    this.historyLoading.set(true);
    this.auth.loginHistory(page, rows).subscribe({
      next: (result) => {
        this.history.set(result.items);
        this.historyTotal.set(result.pagination.total);
        this.historyLoading.set(false);
      },
      error: (error: unknown) => {
        this.historyLoading.set(false);
        this.notify.error(error, 'Could not load sign-in history');
      },
    });
  }

  failureReason(reason: string | null): string {
    if (!reason) return 'Failed';
    if (reason.startsWith('status_')) return `Account ${reason.slice(7)}`;
    return FAILURE_REASONS[reason] ?? reason.replace(/_/g, ' ');
  }
}
