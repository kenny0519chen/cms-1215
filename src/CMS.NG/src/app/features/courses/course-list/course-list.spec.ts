import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { LookupService } from '@core/services/lookup.service';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import {
  AZURE_LIST_ITEM,
  CCNA_LIST_ITEM,
  GROUP_LOOKUP,
  PARTNER_LOOKUP,
  STATUS_LOOKUP,
} from '../course.fixtures.spec';
import { CourseService } from '../course.service';
import { CourseList } from './course-list';

describe('CourseList', () => {
  const noFilters = {
    keyword: null,
    partnerPkid: null,
    courseGroupPkid: null,
    publishStatusPkid: null,
    canRepeat: null,
    scheduleOnFrom: null,
    scheduleOnTo: null,
    scheduleOffFrom: null,
    scheduleOffTo: null,
  };
  let service: jasmine.SpyObj<CourseService>;
  let lookups: jasmine.SpyObj<LookupService>;
  let messages: jasmine.SpyObj<MessageService>;
  let confirmation: ConfirmationService;
  let fixture: ComponentFixture<CourseList>;

  beforeEach(() => {
    sessionStorage.clear();
    service = jasmine.createSpyObj<CourseService>('CourseService', ['query', 'delete']);
    service.query.and.returnValue(of([AZURE_LIST_ITEM, CCNA_LIST_ITEM]));
    lookups = jasmine.createSpyObj<LookupService>('LookupService', [
      'getPartners',
      'getCourseGroups',
      'getPublishStatuses',
    ]);
    lookups.getPartners.and.returnValue(of(PARTNER_LOOKUP));
    lookups.getCourseGroups.and.returnValue(of(GROUP_LOOKUP));
    lookups.getPublishStatuses.and.returnValue(of(STATUS_LOOKUP));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [CourseList],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ConfirmationService,
        { provide: CourseService, useValue: service },
        { provide: LookupService, useValue: lookups },
        { provide: MessageService, useValue: messages },
      ],
    });
    confirmation = TestBed.inject(ConfirmationService);
  });

  afterEach(() => sessionStorage.clear());

  async function render(): Promise<CourseList> {
    fixture = TestBed.createComponent(CourseList);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    return fixture.componentInstance;
  }

  const rows = () => Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('tbody tr'));
  const column = (index: number) => rows().map((row) => row.querySelectorAll('td')[index].textContent?.trim());

  it('loads and displays courses with the related labels', async () => {
    await render();

    expect(service.query).toHaveBeenCalledOnceWith(noFilters);
    expect(column(0)).toEqual(['1', '2']);
    expect(column(1)).toEqual(['10', '20']);
    expect(column(4)).toEqual(['Azure 基礎', '思科網路']);
    expect(column(5)).toEqual(['微軟', '思科']);
    expect(column(6)).toEqual(['雲端', '']);
    expect(column(7)).toEqual(['已上架', '草稿']);
    expect(column(8)).toEqual(['2026-01-01', '2026-03-01']);
    expect(column(11)).toEqual(['12,000', '30,000']);
    expect(column(12)).toEqual(['1.5', '0']);
    expect(column(13)).toEqual(['是', '否']);
  });

  it('links to the add, view and edit pages', async () => {
    await render();

    const links = Array.from<HTMLAnchorElement>(fixture.nativeElement.querySelectorAll('a[href]'));
    const hrefs = links.map((link) => link.getAttribute('href'));
    expect(hrefs).toContain('/courses/new');
    expect(hrefs).toContain('/courses/1');
    expect(hrefs).toContain('/courses/1/edit');
  });

  it('loads the dropdown options of the filter drawer', async () => {
    const component = await render();

    expect(component.partners()).toEqual(PARTNER_LOOKUP);
    expect(component.courseGroups()).toEqual(GROUP_LOOKUP);
    expect(component.publishStatuses()).toEqual(STATUS_LOOKUP);
  });

  it('applies the filter, returns to the first page and saves it', async () => {
    const component = await render();
    component.setPage({ first: 20, rows: 20 });
    component.openFilters();
    await fixture.whenStable();
    component.filterForm.patchValue({
      keyword: ' az ',
      partnerPkid: 1,
      canRepeat: false,
      scheduleOnFrom: new Date(2026, 0, 5),
      scheduleOffTo: new Date(2026, 11, 31),
    });

    component.applyFilters();

    const expected = {
      ...noFilters,
      keyword: 'az',
      partnerPkid: 1,
      canRepeat: false,
      scheduleOnFrom: '2026-01-05',
      scheduleOffTo: '2026-12-31',
    };
    expect(service.query).toHaveBeenCalledWith(expected);
    expect(component.page().first).toBe(0);
    expect(component.drawerVisible()).toBeFalse();
    expect(component.activeFilterCount()).toBe(5);
    expect(JSON.parse(sessionStorage.getItem('course-list-filters')!)).toEqual(expected);
  });

  it('restores saved filters into the drawer and clears them', async () => {
    const saved = { ...noFilters, keyword: 'az', scheduleOnFrom: '2026-01-05' };
    sessionStorage.setItem('course-list-filters', JSON.stringify(saved));
    const component = await render();
    expect(service.query).toHaveBeenCalledOnceWith(saved);

    component.openFilters();
    expect(component.filterForm.getRawValue().scheduleOnFrom).toEqual(new Date(2026, 0, 5));

    component.clearFilters();

    expect(service.query).toHaveBeenCalledWith(noFilters);
    expect(component.activeFilterCount()).toBe(0);
  });

  it('restores the saved sort order and saves changes to it', async () => {
    sessionStorage.setItem('course-list-sort', '{"sortField":"pkid","sortOrder":-1}');
    await render();
    expect(column(0)).toEqual(['2', '1']);

    fixture.nativeElement.querySelectorAll('th')[2].click();
    await fixture.whenStable();

    expect(JSON.parse(sessionStorage.getItem('course-list-sort')!)).toEqual({
      sortField: 'courseId',
      sortOrder: 1,
    });
  });

  it('sorts by the label of a related row', async () => {
    sessionStorage.setItem('course-list-sort', '{"sortField":"partner.name","sortOrder":1}');
    await render();

    expect(column(5)).toEqual(['思科', '微軟']);
  });

  it('falls back to the last existing page', async () => {
    sessionStorage.setItem('course-list-page', '{"first":40,"rows":20}');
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

    component.confirmDelete({ ...AZURE_LIST_ITEM, title: '<img>' });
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

    component.confirmDelete(AZURE_LIST_ITEM);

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
