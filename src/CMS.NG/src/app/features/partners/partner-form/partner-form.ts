import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { httpErrorMessage } from '@core/utils/http-error.util';
import { RowAuditBadge } from '@core/components/row-audit-badge/row-audit-badge';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputNumber } from 'primeng/inputnumber';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Observable } from 'rxjs';
import { PartnerRequest } from '../partner.model';
import { PartnerService } from '../partner.service';

const requiredText = (maxLength: number) => [
  Validators.required,
  Validators.maxLength(maxLength),
  Validators.pattern(/\S/),
];

/** For varchar columns, which would store other characters as "?". */
const ASCII = Validators.pattern(/^[ -~]*$/);

@Component({
  selector: 'app-partner-form',
  imports: [RowAuditBadge, ReactiveFormsModule, RouterLink, ButtonModule, InputNumber, InputText, Message],
  templateUrl: './partner-form.html',
})
export class PartnerForm implements OnInit {
  private readonly service = inject(PartnerService);
  private readonly messages = inject(MessageService);
  private readonly router = inject(Router);

  readonly minInt = -2147483648;
  readonly maxInt = 2147483647;

  /** pkid, bound from the route; undefined when adding. */
  readonly id = input<string>();
  readonly isEdit = computed(() => this.id() !== undefined);

  /** The pkid of the record being edited, for its history badge. */
  readonly recordPkid = computed(() => Number(this.id()));

  /** Saving stays disabled until the partner has loaded, so that a partial form can never overwrite data. */
  readonly ready = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  readonly form = inject(NonNullableFormBuilder).group({
    name: ['', requiredText(50)],
    appKey: ['', [...requiredText(10), ASCII]],
    nameOnPartnerMenu: ['', requiredText(200)],
    nameOnCourseDetailPage: ['', requiredText(50)],
    displayOrder: [
      null as number | null,
      [Validators.required, Validators.min(this.minInt), Validators.max(this.maxInt)],
    ],
    imageFilename: ['', [Validators.maxLength(50), ASCII]],
  });

  ngOnInit(): void {
    const id = this.id();
    if (id === undefined) {
      this.ready.set(true);
      return;
    }

    this.service.getById(Number(id)).subscribe({
      next: (partner) => {
        this.form.patchValue({ ...partner, imageFilename: partner.imageFilename ?? '' });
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
    const request: PartnerRequest = {
      pkid: Number(this.id() ?? 0),
      name: value.name.trim(),
      appKey: value.appKey.trim(),
      nameOnPartnerMenu: value.nameOnPartnerMenu.trim(),
      nameOnCourseDetailPage: value.nameOnCourseDetailPage.trim(),
      displayOrder: value.displayOrder!,
      imageFilename: value.imageFilename.trim() || null,
    };

    this.saving.set(true);
    const save$: Observable<unknown> = this.isEdit()
      ? this.service.update(request)
      : this.service.create(request);
    save$.subscribe({
      next: () => {
        this.messages.add({ severity: 'success', summary: '已儲存', detail: request.name });
        this.router.navigate(['/partners']);
      },
      error: (error) => {
        this.saving.set(false);
        this.messages.add({ severity: 'error', summary: '儲存失敗', detail: httpErrorMessage(error) });
      },
    });
  }
}
