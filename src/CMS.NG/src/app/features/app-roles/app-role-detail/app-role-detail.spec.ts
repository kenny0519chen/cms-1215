import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ADMIN } from '../app-role.fixtures.spec';
import { AppRoleService } from '../app-role.service';
import { AppRoleDetail } from './app-role-detail';
import { provideNoRowAudit } from '@core/components/row-audit-badge/row-audit.testing.spec';

describe('AppRoleDetail', () => {
  let service: jasmine.SpyObj<AppRoleService>;

  beforeEach(() => {
    service = jasmine.createSpyObj<AppRoleService>('AppRoleService', ['getById']);
    TestBed.configureTestingModule({
      imports: [AppRoleDetail],
      providers: [
        provideNoRowAudit(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: AppRoleService, useValue: service },
      ],
    });
  });

  function render(): HTMLElement {
    const fixture = TestBed.createComponent(AppRoleDetail);
    fixture.componentRef.setInput('id', 'Admin');
    fixture.autoDetectChanges();
    return fixture.nativeElement;
  }

  it('shows the role, its users and an edit link', () => {
    service.getById.and.returnValue(of(ADMIN));
    const element = render();

    expect(service.getById).toHaveBeenCalledOnceWith('Admin');
    const values = Array.from(element.querySelectorAll('dd')).map((dd) => dd.textContent?.trim());
    expect(values).toEqual(['1', 'Admin', 'Administrator', '1', '系統管理員']);
    expect(element.querySelector('.users')?.textContent).toContain('Helen (helen)');
    expect(element.querySelector('a[href="/app-roles/Admin/edit"]')).not.toBeNull();
  });

  it('shows an error when the role does not exist', () => {
    service.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    const element = render();

    expect(element.querySelector('p-message')?.textContent).toContain('找不到資料');
    expect(element.querySelector('dl')).toBeNull();
  });
});
