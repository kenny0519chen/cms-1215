import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';
import { Course, CourseListItem, CourseQuery, CourseRequest } from './course.model';

@Injectable({ providedIn: 'root' })
export class CourseService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/courses`;

  getAll(): Observable<CourseListItem[]> {
    return this.http.get<CourseListItem[]>(this.url);
  }

  query(query: CourseQuery): Observable<CourseListItem[]> {
    return this.http.post<CourseListItem[]>(`${this.url}/query`, query);
  }

  getById(pkid: number): Observable<Course> {
    return this.http.get<Course>(`${this.url}/${pkid}`);
  }

  create(request: CourseRequest): Observable<Course> {
    return this.http.post<Course>(this.url, request);
  }

  update(request: CourseRequest): Observable<void> {
    return this.http.put<void>(this.url, request);
  }

  delete(pkid: number): Observable<void> {
    return this.http.delete<void>(`${this.url}/${pkid}`);
  }
}
