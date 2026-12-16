import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { MICROSOFT } from '../partner.fixtures.spec';
import { PartnerService } from '../partner.service';
import { PartnerDetail } from './partner-detail';
import { provideNoRowAudit } from '@core/components/row-audit-badge/row-audit.testing.spec';

describe('PartnerDetail', () => {
  let service: jasmine.SpyObj<PartnerService>;

  beforeEach(() => {
    service = jasmine.createSpyObj<PartnerService>('PartnerService', ['getById']);
    TestBed.configureTestingModule({
      imports: [PartnerDetail],
      providers: [
        provideNoRowAudit(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: PartnerService, useValue: service },
      ],
    });
  });

  function render(): HTMLElement {
    const fixture = TestBed.createComponent(PartnerDetail);
    fixture.componentRef.setInput('id', '1');
    fixture.autoDetectChanges();
    return fixture.nativeElement;
  }

  it('shows the partner and an edit link', () => {
    service.getById.and.returnValue(of(MICROSOFT));
    const element = render();

    expect(service.getById).toHaveBeenCalledOnceWith(1);
    const values = Array.from(element.querySelectorAll('dd')).map((dd) => dd.textContent?.trim());
    expect(values).toEqual(['1', '微軟', 'MS', 'Microsoft 課程', 'Microsoft 原廠', '10', 'ms.png']);
    expect(element.querySelector('a[href="/partners/1/edit"]')).not.toBeNull();
  });

  it('shows the history badge of the partner', () => {
    service.getById.and.returnValue(of(MICROSOFT));

    const badge = render().querySelector('app-row-audit-badge');

    expect(badge).not.toBeNull();
    expect(badge!.textContent).toContain('異動紀錄 History');
  });

  it('shows a dash when there is no image', () => {
    service.getById.and.returnValue(of({ ...MICROSOFT, imageFilename: null }));

    expect(render().querySelector('dd:last-of-type')?.textContent).toBe('—');
  });

  it('shows an error when the partner does not exist', () => {
    service.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    const element = render();

    expect(element.querySelector('p-message')?.textContent).toContain('找不到資料');
    expect(element.querySelector('dl')).toBeNull();
  });
});
