import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import QRCode from 'qrcode';
import { of, throwError } from 'rxjs';
import { AZURE, CCNA } from '../course.fixtures';
import { CourseService } from '../course.service';
import { CourseDetail } from './course-detail';
import { provideNoRowAudit } from '@core/components/row-audit-badge/row-audit.testing';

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

  describe('save as PDF', () => {
    const button = (element: HTMLElement) =>
      Array.from(element.querySelectorAll('button')).find((b) => b.textContent?.includes('另存 PDF'));

    it('prints with the CourseId and title as the file name, then restores the page title', () => {
      service.getById.and.returnValue(of(AZURE));
      const before = document.title;
      let printed = '';
      const print = spyOn(window, 'print').and.callFake(() => {
        printed = document.title;
      });

      button(render())!.click();
      window.dispatchEvent(new Event('afterprint'));

      expect(print).toHaveBeenCalledTimes(1);
      expect(printed).toBe('AZ900 Azure 基礎');
      expect(document.title).toBe(before);
    });

    it('prints the public fields only', () => {
      service.getById.and.returnValue(of(AZURE));

      const element = render().querySelector('.print-sheet')!;
      const sheet = element.textContent!;

      for (const text of [
        'Azure 基礎', 'Azure Fundamentals', '簡介代碼：AZ900', '原廠：微軟', '時數：8', '定價：12,000', '點數：1.5',
      ]) {
        expect(sheet).toContain(text);
      }
      const sections = Array.from(element.querySelectorAll('section')).map((section) => [
        section.querySelector('h2')?.textContent,
        section.querySelector('.text')?.textContent,
      ]);
      expect(sections).toEqual([
        ['課程目標', '目標'],
        ['適合對象', '對象'],
        ['先修條件', '無'],
        ['課程大綱', '大綱'],
        ['教材', '講義'],
        ['對應認證或考試', 'AZ-900'],
        ['其他資訊', '其他'],
      ]);
      for (const text of ['PAZ900', 'azure-900', '雲端', '已上架', '2026-01-01', '2026-12-31', '備註', '重聽']) {
        expect(sheet).not.toContain(text);
      }
    });

    it('lays out texts stored as HTML, without scripts', () => {
      service.getById.and.returnValue(of({
        ...AZURE,
        outline: '<ul>\r\n<li>單元一</li>\r\n<li>單元二</li>\r\n</ul><img src="x" onerror="alert(1)"><script>alert(1)</script>',
        objective: '<p>&nbsp;</p>',
      }));

      const sheet = render().querySelector('.print-sheet')!;

      expect(Array.from(sheet.querySelectorAll('li')).map((li) => li.textContent)).toEqual(['單元一', '單元二']);
      expect(sheet.textContent).not.toContain('<');
      expect(sheet.querySelector('script, [onerror]')).toBeNull();
      expect(sheet.textContent).not.toContain('alert');
      expect(sheet.textContent).not.toContain('課程目標');
    });

    it('leaves empty fields off the sheet', () => {
      service.getById.and.returnValue(of(CCNA));

      const sheet = render().querySelector('.print-sheet')!;

      expect(sheet.querySelectorAll('h2').length).toBe(0);
      expect(sheet.textContent).not.toContain('—');
    });

    it('is not offered when the course cannot be loaded', () => {
      service.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));

      expect(button(render())).toBeUndefined();
    });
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

      const sheet = element.querySelector('.print-sheet')!;
      expect(sheet.querySelector('img')?.getAttribute('src')).toBe('data:image/png;base64,AAAA');
      expect(sheet.querySelector('figcaption')?.textContent?.trim()).toBe(
        `https://www.uuu.com.tw/Course/Show/${AZURE.pkid}/${AZURE.courseId}`,
      );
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
