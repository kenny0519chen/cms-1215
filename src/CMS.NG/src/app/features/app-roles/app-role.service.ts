import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';
import { AppRole, AppRoleQuery, AppRoleRequest } from './app-role.model';

@Injectable({ providedIn: 'root' })
export class AppRoleService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/app-roles`;

  getAll(): Observable<AppRole[]> {
    return this.http.get<AppRole[]>(this.url);
  }

  query(query: AppRoleQuery): Observable<AppRole[]> {
    return this.http.post<AppRole[]>(`${this.url}/query`, query);
  }

  getById(roleId: string): Observable<AppRole> {
    return this.http.get<AppRole>(`${this.url}/${encodeURIComponent(roleId)}`);
  }

  create(request: AppRoleRequest): Observable<AppRole> {
    return this.http.post<AppRole>(this.url, request);
  }

  update(request: AppRoleRequest): Observable<void> {
    return this.http.put<void>(this.url, request);
  }

  delete(roleId: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/${encodeURIComponent(roleId)}`);
  }
}
