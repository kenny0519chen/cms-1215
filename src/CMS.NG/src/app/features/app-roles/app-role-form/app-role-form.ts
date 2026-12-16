import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { LookupService } from '@core/services/lookup.service';
import { httpErrorMessage } from '@core/utils/http-error.util';
import { RowAuditBadge } from '@core/components/row-audit-badge/row-audit-badge';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputNumber } from 'primeng/inputnumber';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { MultiSelect } from 'primeng/multiselect';
import { forkJoin, Observable, of } from 'rxjs';
import { AppRoleRequest } from '../app-role.model';
import { AppRoleService } from '../app-role.service';

@Component({
  selector: 'app-app-role-form',
  imports: [RowAuditBadge, ReactiveFormsModule, RouterLink, ButtonModule, InputNumber, InputText, Message, MultiSelect],
  templateUrl: './app-role-form.html',
  styleUrl: './app-role-form.scss',
})
export class AppRoleForm implements OnInit {
  private readonly service = inject(AppRoleService);
  private readonly lookups = inject(LookupService);
  private readonly messages = inject(MessageService);
  private readonly router = inject(Router);

  /** RoleId, bound from the route; undefined when adding. */
  readonly id = input<string>();
  readonly isEdit = computed(() => this.id() !== undefined);

  readonly userOptions = signal<{ userId: string; label: string }[]>([]);
  /** Saving stays disabled until everything has loaded, so that a partial form can never overwrite data. */
  readonly ready = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  readonly form = inject(NonNullableFormBuilder).group({
    pkid: 0,
    // Not blank, and no "/" because the value is used in URLs.
    roleId: ['', [Validators.required, Validators.maxLength(200), Validators.pattern(/^(?=.*\S)[^/]+$/)]],
    roleName: ['', [Validators.required, Validators.maxLength(200), Validators.pattern(/\S/)]],
    permissionLevel: [100 as number | null, Validators.required],
    description: ['', Validators.maxLength(400)],
    userIds: [[] as string[]],
  });

  ngOnInit(): void {
    const id = this.id();
    if (id !== undefined) this.form.controls.roleId.disable();

    forkJoin({
      users: this.lookups.getAppUsers(),
      role: id === undefined ? of(null) : this.service.getById(id),
    }).subscribe({
      next: ({ users, role }) => {
        this.userOptions.set(
          users.map(({ userId, userName }) => ({ userId, label: `${userName} (${userId})` })),
        );
        if (role) {
          this.form.patchValue({
            ...role,
            description: role.description ?? '',
            userIds: role.users.map((user) => user.userId),
          });
        }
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
    const request: AppRoleRequest = {
      ...value,
      roleId: this.isEdit() ? value.roleId : value.roleId.trim(),
      roleName: value.roleName.trim(),
      permissionLevel: value.permissionLevel!,
      description: value.description.trim() || null,
    };

    this.saving.set(true);
    const save$: Observable<unknown> = this.isEdit()
      ? this.service.update(request)
      : this.service.create(request);
    save$.subscribe({
      next: () => {
        this.messages.add({ severity: 'success', summary: '已儲存', detail: request.roleName });
        this.router.navigate(['/app-roles']);
      },
      error: (error) => {
        this.saving.set(false);
        this.messages.add({ severity: 'error', summary: '儲存失敗', detail: httpErrorMessage(error) });
      },
    });
  }
}
