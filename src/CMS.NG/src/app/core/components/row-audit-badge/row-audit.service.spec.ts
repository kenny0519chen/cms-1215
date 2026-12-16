import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '@env/environment';
import { RowAuditService } from './row-audit.service';

describe('RowAuditService', () => {
  it('gets the history of one record by table name and pkid', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const next = jasmine.createSpy();

    TestBed.inject(RowAuditService).getHistory('Course', 123).subscribe(next);

    const request = http.expectOne(`${environment.apiUrl}/rowaudit?tableName=Course&pkid=123`);
    expect(request.request.method).toBe('GET');
    request.flush([]);
    expect(next).toHaveBeenCalledOnceWith([]);
    http.verify();
  });
});
