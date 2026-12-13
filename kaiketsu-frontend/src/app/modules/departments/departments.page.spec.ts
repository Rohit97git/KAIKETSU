import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { expect, it, vi } from 'vitest';
import { ApiService } from '../../core/api/api.service';
import { AuthService } from '../../core/auth/auth.service';
import { DepartmentsPage } from './departments.page';

it('keeps the saved roster intact until an edit succeeds and clears a removed lead', () => {
  const team = {
    id: 'd',
    name: 'Design',
    version: 3,
    active: true,
    lead: 'p',
    members: [{ id: 'p', fullName: 'Alex Lee' }],
  };
  const updated = { ...team, lead: null, members: [], version: 4 };
  const patch = vi.fn(() => of({ data: updated }));
  TestBed.configureTestingModule({
    providers: [
      { provide: ApiService, useValue: { get: () => of([team]), patch } },
      { provide: AuthService, useValue: { can: () => true } },
    ],
  });
  const page = TestBed.createComponent(DepartmentsPage).componentInstance;
  page.edit(team);
  page.remove(page.draft!, 'p');
  expect(team.members).toHaveLength(1);
  page.save(page.draft!);
  expect(patch).toHaveBeenCalledWith('/departments/d', {
    version: 3,
    lead: null,
    name: 'Design',
    active: true,
    members: [],
  });
  expect(page.rows()).toEqual([updated]);
});
