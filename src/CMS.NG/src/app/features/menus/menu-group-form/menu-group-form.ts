import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { RowAuditBadge } from '@core/components/row-audit-badge/row-audit-badge';
import { MenuService } from '@core/menu/menu.service';
import { httpErrorMessage, showHttpError } from '@core/utils/http-error.util';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { Message } from 'primeng/message';
import { Observable } from 'rxjs';
import { MenuGroupRequest } from '../menu-group.model';
import { MenuGroupService } from '../menu-group.service';
import { MenuIconField } from '../menu-icon-field/menu-icon-field';
import { MenuLabelField } from '../menu-label-field/menu-label-field';
import { LABEL_RULES } from '../menu-form';

@Component({
  selector: 'app-menu-group-form',
  imports: [RowAuditBadge, ReactiveFormsModule, RouterLink, ButtonModule, Message, MenuIconField, MenuLabelField],
  templateUrl: './menu-group-form.html',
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

  /** Saving stays disabled until the group has loaded, so that a partial form can never overwrite data. */
  readonly ready = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  private readonly builder = inject(NonNullableFormBuilder);
  readonly form = this.builder.group({
    labelZh: ['', LABEL_RULES],
    labelEn: ['', LABEL_RULES],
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
        void this.router.navigate(['/menus']);
      },
      error: (error) => {
        this.saving.set(false);
        showHttpError(this.messages, '儲存失敗', error);
      },
    });
  }
}
