import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { ADMIN, USER } from '../app-role.fixtures.spec';
import { AppRoleService } from '../app-role.service';
import { AppRoleList } from './app-role-list';

describe('AppRoleList', () => {
  let service: jasmine.SpyObj<AppRoleService>;
  let messages: jasmine.SpyObj<MessageService>;
  let confirmation: ConfirmationService;
  let fixture: ComponentFixture<AppRoleList>;

  beforeEach(() => {
    sessionStorage.clear();
    service = jasmine.createSpyObj<AppRoleService>('AppRoleService', ['query', 'delete']);
    service.query.and.returnValue(of([ADMIN, USER]));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [AppRoleList],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ConfirmationService,
        { provide: AppRoleService, useValue: service },
        { provide: MessageService, useValue: messages },
      ],
    });
    confirmation = TestBed.inject(ConfirmationService);
  });

  afterEach(() => sessionStorage.clear());

  async function render(): Promise<AppRoleList> {
    fixture = TestBed.createComponent(AppRoleList);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    return fixture.componentInstance;
  }

  const rows = () =>
    Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('tbody tr')).map((row) =>
      Array.from(row.querySelectorAll('td')).map((cell) => cell.textContent?.trim()),
    );

  it('loads and displays roles', async () => {
    await render();

    expect(service.query).toHaveBeenCalledOnceWith({ keyword: null, permissionLevel: null });
    expect(rows().map((cells) => cells.slice(0, 6))).toEqual([
      ['1', 'Admin', 'Administrator', '1', '系統管理員', '1'],
      ['2', 'User', 'General', '100', '', '0'],
    ]);
  });

  it('links to the add, view and edit pages', async () => {
    await render();

    const links = Array.from<HTMLAnchorElement>(fixture.nativeElement.querySelectorAll('a[href]'));
    const hrefs = links.map((link) => link.getAttribute('href'));
    expect(hrefs).toContain('/app-roles/new');
    expect(hrefs).toContain('/app-roles/Admin');
    expect(hrefs).toContain('/app-roles/Admin/edit');
  });

  it('applies trimmed filters, returns to the first page and saves them', async () => {
    const component = await render();
    component.setPage({ first: 20, rows: 20 });
    component.openFilters();
    component.filterForm.setValue({ keyword: ' adm ', permissionLevel: 1 });

    component.applyFilters();

    const expected = { keyword: 'adm', permissionLevel: 1 };
    expect(service.query).toHaveBeenCalledWith(expected);
    expect(component.page().first).toBe(0);
    expect(component.drawerVisible()).toBeFalse();
    expect(component.activeFilterCount()).toBe(2);
    expect(JSON.parse(sessionStorage.getItem('app-role-list-filters')!)).toEqual(expected);
  });

  it('clears filters', async () => {
    sessionStorage.setItem('app-role-list-filters', '{"keyword":"adm","permissionLevel":null}');
    const component = await render();
    expect(service.query).toHaveBeenCalledOnceWith({ keyword: 'adm', permissionLevel: null });

    component.clearFilters();

    expect(service.query).toHaveBeenCalledWith({ keyword: null, permissionLevel: null });
    expect(component.activeFilterCount()).toBe(0);
  });

  it('restores the saved sort order and saves changes to it', async () => {
    sessionStorage.setItem('app-role-list-sort', '{"sortField":"permissionLevel","sortOrder":-1}');
    await render();
    expect(rows().map((cells) => cells[1])).toEqual(['User', 'Admin']);

    fixture.nativeElement.querySelector('th').click();
    await fixture.whenStable();

    expect(rows().map((cells) => cells[1])).toEqual(['Admin', 'User']);
    expect(JSON.parse(sessionStorage.getItem('app-role-list-sort')!)).toEqual({ sortField: 'pkid', sortOrder: 1 });
  });

  it('restores the saved page', async () => {
    sessionStorage.setItem('app-role-list-page', '{"first":10,"rows":10}');
    const many = Array.from({ length: 12 }, (_, i) => ({ ...USER, pkid: i, roleId: `R${10 + i}` }));
    service.query.and.returnValue(of(many));
    await render();

    expect(rows().map((cells) => cells[1])).toEqual(['R20', 'R21']);
  });

  it('falls back to the last existing page', async () => {
    sessionStorage.setItem('app-role-list-page', '{"first":40,"rows":20}');
    const component = await render();

    expect(component.page()).toEqual({ first: 0, rows: 20 });
    expect(rows().length).toBe(2);
  });

  it('deletes after confirmation and reloads', async () => {
    service.delete.and.returnValue(of(undefined));
    const component = await render();
    let shown!: Confirmation;
    spyOn(confirmation, 'confirm').and.callFake((options) => {
      shown = options;
      return confirmation;
    });

    component.confirmDelete({ ...ADMIN, roleName: '<img>' });
    expect(shown.message).toContain('<b>1</b>「&lt;img&gt;」');
    expect(service.delete).not.toHaveBeenCalled();

    shown.accept!();
    expect(service.delete).toHaveBeenCalledOnceWith('Admin');
    expect(service.query).toHaveBeenCalledTimes(2);
  });

  it('shows the reason when a delete is refused', async () => {
    service.delete.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { detail: '仍有使用者' } })),
    );
    const component = await render();
    spyOn(confirmation, 'confirm').and.callFake((options) => {
      options.accept!();
      return confirmation;
    });

    component.confirmDelete(ADMIN);

    expect(messages.add).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ severity: 'error', detail: '仍有使用者' }),
    );
  });

  it('reports a load failure', async () => {
    service.query.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    const component = await render();

    expect(component.loading()).toBeFalse();
    expect(messages.add).toHaveBeenCalledOnceWith(jasmine.objectContaining({ severity: 'error' }));
  });
});
