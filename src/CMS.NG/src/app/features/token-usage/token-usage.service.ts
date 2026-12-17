import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';
import { TokenUsageFilters, TokenUsageQuery, TokenUsageResult } from './token-usage.model';

@Injectable({ providedIn: 'root' })
export class TokenUsageService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/token-usage`;

  query(query: TokenUsageQuery): Observable<TokenUsageResult> {
    return this.http.post<TokenUsageResult>(`${this.url}/query`, query);
  }

  filters(): Observable<TokenUsageFilters> {
    return this.http.get<TokenUsageFilters>(`${this.url}/filters`);
  }
}
