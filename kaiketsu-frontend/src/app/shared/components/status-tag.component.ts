import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Tag } from 'primeng/tag';
import { UserStatus } from '../../core/auth/auth.models';

type Severity = 'success' | 'secondary' | 'info' | 'warn' | 'danger' | 'contrast';

const SEVERITY: Record<UserStatus, Severity> = {
  Active: 'success',
  Invited: 'info',
  Inactive: 'secondary',
  Suspended: 'warn',
  Left: 'contrast',
};

@Component({
  selector: 'kai-status-tag',
  imports: [Tag],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<p-tag [value]="status()" [severity]="severity()" [rounded]="true" />`,
})
export class StatusTagComponent {
  readonly status = input.required<UserStatus>();
  readonly severity = computed(() => SEVERITY[this.status()] ?? 'secondary');
}
