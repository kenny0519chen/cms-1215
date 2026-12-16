import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';
import { AppUser, AppUserQuery, AppUserRequest } from './app-user.model';

@Injectable({ providedIn: 'root' })
export class AppUserService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/app-users`;

  getAll(): Observable<AppUser[]> {
    return this.http.get<AppUser[]>(this.url);
  }

  query(query: AppUserQuery): Observable<AppUser[]> {
    return this.http.post<AppUser[]>(`${this.url}/query`, query);
  }

  getById(userId: string): Observable<AppUser> {
    return this.http.get<AppUser>(`${this.url}/${encodeURIComponent(userId)}`);
  }

  create(request: AppUserRequest): Observable<AppUser> {
    return this.http.post<AppUser>(this.url, request);
  }

  update(request: AppUserRequest): Observable<void> {
    return this.http.put<void>(this.url, request);
  }

  /** Resets the user's password to the system default. Admin only; only the UserId is sent, nothing comes back. */
  resetPassword(userId: string): Observable<void> {
    return this.http.post<void>(`${environment.apiUrl}/Auth/reset-password`, { userId });
  }

  delete(userId: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/${encodeURIComponent(userId)}`);
  }
}
