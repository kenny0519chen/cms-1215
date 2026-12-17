import { DatePipe } from '@angular/common';
import { Component, inject, OnInit, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { showHttpError } from '@core/utils/http-error.util';
import { escapeHtml } from '@core/utils/html.util';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { TableModule } from 'primeng/table';
import { ApiKey } from './api-key.model';
import { ApiKeyService } from './api-key.service';

/** The signed-in user's keys for the Claude Code usage hook. A key's text is only ever shown when it is created. */
@Component({
  selector: 'app-api-keys',
  imports: [ReactiveFormsModule, DatePipe, ButtonModule, InputText, TableModule],
  templateUrl: './api-keys.html',
  styleUrl: './api-keys.scss',
})
export class ApiKeys implements OnInit {
  private readonly service = inject(ApiKeyService);
  private readonly messages = inject(MessageService);
  private readonly confirmation = inject(ConfirmationService);

  readonly keys = signal<ApiKey[]>([]);
  readonly newKey = signal<string | null>(null);
  readonly creating = signal(false);
  readonly name = inject(NonNullableFormBuilder).control('', [
    Validators.required,
    Validators.maxLength(50),
    Validators.pattern(/\S/),
  ]);

  ngOnInit(): void {
    this.load();
  }

  create(): void {
    this.name.markAsTouched();
    if (this.name.invalid || this.creating()) return;

    this.creating.set(true);
    this.service.create(this.name.value.trim()).subscribe({
      next: ({ key }) => {
        this.creating.set(false);
        this.newKey.set(key);
        this.name.reset();
        this.load();
      },
      error: (error: unknown) => {
        this.creating.set(false);
        showHttpError(this.messages, '產生金鑰失敗', error);
      },
    });
  }

  confirmRevoke(key: ApiKey): void {
    this.confirmation.confirm({
      header: '撤銷金鑰',
      message: `確定要撤銷「${escapeHtml(key.name)}」？使用此金鑰的電腦將無法再回報用量。`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '撤銷',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary' },
      accept: () => this.revoke(key),
    });
  }

  private revoke(key: ApiKey): void {
    this.service.revoke(key.pkid).subscribe({
      next: () => {
        this.messages.add({ severity: 'success', summary: '已撤銷', detail: key.name });
        this.load();
      },
      error: (error: unknown) => showHttpError(this.messages, '撤銷失敗', error),
    });
  }

  private load(): void {
    this.service.getAll().subscribe({
      next: (keys) => this.keys.set(keys),
      error: (error: unknown) => showHttpError(this.messages, '載入金鑰失敗', error),
    });
  }
}
