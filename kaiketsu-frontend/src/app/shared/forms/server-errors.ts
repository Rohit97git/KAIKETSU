import { AbstractControl, FormGroup } from '@angular/forms';
import { ApiError } from '../../core/api/api-error';

/**
 * Copies the backend's field-level validation errors onto the matching form
 * controls (as `{ server: message }`), so they show next to the field.
 *
 * `aliases` maps API paths to form paths when they differ,
 * e.g. { companyEmail: 'company.email' }.
 *
 * Returns the error messages that did not match any control, for a form-level banner.
 */
export const applyServerErrors = (
  form: FormGroup,
  error: unknown,
  aliases: Record<string, string> = {},
): string[] => {
  const apiError = ApiError.from(error);
  const unmatched: string[] = [];

  for (const detail of apiError.details) {
    const path = detail.path ? (aliases[detail.path] ?? detail.path) : '';
    const control = path ? form.get(path) : null;
    if (control && detail.message) {
      control.setErrors({ ...(control.errors ?? {}), server: detail.message });
      control.markAsTouched();
    } else if (detail.message) {
      unmatched.push(detail.path ? `${detail.path}: ${detail.message}` : detail.message);
    }
  }
  return unmatched;
};

/** Message for the first error on a control, matching the backend's wording where possible. */
export const controlErrorMessage = (control: AbstractControl | null, label = 'This field'): string | null => {
  if (!control || !control.errors || !(control.touched || control.dirty)) return null;
  const errors = control.errors;

  if (errors['server']) return errors['server'];
  if (errors['required']) return `${label} is required`;
  if (errors['email']) return 'Must be a valid email address';
  if (errors['minlength']) return `${label} must be at least ${errors['minlength'].requiredLength} characters`;
  if (errors['maxlength']) return `${label} must be at most ${errors['maxlength'].requiredLength} characters`;
  if (errors['pattern']) return `${label} has an invalid format`;
  if (errors['passwordStrength']) return errors['passwordStrength'];
  if (errors['mismatch']) return 'Passwords do not match';
  return `${label} is invalid`;
};
