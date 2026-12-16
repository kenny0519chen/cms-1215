import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { LookupService, PromotionLookup } from '@core/services/lookup.service';
import { MessageService } from 'primeng/api';
import { of, Subject, throwError } from 'rxjs';
import { GOOGLE, MONDAY_1, N8N } from '../featured-promo-item.fixtures.spec';
import { FeaturedPromoItemContent } from '../featured-promo-item.model';
import { FeaturedPromoItemForm } from './featured-promo-item-form';
import { provideNoRowAudit } from '@core/components/row-audit-badge/row-audit.testing.spec';

describe('FeaturedPromoItemForm', () => {
  let lookups: jasmine.SpyObj<LookupService>;
  let messages: jasmine.SpyObj<MessageService>;
  let fixture: ComponentFixture<FeaturedPromoItemForm>;
  let submitted: jasmine.Spy;

  beforeEach(() => {
    lookups = jasmine.createSpyObj<LookupService>('LookupService', ['findPromotions']);
    lookups.findPromotions.and.returnValue(of([N8N]));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [FeaturedPromoItemForm],
      providers: [
        provideNoRowAudit(),
        provideNoopAnimations(),
        { provide: LookupService, useValue: lookups },
        { provide: MessageService, useValue: messages },
      ],
    });
  });

  async function render(content: FeaturedPromoItemContent | null = null): Promise<FeaturedPromoItemForm> {
    fixture = TestBed.createComponent(FeaturedPromoItemForm);
    fixture.componentRef.setInput('content', content);
    submitted = jasmine.createSpy('submitted');
    fixture.componentInstance.submitted.subscribe(submitted);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    return fixture.componentInstance;
  }

  const inputValue = (id: string) => fixture.nativeElement.querySelector(`#${id}`).value;
  const submit = () => fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));

  it('starts empty when adding', async () => {
    await render();

    expect(['promotion', 'topic', 'description'].map(inputValue)).toEqual(['', '', '']);
  });

  it('shows the existing values when editing', async () => {
    await render(MONDAY_1);

    expect(['promotion', 'topic', 'description'].map(inputValue)).toEqual([
      '251211_GoogleAI',
      'Google AI工具一次掌握',
      '不需技術基礎',
    ]);
  });

  it('submits the existing values with their promotion', async () => {
    await render(MONDAY_1);

    submit();

    const { promotion, topic, description } = MONDAY_1;
    expect(submitted).toHaveBeenCalledOnceWith({ promotion, topic, description });
  });

  it('looks up the typed PromoCode and submits the chosen promotion with trimmed texts', async () => {
    const component = await render();
    component.focused.set(true);
    component.search('n8n');
    expect(lookups.findPromotions).toHaveBeenCalledOnceWith('n8n');
    expect(component.suggestions()).toEqual([N8N]);

    component.form.setValue({ promotion: N8N, topic: ' 主題 ', description: ' 說明 ' });
    submit();

    expect(submitted).toHaveBeenCalledOnceWith({ promotion: N8N, topic: '主題', description: '說明' });
  });

  it('runs the lookup while typing in the input', async () => {
    await render();
    const input: HTMLInputElement = fixture.nativeElement.querySelector('#promotion');

    input.value = 'n8';
    input.dispatchEvent(new Event('input'));
    await new Promise((resolve) => setTimeout(resolve, 400)); // the autocomplete waits before searching

    expect(lookups.findPromotions).toHaveBeenCalledOnceWith('n8');
  });

  it('accepts a fully typed PromoCode on blur', async () => {
    const component = await render();
    component.focused.set(true);
    component.form.controls.promotion.setValue(' 20251215_N8N ');
    component.search('20251215_N8N');

    component.onPromoCodeBlur();

    expect(component.form.controls.promotion.value).toEqual(N8N);
  });

  it('accepts a fully typed PromoCode when the results arrive after blur', async () => {
    const results = new Subject<PromotionLookup[]>();
    lookups.findPromotions.and.returnValue(results);
    const component = await render();
    component.focused.set(true);
    component.form.controls.promotion.setValue('20251215_n8n');
    component.search('20251215_n8n');
    component.onPromoCodeBlur();
    expect(component.form.controls.promotion.invalid).toBeTrue();

    results.next([GOOGLE, N8N]);

    expect(component.form.controls.promotion.value).toEqual(N8N);
    expect(component.suggestions()).toEqual([]);
  });

  it('does not submit a PromoCode that was not found', async () => {
    const component = await render(MONDAY_1);
    component.form.controls.promotion.setValue('unknown');

    submit();
    await fixture.whenStable();

    expect(submitted).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('.error').textContent).toContain('促銷代碼');
  });

  it('requires every field and enforces the column lengths', async () => {
    const component = await render();
    submit();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelectorAll('.error').length).toBe(3);

    component.form.setValue({ promotion: N8N, topic: '   ', description: 'x' });
    expect(component.form.valid).toBeFalse();
    component.form.setValue({ promotion: N8N, topic: 'x'.repeat(101), description: 'x' });
    expect(component.form.valid).toBeFalse();
    component.form.setValue({ promotion: N8N, topic: 'x', description: 'x'.repeat(301) });
    expect(component.form.valid).toBeFalse();
    component.form.setValue({ promotion: N8N, topic: 'x'.repeat(100), description: 'x'.repeat(300) });
    expect(component.form.valid).toBeTrue();
    expect(submitted).not.toHaveBeenCalled();
  });

  it('does not submit again while saving', async () => {
    await render(MONDAY_1);
    fixture.componentRef.setInput('saving', true);

    submit();

    expect(submitted).not.toHaveBeenCalled();
  });

  it('reports a failed lookup and can search again', async () => {
    const component = await render();
    component.focused.set(true);
    lookups.findPromotions.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    component.search('x');
    expect(messages.add).toHaveBeenCalledOnceWith(jasmine.objectContaining({ severity: 'error' }));

    lookups.findPromotions.and.returnValue(of([GOOGLE]));
    component.search('goo');
    expect(component.suggestions()).toEqual([GOOGLE]);
  });

  it('emits cancelled', async () => {
    const component = await render(MONDAY_1);
    const cancelled = jasmine.createSpy();
    component.cancelled.subscribe(cancelled);

    fixture.nativeElement.querySelector('button[type="button"]').click();

    expect(cancelled).toHaveBeenCalled();
    expect(submitted).not.toHaveBeenCalled();
  });
});
