import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { afterNextRender, Component, computed, inject, Injector, OnInit, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  CourseGroupLookup,
  LookupService,
  PartnerLookup,
  PublishStatusLookup,
} from '@core/services/lookup.service';
import { parseDateString, toDateString } from '@core/utils/date.util';
import { escapeHtml } from '@core/utils/html.util';
import { httpErrorMessage } from '@core/utils/http-error.util';
import { readSession, writeSession } from '@core/utils/session-storage.util';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { Checkbox } from 'primeng/checkbox';
import { DatePicker } from 'primeng/datepicker';
import { Drawer } from 'primeng/drawer';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { forkJoin, switchMap } from 'rxjs';
import { CourseListItem, CourseQuery } from '../course.model';
import { CourseService } from '../course.service';
import {
  Draft,
  EditableField,
  initialDraft,
  isUnchanged,
  normalize,
  toCourseRequest,
  validate,
  withEdit,
} from './course-inline-edit';

const FILTERS_KEY = 'course-list-filters';
const SORT_KEY = 'course-list-sort';
const PAGE_KEY = 'course-list-page';

const NO_FILTERS: CourseQuery = {
  keyword: null,
  partnerPkid: null,
  courseGroupPkid: null,
  publishStatusPkid: null,
  canRepeat: null,
  scheduleOnFrom: null,
  scheduleOnTo: null,
  scheduleOffFrom: null,
  scheduleOffTo: null,
};

/** The drawer edits dates as Date objects; the query and session storage keep 'yyyy-MM-dd'. */
const NO_FORM = {
  keyword: null as string | null,
  partnerPkid: null as number | null,
  courseGroupPkid: null as number | null,
  publishStatusPkid: null as number | null,
  canRepeat: null as boolean | null,
  scheduleOnFrom: null as Date | null,
  scheduleOnTo: null as Date | null,
  scheduleOffFrom: null as Date | null,
  scheduleOffTo: null as Date | null,
};

const formatDate = (date: Date | null) => (date ? toDateString(date) : null);

@Component({
  selector: 'app-course-list',
  imports: [
    DecimalPipe,
    FormsModule,
    NgTemplateOutlet,
    ReactiveFormsModule,
    RouterLink,
    ButtonModule,
    Checkbox,
    DatePicker,
    Drawer,
    InputText,
    Select,
    TableModule,
  ],
  templateUrl: './course-list.html',
  styleUrl: './course-list.scss',
})
export class CourseList implements OnInit {
  private readonly service = inject(CourseService);
  private readonly lookups = inject(LookupService);
  private readonly messages = inject(MessageService);
  private readonly confirmation = inject(ConfirmationService);
  private readonly injector = inject(Injector);

  readonly courses = signal<CourseListItem[]>([]);
  readonly loading = signal(false);
  readonly drawerVisible = signal(false);
  readonly filters = signal<CourseQuery>({ ...NO_FILTERS, ...readSession(FILTERS_KEY, NO_FILTERS) });
  readonly activeFilterCount = computed(
    () => Object.values(this.filters()).filter((value) => value !== null).length,
  );

  readonly partners = signal<PartnerLookup[]>([]);
  readonly courseGroups = signal<CourseGroupLookup[]>([]);
  readonly publishStatuses = signal<PublishStatusLookup[]>([]);
  readonly canRepeatOptions = [
    { label: '是', value: true },
    { label: '否', value: false },
  ];

  readonly sort = readSession(SORT_KEY, { sortField: 'displayOrder', sortOrder: 1 });
  readonly page = signal(readSession(PAGE_KEY, { first: 0, rows: 20 }));

  readonly filterForm = inject(FormBuilder).group(NO_FORM);

  ngOnInit(): void {
    this.load();
    forkJoin({
      partners: this.lookups.getPartners(),
      groups: this.lookups.getCourseGroups(),
      statuses: this.lookups.getPublishStatuses(),
    }).subscribe({
      next: ({ partners, groups, statuses }) => {
        this.partners.set(partners);
        this.courseGroups.set(groups);
        this.publishStatuses.set(statuses);
      },
      error: (error) => this.showError('載入搜尋選項失敗', error),
    });
  }

  openFilters(): void {
    const f = this.filters();
    this.filterForm.reset({
      ...f,
      scheduleOnFrom: parseDateString(f.scheduleOnFrom),
      scheduleOnTo: parseDateString(f.scheduleOnTo),
      scheduleOffFrom: parseDateString(f.scheduleOffFrom),
      scheduleOffTo: parseDateString(f.scheduleOffTo),
    });
    this.drawerVisible.set(true);
  }

  applyFilters(): void {
    const value = this.filterForm.getRawValue();
    this.filters.set({
      keyword: value.keyword?.trim() || null,
      partnerPkid: value.partnerPkid,
      courseGroupPkid: value.courseGroupPkid,
      publishStatusPkid: value.publishStatusPkid,
      canRepeat: value.canRepeat,
      scheduleOnFrom: formatDate(value.scheduleOnFrom),
      scheduleOnTo: formatDate(value.scheduleOnTo),
      scheduleOffFrom: formatDate(value.scheduleOffFrom),
      scheduleOffTo: formatDate(value.scheduleOffTo),
    });
    writeSession(FILTERS_KEY, this.filters());
    this.setPage({ ...this.page(), first: 0 });
    this.drawerVisible.set(false);
    this.load();
  }

  clearFilters(): void {
    this.filterForm.reset(NO_FORM);
    this.applyFilters();
  }

  setPage({ first, rows }: { first: number; rows: number }): void {
    this.page.set({ first, rows });
    writeSession(PAGE_KEY, { first, rows });
  }

  saveSort({ field, order }: { field: string; order: number }): void {
    writeSession(SORT_KEY, { sortField: field, sortOrder: order });
  }

  /** The cell being edited in place; only one at a time. */
  readonly editing = signal<{ pkid: number; field: EditableField } | null>(null);
  readonly draft = signal<Draft>(null);
  readonly editError = signal<string | null>(null);
  private saving = false;

  isEditing(course: CourseListItem, field: EditableField): boolean {
    const cell = this.editing();
    return cell?.pkid === course.pkid && cell.field === field;
  }

  /** Double-click on a cell. Ignored while another cell is open (it may hold an error) or being saved. */
  startEdit(course: CourseListItem, field: EditableField, event?: Event): void {
    if (this.editing() || this.saving) return;
    this.draft.set(initialDraft(course, field));
    this.editError.set(null);
    this.editing.set({ pkid: course.pkid, field });

    const cell = event?.currentTarget as HTMLElement | undefined;
    afterNextRender(() => cell?.querySelector<HTMLElement>('input, [tabindex="0"]')?.focus(), {
      injector: this.injector,
    });
  }

  cancelEdit(): void {
    if (this.saving) return;
    this.editing.set(null);
    this.editError.set(null);
  }

  /**
   * Saves the open cell when its editor loses focus. An invalid value keeps the editor open with the error;
   * a failed save puts the old value back. The list item has no long texts, so the whole course is loaded
   * first and saved back with the one change, or the update would blank them.
   */
  commit(course: CourseListItem): void {
    const cell = this.editing();
    if (!cell || cell.pkid !== course.pkid || this.saving) return;

    const { field } = cell;
    const draft = this.draft();
    const error = validate(field, draft, course);
    if (error) {
      this.editError.set(error);
      return;
    }
    if (isUnchanged(field, draft, course)) {
      this.cancelEdit();
      return;
    }

    this.saving = true;
    this.service
      .getById(course.pkid)
      .pipe(switchMap((full) => this.service.update(withEdit(toCourseRequest(full), field, draft))))
      .subscribe({
        next: () => {
          this.courses.update((list) => list.map((c) => (c.pkid === course.pkid ? this.applyEdit(c, field, draft) : c)));
          this.finishEdit();
          this.messages.add({ severity: 'success', summary: '已儲存', detail: course.title });
        },
        error: (error) => {
          this.finishEdit();
          this.showError('儲存失敗，已還原', error);
        },
      });
  }

  private finishEdit(): void {
    this.saving = false;
    this.cancelEdit();
  }

  private applyEdit(course: CourseListItem, field: EditableField, draft: Draft): CourseListItem {
    if (field === 'publishStatus') {
      const status = this.publishStatuses().find((s) => s.pkid === draft);
      return status ? { ...course, publishStatus: status } : course;
    }
    return { ...course, [field]: normalize(field, draft) };
  }

  confirmDelete(course: CourseListItem): void {
    this.confirmation.confirm({
      header: '刪除課程',
      message: `確定要刪除主代碼 <b>${course.pkid}</b>「${escapeHtml(course.title)}」？`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary' },
      accept: () => this.delete(course),
    });
  }

  private delete(course: CourseListItem): void {
    this.service.delete(course.pkid).subscribe({
      next: () => {
        this.messages.add({ severity: 'success', summary: '已刪除', detail: course.title });
        this.load();
      },
      error: (error) => this.showError('刪除失敗', error),
    });
  }

  private load(): void {
    this.loading.set(true);
    this.service.query(this.filters()).subscribe({
      next: (courses) => {
        this.courses.set(courses);
        this.loading.set(false);
        // The saved page may no longer exist, e.g. after deleting its last row.
        const { first, rows } = this.page();
        if (first > 0 && first >= courses.length) {
          this.setPage({ first: Math.max(0, Math.ceil(courses.length / rows) - 1) * rows, rows });
        }
      },
      error: (error) => {
        this.loading.set(false);
        this.showError('載入失敗', error);
      },
    });
  }

  private showError(summary: string, error: unknown): void {
    this.messages.add({ severity: 'error', summary, detail: httpErrorMessage(error) });
  }
}
