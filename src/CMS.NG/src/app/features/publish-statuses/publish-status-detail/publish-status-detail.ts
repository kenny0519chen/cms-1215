import { Component, inject, input, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { httpErrorMessage } from '@core/utils/http-error.util';
import { ButtonModule } from 'primeng/button';
import { Message } from 'primeng/message';
import { PublishStatus } from '../publish-status.model';
import { PublishStatusService } from '../publish-status.service';

@Component({
  selector: 'app-publish-status-detail',
  imports: [RouterLink, ButtonModule, Message],
  templateUrl: './publish-status-detail.html',
  styleUrl: './publish-status-detail.scss',
})
export class PublishStatusDetail implements OnInit {
  private readonly service = inject(PublishStatusService);

  /** pkid, bound from the route. */
  readonly id = input.required<string>();

  readonly status = signal<PublishStatus | null>(null);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.service.getById(Number(this.id())).subscribe({
      next: (status) => this.status.set(status),
      error: (error) => this.error.set(httpErrorMessage(error)),
    });
  }
}
