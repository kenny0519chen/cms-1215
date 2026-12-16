import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { MICROSOFT } from '../course-group.fixtures.spec';
import { CourseGroupService } from '../course-group.service';
import { CourseGroupDetail } from './course-group-detail';
import { provideNoRowAudit } from '@core/components/row-audit-badge/row-audit.testing.spec';

describe('CourseGroupDetail', () => {
  let service: jasmine.SpyObj<CourseGroupService>;

  beforeEach(() => {
    service = jasmine.createSpyObj<CourseGroupService>('CourseGroupService', ['getById']);
    TestBed.configureTestingModule({
      imports: [CourseGroupDetail],
      providers: [
        provideNoRowAudit(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: CourseGroupService, useValue: service },
      ],
    });
  });

  function render(): HTMLElement {
    const fixture = TestBed.createComponent(CourseGroupDetail);
    fixture.componentRef.setInput('id', '1');
    fixture.autoDetectChanges();
    return fixture.nativeElement;
  }

  it('shows the courseGroup and an edit link', () => {
    service.getById.and.returnValue(of(MICROSOFT));
    const element = render();

    expect(service.getById).toHaveBeenCalledOnceWith(1);
    const values = Array.from(element.querySelectorAll('dd')).map((dd) => dd.textContent?.trim());
    expect(values).toEqual(['1', '微軟認證課程']);
    expect(element.querySelector('a[href="/course-groups/1/edit"]')).not.toBeNull();
  });

  it('shows an error when the courseGroup does not exist', () => {
    service.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    const element = render();

    expect(element.querySelector('p-message')?.textContent).toContain('找不到資料');
    expect(element.querySelector('dl')).toBeNull();
  });
});
