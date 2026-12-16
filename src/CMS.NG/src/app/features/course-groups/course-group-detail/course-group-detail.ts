import { Component, inject, input, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { httpErrorMessage } from '@core/utils/http-error.util';
import { RowAuditBadge } from '@core/components/row-audit-badge/row-audit-badge';
import { ButtonModule } from 'primeng/button';
import { Message } from 'primeng/message';
import { CourseGroup } from '../course-group.model';
import { CourseGroupService } from '../course-group.service';

@Component({
  selector: 'app-course-group-detail',
  imports: [RowAuditBadge, RouterLink, ButtonModule, Message],
  templateUrl: './course-group-detail.html',
  styleUrl: './course-group-detail.scss',
})
export class CourseGroupDetail implements OnInit {
  private readonly service = inject(CourseGroupService);

  /** pkid, bound from the route. */
  readonly id = input.required<string>();

  readonly courseGroup = signal<CourseGroup | null>(null);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.service.getById(Number(this.id())).subscribe({
      next: (courseGroup) => this.courseGroup.set(courseGroup),
      error: (error) => this.error.set(httpErrorMessage(error)),
    });
  }
}
