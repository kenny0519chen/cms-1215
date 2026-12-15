import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { CISCO, MICROSOFT } from '../course-group.fixtures.spec';
import { CourseGroupService } from '../course-group.service';
import { CourseGroupList } from './course-group-list';

describe('CourseGroupList', () => {
  const noFilters = { keyword: null };
  let service: jasmine.SpyObj<CourseGroupService>;
  let messages: jasmine.SpyObj<MessageService>;
  let confirmation: ConfirmationService;
  let fixture: ComponentFixture<CourseGroupList>;

  beforeEach(() => {
    sessionStorage.clear();
    service = jasmine.createSpyObj<CourseGroupService>('CourseGroupService', ['query', 'delete']);
    service.query.and.returnValue(of([MICROSOFT, CISCO]));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [CourseGroupList],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ConfirmationService,
        { provide: CourseGroupService, useValue: service },
        { provide: MessageService, useValue: messages },
      ],
    });
    confirmation = TestBed.inject(ConfirmationService);
  });

  afterEach(() => sessionStorage.clear());

  async function render(): Promise<CourseGroupList> {
    fixture = TestBed.createComponent(CourseGroupList);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    return fixture.componentInstance;
  }

  const rows = () => Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('tbody tr'));
  const column = (index: number) => rows().map((row) => row.querySelectorAll('td')[index].textContent?.trim());

  it('loads and displays courseGroups', async () => {
    await render();

    expect(service.query).toHaveBeenCalledOnceWith(noFilters);
    expect(column(0)).toEqual(['2', '1']); // default sort: newest first
    expect(column(1)).toEqual(['思科網路課程', '微軟認證課程']);
  });

  it('links to the add, view and edit pages', async () => {
    await render();

    const links = Array.from<HTMLAnchorElement>(fixture.nativeElement.querySelectorAll('a[href]'));
    const hrefs = links.map((link) => link.getAttribute('href'));
    expect(hrefs).toContain('/course-groups/new');
    expect(hrefs).toContain('/course-groups/1');
    expect(hrefs).toContain('/course-groups/1/edit');
  });

  it('applies the filter, returns to the first page and saves it', async () => {
    const component = await render();
    component.setPage({ first: 20, rows: 20 });
    component.openFilters();
    await fixture.whenStable();
    component.filterForm.patchValue({ keyword: ' 微 ' });

    component.applyFilters();

    const expected = { keyword: '微' };
    expect(service.query).toHaveBeenCalledWith(expected);
    expect(component.page().first).toBe(0);
    expect(component.drawerVisible()).toBeFalse();
    expect(component.activeFilterCount()).toBe(1);
    expect(JSON.parse(sessionStorage.getItem('course-group-list-filters')!)).toEqual(expected);
  });

  it('restores and clears saved filters', async () => {
    const saved = { keyword: '微' };
    sessionStorage.setItem('course-group-list-filters', JSON.stringify(saved));
    const component = await render();
    expect(service.query).toHaveBeenCalledOnceWith(saved);

    component.clearFilters();

    expect(service.query).toHaveBeenCalledWith(noFilters);
    expect(component.activeFilterCount()).toBe(0);
  });

  it('restores the saved sort order and saves changes to it', async () => {
    sessionStorage.setItem('course-group-list-sort', '{"sortField":"pkid","sortOrder":1}');
    await render();
    expect(column(0)).toEqual(['1', '2']);

    fixture.nativeElement.querySelectorAll('th')[1].click();
    await fixture.whenStable();

    expect(JSON.parse(sessionStorage.getItem('course-group-list-sort')!)).toEqual({
      sortField: 'description',
      sortOrder: 1,
    });
  });

  it('falls back to the last existing page', async () => {
    sessionStorage.setItem('course-group-list-page', '{"first":40,"rows":20}');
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

    component.confirmDelete({ ...MICROSOFT, description: '<img>' });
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

    component.confirmDelete(MICROSOFT);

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
