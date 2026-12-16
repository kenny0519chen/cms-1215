import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  CourseGroupLookup,
  LookupService,
  PartnerLookup,
  PublishStatusLookup,
} from '@core/services/lookup.service';
import { parseDateString, toDateString } from '@core/utils/date.util';
import { httpErrorMessage } from '@core/utils/http-error.util';
import { RowAuditBadge } from '@core/components/row-audit-badge/row-audit-badge';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { InputNumber } from 'primeng/inputnumber';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Textarea } from 'primeng/textarea';
import { ToggleSwitch } from 'primeng/toggleswitch';
import { forkJoin, Observable, of } from 'rxjs';
import { Course, CourseRequest } from '../course.model';
import { CourseService } from '../course.service';

const requiredText = (maxLength: number) => [
  Validators.required,
  Validators.maxLength(maxLength),
  Validators.pattern(/\S/),
];

/** For varchar columns, which would store other characters as "?". */
const ASCII = Validators.pattern(/^[ -~]*$/);

const MAX_INT = 2147483647;

/** Blank optional text is sent as null. */
const orNull = (text: string) => text.trim() || null;

@Component({
  selector: 'app-course-form',
  imports: [
    RowAuditBadge,
    ReactiveFormsModule,
    RouterLink,
    ButtonModule,
    DatePicker,
    InputNumber,
    InputText,
    Message,
    Select,
    Textarea,
    ToggleSwitch,
  ],
  templateUrl: './course-form.html',
})
export class CourseForm implements OnInit {
  private readonly service = inject(CourseService);
  private readonly lookups = inject(LookupService);
  private readonly messages = inject(MessageService);
  private readonly router = inject(Router);

  readonly maxInt = MAX_INT;

  /** pkid, bound from the route; undefined when adding. */
  readonly id = input<string>();
  readonly isEdit = computed(() => this.id() !== undefined);

  /** The pkid of the record being edited, for its history badge. */
  readonly recordPkid = computed(() => Number(this.id()));

  readonly partners = signal<PartnerLookup[]>([]);
  readonly courseGroups = signal<CourseGroupLookup[]>([]);
  readonly publishStatuses = signal<PublishStatusLookup[]>([]);

  /** Saving stays disabled until the course and every lookup have loaded, so that a partial form can never overwrite data. */
  readonly ready = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  readonly form = inject(NonNullableFormBuilder).group({
    title: ['', requiredText(200)],
    officialTitle: ['', Validators.maxLength(300)],
    courseId: ['', [...requiredText(50), ASCII]],
    prodCourseId: ['', [...requiredText(50), ASCII]],
    friendlyUrl: ['', requiredText(100)],
    displayOrder: [null as number | null, [Validators.required, Validators.min(-MAX_INT - 1), Validators.max(MAX_INT)]],
    partnerPkid: [null as number | null, Validators.required],
    courseGroupPkid: null as number | null,
    publishStatusPkid: [null as number | null, Validators.required],
    scheduleOn: [null as Date | null, Validators.required],
    scheduleOff: [null as Date | null, Validators.required],
    hour: [0 as number | null, [Validators.required, Validators.min(0), Validators.max(32767)]],
    listPrice: [0 as number | null, [Validators.required, Validators.min(0), Validators.max(999999999)]],
    learningCredit: [0 as number | null, [Validators.required, Validators.min(0), Validators.max(99999999.9)]],
    canRepeat: false,
    material: ['', Validators.maxLength(500)],
    objective: ['', Validators.maxLength(4000)],
    target: ['', Validators.maxLength(500)],
    prerequisites: ['', Validators.maxLength(4000)],
    outline: '',
    towardCertOrExam: '',
    note: ['', Validators.maxLength(4000)],
    otherInfo: ['', Validators.maxLength(4000)],
  });

  ngOnInit(): void {
    const id = this.id();
    const course$: Observable<Course | null> = id === undefined ? of(null) : this.service.getById(Number(id));

    forkJoin({
      course: course$,
      partners: this.lookups.getPartners(),
      groups: this.lookups.getCourseGroups(),
      statuses: this.lookups.getPublishStatuses(),
    }).subscribe({
      next: ({ course, partners, groups, statuses }) => {
        this.partners.set(partners);
        this.courseGroups.set(groups);
        this.publishStatuses.set(statuses);
        if (course) this.fill(course);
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

    const v = this.form.getRawValue();
    const request: CourseRequest = {
      pkid: Number(this.id() ?? 0),
      title: v.title.trim(),
      officialTitle: orNull(v.officialTitle),
      courseId: v.courseId.trim(),
      prodCourseId: v.prodCourseId.trim(),
      friendlyUrl: v.friendlyUrl.trim(),
      displayOrder: v.displayOrder!,
      partnerPkid: v.partnerPkid!,
      courseGroupPkid: v.courseGroupPkid,
      publishStatusPkid: v.publishStatusPkid!,
      scheduleOn: toDateString(v.scheduleOn!),
      scheduleOff: toDateString(v.scheduleOff!),
      hour: v.hour!,
      listPrice: v.listPrice!,
      learningCredit: v.learningCredit!,
      canRepeat: v.canRepeat,
      material: orNull(v.material),
      objective: orNull(v.objective),
      target: orNull(v.target),
      prerequisites: orNull(v.prerequisites),
      outline: orNull(v.outline),
      towardCertOrExam: orNull(v.towardCertOrExam),
      note: orNull(v.note),
      otherInfo: orNull(v.otherInfo),
    };

    this.saving.set(true);
    const save$: Observable<unknown> = this.isEdit()
      ? this.service.update(request)
      : this.service.create(request);
    save$.subscribe({
      next: () => {
        this.messages.add({ severity: 'success', summary: '已儲存', detail: request.title });
        this.router.navigate(['/courses']);
      },
      error: (error) => {
        this.saving.set(false);
        this.messages.add({ severity: 'error', summary: '儲存失敗', detail: httpErrorMessage(error) });
      },
    });
  }

  private fill(course: Course): void {
    this.form.setValue({
      title: course.title,
      officialTitle: course.officialTitle ?? '',
      courseId: course.courseId,
      prodCourseId: course.prodCourseId,
      friendlyUrl: course.friendlyUrl,
      displayOrder: course.displayOrder,
      partnerPkid: course.partner.pkid,
      courseGroupPkid: course.courseGroup?.pkid ?? null,
      publishStatusPkid: course.publishStatus.pkid,
      scheduleOn: parseDateString(course.scheduleOn),
      scheduleOff: parseDateString(course.scheduleOff),
      hour: course.hour,
      listPrice: course.listPrice,
      learningCredit: course.learningCredit,
      canRepeat: course.canRepeat,
      material: course.material ?? '',
      objective: course.objective ?? '',
      target: course.target ?? '',
      prerequisites: course.prerequisites ?? '',
      outline: course.outline ?? '',
      towardCertOrExam: course.towardCertOrExam ?? '',
      note: course.note ?? '',
      otherInfo: course.otherInfo ?? '',
    });
  }
}
