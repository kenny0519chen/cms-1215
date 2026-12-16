import { DatePipe } from '@angular/common';
import { Component, inject, input, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { httpErrorMessage } from '@core/utils/http-error.util';
import { RowAuditBadge } from '@core/components/row-audit-badge/row-audit-badge';
import { ButtonModule } from 'primeng/button';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { AppUser } from '../app-user.model';
import { AppUserService } from '../app-user.service';

@Component({
  selector: 'app-app-user-detail',
  imports: [RowAuditBadge, DatePipe, RouterLink, ButtonModule, Message, Tag],
  templateUrl: './app-user-detail.html',
  styleUrl: './app-user-detail.scss',
})
export class AppUserDetail implements OnInit {
  private readonly service = inject(AppUserService);

  /** UserId, bound from the route. */
  readonly id = input.required<string>();

  readonly user = signal<AppUser | null>(null);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.service.getById(this.id()).subscribe({
      next: (user) => this.user.set(user),
      error: (error) => this.error.set(httpErrorMessage(error)),
    });
  }
}
