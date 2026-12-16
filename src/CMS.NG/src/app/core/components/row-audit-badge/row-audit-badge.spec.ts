import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { environment } from '@env/environment';
import { RowAuditBadge } from './row-audit-badge';
import { RowAuditItem } from './row-audit.service';

const UPDATE: RowAuditItem = {
  dateTime: '2026-06-04T14:30:00',
  userName: 'alice',
  actionType: 'Update',
  actionDesc: 'Title,Hour',
};
const INSERT: RowAuditItem = {
  dateTime: '2026-06-01T09:00:00',
  userName: 'bob',
  actionType: 'Insert',
  actionDesc: '資料庫導論',
};

describe('RowAuditBadge', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<RowAuditBadge>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [RowAuditBadge],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RowAuditBadge);
    fixture.componentRef.setInput('tableName', 'Course');
    fixture.componentRef.setInput('pkid', 123);
    fixture.autoDetectChanges();
  });

  afterEach(() => http.verify());

  const button = () => fixture.nativeElement.querySelector('button.row-audit-badge') as HTMLButtonElement;
  const dialogRows = () =>
    Array.from(document.body.querySelectorAll('p-dialog tbody tr')).map((row) =>
      Array.from(row.querySelectorAll('td')).map((cell) => cell.textContent?.trim()),
    );

  async function flush(items: RowAuditItem[]): Promise<void> {
    http.expectOne(`${environment.apiUrl}/rowaudit?tableName=Course&pkid=123`).flush(items);
    await fixture.whenStable();
  }

  it('is labelled bilingually', async () => {
    await flush([]);

    expect(button().textContent).toContain('異動紀錄 History');
  });

  it('shows the latest record inline without a click', async () => {
    await flush([UPDATE, INSERT]);

    expect(button().textContent).toContain('Update by alice · 2026-06-04 14:30');
    expect(button().textContent).not.toContain('bob');
  });

  it('shows a neutral state when there is no history', async () => {
    await flush([]);

    expect(button().textContent).toContain('尚無紀錄 No history');
  });

  it('opens a dialog with the full trail, newest first', async () => {
    await flush([UPDATE, INSERT]);
    expect(dialogRows()).toEqual([]);

    button().click();
    await fixture.whenStable();

    expect(dialogRows()).toEqual([
      ['2026-06-04 14:30:00', 'alice', 'Update', 'Title,Hour'],
      ['2026-06-01 09:00:00', 'bob', 'Insert', '資料庫導論'],
    ]);
  });

  it('shows a friendly empty state in the dialog when there is no history', async () => {
    await flush([]);

    button().click();
    await fixture.whenStable();

    expect(document.body.querySelector('p-dialog .empty')?.textContent).toContain('尚無異動紀錄');
    expect(dialogRows()).toEqual([]);
  });

  it('says so when the history cannot be loaded', async () => {
    http
      .expectOne(`${environment.apiUrl}/rowaudit?tableName=Course&pkid=123`)
      .flush(null, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();

    expect(button().textContent).toContain('無法載入');
  });

  it('loads the history again when the record changes', async () => {
    await flush([UPDATE]);

    fixture.componentRef.setInput('pkid', 124);
    fixture.detectChanges();
    TestBed.tick();

    // A request that was replaced before it answered is cancelled; only the live one is answered.
    const live = http
      .match(`${environment.apiUrl}/rowaudit?tableName=Course&pkid=124`)
      .filter((request) => !request.cancelled);
    expect(live.length).toBe(1);
    live[0].flush([]);
    await fixture.whenStable();
    expect(button().textContent).toContain('尚無紀錄 No history');
  });
});
