import { formatDate } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { HELEN, MILES } from '../app-user.fixtures.spec';
import { AppUserService } from '../app-user.service';
import { AppUserDetail } from './app-user-detail';
import { provideNoRowAudit } from '@core/components/row-audit-badge/row-audit.testing.spec';

describe('AppUserDetail', () => {
  let service: jasmine.SpyObj<AppUserService>;

  beforeEach(() => {
    service = jasmine.createSpyObj<AppUserService>('AppUserService', ['getById']);
    TestBed.configureTestingModule({
      imports: [AppUserDetail],
      providers: [
        provideNoRowAudit(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: AppUserService, useValue: service },
      ],
    });
  });

  function render(): HTMLElement {
    const fixture = TestBed.createComponent(AppUserDetail);
    fixture.componentRef.setInput('id', 'helen');
    fixture.autoDetectChanges();
    return fixture.nativeElement;
  }

  it('shows the user, its roles and an edit link', () => {
    service.getById.and.returnValue(of(HELEN));
    const element = render();

    expect(service.getById).toHaveBeenCalledOnceWith('helen');
    const values = Array.from(element.querySelectorAll('dd')).map((dd) => dd.textContent?.trim());
    // The API sends UTC; the page shows local time.
    const updated = formatDate('2026-01-02T03:04:05Z', 'yyyy-MM-dd HH:mm', 'en-US');
    expect(values).toEqual(['1', 'helen', 'Helen', '是', updated]);
    expect(element.querySelector('.roles')?.textContent).toContain('Administrator (Admin)');
    expect(element.querySelector('a[href="/app-users/helen/edit"]')).not.toBeNull();
  });

  it('shows an inactive user without roles or a password time', () => {
    service.getById.and.returnValue(of(MILES));
    const element = render();

    const values = Array.from(element.querySelectorAll('dd')).map((dd) => dd.textContent?.trim());
    expect(values.slice(3)).toEqual(['否', '—']);
    expect(element.querySelector('.roles')?.textContent).toContain('沒有角色');
  });

  it('shows an error when the user does not exist', () => {
    service.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    const element = render();

    expect(element.querySelector('p-message')?.textContent).toContain('找不到資料');
    expect(element.querySelector('dl')).toBeNull();
  });
});
