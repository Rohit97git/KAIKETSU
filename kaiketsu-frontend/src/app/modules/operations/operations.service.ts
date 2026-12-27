import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ApiService } from '../../core/api/api.service';
import { ApiSuccess } from '../../core/api/api.models';
import { map, Subject } from 'rxjs';
export interface Field {
  key: string;
  label: string;
  type: string;
  required: boolean;
  options?: string[];
}
export interface Spec {
  area: string;
  key: string;
  label: string;
  code: string;
  states: string[];
  fields: Field[];
  links: string[];
  approval: boolean;
  manager: boolean;
  create: boolean;
}
export interface Rule {
  kind: string;
  roles: string[];
  threshold: number;
  extra?: string;
}
export interface Policy {
  version: number;
  name: string;
  color: string;
  disabled: string[];
  rules: Rule[];
  fields: { kind: string; key: string; label: string; required: boolean }[];
}
export interface Config {
  name: string;
  color: string;
  admin: boolean;
  modules: Spec[];
  members: { id: string; name: string; code: string }[];
  preferences?: Policy;
  choices?: Pick<Spec, 'key' | 'label' | 'approval'>[];
  reviewRoles?: string[];
}
export interface Draft {
  title: string;
  description: string;
  parent: string | null;
  assignee: string | null;
  values: Record<string, string>;
}
export interface Entry extends Draft {
  id: string;
  version: number;
  kind: string;
  code: string;
  actions: string[];
  archivable: boolean;
  archived: boolean;
  editable: boolean;
  commentable: boolean;
  state: string;
  reviewer?: string;
  owner: string;
  createdAt: string;
  updatedAt: string;
  currency?: string;
  totalMinor: number | null;
  activity: { by: string; event: string; note: string; at: string }[];
  attachment?: { name: string; size: number };
}
export interface Result {
  items: Entry[];
  counts: Record<string, number>;
  totals: Record<string, number>;
  total: number;
  page: number;
  totalPages: number;
}
export interface Alert {
  id: string;
  message: string;
  record: string;
  kind: string;
  createdAt: string;
  readAt: string | null;
}
export interface Inbox {
  items: Alert[];
  unread: number;
}
export interface Metric {
  kind: string;
  state: string;
  count: number;
  hours: number;
  points: number;
  amount: number;
  currency?: string;
  flow?: string;
}
@Injectable({ providedIn: 'root' })
export class OperationsService {
  readonly changed = new Subject<void>();
  private api = inject(ApiService);
  private http = inject(HttpClient);
  private base = '/operations/records/';
  config() {
    return this.api.get<Config>('/operations/config');
  }
  report() {
    return this.api.get<Metric[]>('/operations/reports');
  }
  configure(p: Policy) {
    return this.api.put('/operations/config', p);
  }
  list(kind: string, query: Record<string, string | number | undefined>) {
    return this.api.get<Result>(this.base + kind, query);
  }
  get(kind: string, id: string) {
    return this.api.get<Entry>(this.base + kind + '/' + id);
  }
  save(kind: string, draft: Draft, row?: Entry) {
    const url = this.base + kind;
    return (
      row
        ? this.api.put<Entry>(url + '/' + row.id, { ...draft, version: row.version })
        : this.api.post<Entry>(url, draft)
    ).pipe(map((r) => r.data));
  }
  act(row: Entry, action: string, note: string) {
    return this.api
      .post<Entry>(this.base + row.kind + '/' + row.id + '/actions', {
        action,
        note,
        version: row.version,
      })
      .pipe(map((r) => r.data));
  }
  inbox() {
    return this.api.get<Inbox>('/operations/inbox');
  }
  read(id?: string) {
    return this.api.patch<Inbox>('/operations/inbox', { id }).pipe(map((r) => r.data));
  }
  file(row: Entry, file: File) {
    return this.http
      .put<ApiSuccess<Entry>>(this.api.url(this.base + row.kind + '/' + row.id + '/file'), file, {
        headers: { 'Content-Type': 'application/octet-stream' },
        params: { version: row.version, name: file.name },
      })
      .pipe(map((r) => r.data));
  }
  download(row: Entry) {
    return this.http.get(this.api.url(this.base + row.kind + '/' + row.id + '/file'), {
      responseType: 'blob',
    });
  }
}
export function download(name: string, blob: Blob) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}
