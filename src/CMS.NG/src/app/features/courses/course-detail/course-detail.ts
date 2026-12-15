import { DecimalPipe } from '@angular/common';
import { Component, inject, input, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { httpErrorMessage } from '@core/utils/http-error.util';
import { ButtonModule } from 'primeng/button';
import { Message } from 'primeng/message';
import { Course } from '../course.model';
import { CourseService } from '../course.service';

@Component({
  selector: 'app-course-detail',
  imports: [DecimalPipe, RouterLink, ButtonModule, Message],
  templateUrl: './course-detail.html',
  styleUrl: './course-detail.scss',
})
export class CourseDetail implements OnInit {
  private readonly service = inject(CourseService);

  /** pkid, bound from the route. */
  readonly id = input.required<string>();

  readonly course = signal<Course | null>(null);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.service.getById(Number(this.id())).subscribe({
      next: (course) => this.course.set(course),
      error: (error) => this.error.set(httpErrorMessage(error)),
    });
  }
}
