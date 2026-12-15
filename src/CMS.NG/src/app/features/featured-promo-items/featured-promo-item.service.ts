import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';
import {
  FeaturedPromoItem,
  FeaturedPromoItemQuery,
  FeaturedPromoItemRequest,
} from './featured-promo-item.model';

@Injectable({ providedIn: 'root' })
export class FeaturedPromoItemService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/featured-promo-items`;

  query(query: FeaturedPromoItemQuery): Observable<FeaturedPromoItem[]> {
    return this.http.post<FeaturedPromoItem[]>(`${this.url}/query`, query);
  }

  create(request: FeaturedPromoItemRequest): Observable<FeaturedPromoItem> {
    return this.http.post<FeaturedPromoItem>(this.url, request);
  }

  update(request: FeaturedPromoItemRequest): Observable<void> {
    return this.http.put<void>(this.url, request);
  }

  /** Moves the item to another slot of its day, swapping with the item already there. */
  move(pkid: number, slot: number): Observable<void> {
    return this.http.put<void>(`${this.url}/${pkid}/slot`, { slot });
  }

  delete(pkid: number): Observable<void> {
    return this.http.delete<void>(`${this.url}/${pkid}`);
  }
}
