import { Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '@core/auth/auth.service';
import { httpErrorMessage } from '@core/utils/http-error.util';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputText } from 'primeng/inputtext';

/** The signed-in user's own page. Only UserName can be changed; UserId and roles are display only. */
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
}
