import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '@env/environment';
import { ADMIN, USER } from './app-role.fixtures.spec';
import { AppRoleRequest } from './app-role.model';
import { AppRoleService } from './app-role.service';

describe('AppRoleService', () => {
  const url = `${environment.apiUrl}/app-roles`;
  const request: AppRoleRequest = {
    pkid: 1,
    roleId: 'Admin',
    roleName: 'Administrator',
    permissionLevel: 1,
    description: null,
    userIds: ['helen'],
  };
  let service: AppRoleService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AppRoleService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('gets all roles', () => {
    const next = jasmine.createSpy();
    service.getAll().subscribe(next);

    http.expectOne({ method: 'GET', url }).flush([ADMIN, USER]);
    expect(next).toHaveBeenCalledOnceWith([ADMIN, USER]);
  });

  it('posts the filters to /query', () => {
    const next = jasmine.createSpy();
    const query = { keyword: 'adm', permissionLevel: 1 };
    service.query(query).subscribe(next);

    const call = http.expectOne({ method: 'POST', url: `${url}/query` });
    expect(call.request.body).toEqual(query);
    call.flush([ADMIN]);
    expect(next).toHaveBeenCalledOnceWith([ADMIN]);
  });

  it('encodes the role id when getting a role', () => {
    const next = jasmine.createSpy();
    service.getById('編輯 A&B?').subscribe(next);

    http.expectOne({ method: 'GET', url: `${url}/${encodeURIComponent('編輯 A&B?')}` }).flush(ADMIN);
    expect(next).toHaveBeenCalledOnceWith(ADMIN);
  });

  it('creates with POST', () => {
    service.create(request).subscribe();

    const call = http.expectOne({ method: 'POST', url });
    expect(call.request.body).toEqual(request);
    call.flush(ADMIN);
  });

  it('updates with PUT, without an id in the URL', () => {
    service.update(request).subscribe();

    const call = http.expectOne({ method: 'PUT', url });
    expect(call.request.body).toEqual(request);
    call.flush(null);
  });

  it('deletes by encoded role id', () => {
    service.delete('A B').subscribe();

    http.expectOne({ method: 'DELETE', url: `${url}/A%20B` }).flush(null);
  });
});
