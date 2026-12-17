import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';
import { ApiKey, CreatedApiKey } from './api-key.model';

@Injectable({ providedIn: 'root' })
export class ApiKeyService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/api-keys`;

  getAll(): Observable<ApiKey[]> {
    return this.http.get<ApiKey[]>(this.url);
  }

  create(name: string): Observable<CreatedApiKey> {
    return this.http.post<CreatedApiKey>(this.url, { name });
  }

  revoke(pkid: number): Observable<void> {
    return this.http.delete<void>(`${this.url}/${pkid}`);
  }
}
