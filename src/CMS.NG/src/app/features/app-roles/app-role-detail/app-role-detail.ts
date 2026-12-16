import { Component, inject, input, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { httpErrorMessage } from '@core/utils/http-error.util';
import { RowAuditBadge } from '@core/components/row-audit-badge/row-audit-badge';
import { ButtonModule } from 'primeng/button';
import { Message } from 'primeng/message';
import { Tag } from 'primeng/tag';
import { AppRole } from '../app-role.model';
import { AppRoleService } from '../app-role.service';

@Component({
  selector: 'app-app-role-detail',
  imports: [RowAuditBadge, RouterLink, ButtonModule, Message, Tag],
  templateUrl: './app-role-detail.html',
  styleUrl: './app-role-detail.scss',
})
export class AppRoleDetail implements OnInit {
  private readonly service = inject(AppRoleService);

  /** RoleId, bound from the route. */
  readonly id = input.required<string>();

  readonly role = signal<AppRole | null>(null);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.service.getById(this.id()).subscribe({
      next: (role) => this.role.set(role),
      error: (error) => this.error.set(httpErrorMessage(error)),
    });
  }
}
