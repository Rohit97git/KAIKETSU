import { JsonPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Button } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Select } from 'primeng/select';
import { TableLazyLoadEvent, TableModule } from 'primeng/table';
import { Tag } from 'primeng/tag';
import { catchError, distinctUntilChanged, of, switchMap, tap } from 'rxjs';
import { ApiError } from '../../core/api/api-error';
import { Pagination } from '../../core/api/api.models';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { KaiDatePipe } from '../../shared/pipes/kai-date.pipe';
import { UsersService } from '../users/users.service';
import { AuditEntry, AuditQuery, AuditService, auditActionLabel } from './audit.service';

const PAGE_SIZE = 25;

const CATEGORIES = [
  { label: 'People', value: 'user.' },
  { label: 'Roles', value: 'role.' },
  { label: 'Company', value: 'company.' },
  { label: 'Departments', value: 'department.' },
  { label: 'Work hub', value: 'work.' },
  { label: 'Sign-in & security', value: 'auth.' },
];

interface FieldChange {
  field: string;
  before: string;
  after: string;
}

const display = (value: unknown): string => {
  if (value === null || value === undefined || value === '') return '—';
  if (Array.isArray(value)) return value.length ? value.map((item) => display(item)).join(', ') : '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

/** Field-by-field difference between two snapshots (nested objects flattened: address.city). */
export const diffSnapshots = (before: Record<string, unknown> | null, after: Record<string, unknown> | null): FieldChange[] => {
  const flatten = (value: Record<string, unknown> | null, prefix = '', out: Record<string, unknown> = {}) => {
    for (const [key, item] of Object.entries(value ?? {})) {
      const path = prefix ? `${prefix}.${key}` : key;
      if (item && typeof item === 'object' && !Array.isArray(item)) flatten(item as Record<string, unknown>, path, out);
      else out[path] = item;
    }
    return out;
  };
  const a = flatten(before);
  const b = flatten(after);
  const fields = [...new Set([...Object.keys(a), ...Object.keys(b)])];
  return fields
    .map((field) => ({ field, before: display(a[field]), after: display(b[field]) }))
    .filter((change) => !before || !after || change.before !== change.after);
};

@Component({
  selector: 'kai-audit-log-page',
  imports: [JsonPipe, FormsModule, RouterLink, Button, DatePicker, Select, TableModule, Tag, PageHeaderComponent, KaiDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './audit-log.page.html',
  styleUrl: './audit-log.page.scss',
})
export class AuditLogPage {
  private readonly audit = inject(AuditService);
  private readonly users = inject(UsersService);
  private readonly router = inject(Router);

  /** Query parameters, e.g. from a person's "Full history" link. */
  readonly entityType = input<string>();
  readonly entityId = input<string>();

  protected readonly category = signal<string | null>(null);
  protected readonly range = signal<Date[] | null>(null);
  protected readonly page = signal(1);
  protected readonly sort = signal('-createdAt');
  protected readonly recordFilter = linkedSignal(() =>
    this.entityType() && this.entityId() ? { entityType: this.entityType()!, entityId: this.entityId()! } : null,
  );
  private readonly reloadCount = signal(0);

  protected readonly rows = signal<AuditEntry[]>([]);
  protected readonly pagination = signal<Pagination>({ page: 1, limit: PAGE_SIZE, total: 0, totalPages: 0 });
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly expanded = signal<Record<string, boolean>>({});
  /** Actor id -> display name, filled lazily. */
  protected readonly actorNames = signal<Record<string, string>>({});

  protected readonly categories = CATEGORIES;
  protected readonly pageSize = PAGE_SIZE;
  protected readonly actionLabel = auditActionLabel;
  protected readonly today = new Date();
  protected readonly hasFilters = computed(() => !!(this.category() || this.range()?.length || this.recordFilter()));

  private readonly query = computed<AuditQuery & { reload: number }>(() => {
    const [from, to] = this.range() ?? [];
    // Make the end date inclusive: up to the last millisecond of that day.
    const end = to ?? from;
    const toInclusive = end ? new Date(end.getFullYear(), end.getMonth(), end.getDate(), 23, 59, 59, 999) : undefined;
    return {
      action: this.category() ?? undefined,
      entityType: this.recordFilter()?.entityType,
      entityId: this.recordFilter()?.entityId,
      from: from ?? undefined,
      to: toInclusive,
      page: this.page(),
      limit: PAGE_SIZE,
      sort: this.sort(),
      reload: this.reloadCount(),
    };
  });

  constructor() {
    toObservable(this.query)
      .pipe(
        distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
        tap(() => {
          this.loading.set(true);
          this.error.set(null);
        }),
        switchMap(({ reload: _reload, ...query }) =>
          this.audit.list(query).pipe(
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
          this.resolveActors(page.items);
        }
        this.loading.set(false);
      });
  }

  protected onLazyLoad(event: TableLazyLoadEvent): void {
    const rows = event.rows ?? PAGE_SIZE;
    this.page.set(Math.floor((event.first ?? 0) / rows) + 1);
    if (event.sortField === 'createdAt' || event.sortField === 'action') {
      this.sort.set(`${event.sortOrder === -1 ? '-' : ''}${event.sortField}`);
    }
  }

  protected setCategory(value: string | null): void {
    this.category.set(value);
    this.page.set(1);
  }

  protected setRange(value: Date[] | null): void {
    // A range picker reports [start, null] while the second date is being picked.
    if (value && value[0] && value[1] === null) return;
    this.range.set(value?.filter(Boolean) ?? null);
    this.page.set(1);
  }

  protected clearRecordFilter(): void {
    this.recordFilter.set(null);
    this.page.set(1);
    void this.router.navigate([], { queryParams: {}, replaceUrl: true });
  }

  protected clearFilters(): void {
    this.category.set(null);
    this.range.set(null);
    this.clearRecordFilter();
  }

  protected reload(): void {
    this.reloadCount.update((count) => count + 1);
  }

  protected toggle(id: string): void {
    this.expanded.update((map) => ({ ...map, [id]: !map[id] }));
  }

  protected changes(entry: AuditEntry): FieldChange[] {
    return diffSnapshots(entry.before, entry.after);
  }

  protected actorName(actorId: string | null): string {
    if (!actorId) return 'System';
    return this.actorNames()[actorId] ?? '…';
  }

  /** Looks up names for actors not seen yet. Archived or out-of-scope users show as "Former user". */
  private resolveActors(entries: AuditEntry[]): void {
    const known = this.actorNames();
    const missing = [...new Set(entries.map((entry) => entry.actor).filter((id): id is string => !!id && !(id in known)))];
    for (const id of missing) {
      this.actorNames.update((names) => ({ ...names, [id]: '…' }));
      this.users.get(id).subscribe({
        next: (user) => this.actorNames.update((names) => ({ ...names, [id]: user.fullName })),
        error: () => this.actorNames.update((names) => ({ ...names, [id]: 'Former user' })),
      });
    }
  }
}
