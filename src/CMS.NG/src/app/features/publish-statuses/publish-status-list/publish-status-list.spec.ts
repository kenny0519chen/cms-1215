import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { DRAFT, PUBLISHED } from '../publish-status.fixtures.spec';
import { PublishStatusService } from '../publish-status.service';
import { PublishStatusList } from './publish-status-list';

describe('PublishStatusList', () => {
  const noFilters = { keyword: null, isDraft: null, isPublished: null, isDiscontinued: null };
  let service: jasmine.SpyObj<PublishStatusService>;
  let messages: jasmine.SpyObj<MessageService>;
  let confirmation: ConfirmationService;
  let fixture: ComponentFixture<PublishStatusList>;

  beforeEach(() => {
    sessionStorage.clear();
    service = jasmine.createSpyObj<PublishStatusService>('PublishStatusService', ['query', 'delete']);
    service.query.and.returnValue(of([DRAFT, PUBLISHED]));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [PublishStatusList],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ConfirmationService,
        { provide: PublishStatusService, useValue: service },
        { provide: MessageService, useValue: messages },
      ],
    });
    confirmation = TestBed.inject(ConfirmationService);
  });

  afterEach(() => sessionStorage.clear());

  async function render(): Promise<PublishStatusList> {
    fixture = TestBed.createComponent(PublishStatusList);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    return fixture.componentInstance;
  }

  const rows = () => Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('tbody tr'));
  const column = (index: number) => rows().map((row) => row.querySelectorAll('td')[index].textContent?.trim());

  it('loads and displays statuses', async () => {
    await render();

    expect(service.query).toHaveBeenCalledOnceWith(noFilters);
    expect(column(0)).toEqual(['1', '2']);
    expect(column(1)).toEqual(['草稿', '已發布']);
    const checks = rows().map((row) =>
      Array.from(row.querySelectorAll('td.col-flag')).map((cell) => cell.querySelector('.pi-check') !== null),
    );
    expect(checks).toEqual([
      [true, false, false],
      [false, true, false],
    ]);
  });

  it('links to the add, view and edit pages', async () => {
    await render();

    const links = Array.from<HTMLAnchorElement>(fixture.nativeElement.querySelectorAll('a[href]'));
    const hrefs = links.map((link) => link.getAttribute('href'));
    expect(hrefs).toContain('/publish-statuses/new');
    expect(hrefs).toContain('/publish-statuses/1');
    expect(hrefs).toContain('/publish-statuses/1/edit');
  });

  it('applies filters, including false, returns to the first page and saves them', async () => {
    const component = await render();
    component.setPage({ first: 20, rows: 20 });
    component.openFilters();
    await fixture.whenStable();
    component.filterForm.patchValue({ keyword: ' 草 ', isDraft: false });

    component.applyFilters();

    const expected = { ...noFilters, keyword: '草', isDraft: false };
    expect(service.query).toHaveBeenCalledWith(expected);
    expect(component.page().first).toBe(0);
    expect(component.drawerVisible()).toBeFalse();
    expect(component.activeFilterCount()).toBe(2);
    expect(JSON.parse(sessionStorage.getItem('publish-status-list-filters')!)).toEqual(expected);
  });

  it('restores and clears saved filters', async () => {
    const saved = { ...noFilters, isPublished: true };
    sessionStorage.setItem('publish-status-list-filters', JSON.stringify(saved));
    const component = await render();
    expect(service.query).toHaveBeenCalledOnceWith(saved);

    component.clearFilters();

    expect(service.query).toHaveBeenCalledWith(noFilters);
    expect(component.activeFilterCount()).toBe(0);
  });

  it('restores the saved sort order and saves changes to it', async () => {
    sessionStorage.setItem('publish-status-list-sort', '{"sortField":"pkid","sortOrder":-1}');
    await render();
    expect(column(0)).toEqual(['2', '1']);

    fixture.nativeElement.querySelectorAll('th')[2].click();
    await fixture.whenStable();

    expect(JSON.parse(sessionStorage.getItem('publish-status-list-sort')!)).toEqual({
      sortField: 'isDraft',
      sortOrder: 1,
    });
  });

  it('falls back to the last existing page', async () => {
    sessionStorage.setItem('publish-status-list-page', '{"first":40,"rows":20}');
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

    component.confirmDelete({ ...DRAFT, description: '<img>' });
    expect(shown.message).toContain('<b>1</b>「&lt;img&gt;」');
    expect(service.delete).not.toHaveBeenCalled();

    shown.accept!();
    expect(service.delete).toHaveBeenCalledOnceWith(1);
    expect(service.query).toHaveBeenCalledTimes(2);
  });

  it('shows the reason when a delete is refused', async () => {
    service.delete.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { detail: '仍被使用' } })),
    );
    const component = await render();
    spyOn(confirmation, 'confirm').and.callFake((options) => {
      options.accept!();
      return confirmation;
    });

    component.confirmDelete(DRAFT);

    expect(messages.add).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ severity: 'error', detail: '仍被使用' }),
    );
  });

  it('reports a load failure', async () => {
    service.query.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    const component = await render();

    expect(component.loading()).toBeFalse();
    expect(messages.add).toHaveBeenCalledOnceWith(jasmine.objectContaining({ severity: 'error' }));
  });
});
