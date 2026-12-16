import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { DRAFT } from '../publish-status.fixtures.spec';
import { PublishStatusService } from '../publish-status.service';
import { PublishStatusDetail } from './publish-status-detail';
import { provideNoRowAudit } from '@core/components/row-audit-badge/row-audit.testing.spec';

describe('PublishStatusDetail', () => {
  let service: jasmine.SpyObj<PublishStatusService>;

  beforeEach(() => {
    service = jasmine.createSpyObj<PublishStatusService>('PublishStatusService', ['getById']);
    TestBed.configureTestingModule({
      imports: [PublishStatusDetail],
      providers: [
        provideNoRowAudit(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: PublishStatusService, useValue: service },
      ],
    });
  });

  function render(): HTMLElement {
    const fixture = TestBed.createComponent(PublishStatusDetail);
    fixture.componentRef.setInput('id', '1');
    fixture.autoDetectChanges();
    return fixture.nativeElement;
  }

  it('shows the status and an edit link', () => {
    service.getById.and.returnValue(of(DRAFT));
    const element = render();

    expect(service.getById).toHaveBeenCalledOnceWith(1);
    const values = Array.from(element.querySelectorAll('dd')).map((dd) => dd.textContent?.trim());
    expect(values).toEqual(['1', '草稿', '是', '否', '否']);
    expect(element.querySelector('a[href="/publish-statuses/1/edit"]')).not.toBeNull();
  });

  it('shows an error when the status does not exist', () => {
    service.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    const element = render();

    expect(element.querySelector('p-message')?.textContent).toContain('找不到資料');
    expect(element.querySelector('dl')).toBeNull();
  });
});
