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
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { PublishStatus, PublishStatusQuery } from '../publish-status.model';
import { PublishStatusService } from '../publish-status.service';

const FILTERS_KEY = 'publish-status-list-filters';
const SORT_KEY = 'publish-status-list-sort';
const PAGE_KEY = 'publish-status-list-page';

const NO_FILTERS: PublishStatusQuery = {
  keyword: null,
  isDraft: null,
  isPublished: null,
  isDiscontinued: null,
};

@Component({
  selector: 'app-publish-status-list',
  imports: [ReactiveFormsModule, RouterLink, ButtonModule, Drawer, InputText, Select, TableModule],
  templateUrl: './publish-status-list.html',
  styleUrl: './publish-status-list.scss',
})
export class PublishStatusList implements OnInit {
  private readonly service = inject(PublishStatusService);
  private readonly messages = inject(MessageService);
  private readonly confirmation = inject(ConfirmationService);

  readonly flags = [
    { field: 'isDraft', label: '草稿' },
    { field: 'isPublished', label: '已發布' },
    { field: 'isDiscontinued', label: '已停用' },
  ] as const;
  readonly yesNo = [
    { label: '是', value: true },
    { label: '否', value: false },
  ];

  readonly statuses = signal<PublishStatus[]>([]);
  readonly loading = signal(false);
  readonly drawerVisible = signal(false);
  readonly filters = signal(readSession(FILTERS_KEY, NO_FILTERS));
  // false is an active filter; only null means "not set".
  readonly activeFilterCount = computed(
    () => Object.values(this.filters()).filter((value) => value !== null).length,
  );

  readonly sort = readSession(SORT_KEY, { sortField: 'pkid', sortOrder: 1 });
  readonly page = signal(readSession(PAGE_KEY, { first: 0, rows: 20 }));

  readonly filterForm = inject(FormBuilder).group<PublishStatusQuery>(NO_FILTERS);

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

  confirmDelete(status: PublishStatus): void {
    this.confirmation.confirm({
      header: '刪除發布狀態',
      message: `確定要刪除主代碼 <b>${status.pkid}</b>「${escapeHtml(status.description)}」？`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary' },
      accept: () => this.delete(status),
    });
  }

  private delete(status: PublishStatus): void {
    this.service.delete(status.pkid).subscribe({
      next: () => {
        this.messages.add({ severity: 'success', summary: '已刪除', detail: status.description });
        this.load();
      },
      error: (error) => this.showError('刪除失敗', error),
    });
  }

  private load(): void {
    this.loading.set(true);
    this.service.query(this.filters()).subscribe({
      next: (statuses) => {
        this.statuses.set(statuses);
        this.loading.set(false);
        // The saved page may no longer exist, e.g. after deleting its last row.
        const { first, rows } = this.page();
        if (first > 0 && first >= statuses.length) {
          this.setPage({ first: Math.max(0, Math.ceil(statuses.length / rows) - 1) * rows, rows });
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
