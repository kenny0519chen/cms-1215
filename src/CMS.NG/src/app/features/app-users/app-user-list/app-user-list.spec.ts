import { formatDate } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { HELEN, MILES } from '../app-user.fixtures.spec';
import { AppUserService } from '../app-user.service';
import { AppUserList } from './app-user-list';

describe('AppUserList', () => {
  let service: jasmine.SpyObj<AppUserService>;
  let messages: jasmine.SpyObj<MessageService>;
  let confirmation: ConfirmationService;
  let fixture: ComponentFixture<AppUserList>;

  beforeEach(() => {
    sessionStorage.clear();
    service = jasmine.createSpyObj<AppUserService>('AppUserService', ['query', 'delete']);
    service.query.and.returnValue(of([HELEN, MILES]));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [AppUserList],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ConfirmationService,
        { provide: AppUserService, useValue: service },
        { provide: MessageService, useValue: messages },
      ],
    });
    confirmation = TestBed.inject(ConfirmationService);
  });

  afterEach(() => sessionStorage.clear());

  async function render(): Promise<AppUserList> {
    fixture = TestBed.createComponent(AppUserList);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    return fixture.componentInstance;
  }

  const rows = () =>
    Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('tbody tr')).map((row) =>
      Array.from(row.querySelectorAll('td')).map((cell) => cell.textContent?.trim()),
    );

  it('loads and displays users', async () => {
    await render();

    expect(service.query).toHaveBeenCalledOnceWith({ keyword: null, isActive: null });
    // The API sends UTC; the page shows local time.
    const updated = formatDate('2026-01-02T03:04:05Z', 'yyyy-MM-dd HH:mm', 'en-US');
    expect(rows().map((cells) => cells.slice(0, 6))).toEqual([
      ['1', 'helen', 'Helen', '', updated, '1'],
      ['2', 'miles', 'Miles', '', '', '0'],
    ]);
    const checks = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('tbody tr')).map(
      (row) => row.querySelector('.pi-check') !== null,
    );
    expect(checks).toEqual([true, false]);
  });

  it('links to the add, view and edit pages', async () => {
    await render();

    const links = Array.from<HTMLAnchorElement>(fixture.nativeElement.querySelectorAll('a[href]'));
    const hrefs = links.map((link) => link.getAttribute('href'));
    expect(hrefs).toContain('/app-users/new');
    expect(hrefs).toContain('/app-users/helen');
    expect(hrefs).toContain('/app-users/helen/edit');
  });

  it('applies trimmed filters, returns to the first page and saves them', async () => {
    const component = await render();
    component.setPage({ first: 20, rows: 20 });
    component.openFilters();
    component.filterForm.setValue({ keyword: ' hel ', isActive: false });

    component.applyFilters();

    const expected = { keyword: 'hel', isActive: false };
    expect(service.query).toHaveBeenCalledWith(expected);
    expect(component.page().first).toBe(0);
    expect(component.drawerVisible()).toBeFalse();
    expect(component.activeFilterCount()).toBe(2);
    expect(JSON.parse(sessionStorage.getItem('app-user-list-filters')!)).toEqual(expected);
  });

  it('clears filters', async () => {
    sessionStorage.setItem('app-user-list-filters', '{"keyword":"hel","isActive":null}');
    const component = await render();
    expect(service.query).toHaveBeenCalledOnceWith({ keyword: 'hel', isActive: null });

    component.clearFilters();

    expect(service.query).toHaveBeenCalledWith({ keyword: null, isActive: null });
    expect(component.activeFilterCount()).toBe(0);
  });

  it('restores the saved sort order and saves changes to it', async () => {
    sessionStorage.setItem('app-user-list-sort', '{"sortField":"userName","sortOrder":-1}');
    await render();
    expect(rows().map((cells) => cells[1])).toEqual(['miles', 'helen']);

    fixture.nativeElement.querySelector('th').click();
    await fixture.whenStable();

    expect(rows().map((cells) => cells[1])).toEqual(['helen', 'miles']);
    expect(JSON.parse(sessionStorage.getItem('app-user-list-sort')!)).toEqual({ sortField: 'pkid', sortOrder: 1 });
  });

  it('restores the saved page', async () => {
    sessionStorage.setItem('app-user-list-page', '{"first":10,"rows":10}');
    const many = Array.from({ length: 12 }, (_, i) => ({ ...MILES, pkid: i, userId: `u${10 + i}` }));
    service.query.and.returnValue(of(many));
    await render();

    expect(rows().map((cells) => cells[1])).toEqual(['u20', 'u21']);
  });

  it('falls back to the last existing page', async () => {
    sessionStorage.setItem('app-user-list-page', '{"first":40,"rows":20}');
    const component = await render();

    expect(component.page()).toEqual({ first: 0, rows: 20 });
    expect(rows().length).toBe(2);
  });

  it('deletes after confirmation and reloads', async () => {
    service.delete.and.returnValue(of(undefined));
    const component = await render();
    let shown!: Confirmation;
    spyOn(confirmation, 'confirm').and.callFake((options) => {
      shown = options;
      return confirmation;
    });

    component.confirmDelete({ ...HELEN, userName: '<img>' });
    expect(shown.message).toContain('<b>1</b>「&lt;img&gt;」');
    expect(service.delete).not.toHaveBeenCalled();

    shown.accept!();
    expect(service.delete).toHaveBeenCalledOnceWith('helen');
    expect(service.query).toHaveBeenCalledTimes(2);
  });

  it('shows the reason when a delete is refused', async () => {
    service.delete.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { detail: '仍有角色' } })),
    );
    const component = await render();
    spyOn(confirmation, 'confirm').and.callFake((options) => {
      options.accept!();
      return confirmation;
    });

    component.confirmDelete(HELEN);

    expect(messages.add).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ severity: 'error', detail: '仍有角色' }),
    );
  });

  it('reports a load failure', async () => {
    service.query.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    const component = await render();

    expect(component.loading()).toBeFalse();
    expect(messages.add).toHaveBeenCalledOnceWith(jasmine.objectContaining({ severity: 'error' }));
  });
});
