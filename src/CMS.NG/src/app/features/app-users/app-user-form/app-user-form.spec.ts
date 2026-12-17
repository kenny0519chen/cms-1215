import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { signal } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';
import { LookupService } from '@core/services/lookup.service';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { HELEN } from '../app-user.fixtures.spec';
import { AppUserService } from '../app-user.service';
import { AppUserForm } from './app-user-form';
import { provideNoRowAudit } from '@core/components/row-audit-badge/row-audit.testing.spec';

describe('AppUserForm', () => {
  let service: jasmine.SpyObj<AppUserService>;
  let messages: jasmine.SpyObj<MessageService>;
  let navigate: jasmine.Spy;
  let fixture: ComponentFixture<AppUserForm>;
  const isAdmin = signal(true);

  beforeEach(() => {
    isAdmin.set(true);
    service = jasmine.createSpyObj<AppUserService>('AppUserService', ['getById', 'create', 'update', 'resetPassword']);
    service.getById.and.returnValue(of(HELEN));
    service.resetPassword.and.returnValue(of(undefined));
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
        provideNoRowAudit(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: AppUserService, useValue: service },
        { provide: LookupService, useValue: { getAppRoles: () => of(roles) } },
        { provide: MessageService, useValue: messages },
        { provide: AuthService, useValue: { isAdmin } },
        ConfirmationService,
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

    describe('reset password to default', () => {
      const resetButton = () => fixture.nativeElement.querySelector('#resetPassword');
      let shown: Confirmation | undefined;

      beforeEach(() => {
        shown = undefined;
        const confirmation = TestBed.inject(ConfirmationService);
        spyOn(confirmation, 'confirm').and.callFake((c) => {
          shown = c;
          return confirmation;
        });
      });

      it('shows the button to Admins', async () => {
        await render('helen');

        expect(resetButton()).not.toBeNull();
      });

      it('hides the button from non-Admins', async () => {
        isAdmin.set(false);
        await render('helen');

        expect(resetButton()).toBeNull();
      });

      it('hides the button when adding a user', async () => {
        await render();

        expect(resetButton()).toBeNull();
      });

      it('does nothing for a non-Admin even if called directly', async () => {
        isAdmin.set(false);
        const component = await render('helen');

        component.confirmResetPassword();

        expect(shown).toBeUndefined();
        expect(service.resetPassword).not.toHaveBeenCalled();
      });

      it('asks for confirmation before resetting, then sends only the UserId', async () => {
        const component = await render('helen');

        component.confirmResetPassword();
        expect(service.resetPassword).not.toHaveBeenCalled();

        shown!.accept!();
        expect(service.resetPassword).toHaveBeenCalledOnceWith('helen');
        expect(messages.add).toHaveBeenCalledOnceWith(jasmine.objectContaining({ severity: 'success' }));
        expect(component.resetting()).toBeFalse();
      });

      it('does not reset when the confirmation is rejected', async () => {
        const component = await render('helen');

        component.confirmResetPassword();
        shown!.reject?.();

        expect(service.resetPassword).not.toHaveBeenCalled();
      });

      it('shows the server message when the reset fails', async () => {
        service.resetPassword.and.returnValue(
          throwError(() => new HttpErrorResponse({ status: 403, error: { detail: '無權限' } })),
        );
        const component = await render('helen');

        component.confirmResetPassword();
        shown!.accept!();

        expect(messages.add).toHaveBeenCalledOnceWith(jasmine.objectContaining({ severity: 'error' }));
        expect(component.resetting()).toBeFalse();
      });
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
