import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { of, Subject, throwError } from 'rxjs';
import { MICROSOFT } from '../course-group.fixtures.spec';
import { CourseGroup } from '../course-group.model';
import { CourseGroupService } from '../course-group.service';
import { CourseGroupForm } from './course-group-form';
import { provideNoRowAudit } from '@core/components/row-audit-badge/row-audit.testing.spec';

describe('CourseGroupForm', () => {
  let service: jasmine.SpyObj<CourseGroupService>;
  let messages: jasmine.SpyObj<MessageService>;
  let navigate: jasmine.Spy;
  let fixture: ComponentFixture<CourseGroupForm>;

  beforeEach(() => {
    service = jasmine.createSpyObj<CourseGroupService>('CourseGroupService', ['getById', 'create', 'update']);
    service.getById.and.returnValue(of(MICROSOFT));
    service.create.and.returnValue(of(MICROSOFT));
    service.update.and.returnValue(of(undefined));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [CourseGroupForm],
      providers: [
        provideNoRowAudit(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: CourseGroupService, useValue: service },
        { provide: MessageService, useValue: messages },
      ],
    });
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  async function render(id?: string): Promise<CourseGroupForm> {
    fixture = TestBed.createComponent(CourseGroupForm);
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

      expect(title()).toBe('新增課程群組');
      expect(service.getById).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelector('#pkid')).toBeNull();
      expect(component.form.getRawValue()).toEqual({ description: '' });
    });

    it('creates the courseGroup with trimmed text and returns to the list', async () => {
      const component = await render();
      component.form.setValue({ description: ' 甲骨文課程 ' });

      submit();

      expect(service.create).toHaveBeenCalledOnceWith({
        pkid: 0,
        description: '甲骨文課程',
      });
      expect(navigate).toHaveBeenCalledOnceWith(['/course-groups']);
    });

    it('shows an error for each required field instead of saving', async () => {
      await render();

      submit();
      await fixture.whenStable();

      expect(service.create).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelectorAll('.error').length).toBe(1);
    });

    it('validates each field', async () => {
      const { controls } = (await render()).form;
      const invalid = (control: { setValue(v: never): void; invalid: boolean }, value: unknown) => {
        control.setValue(value as never);
        return control.invalid;
      };

      const { description } = controls;
      expect(invalid(description, '  ')).toBeTrue();
      expect(invalid(description, '')).toBeTrue();
      expect(invalid(description, 'x'.repeat(101))).toBeTrue();
      expect(invalid(description, 'x'.repeat(100))).toBeFalse();
      expect(invalid(description, '微軟')).toBeFalse();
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
    it('loads the courseGroup and shows its pkid read-only', async () => {
      const component = await render('1');

      expect(title()).toBe('編輯課程群組');
      expect(service.getById).toHaveBeenCalledOnceWith(1);
      const pkid = fixture.nativeElement.querySelector('#pkid');
      expect(pkid.value).toBe('1');
      expect(pkid.disabled).toBeTrue();
      expect(component.form.getRawValue()).toEqual({ description: MICROSOFT.description });
    });

    it('updates the courseGroup', async () => {
      const component = await render('1');
      component.form.patchValue({ description: 'New' });

      submit();

      expect(service.create).not.toHaveBeenCalled();
      expect(service.update).toHaveBeenCalledOnceWith({ ...MICROSOFT, description: 'New' });
      expect(navigate).toHaveBeenCalledOnceWith(['/course-groups']);
    });

    it('cannot be saved before the courseGroup has loaded', async () => {
      const response = new Subject<CourseGroup>();
      service.getById.and.returnValue(response);
      const component = await render('1');
      component.form.patchValue({ ...MICROSOFT, description: 'Too early' } as never);

      component.save();
      expect(service.update).not.toHaveBeenCalled();

      response.next(MICROSOFT);
      component.save();
      expect(service.update).toHaveBeenCalledOnceWith(MICROSOFT);
    });

    it('cannot be saved when the courseGroup failed to load', async () => {
      service.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      const component = await render('99');
      component.form.patchValue(MICROSOFT as never);

      component.save();

      expect(component.error()).toContain('找不到資料');
      expect(service.update).not.toHaveBeenCalled();
    });
  });
});
