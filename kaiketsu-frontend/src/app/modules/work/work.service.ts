import { inject, Injectable } from '@angular/core';
import { ApiService } from '../../core/api/api.service';
export interface Row {
  id: string;
  version: number;
}
interface Owned extends Row {
  owner: string;
  person: string;
}
export interface Shift extends Owned {
  date: string;
  start: string;
  end: string | null;
  minutes: number;
  breakMinutes: number;
  paused: boolean;
}
export interface Holiday extends Row {
  name: string;
  date: string;
}
export interface Leave extends Owned {
  from: string;
  to: string;
  category: string;
  days: number;
  status: string;
}
export interface Task extends Owned {
  checklist: { id: string; text: string; done: boolean }[];
  title: string;
  priority: string;
  status: string;
  due: string;
}
export interface Workspace {
  today: string;
  timezone: string;
  manager: boolean;
  team: boolean;
  clock: 'Ready' | 'Working' | 'On break' | 'Complete';
  shifts: Shift[];
  holidays: Holiday[];
  leaves: Leave[];
  tasks: Task[];
  summary: { minutes: number; pending: number; overdue: number; nextHoliday: string | null };
}
@Injectable({ providedIn: 'root' })
export class WorkService {
  private api = inject(ApiService);
  load(team: boolean) {
    return this.api.get<Workspace>('/work', { team });
  }
  clock(action: 'in' | 'out' | 'break' | 'resume') {
    return this.api.post('/work/attendance', { action });
  }
  requestLeave(data: Pick<Leave, 'category' | 'from' | 'to'>) {
    return this.api.post('/work/leave', data);
  }
  addHoliday(data: Pick<Holiday, 'date' | 'name'>) {
    return this.api.post('/work/holidays', data);
  }
  removeHoliday(row: Holiday) {
    return this.api.delete('/work/holidays/' + row.id + '?version=' + row.version);
  }
  check(task: Task, item: string, done: boolean) {
    return this.api.patch('/work/tasks/' + task.id, { version: task.version, item, done });
  }
  createTask(
    data: Pick<Task, 'title' | 'due' | 'priority'> & { checklist: string[] },
    owner?: string,
  ) {
    return this.api.post('/work/tasks', { ...data, owner });
  }
  transition(type: 'tasks' | 'leave', row: Row, status: string) {
    return this.api.patch('/work/' + type + '/' + row.id, { version: row.version, status });
  }
}
