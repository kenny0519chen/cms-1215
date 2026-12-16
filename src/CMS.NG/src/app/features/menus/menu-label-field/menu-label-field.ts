import { Component, input } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { InputText } from 'primeng/inputtext';
import { showError } from '../menu-form';

/** One of the two labels of a menu group or item. */
@Component({
  selector: 'app-menu-label-field',
  imports: [ReactiveFormsModule, InputText],
  templateUrl: './menu-label-field.html',
  host: { class: 'field' },
})
export class MenuLabelField {
  readonly control = input.required<FormControl<string>>();
  readonly inputId = input.required<string>();
  readonly label = input.required<string>();

  protected readonly showError = showError;
}
