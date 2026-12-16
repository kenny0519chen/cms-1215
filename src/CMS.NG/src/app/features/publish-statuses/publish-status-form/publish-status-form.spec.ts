import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { of, Subject, throwError } from 'rxjs';
import { DRAFT } from '../publish-status.fixtures.spec';
import { PublishStatus } from '../publish-status.model';
import { PublishStatusService } from '../publish-status.service';
import { PublishStatusForm } from './publish-status-form';
import { provideNoRowAudit } from '@core/components/row-audit-badge/row-audit.testing.spec';

describe('PublishStatusForm', () => {
  let service: jasmine.SpyObj<PublishStatusService>;
  let messages: jasmine.SpyObj<MessageService>;
  let navigate: jasmine.Spy;
  let fixture: ComponentFixture<PublishStatusForm>;

  beforeEach(() => {
    service = jasmine.createSpyObj<PublishStatusService>('PublishStatusService', ['getById', 'create', 'update']);
    service.getById.and.returnValue(of(DRAFT));
    service.create.and.returnValue(of(DRAFT));
    service.update.and.returnValue(of(undefined));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [PublishStatusForm],
      providers: [
        provideNoRowAudit(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: PublishStatusService, useValue: service },
        { provide: MessageService, useValue: messages },
      ],
    });
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  async function render(id?: string): Promise<PublishStatusForm> {
    fixture = TestBed.createComponent(PublishStatusForm);
    fixture.componentRef.setInput('id', id);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    return fixture.componentInstance;
  }

  const title = () => fixture.nativeElement.querySelector('h1').textContent;
  const submit = () => fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));

  describe('add', () => {
    it('starts empty', async () => {
      const component = await render();

      expect(title()).toBe('新增發布狀態');
      expect(service.getById).not.toHaveBeenCalled();
      expect(component.form.controls.pkid.enabled).toBeTrue();
      expect(component.form.getRawValue()).toEqual({
        pkid: null,
        description: '',
        isDraft: false,
        isPublished: false,
        isDiscontinued: false,
      });
    });

    it('creates the status, including pkid 0, and returns to the list', async () => {
      const component = await render();
      component.form.patchValue({ pkid: 0, description: ' 審核中 ' });
      fixture.nativeElement.querySelector('#isDraft').click();

      submit();

      expect(service.create).toHaveBeenCalledOnceWith({
        pkid: 0,
        description: '審核中',
        isDraft: true,
        isPublished: false,
        isDiscontinued: false,
      });
      expect(navigate).toHaveBeenCalledOnceWith(['/publish-statuses']);
    });

    it('shows validation errors instead of saving', async () => {
      await render();

      submit();
      await fixture.whenStable();

      expect(service.create).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelectorAll('.error').length).toBe(2);
    });

    it('validates each field', async () => {
      const { controls } = (await render()).form;
      const invalid = (control: { setValue(v: never): void; invalid: boolean }, value: unknown) => {
        control.setValue(value as never);
        return control.invalid;
      };

      expect(invalid(controls.pkid, null)).toBeTrue();
      expect(invalid(controls.pkid, -1)).toBeTrue();
      expect(invalid(controls.pkid, 256)).toBeTrue();
      expect(invalid(controls.pkid, 0)).toBeFalse();
      expect(invalid(controls.pkid, 255)).toBeFalse();
      expect(invalid(controls.description, '  ')).toBeTrue();
      expect(invalid(controls.description, 'x'.repeat(51))).toBeTrue();
      expect(invalid(controls.description, 'x'.repeat(50))).toBeFalse();
    });

    it('shows the server message and stays on the page when saving fails', async () => {
      service.create.and.returnValue(
        throwError(() => new HttpErrorResponse({ status: 409, error: { detail: '已存在' } })),
      );
      const component = await render();
      component.form.patchValue({ pkid: 1, description: 'X' });

      component.save();

      expect(messages.add).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ severity: 'error', detail: '已存在' }),
      );
      expect(navigate).not.toHaveBeenCalled();
      expect(component.saving()).toBeFalse();
    });
  });

  describe('edit', () => {
    it('loads the status and locks the pkid', async () => {
      const component = await render('1');

      expect(title()).toBe('編輯發布狀態');
      expect(service.getById).toHaveBeenCalledOnceWith(1);
      expect(component.form.controls.pkid.disabled).toBeTrue();
      expect(component.form.getRawValue()).toEqual(DRAFT);
    });

    it('updates the status', async () => {
      const component = await render('1');
      component.form.patchValue({ description: 'New', isDraft: false, isPublished: true });

      submit();

      expect(service.create).not.toHaveBeenCalled();
      expect(service.update).toHaveBeenCalledOnceWith({
        pkid: 1,
        description: 'New',
        isDraft: false,
        isPublished: true,
        isDiscontinued: false,
      });
      expect(navigate).toHaveBeenCalledOnceWith(['/publish-statuses']);
    });

    it('cannot be saved before the status has loaded', async () => {
      const response = new Subject<PublishStatus>();
      service.getById.and.returnValue(response);
      const component = await render('1');
      component.form.patchValue({ description: 'Too early' });

      component.save();
      expect(service.update).not.toHaveBeenCalled();

      response.next(DRAFT);
      component.save();
      expect(service.update).toHaveBeenCalledOnceWith(DRAFT);
    });

    it('cannot be saved when the status failed to load', async () => {
      service.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      const component = await render('99');
      component.form.patchValue({ description: 'X' });

      component.save();

      expect(component.error()).toContain('找不到資料');
      expect(service.update).not.toHaveBeenCalled();
    });
  });
});
