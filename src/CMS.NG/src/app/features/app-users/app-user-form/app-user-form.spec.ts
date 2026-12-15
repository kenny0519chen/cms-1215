import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { LookupService } from '@core/services/lookup.service';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { HELEN } from '../app-user.fixtures.spec';
import { AppUserService } from '../app-user.service';
import { AppUserForm } from './app-user-form';

describe('AppUserForm', () => {
  let service: jasmine.SpyObj<AppUserService>;
  let messages: jasmine.SpyObj<MessageService>;
  let navigate: jasmine.Spy;
  let fixture: ComponentFixture<AppUserForm>;

  beforeEach(() => {
    service = jasmine.createSpyObj<AppUserService>('AppUserService', ['getById', 'create', 'update']);
    service.getById.and.returnValue(of(HELEN));
    service.create.and.returnValue(of(HELEN));
    service.update.and.returnValue(of(undefined));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    const roles = [
      { roleId: 'Admin', roleName: 'Administrator' },
      { roleId: 'Editor', roleName: '編輯' },
    ];
    TestBed.configureTestingModule({
      imports: [AppUserForm],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: AppUserService, useValue: service },
        { provide: LookupService, useValue: { getAppRoles: () => of(roles) } },
        { provide: MessageService, useValue: messages },
      ],
    });
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  async function render(id?: string): Promise<AppUserForm> {
    fixture = TestBed.createComponent(AppUserForm);
    fixture.componentRef.setInput('id', id);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    return fixture.componentInstance;
  }

  const title = () => fixture.nativeElement.querySelector('h1').textContent;
  const submit = () => fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));

  describe('add', () => {
    it('starts empty and active, without a password field', async () => {
      const component = await render();

      expect(title()).toBe('新增使用者');
      expect(service.getById).not.toHaveBeenCalled();
      expect(component.form.controls.userId.enabled).toBeTrue();
      expect(component.form.getRawValue().isActive).toBeTrue();
      expect(fixture.nativeElement.querySelector('input[type=password]')).toBeNull();
      expect(fixture.nativeElement.textContent).toContain('系統預設密碼');
      expect(component.roleOptions()[0]).toEqual({ roleId: 'Admin', label: 'Administrator (Admin)' });
    });

    it('creates the user with trimmed values and returns to the list', async () => {
      const component = await render();
      component.form.patchValue({ userId: ' wang ', userName: ' 小王 ', isActive: false, roleIds: ['Editor'] });

      submit();

      expect(service.create).toHaveBeenCalledOnceWith({
        pkid: 0,
        userId: 'wang',
        userName: '小王',
        isActive: false,
        roleIds: ['Editor'],
      });
      expect(navigate).toHaveBeenCalledOnceWith(['/app-users']);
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

      expect(invalid(controls.userId, '  ')).toBeTrue();
      expect(invalid(controls.userId, 'a/b')).toBeTrue();
      expect(invalid(controls.userId, 'x'.repeat(201))).toBeTrue();
      expect(invalid(controls.userId, 'x'.repeat(200))).toBeFalse();
      expect(invalid(controls.userName, '  ')).toBeTrue();
      expect(invalid(controls.userName, 'x'.repeat(201))).toBeTrue();
      expect(invalid(controls.userName, 'x'.repeat(200))).toBeFalse();
    });

    it('shows the server message and stays on the page when saving fails', async () => {
      service.create.and.returnValue(
        throwError(() => new HttpErrorResponse({ status: 409, error: { detail: '已存在' } })),
      );
      const component = await render();
      component.form.patchValue({ userId: 'helen', userName: 'X' });

      component.save();

      expect(messages.add).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ severity: 'error', detail: '已存在' }),
      );
      expect(navigate).not.toHaveBeenCalled();
      expect(component.saving()).toBeFalse();
    });
  });

  describe('edit', () => {
    it('loads the user and locks the user id', async () => {
      const component = await render('helen');

      expect(title()).toBe('編輯使用者');
      expect(service.getById).toHaveBeenCalledOnceWith('helen');
      expect(component.form.controls.userId.disabled).toBeTrue();
      expect(component.form.getRawValue()).toEqual({
        pkid: 1,
        userId: 'helen',
        userName: 'Helen',
        isActive: true,
        roleIds: ['Admin'],
      });
    });

    it('updates the user', async () => {
      const component = await render('helen');
      component.form.patchValue({ userName: 'Boss', isActive: false, roleIds: [] });

      submit();

      expect(service.create).not.toHaveBeenCalled();
      expect(service.update).toHaveBeenCalledOnceWith({
        pkid: 1,
        userId: 'helen',
        userName: 'Boss',
        isActive: false,
        roleIds: [],
      });
      expect(navigate).toHaveBeenCalledOnceWith(['/app-users']);
    });

    it('cannot be saved when the user failed to load', async () => {
      service.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      const component = await render('Gone');

      component.save();

      expect(component.error()).toContain('找不到資料');
      expect(service.update).not.toHaveBeenCalled();
    });
  });
});
