import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ButtonModule } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { TableModule } from 'primeng/table';
import { RowAuditService } from './row-audit.service';

/**
 * A toolbar badge for the history of one record: it shows the latest change, and a click lists all of them.
 * Place it only where the record exists, e.g. `<app-row-audit-badge tableName="Course" [pkid]="course.pkid" />`.
 */
@Component({
  selector: 'app-row-audit-badge',
  imports: [DatePipe, ButtonModule, Dialog, TableModule],
  templateUrl: './row-audit-badge.html',
  styleUrl: './row-audit-badge.scss',
})
export class RowAuditBadge {
  private readonly service = inject(RowAuditService);

  /** The table name that RowAudit records, e.g. "Course". */
  readonly tableName = input.required<string>();
  readonly pkid = input.required<number>();

  readonly visible = signal(false);

  private readonly history = rxResource({
    params: () => ({ tableName: this.tableName(), pkid: this.pkid() }),
    stream: ({ params }) => this.service.getHistory(params.tableName, params.pkid),
  });

  readonly items = computed(() => (this.history.hasValue() ? this.history.value() : []));
  /** The API returns the newest first. */
  readonly latest = computed(() => this.items()[0] ?? null);
  readonly loading = this.history.isLoading;
  readonly failed = computed(() => this.history.error() !== undefined);
}
