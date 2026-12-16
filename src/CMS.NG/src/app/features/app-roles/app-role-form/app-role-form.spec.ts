import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { LookupService } from '@core/services/lookup.service';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { ADMIN } from '../app-role.fixtures.spec';
import { AppRoleService } from '../app-role.service';
import { AppRoleForm } from './app-role-form';
import { provideNoRowAudit } from '@core/components/row-audit-badge/row-audit.testing.spec';

describe('AppRoleForm', () => {
  let service: jasmine.SpyObj<AppRoleService>;
  let messages: jasmine.SpyObj<MessageService>;
  let navigate: jasmine.Spy;
  let fixture: ComponentFixture<AppRoleForm>;

  beforeEach(() => {
    service = jasmine.createSpyObj<AppRoleService>('AppRoleService', ['getById', 'create', 'update']);
    service.getById.and.returnValue(of(ADMIN));
    service.create.and.returnValue(of(ADMIN));
    service.update.and.returnValue(of(undefined));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    const users = [
      { userId: 'helen', userName: 'Helen' },
      { userId: 'miles', userName: 'Miles' },
    ];
    TestBed.configureTestingModule({
      imports: [AppRoleForm],
      providers: [
        provideNoRowAudit(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: AppRoleService, useValue: service },
        { provide: LookupService, useValue: { getAppUsers: () => of(users) } },
        { provide: MessageService, useValue: messages },
      ],
    });
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  async function render(id?: string): Promise<AppRoleForm> {
    fixture = TestBed.createComponent(AppRoleForm);
    fixture.componentRef.setInput('id', id);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    return fixture.componentInstance;
  }

  const title = () => fixture.nativeElement.querySelector('h1').textContent;
  const submit = () => fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));

  describe('add', () => {
    it('starts empty with permission level 100', async () => {
      const component = await render();

      expect(title()).toBe('新增角色');
      expect(service.getById).not.toHaveBeenCalled();
      expect(component.form.controls.roleId.enabled).toBeTrue();
      expect(component.form.getRawValue().permissionLevel).toBe(100);
      expect(component.userOptions()[0]).toEqual({ userId: 'helen', label: 'Helen (helen)' });
    });

    it('creates the role with trimmed values and returns to the list', async () => {
      const component = await render();
      component.form.patchValue({ roleId: ' Editor ', roleName: ' 編輯 ', description: ' ', userIds: ['miles'] });

      submit();

      expect(service.create).toHaveBeenCalledOnceWith({
        pkid: 0,
        roleId: 'Editor',
        roleName: '編輯',
        permissionLevel: 100,
        description: null,
        userIds: ['miles'],
      });
      expect(navigate).toHaveBeenCalledOnceWith(['/app-roles']);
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

      expect(invalid(controls.roleId, '  ')).toBeTrue();
      expect(invalid(controls.roleId, 'a/b')).toBeTrue();
      expect(invalid(controls.roleId, 'x'.repeat(201))).toBeTrue();
      expect(invalid(controls.roleId, 'x'.repeat(200))).toBeFalse();
      expect(invalid(controls.roleName, '  ')).toBeTrue();
      expect(invalid(controls.permissionLevel, null)).toBeTrue();
      expect(invalid(controls.permissionLevel, 0)).toBeFalse();
      expect(invalid(controls.description, 'x'.repeat(401))).toBeTrue();
      expect(invalid(controls.description, '')).toBeFalse();
    });

    it('shows the server message and stays on the page when saving fails', async () => {
      service.create.and.returnValue(
        throwError(() => new HttpErrorResponse({ status: 409, error: { detail: '已存在' } })),
      );
      const component = await render();
      component.form.patchValue({ roleId: 'Admin', roleName: 'X' });

      component.save();

      expect(messages.add).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ severity: 'error', detail: '已存在' }),
      );
      expect(navigate).not.toHaveBeenCalled();
      expect(component.saving()).toBeFalse();
    });
  });

  describe('edit', () => {
    it('loads the role and locks the role id', async () => {
      const component = await render('Admin');

      expect(title()).toBe('編輯角色');
      expect(service.getById).toHaveBeenCalledOnceWith('Admin');
      expect(component.form.controls.roleId.disabled).toBeTrue();
      expect(component.form.getRawValue()).toEqual({
        pkid: 1,
        roleId: 'Admin',
        roleName: 'Administrator',
        permissionLevel: 1,
        description: '系統管理員',
        userIds: ['helen'],
      });
    });

    it('updates the role', async () => {
      const component = await render('Admin');
      component.form.patchValue({ roleName: 'Boss', userIds: [] });

      submit();

      expect(service.create).not.toHaveBeenCalled();
      expect(service.update).toHaveBeenCalledOnceWith({
        pkid: 1,
        roleId: 'Admin',
        roleName: 'Boss',
        permissionLevel: 1,
        description: '系統管理員',
        userIds: [],
      });
      expect(navigate).toHaveBeenCalledOnceWith(['/app-roles']);
    });

    it('cannot be saved when the role failed to load', async () => {
      service.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      const component = await render('Gone');

      component.save();

      expect(component.error()).toContain('找不到資料');
      expect(service.update).not.toHaveBeenCalled();
    });
  });
});
