import { Component, computed, inject, signal } from '@angular/core';
import { PASSWORD_POLICY_MESSAGE, passwordPolicyValidator, passwordsMatchValidator } from '@core/utils/password-policy';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '@core/auth/auth.service';
import { httpErrorMessage } from '@core/utils/http-error.util';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputText } from 'primeng/inputtext';

/** The signed-in user's own page. UserName and the password can be changed; UserId and roles are display only. */
@Component({
  selector: 'app-profile',
  imports: [ReactiveFormsModule, ButtonModule, InputText],
  templateUrl: './profile.html',
  styleUrl: './profile.scss',
})
export class Profile {
  private readonly auth = inject(AuthService);
  private readonly messages = inject(MessageService);

  readonly userId = computed(() => this.auth.profile()?.userId ?? '');
  readonly roles = this.auth.roles;
  readonly saving = signal(false);

  readonly form = inject(NonNullableFormBuilder).group({
    userName: [this.auth.userName(), [Validators.required, Validators.maxLength(200), Validators.pattern(/\S/)]],
  });

  readonly policyMessage = PASSWORD_POLICY_MESSAGE;
  readonly changing = signal(false);

  readonly passwordForm = inject(NonNullableFormBuilder).group(
    {
      currentPassword: ['', [Validators.required]],
      newPassword: ['', [Validators.required, passwordPolicyValidator]],
      confirmPassword: ['', [Validators.required]],
    },
    { validators: passwordsMatchValidator },
  );

  showError(): boolean {
    const control = this.form.controls.userName;
    return control.invalid && control.touched;
  }

  save(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;

    const userName = this.form.controls.userName.value.trim();
    this.saving.set(true);
    this.auth.updateProfile(userName).subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.form.controls.userName.setValue(saved.userName);
        this.messages.add({ severity: 'success', summary: '已儲存', detail: saved.userName });
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.messages.add({ severity: 'error', summary: '儲存失敗', detail: httpErrorMessage(error) });
      },
    });
  }

  passwordError(name: 'currentPassword' | 'newPassword'): boolean {
    const control = this.passwordForm.controls[name];
    return control.invalid && control.touched;
  }

  confirmError(): boolean {
    const control = this.passwordForm.controls.confirmPassword;
    return control.touched && (control.hasError('required') || this.passwordForm.hasError('mismatch'));
  }

  changePassword(): void {
    this.passwordForm.markAllAsTouched();
    if (this.passwordForm.invalid || this.changing()) return;

    this.changing.set(true);
    this.auth.changePassword(this.passwordForm.getRawValue()).subscribe({
      next: () => {
        this.changing.set(false);
        this.passwordForm.reset();
        this.messages.add({ severity: 'success', summary: '密碼已變更', detail: 'Password changed.' });
      },
      error: (error: unknown) => {
        this.changing.set(false);
        this.messages.add({ severity: 'error', summary: '變更密碼失敗', detail: httpErrorMessage(error) });
      },
    });
  }
}
