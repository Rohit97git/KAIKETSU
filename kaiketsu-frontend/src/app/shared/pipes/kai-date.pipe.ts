import { Pipe, PipeTransform, inject } from '@angular/core';
import { DateFormat } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';

const pad = (value: number) => String(value).padStart(2, '0');

/** Parts of `date` as seen in `timeZone`. */
const partsIn = (date: Date, timeZone: string) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute') };
};

export const formatDate = (
  value: string | Date | null | undefined,
  format: DateFormat,
  timeZone: string,
  withTime = false,
): string => {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';

  let p;
  try {
    p = partsIn(date, timeZone);
  } catch {
    p = partsIn(date, 'UTC');
  }
  const dd = pad(p.day);
  const mm = pad(p.month);
  const day =
    format === 'MM-DD-YYYY' ? `${mm}-${dd}-${p.year}` : format === 'YYYY-MM-DD' ? `${p.year}-${mm}-${dd}` : `${dd}-${mm}-${p.year}`;
  return withTime ? `${day} ${pad(p.hour)}:${pad(p.minute)}` : day;
};

/**
 * Formats dates the way the company configured them (Company settings:
 * date format and time zone), so every screen agrees.
 *
 *   {{ user.createdAt | kaiDate }}         21-12-2026
 *   {{ entry.createdAt | kaiDate: true }}  21-12-2026 14:05
 */
@Pipe({ name: 'kaiDate', pure: false })
export class KaiDatePipe implements PipeTransform {
  private readonly auth = inject(AuthService);

  transform(value: string | Date | null | undefined, withTime = false): string {
    const settings = this.auth.company()?.settings;
    return formatDate(
      value,
      settings?.dateFormat ?? 'DD-MM-YYYY',
      settings?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
      withTime,
    );
  }
}
