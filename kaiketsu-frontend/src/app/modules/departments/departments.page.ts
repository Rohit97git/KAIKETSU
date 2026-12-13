import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { ApiService } from '../../core/api/api.service';
import { AuthService } from '../../core/auth/auth.service';
import { User } from '../../core/auth/auth.models';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { UserPickerComponent } from '../../shared/components/user-picker.component';

interface Department {
  id?: string;
  version?: number;
  name: string;
  active: boolean;
  lead: string | null;
  members: Pick<User, 'id' | 'fullName'>[];
}

@Component({
  imports: [FormsModule, Button, Dialog, InputText, PageHeaderComponent, UserPickerComponent],
  templateUrl: './departments.page.html',
  styles: [
    `
      .teams {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr));
        gap: 1rem;
      }
      .bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.75rem;
        flex-wrap: wrap;
      }
      .editor {
        display: grid;
        gap: 1rem;
      }
      h2 {
        font-size: 1.15rem;
        margin: 0;
        overflow-wrap: anywhere;
      }
      ul {
        padding: 0;
        list-style: none;
      }
      li {
        padding: 0.6rem 0;
        border-top: 1px solid var(--p-content-border-color);
        overflow-wrap: anywhere;
      }
      strong {
        color: var(--p-primary-color);
      }
      [role='alert'] {
        color: var(--p-red-500);
      }
    `,
  ],
})
export class DepartmentsPage {
  private api = inject(ApiService);
  readonly canEdit = inject(AuthService).can('company.update');
  readonly rows = signal<Department[] | null>(null);
  readonly error = signal('');
  readonly busy = signal(false);
  draft: Department | null = null;
  picked = signal<User | null>(null);

  constructor() {
    this.load();
  }
  load() {
    this.error.set('');
    this.api.get<Department[]>('/departments').subscribe({
      next: (r) => this.rows.set(r),
      error: (e) => this.error.set(e.message || 'Could not load departments.'),
    });
  }
  edit(row?: Department) {
    this.error.set('');
    this.picked.set(null);
    this.draft = row
      ? { ...row, members: [...row.members] }
      : { name: '', active: true, lead: null, members: [] };
  }
  add(d: Department) {
    const user = this.picked();
    if (user && !d.members.some((p) => p.id === user.id))
      d.members.push({ id: user.id, fullName: user.fullName });
    this.picked.set(null);
  }
  remove(d: Department, id: string) {
    d.members = d.members.filter((p) => p.id !== id);
    if (d.lead === id) d.lead = null;
  }
  save(d: Department) {
    this.busy.set(true);
    const { id, members, ...fields } = d;
    const body = { ...fields, members: members.map((p) => p.id) };
    const request = id
      ? this.api.patch<Department>('/departments/' + id, body)
      : this.api.post<Department>('/departments', body);
    request.subscribe({
      next: ({ data }) => {
        this.rows.update((rows) =>
          [...(rows ?? []).filter((r) => r.id !== data.id), data].sort((a, b) =>
            a.name.localeCompare(b.name),
          ),
        );
        this.busy.set(false);
        this.draft = null;
        this.error.set('');
      },
      error: (e) => {
        this.busy.set(false);
        this.error.set(e.message || 'Unable to save department.');
      },
    });
  }
}
