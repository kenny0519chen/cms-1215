import { Component, input } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Select } from 'primeng/select';
import { showError } from '../menu-form';
import { MENU_ICONS } from '../menu-icons';

/** Picks the icon of a menu group or item, with a preview. */
@Component({
  selector: 'app-menu-icon-field',
  imports: [ReactiveFormsModule, Select],
  templateUrl: './menu-icon-field.html',
  styleUrl: './menu-icon-field.scss',
  host: { class: 'field' },
})
export class MenuIconField {
  readonly control = input.required<FormControl<string>>();

  protected readonly icons = MENU_ICONS;
  protected readonly showError = showError;
}
