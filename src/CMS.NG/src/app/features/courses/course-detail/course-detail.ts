import { DecimalPipe } from '@angular/common';
import { Component, computed, effect, inject, input, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { httpErrorMessage } from '@core/utils/http-error.util';
import { RowAuditBadge } from '@core/components/row-audit-badge/row-audit-badge';
import { ButtonModule } from 'primeng/button';
import { Message } from 'primeng/message';
import QRCode from 'qrcode';
import { Course } from '../course.model';
import { CourseService } from '../course.service';

@Component({
  selector: 'app-course-detail',
  imports: [RowAuditBadge, DecimalPipe, RouterLink, ButtonModule, Message],
  templateUrl: './course-detail.html',
  styleUrl: './course-detail.scss',
})
export class CourseDetail implements OnInit {
  private readonly service = inject(CourseService);

  /** pkid, bound from the route. */
  readonly id = input.required<string>();

  readonly course = signal<Course | null>(null);
  readonly error = signal<string | null>(null);

  /** Public course page encoded in the QR code. */
  readonly qrUrl = computed(() => {
    const course = this.course();
    return course ? `https://www.uuu.com.tw/Course/Show/${course.pkid}/${course.courseId}` : null;
  });
  readonly qrImage = signal<string | null>(null);

  constructor() {
    effect(() => {
      const url = this.qrUrl();
      if (!url) return;
      QRCode.toDataURL(url, { width: 240, margin: 2 }).then(
        (image) => this.qrImage.set(image),
        () => this.qrImage.set(null),
      );
    });
  }

  download(): void {
    const image = this.qrImage();
    const course = this.course();
    if (!image || !course) return;
    const link = document.createElement('a');
    link.href = image;
    link.download = `${course.courseId}.png`;
    link.click();
  }

  ngOnInit(): void {
    this.service.getById(Number(this.id())).subscribe({
      next: (course) => this.course.set(course),
      error: (error) => this.error.set(httpErrorMessage(error)),
    });
  }
}
