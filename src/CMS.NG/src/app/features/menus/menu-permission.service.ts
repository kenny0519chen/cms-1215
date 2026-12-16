import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';

/** Which menu items each AppRole is granted. */
@Injectable({ providedIn: 'root' })
export class MenuPermissionService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/menu-permissions`;

  getGrants(roleId: string): Observable<number[]> {
    return this.http.get<number[]>(`${this.url}/${encodeURIComponent(roleId)}`);
  }

  /** Replaces the role's grants as a whole. */
  save(roleId: string, menuItemIds: number[]): Observable<void> {
    return this.http.put<void>(`${this.url}/${encodeURIComponent(roleId)}`, { menuItemIds });
  }
}
