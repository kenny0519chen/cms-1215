import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { signIn } from '@core/auth/auth.testing.spec';
import { environment } from '@env/environment';
import { MessageService } from 'primeng/api';
import { Select } from 'primeng/select';
import { TokenUsageResult } from '../token-usage.model';
import { TokenUsageList } from './token-usage-list';

describe('TokenUsageList', () => {
  const url = `${environment.apiUrl}/token-usage`;
  const row = { userId: 'helen', userName: '海倫', project: 'acme/app', tokensIn: 4000, tokensOut: 1000 };
  const result: TokenUsageResult = {
    rows: [
      { ...row, date: '2026-03-02', model: 'claude-next-9', cost: null },
      { ...row, date: '2026-03-01', model: 'claude-sonnet-5-5', cost: 18.6 },
    ],
    totals: { tokensIn: 8000, tokensOut: 2000, cost: 18.6, hasUnpriced: true },
  };

  beforeEach(() => {
    sessionStorage.clear();
    // 17:00 UTC on 28 February is already 1 March in Taipei.
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date('2026-02-28T17:00:00Z'));
  });
  afterEach(() => {
    jasmine.clock().uninstall();
    sessionStorage.clear();
  });

  function setup(roles: string[] = []) {
    signIn(roles);
    TestBed.configureTestingModule({
      imports: [TokenUsageList],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(), MessageService],
    });
    const fixture = TestBed.createComponent(TokenUsageList);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(`${url}/filters`).flush({ users: [], projects: ['acme/app'], models: [] });
    const request = http.expectOne(`${url}/query`);
    return { fixture, request, component: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
  }

  it('asks for the current Taipei month by default', () => {
    expect(setup().request.request.body).toEqual({
      dateFrom: '2026-03-01',
      dateTo: '2026-03-31',
      userId: null,
      project: null,
      model: null,
    });
  });

  it('shows rows, totals, 未定價 and that the total is incomplete', () => {
    const { fixture, request, element } = setup();

    request.flush(result);
    fixture.detectChanges();

    const rows = element.querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('未定價');
    expect(rows[1].textContent).toContain('US$18.60');
    const totals = element.querySelector('.totals')!.textContent!;
    expect(totals).toContain('8,000');
    expect(totals).toContain('US$18.60');
    expect(totals).toContain('另有未定價用量');
  });

  it('offers the user filter to an Admin only', () => {
    const { fixture, component, element } = setup(['Admin']);
    component.openFilters();
    fixture.detectChanges();
    expect(document.body.textContent).toContain('使用者');
    expect(component.isAdmin()).toBeTrue();
    expect(element).toBeTruthy();
  });

  it('virtual scrolls the user and project lists once they reach 100 items', () => {
    const { fixture, component } = setup(['Admin']);
    const names = Array.from({ length: 100 }, (_, i) => `n${i}`);

    component.options.set({ users: names.map((n) => ({ userId: n, userName: n })), projects: names, models: ['m'] });
    component.openFilters();
    fixture.detectChanges();

    const selects = fixture.debugElement.queryAll(By.directive(Select)).map((e) => e.componentInstance as Select);
    const scrolls = Object.fromEntries(selects.map((s) => [s.inputId, !!s.virtualScroll]));
    expect(scrolls).toEqual(jasmine.objectContaining({ userId: true, project: true, model: false }));
    expect(component.projectOptions()[0]).toEqual({ value: 'n0', label: 'n0' });
  });

  it('sends the chosen filters and remembers them', () => {
    const { component } = setup();

    component.filterForm.patchValue({ dateFrom: new Date(2026, 1, 1), dateTo: null, project: 'acme/app' });
    component.applyFilters();

    const expected = { dateFrom: '2026-02-01', dateTo: null, userId: null, project: 'acme/app', model: null };
    const request = TestBed.inject(HttpTestingController).expectOne(`${url}/query`);
    expect(request.request.body).toEqual(expected);
    expect(JSON.parse(sessionStorage.getItem('token-usage-list-filters')!)).toEqual(expected);
  });
});
