import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { AbstractControl } from '@angular/forms';
import { controlErrorMessage } from '../forms/server-errors';

/**
 * Error line under a form field: client-side validation or the backend's own
 * message for that field (see applyServerErrors).
 *
 * Default change detection on purpose: control state (touched, errors) is not a
 * signal, so this re-checks whenever its form component does.
 */
@Component({
  selector: 'kai-field-error',
  changeDetection: ChangeDetectionStrategy.Default,
  template: `
    @if (message(); as text) {
      <small class="field-error" role="alert">{{ text }}</small>
    }
  `,
})
export class FieldErrorComponent {
  readonly control = input.required<AbstractControl | null>();
  readonly label = input('This field');

  message(): string | null {
    return controlErrorMessage(this.control(), this.label());
  }
}
