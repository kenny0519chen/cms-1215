import { AbstractControl, Validators } from '@angular/forms';

/** A label of a menu group or item: not blank, and no longer than the column. */
export const LABEL_RULES = [Validators.required, Validators.maxLength(50), Validators.pattern(/\S/)];

/** An error shows once the user has left the field, or has tried to save. */
export function showError(control: AbstractControl): boolean {
  return control.invalid && control.touched;
}
