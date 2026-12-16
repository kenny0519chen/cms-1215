import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { RowAuditBadge } from '@core/components/row-audit-badge/row-audit-badge';
import { MenuService } from '@core/menu/menu.service';
import { httpErrorMessage, showHttpError } from '@core/utils/http-error.util';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Observable } from 'rxjs';
import { MenuGroupRequest } from '../menu-group.model';
import { MenuGroupService } from '../menu-group.service';
import { MENU_ICONS } from '../menu-icons';


@Component({
  selector: 'app-menu-group-form',
  imports: [RowAuditBadge, ReactiveFormsModule, RouterLink, ButtonModule, InputText, Message, Select],
  templateUrl: './menu-group-form.html',
  styleUrl: './menu-group-form.scss',
})
export class MenuGroupForm implements OnInit {
  private readonly service = inject(MenuGroupService);
  private readonly menu = inject(MenuService);
  private readonly messages = inject(MessageService);
  private readonly router = inject(Router);

  /** pkid, bound from the route; undefined when adding. */
  readonly id = input<string>();
  readonly isEdit = computed(() => this.id() !== undefined);

  /** The pkid of the record being edited, for its history badge. */
  readonly recordPkid = computed(() => Number(this.id()));

  readonly icons = MENU_ICONS;

  /** Saving stays disabled until the group has loaded, so that a partial form can never overwrite data. */
  readonly ready = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  private readonly builder = inject(NonNullableFormBuilder);
  /** A label: not blank, and no longer than the column. */
  private readonly labelRules = [Validators.required, Validators.maxLength(50), Validators.pattern(/\S/)];

  readonly form = this.builder.group({
    labelZh: ['', this.labelRules],
    labelEn: ['', this.labelRules],
    icon: ['', Validators.required],
  });

  ngOnInit(): void {
    const id = this.id();
    if (id === undefined) {
      this.ready.set(true);
      return;
    }

    this.service.getById(Number(id)).subscribe({
      next: (group) => {
        this.form.patchValue(group);
        this.ready.set(true);
      },
      error: (error) => this.error.set(httpErrorMessage(error)),
    });
  }

  showError(name: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[name];
    return control.invalid && control.touched;
  }

  save(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || !this.ready() || this.saving()) return;

    const value = this.form.getRawValue();
    const request: MenuGroupRequest = {
      pkid: this.isEdit() ? this.recordPkid() : 0,
      labelZh: value.labelZh.trim(),
      labelEn: value.labelEn.trim(),
      icon: value.icon,
    };

    this.saving.set(true);
    const save$: Observable<unknown> = this.isEdit()
      ? this.service.update(request)
      : this.service.create(request);
    save$.subscribe({
      next: () => {
        this.messages.add({ severity: 'success', summary: '已儲存', detail: request.labelZh });
        this.menu.load();
        this.router.navigate(['/menus']);
      },
      error: (error) => {
        this.saving.set(false);
        showHttpError(this.messages, '儲存失敗', error);
      },
    });
  }
}
