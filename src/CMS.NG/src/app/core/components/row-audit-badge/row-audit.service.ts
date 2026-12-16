import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';

/** One change of a record. */
export interface RowAuditItem {
  /** ISO date-time, local time of the server. */
  dateTime: string;
  userName: string;
  /** Insert, Update or Delete. */
  actionType: string;
  /** Insert and Delete: the first text column; Update: the changed columns. */
  actionDesc: string | null;
}

@Injectable({ providedIn: 'root' })
export class RowAuditService {
  private readonly http = inject(HttpClient);

  /** The history of one record, newest first. */
  getHistory(tableName: string, pkid: number): Observable<RowAuditItem[]> {
    const params = new HttpParams().set('tableName', tableName).set('pkid', pkid);
    return this.http.get<RowAuditItem[]>(`${environment.apiUrl}/rowaudit`, { params });
  }
}
