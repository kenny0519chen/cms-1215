import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { LookupService } from '@core/services/lookup.service';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import {
  AZURE,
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
    service = jasmine.createSpyObj<CourseService>('CourseService', ['query', 'delete', 'getById', 'update']);
    service.query.and.returnValue(of([AZURE_LIST_ITEM, CCNA_LIST_ITEM]));
    service.getById.and.returnValue(of(AZURE));
    service.update.and.returnValue(of(undefined));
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

  describe('editing in place', () => {
    const cell = (row: number, col: number) => rows()[row].querySelectorAll<HTMLElement>('td')[col];
    const dblclick = (row: number, col: number) =>
      cell(row, col).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    const input = (row: number, col: number) => cell(row, col).querySelector<HTMLInputElement>('input');
    const type = async (element: HTMLInputElement, value: string) => {
      element.value = value;
      element.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    const blur = async (element: HTMLElement) => {
      element.dispatchEvent(new Event('blur'));
      await fixture.whenStable();
    };
    /** Opens the cell of the first row, sets the draft and commits it, as a blur would. */
    const edit = async (component: CourseList, field: Parameters<CourseList['startEdit']>[1], value: unknown) => {
      component.startEdit(component.courses()[0], field);
      component.draft.set(value as never);
      component.commit(component.courses()[0]);
      await fixture.whenStable();
    };

    it('enters edit mode on double-click but not on a single click', async () => {
      const component = await render();

      cell(0, 4).click();
      await fixture.whenStable();
      expect(input(0, 4)).toBeNull();
      expect(component.editing()).toBeNull();

      dblclick(0, 4);
      await fixture.whenStable();
      expect(input(0, 4)!.value).toBe('Azure 基礎');
      expect(component.editing()).toEqual({ pkid: 1, field: 'title' });
    });

    it('uses an editor that matches each column', async () => {
      await render();

      for (const col of [2, 3, 4]) {
        dblclick(0, col);
        await fixture.whenStable();
        expect(input(0, col)!.type).toBe('text');
        input(0, col)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        await fixture.whenStable();
      }
      for (const col of [1, 10, 11, 12]) {
        dblclick(0, col);
        await fixture.whenStable();
        expect(input(0, col)!.type).toBe('number');
        input(0, col)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        await fixture.whenStable();
      }
      for (const [col, selector] of [[7, 'p-select'], [8, 'p-datepicker'], [9, 'p-datepicker'], [13, 'p-checkbox']] as const) {
        dblclick(0, col);
        await fixture.whenStable();
        expect(cell(0, col).querySelector(selector)).not.toBeNull();
        cell(0, col).querySelector(selector)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        await fixture.whenStable();
      }
    });

    it('keeps the primary code, partner and course group read-only', async () => {
      const component = await render();

      for (const col of [0, 5, 6]) {
        dblclick(0, col);
        await fixture.whenStable();
        expect(cell(0, col).querySelector('input, p-select, p-datepicker, p-checkbox')).withContext(`column ${col}`).toBeNull();
        expect(component.editing()).toBeNull();
      }
    });

    it('saves through the update endpoint on blur, keeping the fields the list does not show', async () => {
      await render();
      dblclick(0, 4);
      await fixture.whenStable();

      await type(input(0, 4)!, '  Azure 進階 ');
      await blur(input(0, 4)!);

      expect(service.getById).toHaveBeenCalledOnceWith(1);
      expect(service.update).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({
          pkid: 1,
          title: 'Azure 進階',
          friendlyUrl: 'azure-900',
          material: '講義',
          outline: '大綱',
          partnerPkid: 1,
          courseGroupPkid: 1,
          publishStatusPkid: 2,
        }),
      );
      expect(column(4)).toEqual(['Azure 進階', '思科網路']);
      expect(input(0, 4)).toBeNull();
      expect(messages.add).toHaveBeenCalledOnceWith(jasmine.objectContaining({ severity: 'success' }));
    });

    it('does not call the endpoint when the value did not change', async () => {
      await render();
      dblclick(0, 4);
      await fixture.whenStable();

      await blur(input(0, 4)!);

      expect(service.update).not.toHaveBeenCalled();
      expect(input(0, 4)).toBeNull();
    });

    it('cancels with Escape without saving', async () => {
      await render();
      dblclick(0, 4);
      await fixture.whenStable();
      await type(input(0, 4)!, 'x');

      input(0, 4)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await fixture.whenStable();

      expect(service.update).not.toHaveBeenCalled();
      expect(column(4)).toEqual(['Azure 基礎', '思科網路']);
    });

    it('saves a changed dropdown, date and checkbox', async () => {
      const component = await render();

      await edit(component, 'publishStatus', 1);
      expect(service.update.calls.mostRecent().args[0].publishStatusPkid).toBe(1);
      expect(column(7)).toEqual(['草稿', '草稿']);

      await edit(component, 'scheduleOn', new Date(2026, 1, 3));
      expect(service.update.calls.mostRecent().args[0].scheduleOn).toBe('2026-02-03');
      expect(column(8)[0]).toBe('2026-02-03');

      await edit(component, 'canRepeat', false);
      expect(service.update.calls.mostRecent().args[0].canRepeat).toBeFalse();
      expect(column(13)[0]).toBe('否');
    });

    it('blocks an empty required value and keeps the cell in edit mode with the error', async () => {
      const component = await render();
      dblclick(0, 4);
      await fixture.whenStable();

      await type(input(0, 4)!, '   ');
      await blur(input(0, 4)!);

      expect(service.update).not.toHaveBeenCalled();
      expect(component.editing()).toEqual({ pkid: 1, field: 'title' });
      expect(cell(0, 4).querySelector('.cell-error')?.textContent).toContain('必填');
      expect(input(0, 4)).not.toBeNull();
    });

    it('requires the numeric fields to be numbers', async () => {
      const component = await render();
      for (const field of ['displayOrder', 'hour', 'listPrice', 'learningCredit'] as const) {
        await edit(component, field, null);
        expect(component.editError()).withContext(field).toContain('必填');
        component.cancelEdit();
      }
      expect(service.update).not.toHaveBeenCalled();
    });

    it('rejects negative time, price and credit', async () => {
      const component = await render();
      for (const field of ['hour', 'listPrice', 'learningCredit'] as const) {
        await edit(component, field, -1);
        expect(component.editing()).withContext(field).toEqual({ pkid: 1, field });
        expect(component.editError()).withContext(field).toContain('不可為負數');
        component.cancelEdit();
      }
      expect(service.update).not.toHaveBeenCalled();
    });

    it('accepts zero for time, price and credit', async () => {
      const component = await render();
      await edit(component, 'hour', 0);
      await edit(component, 'listPrice', 0);
      await edit(component, 'learningCredit', 0);

      expect(service.update).toHaveBeenCalledTimes(3);
    });

    it('rejects an invalid date', async () => {
      const component = await render();
      for (const field of ['scheduleOn', 'scheduleOff'] as const) {
        for (const bad of [null, new Date(NaN)]) {
          await edit(component, field, bad);
          expect(component.editError()).withContext(field).toContain('有效日期');
          component.cancelEdit();
        }
      }
      expect(service.update).not.toHaveBeenCalled();
    });

    it('rejects a scheduleOn after scheduleOff, and the reverse', async () => {
      const component = await render();

      await edit(component, 'scheduleOn', new Date(2027, 0, 1));
      expect(component.editError()).toBe('上架日期不可晚於下架日期');
      component.cancelEdit();

      await edit(component, 'scheduleOff', new Date(2025, 11, 31));
      expect(component.editError()).toBe('上架日期不可晚於下架日期');
      component.cancelEdit();
      expect(service.update).not.toHaveBeenCalled();

      await edit(component, 'scheduleOn', new Date(2026, 11, 31));
      expect(service.update).toHaveBeenCalledTimes(1);
    });

    it('reverts the cell and shows the error when the save fails', async () => {
      service.update.and.returnValue(
        throwError(() => new HttpErrorResponse({ status: 409, error: { detail: '代碼重複' } })),
      );
      const component = await render();
      dblclick(0, 4);
      await fixture.whenStable();

      await type(input(0, 4)!, '新名稱');
      await blur(input(0, 4)!);

      expect(column(4)).toEqual(['Azure 基礎', '思科網路']);
      expect(component.editing()).toBeNull();
      expect(messages.add).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ severity: 'error', detail: '代碼重複' }),
      );
    });

    it('reverts when the course cannot be loaded for the save', async () => {
      service.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      const component = await render();

      await edit(component, 'title', '新名稱');

      expect(service.update).not.toHaveBeenCalled();
      expect(column(4)[0]).toBe('Azure 基礎');
      expect(component.editing()).toBeNull();
      expect(messages.add).toHaveBeenCalledOnceWith(jasmine.objectContaining({ severity: 'error' }));
    });
  });
});
