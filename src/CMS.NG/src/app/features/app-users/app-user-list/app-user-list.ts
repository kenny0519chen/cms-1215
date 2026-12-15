import { DatePipe } from '@angular/common';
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
import { AppUser, AppUserQuery } from '../app-user.model';
import { AppUserService } from '../app-user.service';

const FILTERS_KEY = 'app-user-list-filters';
const SORT_KEY = 'app-user-list-sort';
const PAGE_KEY = 'app-user-list-page';

const NO_FILTERS: AppUserQuery = { keyword: null, isActive: null };

@Component({
  selector: 'app-app-user-list',
  imports: [DatePipe, ReactiveFormsModule, RouterLink, ButtonModule, Drawer, InputText, Select, TableModule],
  templateUrl: './app-user-list.html',
  styleUrl: './app-user-list.scss',
})
export class AppUserList implements OnInit {
  private readonly service = inject(AppUserService);
  private readonly messages = inject(MessageService);
  private readonly confirmation = inject(ConfirmationService);

  readonly yesNo = [
    { label: '是', value: true },
    { label: '否', value: false },
  ];

  readonly users = signal<AppUser[]>([]);
  readonly loading = signal(false);
  readonly drawerVisible = signal(false);
  readonly filters = signal(readSession(FILTERS_KEY, NO_FILTERS));
  // false is an active filter; only null means "not set".
  readonly activeFilterCount = computed(
    () => Object.values(this.filters()).filter((value) => value !== null).length,
  );

  readonly sort = readSession(SORT_KEY, { sortField: 'userId', sortOrder: 1 });
  readonly page = signal(readSession(PAGE_KEY, { first: 0, rows: 20 }));

  readonly filterForm = inject(FormBuilder).group<AppUserQuery>(NO_FILTERS);

  ngOnInit(): void {
    this.load();
  }

  openFilters(): void {
    this.filterForm.reset(this.filters());
    this.drawerVisible.set(true);
  }

  applyFilters(): void {
    const { keyword, isActive } = this.filterForm.getRawValue();
    this.filters.set({ keyword: keyword?.trim() || null, isActive });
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

  confirmDelete(user: AppUser): void {
    this.confirmation.confirm({
      header: '刪除使用者',
      message: `確定要刪除主代碼 <b>${user.pkid}</b>「${escapeHtml(user.userName)}」？`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary' },
      accept: () => this.delete(user),
    });
  }

  private delete(user: AppUser): void {
    this.service.delete(user.userId).subscribe({
      next: () => {
        this.messages.add({ severity: 'success', summary: '已刪除', detail: user.userName });
        this.load();
      },
      error: (error) => this.showError('刪除失敗', error),
    });
  }

  private load(): void {
    this.loading.set(true);
    this.service.query(this.filters()).subscribe({
      next: (users) => {
        this.users.set(users);
        this.loading.set(false);
        // The saved page may no longer exist, e.g. after deleting its last row.
        const { first, rows } = this.page();
        if (first > 0 && first >= users.length) {
          this.setPage({ first: Math.max(0, Math.ceil(users.length / rows) - 1) * rows, rows });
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
