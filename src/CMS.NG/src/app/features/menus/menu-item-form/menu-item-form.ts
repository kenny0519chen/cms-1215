import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { RowAuditBadge } from '@core/components/row-audit-badge/row-audit-badge';
import { APP_PAGES, isAdminOnlyPage } from '@core/menu/app-pages';
import { MenuItem } from '@core/menu/menu.model';
import { MenuService } from '@core/menu/menu.service';
import { httpErrorMessage, showHttpError } from '@core/utils/http-error.util';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { Checkbox } from 'primeng/checkbox';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { forkJoin, Observable, of } from 'rxjs';
import { MENU_ICONS } from '../menu-icons';
import { MenuGroupService } from '../menu-group.service';
import { MenuItemService } from '../menu-item.service';

@Component({
  selector: 'app-menu-item-form',
  imports: [RowAuditBadge, ReactiveFormsModule, RouterLink, ButtonModule, Checkbox, InputText, Message, Select],
  templateUrl: './menu-item-form.html',
  styleUrl: '../menu-group-form/menu-group-form.scss',
})
export class MenuItemForm implements OnInit {
  private readonly service = inject(MenuItemService);
  private readonly groupService = inject(MenuGroupService);
  private readonly menu = inject(MenuService);
  private readonly messages = inject(MessageService);
  private readonly router = inject(Router);

  /** pkid, bound from the route; undefined when adding. */
  readonly id = input<string>();
  readonly isEdit = computed(() => this.id() !== undefined);

  /** The pkid of the record being edited, for its history badge. */
  readonly recordPkid = computed(() => Number(this.id()));

  readonly icons = MENU_ICONS;
  readonly pages = APP_PAGES.map((page) => ({
    route: page.route,
    label: `${page.name} ${page.route}${page.adminOnly ? '（限 Admin）' : ''}`,
  }));
  readonly groups = signal<{ pkid: number; label: string }[]>([]);

  /** Saving stays disabled until everything has loaded, so that a partial form can never overwrite data. */
  readonly ready = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  private readonly builder = inject(NonNullableFormBuilder);
  /** A label: not blank, and no longer than the column. */
  private readonly labelRules = [Validators.required, Validators.maxLength(50), Validators.pattern(/\S/)];

  readonly form = this.builder.group({
    labelZh: ['', this.labelRules],
    labelEn: ['', this.labelRules],
    route: ['', Validators.required],
    icon: ['', Validators.required],
    menuGroupId: new FormControl<number | null>(null, Validators.required),
    isPublic: [false],
  });

  constructor() {
    // An Admin-only page cannot be visible to all: the others would only get a refusal from it.
    this.form.controls.route.valueChanges.pipe(takeUntilDestroyed()).subscribe((route) => {
      const isPublic = this.form.controls.isPublic;
      if (isAdminOnlyPage(route)) {
        isPublic.setValue(false);
        isPublic.disable();
      } else {
        isPublic.enable();
      }
    });
  }

  ngOnInit(): void {
    const item$: Observable<MenuItem | null> = this.isEdit() ? this.service.getById(this.recordPkid()) : of(null);
    forkJoin({ groups: this.groupService.getAll(), item: item$ }).subscribe({
      next: ({ groups, item }) => {
        this.groups.set(groups.map((g) => ({ pkid: g.pkid, label: `${g.labelZh} ${g.labelEn}` })));
        if (item) this.form.patchValue(item);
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

    // The raw value includes the disabled "visible to all" box.
    const value = this.form.getRawValue();
    const item: MenuItem = {
      ...value,
      pkid: this.isEdit() ? this.recordPkid() : 0,
      menuGroupId: value.menuGroupId!,
      labelZh: value.labelZh.trim(),
      labelEn: value.labelEn.trim(),
    };

    this.saving.set(true);
    const save$: Observable<unknown> = this.isEdit() ? this.service.update(item) : this.service.create(item);
    save$.subscribe({
      next: () => {
        this.messages.add({ severity: 'success', summary: '已儲存', detail: item.labelZh });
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
