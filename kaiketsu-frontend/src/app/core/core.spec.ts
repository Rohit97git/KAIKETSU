import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, FormGroup } from '@angular/forms';
import { describe, expect, it } from 'vitest';
import { navigationFor } from '../layouts/navigation';
import { diffSnapshots } from '../modules/audit/audit-log.page';
import { grantsToMap, mapToGrants } from '../modules/roles/roles.service';
import { applyServerErrors } from '../shared/forms/server-errors';
import { matchFields, passwordStrength } from '../shared/forms/validators';
import { formatDate } from '../shared/pipes/kai-date.pipe';
import { ApiError } from './api/api-error';
import { coversGrants, hasPermission } from './auth/auth.models';

describe('ApiError.from', () => {
  it('reads code, message, details and request id from the API envelope', () => {
    const error = ApiError.from(
      new HttpErrorResponse({
        status: 400,
        error: {
          success: false,
          message: 'Request validation failed',
          error: { code: 'VALIDATION_ERROR', details: [{ location: 'body', path: 'email', message: 'Must be a valid email address' }] },
          requestId: 'req-1',
        },
      }),
    );
    expect(error).toMatchObject({ status: 400, code: 'VALIDATION_ERROR', message: 'Request validation failed', requestId: 'req-1' });
    expect(error.details).toHaveLength(1);
  });

  it('turns status 0 into a network error with a friendly message', () => {
    const error = ApiError.from(new HttpErrorResponse({ status: 0 }));
    expect(error.code).toBe('NETWORK_ERROR');
    expect(error.userMessage).toContain('Cannot reach');
  });

  it('handles gateway errors that are not API envelopes', () => {
    const error = ApiError.from(new HttpErrorResponse({ status: 502, statusText: 'Bad Gateway', error: '<html>' }));
    expect(error.code).toBe('INTERNAL_ERROR');
  });
});

describe('permissions', () => {
  const held = { 'users.read': 'team', 'roles.read': 'company' } as const;

  it('compares scopes: company covers team covers own', () => {
    expect(hasPermission(held, 'users.read', 'own')).toBe(true);
    expect(hasPermission(held, 'users.read', 'team')).toBe(true);
    expect(hasPermission(held, 'users.read', 'company')).toBe(false);
    expect(hasPermission(held, 'audit.read')).toBe(false);
  });

  it('refuses to grant more than is held (mirrors the API rule)', () => {
    expect(coversGrants(held, ['users.read:own', 'roles.read:company'])).toBe(true);
    expect(coversGrants(held, ['users.read:company'])).toBe(false);
    expect(coversGrants(held, ['audit.read:company'])).toBe(false);
  });

  it('converts grants to a scope map and back', () => {
    const grants = ['users.read:team', 'company.read:company'];
    expect(grantsToMap(grants)).toEqual({ 'users.read': 'team', 'company.read': 'company' });
    expect(mapToGrants({ 'users.read': 'team', 'company.read': 'company', 'audit.read': null })).toEqual([
      'company.read:company',
      'users.read:team',
    ]);
  });

  it('builds the menu from permissions', () => {
    const labels = (map: Parameters<typeof navigationFor>[0]) =>
      navigationFor(map).flatMap((group) => group.items.map((item) => item.label));

    expect(labels({ 'company.read': 'company', 'users.read': 'own' })).toEqual(['Dashboard', 'Work hub', 'Operations', 'Company', 'My account']);
    expect(labels({ 'users.read': 'team' })).toContain('My team');
    expect(labels({ 'users.read': 'team' })).not.toContain('Departments');
    expect(labels({ 'users.read': 'company', 'audit.read': 'company' })).toEqual(['Dashboard', 'Work hub', 'Operations', 'People', 'Departments', 'Audit log', 'My account']);
  });
});

describe('form helpers', () => {
  it('puts API field errors on the matching controls and returns the rest', () => {
    const form = new FormGroup({ email: new FormControl(''), name: new FormControl('') });
    const error = new ApiError(400, 'VALIDATION_ERROR', 'Request validation failed', [
      { path: 'email', message: 'Must be a valid email address' },
      { path: 'other', message: 'Unexpected' },
    ]);
    const unmatched = applyServerErrors(form, error);

    expect(form.controls.email.errors).toEqual({ server: 'Must be a valid email address' });
    expect(form.controls.email.touched).toBe(true);
    expect(unmatched).toEqual(['other: Unexpected']);
  });

  it('applies the same password rules as the API', () => {
    const check = (value: string) => passwordStrength(new FormControl(value));
    expect(check('short1')).not.toBeNull();
    expect(check('lettersonly')).not.toBeNull();
    expect(check('12345678')).not.toBeNull();
    expect(check('a'.repeat(72) + '1')).not.toBeNull();
    expect(check('Kaiketsu2026')).toBeNull();
  });

  it('flags a confirmation that does not match', () => {
    const form = new FormGroup(
      { password: new FormControl('Kaiketsu2026'), confirm: new FormControl('Kaiketsu2025') },
      { validators: matchFields('password', 'confirm') },
    );
    expect(form.controls.confirm.hasError('mismatch')).toBe(true);
    form.controls.confirm.setValue('Kaiketsu2026');
    expect(form.controls.confirm.errors).toBeNull();
  });
});

describe('formatDate', () => {
  const instant = '2026-03-04T23:30:00Z';

  it('uses the company date format', () => {
    expect(formatDate(instant, 'DD-MM-YYYY', 'UTC')).toBe('04-03-2026');
    expect(formatDate(instant, 'MM-DD-YYYY', 'UTC')).toBe('03-04-2026');
    expect(formatDate(instant, 'YYYY-MM-DD', 'UTC', true)).toBe('2026-03-04 23:30');
  });

  it('uses the company time zone, which can change the day', () => {
    expect(formatDate(instant, 'DD-MM-YYYY', 'Asia/Kolkata', true)).toBe('05-03-2026 05:00');
  });

  it('shows a dash for missing or invalid dates', () => {
    expect(formatDate(null, 'DD-MM-YYYY', 'UTC')).toBe('—');
    expect(formatDate('not a date', 'DD-MM-YYYY', 'UTC')).toBe('—');
  });
});

describe('diffSnapshots', () => {
  it('lists only changed fields, flattening nested objects', () => {
    const changes = diffSnapshots(
      { status: 'Active', roles: ['a'], address: { city: 'Pune' } },
      { status: 'Suspended', roles: ['a'], address: { city: 'Pune' } },
    );
    expect(changes).toEqual([{ field: 'status', before: 'Active', after: 'Suspended' }]);
  });

  it('shows every field when there is no "before"', () => {
    expect(diffSnapshots(null, { name: 'Team Lead' })).toEqual([{ field: 'name', before: '—', after: 'Team Lead' }]);
  });
});
