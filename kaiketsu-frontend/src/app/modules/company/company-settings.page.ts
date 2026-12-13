import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Button } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { SelectButton } from 'primeng/selectbutton';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { ApiError, ErrorCodes } from '../../core/api/api-error';
import { Company, DateFormat } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { NotifyService } from '../../core/ui/notify.service';
import { FieldErrorComponent } from '../../shared/components/field-error.component';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { applyServerErrors } from '../../shared/forms/server-errors';
import { KaiDatePipe, formatDate } from '../../shared/pipes/kai-date.pipe';
import { CompanyService, CompanyUpdate } from './company.service';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const WEEKDAYS = [
  { label: 'Mon', value: 1 },
  { label: 'Tue', value: 2 },
  { label: 'Wed', value: 3 },
  { label: 'Thu', value: 4 },
  { label: 'Fri', value: 5 },
  { label: 'Sat', value: 6 },
  { label: 'Sun', value: 0 },
];
const DATE_FORMATS: DateFormat[] = ['DD-MM-YYYY', 'MM-DD-YYYY', 'YYYY-MM-DD'];
const CURRENCIES = [
  'INR',
  'USD',
  'EUR',
  'GBP',
  'JPY',
  'AUD',
  'CAD',
  'SGD',
  'AED',
  'CHF',
  'CNY',
  'NZD',
  'ZAR',
];

const timeZones = (): string[] => {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return ['UTC', 'Asia/Kolkata', 'Asia/Tokyo', 'Europe/London', 'America/New_York'];
  }
};

@Component({
  selector: 'kai-company-settings-page',
  imports: [
    ReactiveFormsModule,
    Button,
    InputText,
    Message,
    Select,
    SelectButton,
    Skeleton,
    Tag,
    FieldErrorComponent,
    PageHeaderComponent,
    KaiDatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './company-settings.page.html',
  styles: `
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 1.25rem;
    }
    .preview {
      font-family: var(--kai-font-mono);
      font-size: 0.85rem;
    }
    .sticky-actions {
      position: sticky;
      bottom: 0;
      z-index: 2;
      display: flex;
      align-items: center;
      gap: 1rem;
      padding: 0.875rem 1.5rem;
      margin-top: 0.25rem;
      border: 1px solid var(--kai-border);
      border-radius: var(--kai-radius);
      background: var(--p-content-background);
      box-shadow: 0 -4px 16px rgb(15 23 42 / 0.06);
    }
  `,
})
export class CompanySettingsPage {
  private readonly companyService = inject(CompanyService);
  private readonly auth = inject(AuthService);
  private readonly notify = inject(NotifyService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly company = signal<Company | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly stale = signal(false);
  protected readonly canEdit = computed(() => this.auth.can('company.update'));

  protected readonly monthOptions = MONTHS.map((label, index) => ({ label, value: index + 1 }));
  protected readonly weekdayOptions = WEEKDAYS;
  protected readonly dateFormatOptions = DATE_FORMATS.map((format) => ({
    label: format,
    value: format,
  }));
  protected readonly currencyOptions = CURRENCIES.map((code) => ({ label: code, value: code }));
  protected readonly timeZoneOptions = timeZones().map((zone) => ({
    label: zone.replace(/_/g, ' '),
    value: zone,
  }));

  protected readonly form = this.fb.group({
    companyName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(150)]],
    industry: ['', Validators.maxLength(100)],
    email: ['', [Validators.email, Validators.maxLength(150)]],
    phone: ['', [Validators.required, Validators.pattern(/^[0-9]{10}$/)]],
    address: this.fb.group({
      line1: ['', Validators.maxLength(200)],
      line2: ['', Validators.maxLength(200)],
      city: ['', Validators.maxLength(100)],
      state: ['', Validators.maxLength(100)],
      postalCode: ['', Validators.maxLength(20)],
      country: ['', Validators.maxLength(100)],
    }),
    settings: this.fb.group({
      timezone: ['Asia/Kolkata', Validators.required],
      currency: ['INR', [Validators.required, Validators.pattern(/^[A-Za-z]{3}$/)]],
      fiscalYearStartMonth: [4, Validators.required],
      workingDays: [[1, 2, 3, 4, 5] as number[], Validators.required],
      dateFormat: ['DD-MM-YYYY' as DateFormat, Validators.required],
    }),
  });

  /** Today's date in the format and time zone being edited. */
  protected readonly preview = signal('');

  constructor() {
    this.load();
    this.form.controls.settings.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.updatePreview());
  }

  protected load(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.stale.set(false);
    this.companyService.get().subscribe({
      next: (company) => {
        this.setCompany(company);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loadError.set(ApiError.from(error).userMessage);
        this.loading.set(false);
      },
    });
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.notify.info('Some fields need attention before saving.');
      return;
    }
    const company = this.company()!;
    this.saving.set(true);
    this.error.set(null);

    const values = this.form.getRawValue();
    const update: CompanyUpdate = {
      companyName: values.companyName,
      industry: values.industry,
      phone: values.phone,
      // An empty string is not a valid email for the API: leave it out instead.
      ...(values.email ? { email: values.email } : {}),
      address: values.address,
      settings: { ...values.settings, currency: values.settings.currency.toUpperCase() },
    };

    this.companyService.update(company.version, update).subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.setCompany(saved);
        this.notify.success('Company settings saved.');
      },
      error: (error: unknown) => {
        this.saving.set(false);
        const apiError = ApiError.from(error);
        if (apiError.is(ErrorCodes.CONCURRENT_MODIFICATION)) {
          this.stale.set(true);
          return;
        }
        const unmatched = applyServerErrors(this.form, apiError);
        if (!apiError.details.length || unmatched.length) {
          this.error.set(unmatched.length ? unmatched.join('. ') : apiError.userMessage);
        }
      },
    });
  }

  protected discard(): void {
    const company = this.company();
    if (company) this.setCompany(company);
  }

  private setCompany(company: Company): void {
    this.company.set(company);
    this.stale.set(false);
    this.form.reset({
      companyName: company.companyName,
      industry: company.industry ?? '',
      email: company.email ?? '',
      phone: company.phone ?? '',
      address: {
        line1: company.address?.line1 ?? '',
        line2: company.address?.line2 ?? '',
        city: company.address?.city ?? '',
        state: company.address?.state ?? '',
        postalCode: company.address?.postalCode ?? '',
        country: company.address?.country ?? '',
      },
      settings: { ...company.settings },
    });
    if (this.canEdit()) this.form.enable();
    else this.form.disable();
    this.updatePreview();
  }

  protected get phoneHolder(): string {
    const name = this.form.controls.companyName.value.trim();
    return name ? `Please enter ${name}'s phone number` : 'Please enter company phone number';
  }

  protected filterPhone(input: HTMLInputElement): void {
    const raw = input.value;
    const digits = raw.replace(/[^0-9]/g, '').slice(0, 10);
    if (raw === digits) return;

    const cursor = raw.slice(0, input.selectionStart ?? raw.length).replace(/[^0-9]/g, '').length;
    input.value = digits;
    this.form.controls.phone.setValue(digits);
    input.setSelectionRange(cursor, cursor);
  }

  private updatePreview(): void {
    const { dateFormat, timezone } = this.form.controls.settings.getRawValue();
    this.preview.set(formatDate(new Date(), dateFormat, timezone, true));
  }
}
