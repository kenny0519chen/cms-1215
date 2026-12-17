import { CurrencyPipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { AuthService } from '@core/auth/auth.service';
import { parseDateString, toDateString } from '@core/utils/date.util';
import { showHttpError } from '@core/utils/http-error.util';
import { readSession, writeSession } from '@core/utils/session-storage.util';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DatePicker } from 'primeng/datepicker';
import { Drawer } from 'primeng/drawer';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { TokenUsageFilters, TokenUsageQuery, TokenUsageResult } from '../token-usage.model';
import { TokenUsageService } from '../token-usage.service';

const FILTERS_KEY = 'token-usage-list-filters';
const SORT_KEY = 'token-usage-list-sort';
const PAGE_KEY = 'token-usage-list-page';

/** The first and last day of the month it is now in Taipei (UTC+8), whatever the browser's time zone. */
function currentTaipeiMonth(): TokenUsageQuery {
  const taipei = new Date(Date.now() + 8 * 60 * 60 * 1000);
  const year = taipei.getUTCFullYear();
  const month = taipei.getUTCMonth();
  return {
    dateFrom: toDateString(new Date(year, month, 1)),
    dateTo: toDateString(new Date(year, month + 1, 0)),
    userId: null,
    project: null,
    model: null,
  };
}

/** Read-only report of Claude Code token usage. The API decides whose rows come back. */
@Component({
  selector: 'app-token-usage-list',
  imports: [ReactiveFormsModule, CurrencyPipe, DecimalPipe, ButtonModule, DatePicker, Drawer, Select, TableModule],
  templateUrl: './token-usage-list.html',
  styleUrl: './token-usage-list.scss',
})
export class TokenUsageList implements OnInit {
  private readonly service = inject(TokenUsageService);
  private readonly messages = inject(MessageService);
  private readonly auth = inject(AuthService);

  readonly isAdmin = computed(() => this.auth.roles().includes('Admin'));
  readonly result = signal<TokenUsageResult | null>(null);
  readonly options = signal<TokenUsageFilters>({ users: [], projects: [], models: [] });
  readonly loading = signal(false);
  readonly drawerVisible = signal(false);
  readonly userOptions = computed(() => this.options().users.map((u) => ({ value: u.userId, label: u.userName })));
  readonly projectOptions = computed(() => this.options().projects.map((p) => ({ value: p, label: p })));
  readonly modelOptions = computed(() => this.options().models.map((m) => ({ value: m, label: m })));
  readonly filters = signal(readSession(FILTERS_KEY, currentTaipeiMonth()));

  readonly sort = readSession(SORT_KEY, { sortField: 'date', sortOrder: -1 });
  readonly page = signal(readSession(PAGE_KEY, { first: 0, rows: 20 }));

  private readonly forms = inject(FormBuilder);
  readonly filterForm = this.forms.group({
    dateFrom: this.forms.control<Date | null>(null),
    dateTo: this.forms.control<Date | null>(null),
    userId: this.forms.control<string | null>(null),
    project: this.forms.control<string | null>(null),
    model: this.forms.control<string | null>(null),
  });

  ngOnInit(): void {
    this.service.filters().subscribe({
      next: (options) => this.options.set(options),
      error: (error: unknown) => showHttpError(this.messages, '載入搜尋條件失敗', error),
    });
    this.load();
  }

  openFilters(): void {
    const filters = this.filters();
    this.filterForm.reset({
      ...filters,
      dateFrom: parseDateString(filters.dateFrom),
      dateTo: parseDateString(filters.dateTo),
    });
    this.drawerVisible.set(true);
  }

  applyFilters(): void {
    const value = this.filterForm.getRawValue();
    this.search({
      ...value,
      dateFrom: value.dateFrom ? toDateString(value.dateFrom) : null,
      dateTo: value.dateTo ? toDateString(value.dateTo) : null,
    });
  }

  /** Back to the default: the current month, nothing else. */
  clearFilters(): void {
    this.search(currentTaipeiMonth());
  }

  setPage({ first, rows }: { first: number; rows: number }): void {
    this.page.set({ first, rows });
    writeSession(PAGE_KEY, { first, rows });
  }

  saveSort({ field, order }: { field: string; order: number }): void {
    writeSession(SORT_KEY, { sortField: field, sortOrder: order });
  }

  private search(filters: TokenUsageQuery): void {
    this.filters.set(filters);
    writeSession(FILTERS_KEY, filters);
    this.setPage({ ...this.page(), first: 0 });
    this.drawerVisible.set(false);
    this.load();
  }

  private load(): void {
    this.loading.set(true);
    this.service.query(this.filters()).subscribe({
      next: (result) => {
        this.result.set(result);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.result.set(null);
        this.loading.set(false);
        showHttpError(this.messages, '載入失敗', error);
      },
    });
  }
}
