import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { of, Subject, throwError } from 'rxjs';
import { CISCO, MICROSOFT } from '../partner.fixtures.spec';
import { Partner } from '../partner.model';
import { PartnerService } from '../partner.service';
import { PartnerForm } from './partner-form';
import { provideNoRowAudit } from '@core/components/row-audit-badge/row-audit.testing.spec';

describe('PartnerForm', () => {
  let service: jasmine.SpyObj<PartnerService>;
  let messages: jasmine.SpyObj<MessageService>;
  let navigate: jasmine.Spy;
  let fixture: ComponentFixture<PartnerForm>;

  beforeEach(() => {
    service = jasmine.createSpyObj<PartnerService>('PartnerService', ['getById', 'create', 'update']);
    service.getById.and.returnValue(of(MICROSOFT));
    service.create.and.returnValue(of(MICROSOFT));
    service.update.and.returnValue(of(undefined));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [PartnerForm],
      providers: [
        provideNoRowAudit(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: PartnerService, useValue: service },
        { provide: MessageService, useValue: messages },
      ],
    });
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  async function render(id?: string): Promise<PartnerForm> {
    fixture = TestBed.createComponent(PartnerForm);
    fixture.componentRef.setInput('id', id);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    return fixture.componentInstance;
  }

  const title = () => fixture.nativeElement.querySelector('h1').textContent;
  const submit = () => fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));

  describe('add', () => {
    it('starts empty and does not show a pkid', async () => {
      const component = await render();

      expect(title()).toBe('新增合作廠商');
      expect(service.getById).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelector('#pkid')).toBeNull();
      expect(component.form.getRawValue()).toEqual({
        name: '',
        appKey: '',
        nameOnPartnerMenu: '',
        nameOnCourseDetailPage: '',
        displayOrder: null,
        imageFilename: '',
      });
    });

    it('creates the partner with trimmed text and returns to the list', async () => {
      const component = await render();
      component.form.setValue({
        name: ' 甲骨文 ',
        appKey: ' ORACLE ',
        nameOnPartnerMenu: ' Oracle 課程 ',
        nameOnCourseDetailPage: ' Oracle 原廠 ',
        displayOrder: 0,
        imageFilename: '  ',
      });

      submit();

      expect(service.create).toHaveBeenCalledOnceWith({
        pkid: 0,
        name: '甲骨文',
        appKey: 'ORACLE',
        nameOnPartnerMenu: 'Oracle 課程',
        nameOnCourseDetailPage: 'Oracle 原廠',
        displayOrder: 0,
        imageFilename: null,
      });
      expect(navigate).toHaveBeenCalledOnceWith(['/partners']);
    });

    it('shows an error for each required field instead of saving', async () => {
      await render();

      submit();
      await fixture.whenStable();

      expect(service.create).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelectorAll('.error').length).toBe(5);
    });

    it('validates each field', async () => {
      const { controls } = (await render()).form;
      const invalid = (control: { setValue(v: never): void; invalid: boolean }, value: unknown) => {
        control.setValue(value as never);
        return control.invalid;
      };

      const requiredText = [
        { control: controls.name, max: 50 },
        { control: controls.appKey, max: 10 },
        { control: controls.nameOnPartnerMenu, max: 200 },
        { control: controls.nameOnCourseDetailPage, max: 50 },
      ];
      for (const { control, max } of requiredText) {
        expect(invalid(control, '  ')).toBeTrue();
        expect(invalid(control, 'x'.repeat(max + 1))).toBeTrue();
        expect(invalid(control, 'x'.repeat(max))).toBeFalse();
      }
      expect(invalid(controls.name, '微軟')).toBeFalse();
      expect(invalid(controls.appKey, '微軟')).toBeTrue();
      expect(invalid(controls.displayOrder, null)).toBeTrue();
      expect(invalid(controls.displayOrder, 2147483648)).toBeTrue();
      expect(invalid(controls.displayOrder, -1)).toBeFalse();
      expect(invalid(controls.imageFilename, '圖.png')).toBeTrue();
      expect(invalid(controls.imageFilename, 'x'.repeat(51))).toBeTrue();
      expect(invalid(controls.imageFilename, '')).toBeFalse();
    });

    it('shows the server message and stays on the page when saving fails', async () => {
      service.create.and.returnValue(
        throwError(() => new HttpErrorResponse({ status: 409, error: { detail: '無法儲存' } })),
      );
      const component = await render();
      component.form.patchValue(MICROSOFT as never);

      component.save();

      expect(messages.add).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ severity: 'error', detail: '無法儲存' }),
      );
      expect(navigate).not.toHaveBeenCalled();
      expect(component.saving()).toBeFalse();
    });
  });

  describe('edit', () => {
    it('loads the partner and shows its pkid read-only', async () => {
      const component = await render('1');

      expect(title()).toBe('編輯合作廠商');
      expect(service.getById).toHaveBeenCalledOnceWith(1);
      const pkid = fixture.nativeElement.querySelector('#pkid');
      expect(pkid.value).toBe('1');
      expect(pkid.disabled).toBeTrue();
      const { pkid: _, ...fields } = MICROSOFT;
      expect(component.form.getRawValue()).toEqual(fields as never);
    });

    it('updates the partner', async () => {
      const component = await render('1');
      component.form.patchValue({ name: 'New', displayOrder: 5 });

      submit();

      expect(service.create).not.toHaveBeenCalled();
      expect(service.update).toHaveBeenCalledOnceWith({ ...MICROSOFT, name: 'New', displayOrder: 5 });
      expect(navigate).toHaveBeenCalledOnceWith(['/partners']);
    });

    it('keeps a missing image as null', async () => {
      service.getById.and.returnValue(of(CISCO));
      const component = await render('2');

      component.save();

      expect(service.update).toHaveBeenCalledOnceWith(CISCO);
    });

    it('cannot be saved before the partner has loaded', async () => {
      const response = new Subject<Partner>();
      service.getById.and.returnValue(response);
      const component = await render('1');
      component.form.patchValue({ ...MICROSOFT, name: 'Too early' } as never);

      component.save();
      expect(service.update).not.toHaveBeenCalled();

      response.next(MICROSOFT);
      component.save();
      expect(service.update).toHaveBeenCalledOnceWith(MICROSOFT);
    });

    it('cannot be saved when the partner failed to load', async () => {
      service.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      const component = await render('99');
      component.form.patchValue(MICROSOFT as never);

      component.save();

      expect(component.error()).toContain('找不到資料');
      expect(service.update).not.toHaveBeenCalled();
    });
  });
});
