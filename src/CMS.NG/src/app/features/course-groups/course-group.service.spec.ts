import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { LookupService } from '@core/services/lookup.service';
import { environment } from '@env/environment';
import { CISCO, MICROSOFT } from './course-group.fixtures.spec';
import { CourseGroupService } from './course-group.service';

describe('CourseGroupService', () => {
  const url = `${environment.apiUrl}/course-groups`;
  let service: CourseGroupService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(CourseGroupService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('gets all courseGroups', () => {
    const next = jasmine.createSpy();
    service.getAll().subscribe(next);

    http.expectOne({ method: 'GET', url }).flush([MICROSOFT, CISCO]);
    expect(next).toHaveBeenCalledOnceWith([MICROSOFT, CISCO]);
  });

  it('posts the filters to /query', () => {
    const query = { keyword: '微' };
    service.query(query).subscribe();

    const call = http.expectOne({ method: 'POST', url: `${url}/query` });
    expect(call.request.body).toEqual(query);
    call.flush([MICROSOFT]);
  });

  it('gets a courseGroup by pkid', () => {
    const next = jasmine.createSpy();
    service.getById(1).subscribe(next);

    http.expectOne({ method: 'GET', url: `${url}/1` }).flush(MICROSOFT);
    expect(next).toHaveBeenCalledOnceWith(MICROSOFT);
  });

  it('creates with POST', () => {
    service.create(MICROSOFT).subscribe();

    const call = http.expectOne({ method: 'POST', url });
    expect(call.request.body).toEqual(MICROSOFT);
    call.flush(MICROSOFT);
  });

  it('updates with PUT, without an id in the URL', () => {
    service.update(MICROSOFT).subscribe();

    const call = http.expectOne({ method: 'PUT', url });
    expect(call.request.body).toEqual(MICROSOFT);
    call.flush(null);
  });

  it('deletes by pkid', () => {
    const next = jasmine.createSpy();
    service.delete(1).subscribe(next);

    http.expectOne({ method: 'DELETE', url: `${url}/1` }).flush(null);
    expect(next).toHaveBeenCalled();
  });

  it('has a lookup for dropdowns', () => {
    const next = jasmine.createSpy();
    TestBed.inject(LookupService).getCourseGroups().subscribe(next);

    const items = [{ pkid: 1, description: '微軟' }];
    http.expectOne({ method: 'GET', url: `${environment.apiUrl}/lookups/course-groups` }).flush(items);
    expect(next).toHaveBeenCalledOnceWith(items);
  });
});
