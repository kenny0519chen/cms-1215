import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { httpErrorMessage } from '@core/utils/http-error.util';
import { escapeHtml } from '@core/utils/html.util';
import { readSession, writeSession } from '@core/utils/session-storage.util';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { Drawer } from 'primeng/drawer';
import { InputNumber } from 'primeng/inputnumber';
import { InputText } from 'primeng/inputtext';
import { TableModule } from 'primeng/table';
import { AppRole, AppRoleQuery } from '../app-role.model';
import { AppRoleService } from '../app-role.service';

const FILTERS_KEY = 'app-role-list-filters';
const SORT_KEY = 'app-role-list-sort';
const PAGE_KEY = 'app-role-list-page';

const NO_FILTERS: AppRoleQuery = { keyword: null, permissionLevel: null };

@Component({
  selector: 'app-app-role-list',
  imports: [ReactiveFormsModule, RouterLink, ButtonModule, Drawer, InputNumber, InputText, TableModule],
  templateUrl: './app-role-list.html',
  styleUrl: './app-role-list.scss',
})
export class AppRoleList implements OnInit {
  private readonly service = inject(AppRoleService);
  private readonly messages = inject(MessageService);
  private readonly confirmation = inject(ConfirmationService);

  readonly roles = signal<AppRole[]>([]);
  readonly loading = signal(false);
  readonly drawerVisible = signal(false);
  readonly filters = signal(readSession(FILTERS_KEY, NO_FILTERS));
  readonly activeFilterCount = computed(
    () => Object.values(this.filters()).filter((value) => value !== null).length,
  );

  readonly sort = readSession(SORT_KEY, { sortField: 'roleId', sortOrder: 1 });
  readonly page = signal(readSession(PAGE_KEY, { first: 0, rows: 20 }));

  readonly filterForm = inject(FormBuilder).group<AppRoleQuery>(NO_FILTERS);

  ngOnInit(): void {
    this.load();
  }

  openFilters(): void {
    this.filterForm.reset(this.filters());
    this.drawerVisible.set(true);
  }

  applyFilters(): void {
    const { keyword, permissionLevel } = this.filterForm.getRawValue();
    this.filters.set({ keyword: keyword?.trim() || null, permissionLevel });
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

  confirmDelete(role: AppRole): void {
    this.confirmation.confirm({
      header: '刪除角色',
      message: `確定要刪除主代碼 <b>${role.pkid}</b>「${escapeHtml(role.roleName)}」？`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary' },
      accept: () => this.delete(role),
    });
  }

  private delete(role: AppRole): void {
    this.service.delete(role.roleId).subscribe({
      next: () => {
        this.messages.add({ severity: 'success', summary: '已刪除', detail: role.roleName });
        this.load();
      },
      error: (error) => this.showError('刪除失敗', error),
    });
  }

  private load(): void {
    this.loading.set(true);
    this.service.query(this.filters()).subscribe({
      next: (roles) => {
        this.roles.set(roles);
        this.loading.set(false);
        // The saved page may no longer exist, e.g. after deleting its last row.
        const { first, rows } = this.page();
        if (first > 0 && first >= roles.length) {
          this.setPage({ first: Math.max(0, Math.ceil(roles.length / rows) - 1) * rows, rows });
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
