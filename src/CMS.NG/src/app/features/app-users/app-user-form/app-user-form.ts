import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { LookupService } from '@core/services/lookup.service';
import { escapeHtml } from '@core/utils/html.util';
import { httpErrorMessage } from '@core/utils/http-error.util';
import { RowAuditBadge } from '@core/components/row-audit-badge/row-audit-badge';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { Checkbox } from 'primeng/checkbox';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { MultiSelect } from 'primeng/multiselect';
import { forkJoin, Observable, of } from 'rxjs';
import { AppUserRequest } from '../app-user.model';
import { AppUserService } from '../app-user.service';

@Component({
  selector: 'app-app-user-form',
  imports: [RowAuditBadge, ReactiveFormsModule, RouterLink, ButtonModule, Checkbox, InputText, Message, MultiSelect],
  templateUrl: './app-user-form.html',
  styleUrl: './app-user-form.scss',
})
export class AppUserForm implements OnInit {
  private readonly service = inject(AppUserService);
  private readonly lookups = inject(LookupService);
  private readonly messages = inject(MessageService);
  private readonly router = inject(Router);
  private readonly confirmation = inject(ConfirmationService);
  /** The reset button is shown only to Admins; the API enforces the role as well. */
  readonly isAdmin = inject(AuthService).isAdmin;

  /** UserId, bound from the route; undefined when adding. */
  readonly id = input<string>();
  readonly isEdit = computed(() => this.id() !== undefined);

  readonly roleOptions = signal<{ roleId: string; label: string }[]>([]);
  /** Saving stays disabled until everything has loaded, so that a partial form can never overwrite data. */
  readonly ready = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  readonly form = inject(NonNullableFormBuilder).group({
    pkid: 0,
    // Not blank, and no "/" because the value is used in URLs.
    userId: ['', [Validators.required, Validators.maxLength(200), Validators.pattern(/^(?=.*\S)[^/]+$/)]],
    userName: ['', [Validators.required, Validators.maxLength(200), Validators.pattern(/\S/)]],
    isActive: true,
    roleIds: [[] as string[]],
  });

  ngOnInit(): void {
    const id = this.id();
    if (id !== undefined) this.form.controls.userId.disable();

    forkJoin({
      roles: this.lookups.getAppRoles(),
      user: id === undefined ? of(null) : this.service.getById(id),
    }).subscribe({
      next: ({ roles, user }) => {
        this.roleOptions.set(
          roles.map(({ roleId, roleName }) => ({ roleId, label: `${roleName} (${roleId})` })),
        );
        if (user) {
          this.form.patchValue({
            ...user,
            roleIds: user.roles.map((role) => role.roleId),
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

  readonly resetting = signal(false);

  confirmResetPassword(): void {
    const id = this.id();
    if (id === undefined || !this.isAdmin() || this.resetting()) return;

    this.confirmation.confirm({
      header: '重設密碼',
      message: `確定要將「${escapeHtml(id)}」的密碼重設為系統預設密碼？`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '重設',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary' },
      accept: () => this.resetPassword(id),
    });
  }

  private resetPassword(userId: string): void {
    this.resetting.set(true);
    this.service.resetPassword(userId).subscribe({
      next: () => {
        this.resetting.set(false);
        this.messages.add({ severity: 'success', summary: '已重設為預設密碼', detail: userId });
      },
      error: (error) => {
        this.resetting.set(false);
        this.messages.add({ severity: 'error', summary: '重設密碼失敗', detail: httpErrorMessage(error) });
      },
    });
  }

  save(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || !this.ready() || this.saving()) return;

    const value = this.form.getRawValue();
    const request: AppUserRequest = {
      ...value,
      userId: this.isEdit() ? value.userId : value.userId.trim(),
      userName: value.userName.trim(),
    };

    this.saving.set(true);
    const save$: Observable<unknown> = this.isEdit()
      ? this.service.update(request)
      : this.service.create(request);
    save$.subscribe({
      next: () => {
        this.messages.add({ severity: 'success', summary: '已儲存', detail: request.userName });
        this.router.navigate(['/app-users']);
      },
      error: (error) => {
        this.saving.set(false);
        this.messages.add({ severity: 'error', summary: '儲存失敗', detail: httpErrorMessage(error) });
      },
    });
  }
}
