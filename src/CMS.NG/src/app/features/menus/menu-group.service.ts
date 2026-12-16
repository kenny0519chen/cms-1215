import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { MenuGroup } from '@core/menu/menu.model';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';
import { MenuGroupRequest, MoveDirection } from './menu-group.model';

/** Maintains the menu groups. The sidebar reads the menu through MenuService instead. */
@Injectable({ providedIn: 'root' })
export class MenuGroupService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/menu-groups`;

  /** The whole menu tree, including empty groups. */
  getAll(): Observable<MenuGroup[]> {
    return this.http.get<MenuGroup[]>(this.url);
  }

  getById(pkid: number): Observable<MenuGroup> {
    return this.http.get<MenuGroup>(`${this.url}/${pkid}`);
  }

  create(request: MenuGroupRequest): Observable<MenuGroup> {
    return this.http.post<MenuGroup>(this.url, request);
  }

  update(request: MenuGroupRequest): Observable<void> {
    return this.http.put<void>(this.url, request);
  }

  delete(pkid: number): Observable<void> {
    return this.http.delete<void>(`${this.url}/${pkid}`);
  }

  /** Swaps the group with its neighbour. */
  move(pkid: number, direction: MoveDirection): Observable<void> {
    return this.http.post<void>(`${this.url}/${pkid}/move-${direction}`, null);
  }
}
