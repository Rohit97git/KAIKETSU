import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/**
 * Same rules as the backend's `password` validator (core/validators.js):
 * 8+ characters, at most 72 bytes (bcrypt's limit), a letter and a number.
 */
export const passwordStrength: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value: string = control.value ?? '';
  if (!value) return null;
  if (value.length < 8) return { passwordStrength: 'Password must be at least 8 characters long' };
  if (new TextEncoder().encode(value).length > 72) return { passwordStrength: 'Password is too long (max 72 bytes)' };
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) {
    return { passwordStrength: 'Password must contain a letter and a number' };
  }
  return null;
};

/** Group validator: `confirm` must equal `password`. Sets the error on the confirm control. */
export const matchFields =
  (field: string, confirmField: string): ValidatorFn =>
  (group: AbstractControl): ValidationErrors | null => {
    const confirm = group.get(confirmField);
    if (!confirm) return null;
    const mismatch = !!confirm.value && group.get(field)?.value !== confirm.value;
    const { mismatch: _ignored, ...others } = confirm.errors ?? {};
    if (mismatch) {
      confirm.setErrors({ ...others, mismatch: true });
    } else {
      confirm.setErrors(Object.keys(others).length ? others : null);
    }
    return null;
  };

/** Backend: 2-20 letters, digits or hyphens, starting with a letter or digit. */
export const COMPANY_CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]{1,19}$/;

/** Backend: 2-40 characters, letters, digits, underscore, starting with a letter. */
export const ROLE_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_]{1,39}$/;
