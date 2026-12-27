import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe, KeyValuePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Dialog } from 'primeng/dialog';
import { firstValueFrom, interval } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { NotifyService } from '../../core/ui/notify.service';
import { ApiError } from '../../core/api/api-error';
import {
  OperationsService,
  Alert,
  Config,
  Metric,
  Draft,
  Entry,
  Inbox,
  Policy,
  Result,
  download,
} from './operations.service';

const empty = (): Draft => ({
  title: '',
  description: '',
  assignee: null,
  parent: null,
  values: {},
});
@Component({
  imports: [FormsModule, RouterLink, DatePipe, KeyValuePipe, Dialog],
  templateUrl: './operations.page.html',
  styleUrl: './operations.page.scss',
})
export class OperationsPage {
  metrics = signal<Metric[]>([]);
  reportArea = signal('');
  reportRows = computed(() =>
    this.metrics().filter(
      (m) =>
        !this.reportArea() ||
        this.config()?.modules.some((s) => s.area === this.reportArea() && s.key === m.kind),
    ),
  );
  maxCount = computed(() => Math.max(1, ...this.reportRows().map((m) => m.count)));
  pendingRows = signal<Draft[]>([]);
  importMessage = signal('');
  dragging: Entry | null = null;
  async reports() {
    try {
      this.metrics.set(await firstValueFrom(this.svc.report()));
      this.panel.set('reports');
    } catch (e) {
      this.notify.error(e);
    }
  }
  drop(event: DragEvent, state: string) {
    event.preventDefault();
    const row = this.dragging;
    this.dragging = null;
    if (!row || state === row.state) return;
    if (!row.actions.includes(state)) {
      this.notify.info('This stage is not available. Open the record for allowed actions.');
      return;
    }
    this.note = '';
    void this.action(row, state);
  }
  template() {
    const headers = ['title', 'description', ...this.spec()!.fields.map((f) => f.key)];
    download(
      this.kind() + '-template.csv',
      new Blob([headers.join(',') + '\r\n'], { type: 'text/csv' }),
    );
  }
  async preview(input: HTMLInputElement) {
    this.pendingRows.set([]);
    this.importMessage.set('');
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > 256000) {
      this.importMessage.set('Choose a CSV smaller than 250 KB.');
      return;
    }
    const { default: csv } = await import('papaparse');
    const parsed = csv.parse<Record<string, string>>(await file.text(), {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (h) => h.trim(),
    });
    const fields = this.spec()!.fields;
    const allowed = ['title', 'description', ...fields.map((f) => f.key)];
    if (
      parsed.errors.length ||
      !parsed.data.length ||
      parsed.data.length > 50 ||
      parsed.meta.fields?.some((k) => !allowed.includes(k))
    ) {
      this.importMessage.set('Use the template with 1 to 50 valid rows.');
      return;
    }
    const rows: Draft[] = [];
    for (const item of parsed.data) {
      if (!item['title']?.trim() || fields.some((f) => f.required && !item[f.key]?.trim())) {
        this.importMessage.set('Missing required fields in row ' + (rows.length + 2));
        return;
      }
      rows.push({
        ...empty(),
        title: item['title'],
        description: item['description'] || '',
        values: Object.fromEntries(fields.map((f) => [f.key, item[f.key] || ''])),
      });
    }
    this.pendingRows.set(rows);
  }
  async importRows() {
    if (this.saving()) return;
    this.saving.set(true);
    let count = 0;
    try {
      for (const draft of this.pendingRows()) {
        await firstValueFrom(this.svc.save(this.kind(), draft));
        count++;
        this.pendingRows.update((rows) => rows.slice(1));
      }
      this.panel.set('');
      this.notify.success(count + ' records imported');
    } catch (e) {
      this.importMessage.set(
        count + ' saved. Check the next record before retrying. ' + ApiError.from(e).message,
      );
    } finally {
      this.saving.set(false);
      await this.load();
    }
  }
  readonly now = Date.now;
  private svc = inject(OperationsService);
  private notify = inject(NotifyService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  config = signal<Config | null>(null);
  kind = signal('');
  spec = computed(() => this.config()?.modules.find((s) => s.key === this.kind()));
  areas = computed(() => [...new Set(this.config()?.modules.map((m) => m.area))]);
  inbox = signal<Inbox>({ items: [], unread: 0 });
  result = signal<Result | null>(null);
  selected = signal<Entry | undefined>(undefined);
  loading = signal(false);
  saving = signal(false);
  error = signal('');
  panel = signal('');
  policy: Policy | null = null;
  links = signal<Entry[]>([]);
  note = '';
  draft = empty();
  q = '';
  state = '';
  view = 'active';
  sort = 'updatedAt';
  direction = 'desc';
  page = 1;
  limit = 20;
  board = false;
  parent = '';
  searchModules = signal('');
  private seq = 0;
  private linkSeq = 0;
  private navSeq = 0;
  member = (id: string | null) =>
    this.config()?.members.find((p) => p.id === id)?.name ?? (id ? 'Assigned' : 'Unassigned');
  label = (key: string) => this.config()?.modules.find((m) => m.key === key)?.label ?? key;
  groups = computed(() =>
    this.areas()
      .map((area) => ({
        area,
        modules: this.config()!.modules.filter(
          (m) =>
            m.area === area &&
            m.label.toLowerCase().includes(this.searchModules().trim().toLowerCase()),
        ),
      }))
      .filter((g) => g.modules.length),
  );
  constructor() {
    this.svc.changed.pipe(takeUntilDestroyed()).subscribe(() => void this.refreshInbox());
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(() => {
      if (this.config()) void this.navigate();
    });
    interval(30000)
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        if (!document.hidden) void this.refreshInbox();
      });
    void this.init();
  }
  async init() {
    try {
      const config = await firstValueFrom(this.svc.config());
      this.config.set(config);
      void this.refreshInbox();
      await this.navigate();
    } catch (e) {
      this.fail(e);
    }
  }
  async navigate() {
    const p = this.route.snapshot.queryParamMap;
    const key = p.get('module') || 'projects';
    this.kind.set(
      this.config()?.modules.find((s) => s.key === key)?.key ??
        this.config()?.modules[0]?.key ??
        '',
    );
    this.q = '';
    this.state = '';
    this.view = 'active';
    this.parent = p.get('parent') || '';
    this.page = 1;
    this.board = false;
    this.panel.set(p.has('inbox') ? 'inbox' : '');
    this.selected.set(undefined);
    this.navSeq++;
    this.restore();
    if (this.kind()) await this.load();
  }
  fail(e: unknown) {
    this.error.set(ApiError.from(e).userMessage);
  }
  async refreshInbox() {
    try {
      this.inbox.set(await firstValueFrom(this.svc.inbox()));
    } catch {
      /* Retry on next poll. */
    }
  }
  async read(item?: Alert) {
    try {
      this.inbox.set(await firstValueFrom(this.svc.read(item?.id)));
      this.svc.changed.next();
      if (item) {
        const found = this.config()?.modules.some((s) => s.key === item.kind);
        if (!found) {
          this.notify.info('This area is no longer available.');
          return;
        }
        await this.router.navigate(['/operations'], { queryParams: { module: item.kind } });
        await this.open(item.record);
      }
    } catch (e) {
      this.notify.error(e);
    }
  }
  filters() {
    return {
      q: this.q,
      state: this.state,
      view: this.view,
      parent: this.parent,
      sort: this.sort,
      direction: this.direction,
      limit: this.limit,
    };
  }
  async load(page = 1) {
    const seq = ++this.seq;
    this.loading.set(true);
    this.error.set('');
    try {
      const result = await firstValueFrom(this.svc.list(this.kind(), { ...this.filters(), page }));
      if (seq !== this.seq) return;
      if (!result.items.length && page > 1) {
        await this.load(1);
        return;
      }
      this.page = page;
      this.result.set(result);
    } catch (e) {
      if (seq === this.seq) {
        this.fail(e);
        this.result.set(null);
      }
    } finally {
      if (seq === this.seq) this.loading.set(false);
    }
  }
  private get filterKey() {
    return 'kaiketsu:operations:' + this.kind() + ':' + this.user.user()?.id;
  }
  private user = inject(AuthService);
  saveFilter() {
    localStorage.setItem(this.filterKey, JSON.stringify({ ...this.filters(), parent: '' }));
    this.notify.success('View saved for this browser.');
  }
  restore() {
    this.sort = 'updatedAt';
    this.direction = 'desc';
    this.limit = 20;
    if (this.parent) return;
    try {
      const v = JSON.parse(localStorage.getItem(this.filterKey) ?? 'null');
      if (v) {
        this.q = v.q;
        this.state = v.state;
        this.view = v.view;
        this.sort = v.sort;
        this.direction = v.sort === 'title' ? 'desc' : v.direction;
        this.limit = v.limit;
      }
    } catch {
      localStorage.removeItem(this.filterKey);
    }
  }
  clear() {
    localStorage.removeItem(this.filterKey);
    this.q = '';
    this.state = '';
    this.view = 'active';
    this.parent = '';
    this.restore();
    if (this.route.snapshot.queryParamMap.has('parent'))
      void this.router.navigate(['/operations'], { queryParams: { module: this.kind() } });
    else void this.load();
  }
  async open(id: string) {
    const seq = ++this.navSeq;
    try {
      const row = await firstValueFrom(this.svc.get(this.kind(), id));
      if (seq !== this.navSeq) return;
      this.selected.set(row);
      this.note = '';
      this.panel.set('detail');
    } catch (e) {
      this.notify.error(e);
    }
  }
  async edit(row?: Entry) {
    this.selected.set(row);
    this.draft = row
      ? {
          title: row.title,
          description: row.description ?? '',
          parent: row.parent ?? null,
          assignee: row.assignee ?? null,
          values: Object.fromEntries(
            Object.entries(row.values).filter(([key]) =>
              this.spec()?.fields.some((f) => f.key === key),
            ),
          ),
        }
      : empty();
    if (!row && this.parent) this.draft.parent = this.parent;
    this.panel.set('edit');
    this.links.set([]);
    const seq = ++this.linkSeq;
    try {
      const pages = await Promise.all(
        (this.spec()?.links ?? []).map((k) => firstValueFrom(this.svc.list(k, { limit: 100 }))),
      );
      if (seq === this.linkSeq) this.links.set(pages.flatMap((r) => r.items));
    } catch (e) {
      this.notify.error(e);
    }
  }
  async mutate(operation: () => Promise<Entry>) {
    if (this.saving()) return;
    this.saving.set(true);
    try {
      const row = await operation();
      this.selected.set(row);
      this.note = '';
      this.panel.set(row.archived ? '' : 'detail');
      this.notify.success(row.code + ' saved');
      await this.load(this.page);
      void this.refreshInbox();
    } catch (e) {
      this.notify.error(e);
    } finally {
      this.saving.set(false);
    }
  }
  save() {
    void this.mutate(() => firstValueFrom(this.svc.save(this.kind(), this.draft, this.selected())));
  }
  async action(row: Entry, action: string) {
    if (
      ['Archive', 'Approve', 'Reject', 'Paid', 'Voided', 'Hired', 'Closed'].includes(action) &&
      !(await this.notify.confirm({
        header: action + ' ' + row.code + '?',
        message: row.title,
        acceptLabel: action,
      }))
    )
      return;
    void this.mutate(() => firstValueFrom(this.svc.act(row, action, this.note)));
  }
  upload(row: Entry, input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > 2097152) {
      this.notify.info('Files must be under 2 MB.');
      return;
    }
    void this.mutate(() => firstValueFrom(this.svc.file(row, file)));
  }
  async download(row: Entry) {
    try {
      download(row.attachment!.name, await firstValueFrom(this.svc.download(row)));
    } catch (e) {
      this.notify.error(e);
    }
  }
  settings() {
    this.policy = structuredClone(this.config()!.preferences!);
    this.panel.set('settings');
  }
  toggle(key: string) {
    const p = this.policy!;
    p.disabled = p.disabled.includes(key)
      ? p.disabled.filter((k) => k !== key)
      : [...p.disabled, key];
  }
  addRule() {
    const kind = this.config()!.choices!.find(
      (x) => x.approval && !this.policy!.rules.some((r) => r.kind === x.key),
    )?.key;
    if (kind) this.policy!.rules.push({ kind, roles: ['ADMIN'], threshold: 0 });
  }
  async configure() {
    this.saving.set(true);
    try {
      await firstValueFrom(this.svc.configure(this.policy!));
      this.panel.set('');
      this.result.set(null);
      await this.init();
      this.notify.success('Settings saved');
    } catch (e) {
      this.notify.error(e);
    } finally {
      this.saving.set(false);
    }
  }
  money(amount: number, currency: string) {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount / 100);
  }
  export() {
    const rows = this.result()?.items ?? [];
    const quote = (v: unknown) => {
      let s = String(v ?? '');
      if (/^\s*[=+@-]/.test(s)) s = "'" + s;
      return '"' + s.replaceAll('"', '""') + '"';
    };
    const data = [
      ['Reference', 'Title', 'Status', 'Assignee', 'Currency', 'Amount', 'Updated'],
      ...rows.map((r) => [
        r.code,
        r.title,
        r.state,
        this.member(r.assignee),
        r.currency,
        r.totalMinor == null ? '' : (r.totalMinor / 100).toFixed(2),
        r.updatedAt,
      ]),
    ];
    download(
      this.kind() + '-' + this.page + '.csv',
      new Blob(['\ufeff', data.map((row) => row.map(quote).join(',')).join('\r\n')], {
        type: 'text/csv;charset=utf-8',
      }),
    );
  }
  print() {
    window.print();
  }
}
