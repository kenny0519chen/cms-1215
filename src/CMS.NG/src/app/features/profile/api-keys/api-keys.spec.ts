import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { environment } from '@env/environment';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { ApiKeys } from './api-keys';

describe('ApiKeys', () => {
  const url = `${environment.apiUrl}/api-keys`;
  const key = { pkid: 7, name: '筆電', createdTime: '2026-03-01T09:00:00', lastUsedTime: null, revokedTime: null };

  function setup() {
    TestBed.configureTestingModule({
      imports: [ApiKeys],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        MessageService,
        ConfirmationService,
      ],
    });
    const fixture = TestBed.createComponent(ApiKeys);
    fixture.autoDetectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(url).flush([key]);
    fixture.detectChanges();
    return { fixture, http, component: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
  }

  it('lists the keys', () => {
    expect(setup().element.querySelector('tbody')!.textContent).toContain('筆電');
  });

  it('shows when each key was created and last used', () => {
    const { fixture, component, element } = setup();

    component.keys.set([key, { ...key, pkid: 8, lastUsedTime: '2026-03-05T17:30:00' }]);
    fixture.detectChanges();

    const rows = element.querySelectorAll('tbody tr');
    expect(rows[0].textContent).toContain('2026-03-01 09:00');
    expect(rows[0].textContent).toContain('尚未使用');
    expect(rows[1].textContent).toContain('2026-03-05 17:30');
  });

  it('shows the new key once, after creating it with a trimmed name', () => {
    const { fixture, http, component, element } = setup();

    component.name.setValue('  桌機  ');
    component.create();
    const request = http.expectOne({ method: 'POST', url });
    expect(request.request.body).toEqual({ name: '桌機' });
    request.flush({ pkid: 8, name: '桌機', key: 'cms_secret' });
    http.expectOne(url).flush([key]);
    fixture.detectChanges();

    expect(element.querySelector<HTMLInputElement>('#newKey')!.value).toBe('cms_secret');
  });

  it('does not create a key without a name', () => {
    const { http, component } = setup();

    component.name.setValue('   ');
    component.create();

    http.expectNone({ method: 'POST', url });
  });

  it('revokes only after confirmation', () => {
    const { http, component } = setup();
    let asked: Confirmation | undefined;
    spyOn(TestBed.inject(ConfirmationService), 'confirm').and.callFake(function (this: ConfirmationService, c) {
      asked = c;
      return this;
    });

    component.confirmRevoke(key);
    http.expectNone(`${url}/7`);
    asked!.accept!();

    http.expectOne({ method: 'DELETE', url: `${url}/7` }).flush(null, { status: 204, statusText: 'No Content' });
    http.expectOne(url).flush([]);
  });
});
