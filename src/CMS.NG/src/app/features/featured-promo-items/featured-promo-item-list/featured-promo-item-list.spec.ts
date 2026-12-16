import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { LookupService } from '@core/services/lookup.service';
import { addDays, startOfWeek, toDateString } from '@core/utils/date.util';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { of, Subject, throwError } from 'rxjs';
import { CENTERS, GOOGLE, MONDAY_1, N8N, SUNDAY_3 } from '../featured-promo-item.fixtures.spec';
import { FeaturedPromoItem } from '../featured-promo-item.model';
import { FeaturedPromoItemService } from '../featured-promo-item.service';
import { FeaturedPromoItemList } from './featured-promo-item-list';
import { provideNoRowAudit } from '@core/components/row-audit-badge/row-audit.testing.spec';

describe('FeaturedPromoItemList', () => {
  const FILTERS_KEY = 'featured-promo-item-list-filters';
  const WEEK = { scheduleOnFrom: '2026-03-16', scheduleOnTo: '2026-03-22' };
  let service: jasmine.SpyObj<FeaturedPromoItemService>;
  let lookups: jasmine.SpyObj<LookupService>;
  let messages: jasmine.SpyObj<MessageService>;
  let confirmation: ConfirmationService;
  let fixture: ComponentFixture<FeaturedPromoItemList>;

  beforeEach(() => {
    saveFilters({ trainingCenterPkid: 2, weekStart: '2026-03-16' });
    service = jasmine.createSpyObj<FeaturedPromoItemService>('FeaturedPromoItemService', [
      'query',
      'create',
      'update',
      'move',
      'delete',
    ]);
    service.query.and.returnValue(of([MONDAY_1, SUNDAY_3]));
    service.create.and.returnValue(of(MONDAY_1));
    service.update.and.returnValue(of(undefined));
    service.move.and.returnValue(of(undefined));
    service.delete.and.returnValue(of(undefined));
    lookups = jasmine.createSpyObj<LookupService>('LookupService', ['getTrainingCenters', 'findPromotions']);
    lookups.getTrainingCenters.and.returnValue(of(CENTERS));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [FeaturedPromoItemList],
      providers: [
        provideNoRowAudit(),
        provideNoopAnimations(),
        ConfirmationService,
        { provide: FeaturedPromoItemService, useValue: service },
        { provide: LookupService, useValue: lookups },
        { provide: MessageService, useValue: messages },
      ],
    });
    confirmation = TestBed.inject(ConfirmationService);
  });

  afterEach(() => sessionStorage.clear());

  function saveFilters(filters: unknown): void {
    sessionStorage.setItem(FILTERS_KEY, JSON.stringify(filters));
  }

  async function render(): Promise<FeaturedPromoItemList> {
    fixture = TestBed.createComponent(FeaturedPromoItemList);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    return fixture.componentInstance;
  }

  const all = (selector: string, root: HTMLElement = fixture.nativeElement) =>
    Array.from(root.querySelectorAll<HTMLElement>(selector));
  const texts = (selector: string, root?: HTMLElement) => all(selector, root).map((e) => e.textContent!.trim());
  /** day: 0 = Monday. */
  const row = (day: number, slot: number) => all('.slot', all('.day')[day])[slot - 1];
  const button = (day: number, slot: number, label: string) =>
    row(day, slot).querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
  const formValue = (id: string) => fixture.nativeElement.querySelector(`form #${id}`).value;

  async function click(element: HTMLElement): Promise<void> {
    element.click();
    await fixture.whenStable();
  }

  async function submit(): Promise<void> {
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  }

  // ---- Tabs and week ----

  it('shows a tab per training center and opens the first one in the current week', async () => {
    sessionStorage.clear();
    await render();

    expect(texts('p-tab')).toEqual(['台北', '新竹']);
    const monday = startOfWeek(new Date());
    expect(service.query).toHaveBeenCalledOnceWith({
      trainingCenterPkid: 2,
      scheduleOnFrom: toDateString(monday),
      scheduleOnTo: toDateString(addDays(monday, 6)),
    });
  });

  it('computes a week as Monday to Sunday', () => {
    const monday = (day: number) => toDateString(startOfWeek(new Date(2026, 2, day)));

    expect([15, 16, 18, 22, 23].map(monday)).toEqual([
      '2026-03-09',
      '2026-03-16',
      '2026-03-16',
      '2026-03-16',
      '2026-03-23',
    ]);
  });

  it('filters by training center when a tab is clicked, and remembers it', async () => {
    await render();

    await click(all('p-tab')[1]);

    expect(service.query.calls.mostRecent().args).toEqual([{ trainingCenterPkid: 1, ...WEEK }]);
    expect(JSON.parse(sessionStorage.getItem(FILTERS_KEY)!)).toEqual({
      trainingCenterPkid: 1,
      weekStart: '2026-03-16',
    });
  });

  it('moves between weeks', async () => {
    await render();
    expect(texts('.week-label')).toEqual(['3/16 -- 3/22']);

    await click(fixture.nativeElement.querySelector('button[aria-label="下一週"]'));
    expect(texts('.week-label')).toEqual(['3/23 -- 3/29']);
    expect(service.query.calls.mostRecent().args).toEqual([
      { trainingCenterPkid: 2, scheduleOnFrom: '2026-03-23', scheduleOnTo: '2026-03-29' },
    ]);

    await click(fixture.nativeElement.querySelector('button[aria-label="上一週"]'));
    await click(fixture.nativeElement.querySelector('button[aria-label="上一週"]'));
    expect(texts('.week-label')).toEqual(['3/9 -- 3/15']);
    expect(JSON.parse(sessionStorage.getItem(FILTERS_KEY)!).weekStart).toBe('2026-03-09');
  });

  it('falls back to the first tab when the saved one no longer exists', async () => {
    saveFilters({ trainingCenterPkid: 99, weekStart: '2026-03-16' });
    await render();

    expect(service.query).toHaveBeenCalledOnceWith({ trainingCenterPkid: 2, ...WEEK });
  });

  it('ignores the late response of a tab that was left', async () => {
    const taipei = new Subject<FeaturedPromoItem[]>();
    const hsinchu = new Subject<FeaturedPromoItem[]>();
    service.query.and.returnValues(taipei, hsinchu);
    const component = await render();

    component.selectCenter(1);
    hsinchu.next([]);
    taipei.next([MONDAY_1]);

    expect(component.items()).toEqual([]);
  });

  // ---- Slots ----

  it('shows seven days of three slots with the promo code, topic and description', async () => {
    await render();

    expect(texts('.day h2')).toEqual([
      '3/16 (一)',
      '3/17 (二)',
      '3/18 (三)',
      '3/19 (四)',
      '3/20 (五)',
      '3/21 (六)',
      '3/22 (日)',
    ]);
    expect(texts('.slot-number', all('.day')[0])).toEqual(['1', '2', '3']);
    expect(texts('.cell', row(0, 1))).toEqual(['251211_GoogleAI', 'Google AI工具一次掌握', '不需技術基礎']);
    expect(texts('.cell', row(6, 3))[0]).toBe('20251215_n8n');
    expect(texts('.cell', row(0, 2))).toEqual(['', '', '']);
  });

  it('offers copy and delete on a filled slot, paste on an empty one', async () => {
    await render();

    expect(button(0, 1, '複製')).not.toBeNull();
    expect(button(0, 1, '刪除')).not.toBeNull();
    expect(button(0, 1, '貼上')).toBeNull();
    expect(button(0, 2, '複製')).toBeNull();
    expect(button(0, 2, '刪除')).toBeNull();
    expect(button(0, 2, '貼上').disabled).toBeTrue();
  });

  it('hides the slots while loading and after a failure', async () => {
    const response = new Subject<FeaturedPromoItem[]>();
    service.query.and.returnValue(response);
    await render();
    expect(all('.slot').length).toBe(0);

    response.error(new HttpErrorResponse({ status: 0 }));
    await fixture.whenStable();

    expect(all('.slot').length).toBe(0);
    expect(messages.add).toHaveBeenCalledOnceWith(jasmine.objectContaining({ severity: 'error' }));
  });

  it('reports a failure to load the training centers', async () => {
    lookups.getTrainingCenters.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    await render();

    expect(service.query).not.toHaveBeenCalled();
    expect(messages.add).toHaveBeenCalledOnceWith(jasmine.objectContaining({ severity: 'error' }));
  });

  // ---- Edit and add ----

  it('edits an item in place and reloads', async () => {
    await render();
    await click(button(0, 1, '編輯'));
    expect(row(0, 1).querySelector('form')).not.toBeNull();
    expect(formValue('promotion')).toBe('251211_GoogleAI');
    expect(formValue('topic')).toBe('Google AI工具一次掌握');

    await submit();

    expect(service.update).toHaveBeenCalledOnceWith({
      pkid: 101,
      scheduleOn: '2026-03-16',
      trainingCenterPkid: 2,
      slot: 1,
      promotionPkid: 10,
      topic: 'Google AI工具一次掌握',
      description: '不需技術基礎',
    });
    expect(service.query).toHaveBeenCalledTimes(2);
    expect(all('form').length).toBe(0);
  });

  it('adds an item from an empty form', async () => {
    const component = await render();
    await click(button(1, 2, '編輯'));
    expect(formValue('promotion')).toBe('');
    expect(formValue('topic')).toBe('');

    component.save({ promotion: N8N, topic: '主題', description: '說明' });

    expect(service.create).toHaveBeenCalledOnceWith({
      pkid: 0,
      scheduleOn: '2026-03-17',
      trainingCenterPkid: 2,
      slot: 2,
      promotionPkid: 11,
      topic: '主題',
      description: '說明',
    });
    expect(service.update).not.toHaveBeenCalled();
  });

  it('pastes copied values into a new item, also in another tab', async () => {
    await render();
    await click(button(0, 1, '複製'));
    service.query.and.returnValue(of([]));
    await click(all('p-tab')[1]);

    await click(button(2, 3, '貼上'));
    expect(formValue('promotion')).toBe(GOOGLE.promoCode);
    await submit();

    expect(service.create).toHaveBeenCalledOnceWith({
      pkid: 0,
      scheduleOn: '2026-03-18',
      trainingCenterPkid: 1,
      slot: 3,
      promotionPkid: 10,
      topic: 'Google AI工具一次掌握',
      description: '不需技術基礎',
    });
  });

  it('cancels without saving', async () => {
    await render();
    await click(button(0, 1, '編輯'));

    await click(fixture.nativeElement.querySelector('form .form-actions button[type="button"]'));

    expect(all('form').length).toBe(0);
    expect(service.update).not.toHaveBeenCalled();
  });

  it('keeps the form open and shows the reason when saving fails', async () => {
    service.update.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { detail: '順位已有資料' } })),
    );
    const component = await render();
    await click(button(0, 1, '編輯'));

    await submit();

    expect(messages.add).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ severity: 'error', detail: '順位已有資料' }),
    );
    expect(all('form').length).toBe(1);
    expect(component.busy()).toBeFalse();
  });

  it('locks the other slots while a form is open', async () => {
    await render();
    await click(button(0, 1, '編輯'));

    const buttons = all('.slot-actions button') as HTMLButtonElement[];
    expect(buttons.length).toBeGreaterThan(0);
    expect(buttons.every((b) => b.disabled)).toBeTrue();
  });

  it('closes the form when the week changes', async () => {
    const component = await render();
    await click(button(0, 1, '編輯'));

    component.changeWeek(1);

    expect(component.editing()).toBeNull();
  });

  // ---- Move ----

  it('moves an item down with + and up with -', async () => {
    await render();

    await click(button(0, 1, '下移'));
    expect(service.move.calls.mostRecent().args).toEqual([101, 2]);

    await click(button(6, 3, '上移'));
    expect(service.move.calls.mostRecent().args).toEqual([102, 2]);
    expect(service.query).toHaveBeenCalledTimes(3);
  });

  it('cannot move past the first or last slot, or move an empty slot', async () => {
    await render();

    expect(button(0, 1, '上移').disabled).toBeTrue();
    expect(button(6, 3, '下移').disabled).toBeTrue();
    expect(button(0, 2, '上移').disabled).toBeTrue();
    expect(button(0, 2, '下移').disabled).toBeTrue();
  });

  // ---- Delete ----

  it('deletes after confirmation and reloads', async () => {
    const component = await render();
    let shown!: Confirmation;
    spyOn(confirmation, 'confirm').and.callFake((options) => {
      shown = options;
      return confirmation;
    });

    component.confirmDelete({ ...MONDAY_1, topic: '<img>' });
    expect(shown.message).toContain('「&lt;img&gt;」');
    expect(service.delete).not.toHaveBeenCalled();

    shown.accept!();
    expect(service.delete).toHaveBeenCalledOnceWith(101);
    expect(service.query).toHaveBeenCalledTimes(2);
  });
});
