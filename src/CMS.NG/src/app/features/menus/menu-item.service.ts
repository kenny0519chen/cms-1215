import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { MenuItem } from '@core/menu/menu.model';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';
import { MoveDirection } from './menu-group.model';

/** Maintains the menu items. The tree they sit in comes from MenuGroupService. */
@Injectable({ providedIn: 'root' })
export class MenuItemService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/menu-items`;

  getById(pkid: number): Observable<MenuItem> {
    return this.http.get<MenuItem>(`${this.url}/${pkid}`);
  }

  /** The position is not saved: it follows from the group. `pkid` 0 adds an item. */
  create(item: MenuItem): Observable<MenuItem> {
    return this.http.post<MenuItem>(this.url, item);
  }

  update(item: MenuItem): Observable<void> {
    return this.http.put<void>(this.url, item);
  }

  delete(pkid: number): Observable<void> {
    return this.http.delete<void>(`${this.url}/${pkid}`);
  }

  /** Swaps the item with its neighbour. */
  move(pkid: number, direction: MoveDirection): Observable<void> {
    return this.http.post<void>(`${this.url}/${pkid}/move-${direction}`, null);
  }
}
