import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { RouterLink, ActivatedRoute } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { AuthService } from '../../core/auth/auth.service';
import { User } from '../../core/auth/auth.models';
import { NotifyService } from '../../core/ui/notify.service';
import { UserPickerComponent } from '../../shared/components/user-picker.component';
import { WorkService, Workspace, Holiday, Task } from './work.service';

@Component({
  imports: [FormsModule, UserPickerComponent, RouterLink],
  templateUrl: './work.page.html',
  styleUrl: './work.page.scss',
})
export class WorkPage {
  readonly auth = inject(AuthService);
  readonly service = inject(WorkService);
  private notify = inject(NotifyService);
  readonly tabs = ['Tasks', 'Attendance', 'Leave', 'Holidays'];
  readonly columns = ['To do', 'In progress', 'Done'];
  private params = toSignal(inject(ActivatedRoute).queryParamMap);
  readonly tab = computed(
    () => this.tabs.find((t) => t.toLowerCase() === this.params()?.get('tab')) ?? 'Tasks',
  );
  readonly data = signal<Workspace | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly search = signal('');
  readonly picked = signal<User | null>(null);
  readonly priority = signal('All');
  task = { title: '', priority: 'Normal', due: '' };
  checklist = '';
  leave = { category: 'Annual', from: '', to: '' };
  holiday = { name: '', date: '' };
  readonly visibleTasks = computed(() =>
    (this.data()?.tasks ?? []).filter(
      (t) =>
        (this.priority() === 'All' || this.priority() === t.priority || !!this.search().trim()) &&
        (t.title + ' ' + t.person).toLowerCase().includes(this.search().trim().toLowerCase()),
    ),
  );
  readonly board = computed(() =>
    this.columns.map((name) => ({
      name,
      items: this.visibleTasks().filter((t) => t.status === name),
    })),
  );
  constructor() {
    this.load(false);
  }
  load(team = this.data()?.team ?? false) {
    this.busy.set(true);
    this.error.set('');
    this.service.load(team).subscribe({
      next: (data) => {
        this.data.set(data);
        this.busy.set(false);
        this.task.due ||= data.today;
        this.leave.from ||= data.today;
        this.leave.to ||= data.today;
        this.holiday.date ||= data.today;
      },
      error: () => {
        this.error.set('Could not load the work hub. Try refreshing.');
        this.busy.set(false);
      },
    });
  }
  run(action: Observable<unknown>, message: string, reset?: () => void) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    action.subscribe({
      next: () => {
        reset?.();
        this.notify.success(message);
        this.load();
      },
      error: () => {
        this.busy.set(false);
        this.error.set('The change could not be confirmed. Refresh before trying again.');
      },
    });
  }
  create() {
    const owner = this.picked()?.id;
    const checklist = this.checklist
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    if (checklist.length > 12 || checklist.some((line) => line.length > 100)) {
      this.notify.info('Use up to 12 items, each at most 100 characters.');
      return;
    }
    this.run(this.service.createTask({ ...this.task, checklist }, owner), 'Task created', () => {
      this.checklist = '';
      this.task = { title: '', priority: 'Normal', due: this.data()!.today };
      this.picked.set(null);
    });
  }
  addHoliday() {
    this.run(this.service.addHoliday(this.holiday), 'Holiday added', () => {
      this.holiday.name = '';
    });
  }
  async remove(row: Holiday) {
    if (
      await this.notify.confirm({
        header: 'Remove holiday?',
        message: row.name + ' · ' + row.date,
        acceptLabel: 'Remove',
        danger: true,
      })
    ) {
      this.run(this.service.removeHoliday(row), 'Holiday removed');
    }
  }
  time(value: string) {
    return new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: this.data()!.timezone,
    }).format(new Date(value));
  }
  duration(minutes: number) {
    return Math.round(minutes / 60) + 'h ' + (minutes % 60) + 'm';
  }
  late(task: Task) {
    return task.status !== 'Done' && task.due < this.data()!.today;
  }
  exportReport() {
    const w = this.data()!;
    const rows = [
      ['Area', 'Person', 'Date', 'Item', 'Status', 'Quantity', 'Unit'],
      ...w.shifts.map((s) => [
        'Attendance',
        s.person,
        s.date,
        'Shift',
        s.end ? 'Complete' : s.paused ? 'On break' : 'Working',
        s.minutes,
        'minutes',
      ]),
      ...w.shifts.filter(s=>s.breakMinutes).map(s=>['Attendance',s.person,s.date,'Breaks',s.paused?'On break':'Complete',s.breakMinutes,'minutes']),
      ...w.leaves.map((l) => ['Leave', l.person, l.from, l.category, l.status, l.days, 'workdays']),
      ...w.tasks.map((t) => ['Tasks', t.person, t.due, t.title, t.status, 1, 'task']),
      ...w.holidays.map((h) => ['Holidays', '', h.date, h.name, 'Scheduled', 1, 'day']),
    ];
    const quote = (v: unknown) => {
      let text = String(v);
      if (/^\s*[=+@-]/.test(text)) text = "'" + text;
      return '"' + text.replaceAll('"', '""') + '"';
    };
    const csv = rows.map((row) => row.map(quote).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'work-' + (w.team ? 'company' : 'personal') + '-' + w.today + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
}
