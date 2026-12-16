import { Component, inject, input, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { httpErrorMessage } from '@core/utils/http-error.util';
import { RowAuditBadge } from '@core/components/row-audit-badge/row-audit-badge';
import { ButtonModule } from 'primeng/button';
import { Message } from 'primeng/message';
import { Partner } from '../partner.model';
import { PartnerService } from '../partner.service';

@Component({
  selector: 'app-partner-detail',
  imports: [RowAuditBadge, RouterLink, ButtonModule, Message],
  templateUrl: './partner-detail.html',
  styleUrl: './partner-detail.scss',
})
export class PartnerDetail implements OnInit {
  private readonly service = inject(PartnerService);

  /** pkid, bound from the route. */
  readonly id = input.required<string>();

  readonly partner = signal<Partner | null>(null);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.service.getById(Number(this.id())).subscribe({
      next: (partner) => this.partner.set(partner),
      error: (error) => this.error.set(httpErrorMessage(error)),
    });
  }
}
