import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '@env/environment';
import { HELEN, MILES } from './app-user.fixtures.spec';
import { AppUserRequest } from './app-user.model';
import { AppUserService } from './app-user.service';

describe('AppUserService', () => {
  const url = `${environment.apiUrl}/app-users`;
  const request: AppUserRequest = {
    pkid: 1,
    userId: 'helen',
    userName: 'Helen',
    isActive: true,
    roleIds: ['Admin'],
  };
  let service: AppUserService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AppUserService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('posts only the UserId to reset a password', () => {
    const next = jasmine.createSpy();
    service.resetPassword('helen').subscribe(next);

    const req = http.expectOne({ method: 'POST', url: `${environment.apiUrl}/Auth/reset-password` });
    expect(req.request.body).toEqual({ userId: 'helen' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('gets all users', () => {
    const next = jasmine.createSpy();
    service.getAll().subscribe(next);

    http.expectOne({ method: 'GET', url }).flush([HELEN, MILES]);
    expect(next).toHaveBeenCalledOnceWith([HELEN, MILES]);
  });

  it('posts the filters to /query', () => {
    const next = jasmine.createSpy();
    const query = { keyword: 'hel', isActive: false };
    service.query(query).subscribe(next);

    const call = http.expectOne({ method: 'POST', url: `${url}/query` });
    expect(call.request.body).toEqual(query);
    call.flush([HELEN]);
    expect(next).toHaveBeenCalledOnceWith([HELEN]);
  });

  it('encodes the user id when getting a user', () => {
    const next = jasmine.createSpy();
    service.getById('編輯 A&B?').subscribe(next);

    http.expectOne({ method: 'GET', url: `${url}/${encodeURIComponent('編輯 A&B?')}` }).flush(HELEN);
    expect(next).toHaveBeenCalledOnceWith(HELEN);
  });

  it('creates with POST', () => {
    service.create(request).subscribe();

    const call = http.expectOne({ method: 'POST', url });
    expect(call.request.body).toEqual(request);
    call.flush(HELEN);
  });

  it('updates with PUT, without an id in the URL', () => {
    service.update(request).subscribe();

    const call = http.expectOne({ method: 'PUT', url });
    expect(call.request.body).toEqual(request);
    call.flush(null);
  });

  it('deletes by encoded user id', () => {
    service.delete('A B').subscribe();

    http.expectOne({ method: 'DELETE', url: `${url}/A%20B` }).flush(null);
  });
});
