import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { httpErrorMessage } from '@core/utils/http-error.util';
import { RowAuditBadge } from '@core/components/row-audit-badge/row-audit-badge';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Observable } from 'rxjs';
import { CourseGroupRequest } from '../course-group.model';
import { CourseGroupService } from '../course-group.service';

const requiredText = (maxLength: number) => [
  Validators.required,
  Validators.maxLength(maxLength),
  Validators.pattern(/\S/),
];

@Component({
  selector: 'app-course-group-form',
  imports: [RowAuditBadge, ReactiveFormsModule, RouterLink, ButtonModule, InputText, Message],
  templateUrl: './course-group-form.html',
})
export class CourseGroupForm implements OnInit {
  private readonly service = inject(CourseGroupService);
  private readonly messages = inject(MessageService);
  private readonly router = inject(Router);

  /** pkid, bound from the route; undefined when adding. */
  readonly id = input<string>();
  readonly isEdit = computed(() => this.id() !== undefined);

  /** The pkid of the record being edited, for its history badge. */
  readonly recordPkid = computed(() => Number(this.id()));

  /** Saving stays disabled until the courseGroup has loaded, so that a partial form can never overwrite data. */
  readonly ready = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  readonly form = inject(NonNullableFormBuilder).group({
    description: ['', requiredText(100)],
  });

  ngOnInit(): void {
    const id = this.id();
    if (id === undefined) {
      this.ready.set(true);
      return;
    }

    this.service.getById(Number(id)).subscribe({
      next: (courseGroup) => {
        this.form.patchValue({ description: courseGroup.description });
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
    const request: CourseGroupRequest = {
      pkid: Number(this.id() ?? 0),
      description: value.description.trim(),
    };

    this.saving.set(true);
    const save$: Observable<unknown> = this.isEdit()
      ? this.service.update(request)
      : this.service.create(request);
    save$.subscribe({
      next: () => {
        this.messages.add({ severity: 'success', summary: '已儲存', detail: request.description });
        this.router.navigate(['/course-groups']);
      },
      error: (error) => {
        this.saving.set(false);
        this.messages.add({ severity: 'error', summary: '儲存失敗', detail: httpErrorMessage(error) });
      },
    });
  }
}
