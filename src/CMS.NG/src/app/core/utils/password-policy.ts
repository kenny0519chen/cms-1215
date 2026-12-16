import { AbstractControl, ValidationErrors } from '@angular/forms';

/** Same wording as the API (PasswordPolicy.Message); shown under the new-password field. */
export const PASSWORD_POLICY_MESSAGE =
  '密碼長度至少需 8 碼，且內容須至少包含四種字元的其中三種：大寫英文／小寫英文／數字／符號\n' +
  'Password must be at least 8 characters and contain at least 3 of the 4 classes: uppercase / lowercase / digit / symbol.';

/** At least 8 characters and at least 3 of: uppercase, lowercase, digit, symbol (mirrors the API rule). */
export function isStrongPassword(value: string): boolean {
  if (value.length < 8) return false;
  const classes = [/[A-Z]/, /[a-z]/, /[0-9]/, /[^A-Za-z0-9\s]/].filter((re) => re.test(value)).length;
  return classes >= 3;
}

export function passwordPolicyValidator(control: AbstractControl<string>): ValidationErrors | null {
  const value = control.value;
  return !value || isStrongPassword(value) ? null : { passwordPolicy: true };
}

/** Group validator: newPassword and confirmPassword must be identical. */
export function passwordsMatchValidator(group: AbstractControl): ValidationErrors | null {
  const next = group.get('newPassword')?.value as string;
  const confirm = group.get('confirmPassword')?.value as string;
  return confirm && next !== confirm ? { mismatch: true } : null;
}
