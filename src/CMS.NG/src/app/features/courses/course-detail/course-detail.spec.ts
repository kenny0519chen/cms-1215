import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import QRCode from 'qrcode';
import { of, throwError } from 'rxjs';
import { AZURE, CCNA } from '../course.fixtures.spec';
import { CourseService } from '../course.service';
import { CourseDetail } from './course-detail';
import { provideNoRowAudit } from '@core/components/row-audit-badge/row-audit.testing.spec';

describe('CourseDetail', () => {
  let service: jasmine.SpyObj<CourseService>;

  beforeEach(() => {
    service = jasmine.createSpyObj<CourseService>('CourseService', ['getById']);
    TestBed.configureTestingModule({
      imports: [CourseDetail],
      providers: [
        provideNoRowAudit(),provideRouter([]), provideNoopAnimations(), { provide: CourseService, useValue: service }],
    });
  });

  function render(): HTMLElement {
    const fixture = TestBed.createComponent(CourseDetail);
    fixture.componentRef.setInput('id', '1');
    fixture.autoDetectChanges();
    return fixture.nativeElement;
  }

  const values = (element: HTMLElement) =>
    Array.from(element.querySelectorAll('dd')).map((dd) => dd.textContent?.trim());

  it('shows the course and an edit link', () => {
    service.getById.and.returnValue(of(AZURE));
    const element = render();

    expect(service.getById).toHaveBeenCalledOnceWith(1);
    expect(values(element)).toEqual([
      '1', 'Azure 基礎', 'Azure Fundamentals', 'AZ900', 'PAZ900', 'azure-900', '10', '微軟', '雲端',
      '已上架', '2026-01-01', '2026-12-31', '8', '12,000', '1.5', '是',
      '講義', '目標', '對象', '無', '大綱', 'AZ-900', '備註', '其他',
    ]);
    expect(element.querySelector('a[href="/courses/1/edit"]')).not.toBeNull();
  });

  it('shows dashes for a missing group and empty texts', () => {
    service.getById.and.returnValue(of(CCNA));

    const shown = values(render());

    expect(shown[8]).toBe('—'); // 課程群組
    expect(shown.slice(16)).toEqual(Array(8).fill('—'));
    expect(shown[15]).toBe('否');
  });

  it('shows an error when the course does not exist', () => {
    service.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    const element = render();

    expect(element.querySelector('p-message')?.textContent).toContain('找不到資料');
    expect(element.querySelector('dl')).toBeNull();
  });

  describe('QR code', () => {
    async function renderQr(): Promise<{ element: HTMLElement }> {
      const fixture = TestBed.createComponent(CourseDetail);
      fixture.componentRef.setInput('id', '1');
      fixture.autoDetectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      return { element: fixture.nativeElement };
    }

    it('encodes the course URL and shows the CourseId as title', async () => {
      service.getById.and.returnValue(of(AZURE));
      const spy = spyOn(QRCode, 'toDataURL').and.resolveTo('data:image/png;base64,AAAA' as never);

      const { element } = await renderQr();

      expect(spy.calls.mostRecent().args[0]).toBe(
        `https://www.uuu.com.tw/Course/Show/${AZURE.pkid}/${AZURE.courseId}`,
      );
      expect(element.querySelector('figcaption')?.textContent?.trim()).toBe(AZURE.courseId);
      expect(element.querySelector('img')?.getAttribute('src')).toBe('data:image/png;base64,AAAA');
    });

    it('downloads a real PNG named after the CourseId', async () => {
      service.getById.and.returnValue(of(AZURE));
      let link: HTMLAnchorElement | undefined;
      spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(function (this: HTMLAnchorElement) {
        link = this;
      });

      const { element } = await renderQr();
      element.querySelector<HTMLButtonElement>('figure button')!.click();

      expect(link?.download).toBe(`${AZURE.courseId}.png`);
      expect(link?.href).toMatch(/^data:image\/png;base64,/);
    });
  });
});
