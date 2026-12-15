import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { httpErrorMessage } from '@core/utils/http-error.util';
import { escapeHtml } from '@core/utils/html.util';
import { readSession, writeSession } from '@core/utils/session-storage.util';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { Drawer } from 'primeng/drawer';
import { InputText } from 'primeng/inputtext';
import { TableModule } from 'primeng/table';
import { CourseGroup, CourseGroupQuery } from '../course-group.model';
import { CourseGroupService } from '../course-group.service';

const FILTERS_KEY = 'course-group-list-filters';
const SORT_KEY = 'course-group-list-sort';
const PAGE_KEY = 'course-group-list-page';

const NO_FILTERS: CourseGroupQuery = { keyword: null };

@Component({
  selector: 'app-course-group-list',
  imports: [ReactiveFormsModule, RouterLink, ButtonModule, Drawer, InputText, TableModule],
  templateUrl: './course-group-list.html',
  styleUrl: './course-group-list.scss',
})
export class CourseGroupList implements OnInit {
  private readonly service = inject(CourseGroupService);
  private readonly messages = inject(MessageService);
  private readonly confirmation = inject(ConfirmationService);

  readonly courseGroups = signal<CourseGroup[]>([]);
  readonly loading = signal(false);
  readonly drawerVisible = signal(false);
  readonly filters = signal(readSession(FILTERS_KEY, NO_FILTERS));
  readonly activeFilterCount = computed(
    () => Object.values(this.filters()).filter((value) => value !== null).length,
  );

  readonly sort = readSession(SORT_KEY, { sortField: 'pkid', sortOrder: -1 });
  readonly page = signal(readSession(PAGE_KEY, { first: 0, rows: 20 }));

  readonly filterForm = inject(FormBuilder).group<CourseGroupQuery>(NO_FILTERS);

  ngOnInit(): void {
    this.load();
  }

  openFilters(): void {
    this.filterForm.reset(this.filters());
    this.drawerVisible.set(true);
  }

  applyFilters(): void {
    const value = this.filterForm.getRawValue();
    this.filters.set({ ...value, keyword: value.keyword?.trim() || null });
    writeSession(FILTERS_KEY, this.filters());
    this.setPage({ ...this.page(), first: 0 });
    this.drawerVisible.set(false);
    this.load();
  }

  clearFilters(): void {
    this.filterForm.reset(NO_FILTERS);
    this.applyFilters();
  }

  setPage({ first, rows }: { first: number; rows: number }): void {
    this.page.set({ first, rows });
    writeSession(PAGE_KEY, { first, rows });
  }

  saveSort({ field, order }: { field: string; order: number }): void {
    writeSession(SORT_KEY, { sortField: field, sortOrder: order });
  }

  confirmDelete(courseGroup: CourseGroup): void {
    this.confirmation.confirm({
      header: '刪除課程群組',
      message: `確定要刪除主代碼 <b>${courseGroup.pkid}</b>「${escapeHtml(courseGroup.description)}」？`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary' },
      accept: () => this.delete(courseGroup),
    });
  }

  private delete(courseGroup: CourseGroup): void {
    this.service.delete(courseGroup.pkid).subscribe({
      next: () => {
        this.messages.add({ severity: 'success', summary: '已刪除', detail: courseGroup.description });
        this.load();
      },
      error: (error) => this.showError('刪除失敗', error),
    });
  }

  private load(): void {
    this.loading.set(true);
    this.service.query(this.filters()).subscribe({
      next: (courseGroups) => {
        this.courseGroups.set(courseGroups);
        this.loading.set(false);
        // The saved page may no longer exist, e.g. after deleting its last row.
        const { first, rows } = this.page();
        if (first > 0 && first >= courseGroups.length) {
          this.setPage({ first: Math.max(0, Math.ceil(courseGroups.length / rows) - 1) * rows, rows });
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
