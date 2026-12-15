import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '@env/environment';
import { AZURE, AZURE_LIST_ITEM, CCNA_LIST_ITEM } from './course.fixtures.spec';
import { CourseRequest } from './course.model';
import { CourseService } from './course.service';

describe('CourseService', () => {
  const url = `${environment.apiUrl}/courses`;
  let service: CourseService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(CourseService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('gets all courses', () => {
    const next = jasmine.createSpy();
    service.getAll().subscribe(next);

    http.expectOne({ method: 'GET', url }).flush([AZURE_LIST_ITEM, CCNA_LIST_ITEM]);
    expect(next).toHaveBeenCalledOnceWith([AZURE_LIST_ITEM, CCNA_LIST_ITEM]);
  });

  it('posts the filters to /query', () => {
    const query = {
      keyword: 'az',
      partnerPkid: 1,
      courseGroupPkid: null,
      publishStatusPkid: 2,
      canRepeat: true,
      scheduleOnFrom: '2026-01-01',
      scheduleOnTo: null,
      scheduleOffFrom: null,
      scheduleOffTo: null,
    };
    service.query(query).subscribe();

    const call = http.expectOne({ method: 'POST', url: `${url}/query` });
    expect(call.request.body).toEqual(query);
    call.flush([AZURE_LIST_ITEM]);
  });

  it('gets a course by pkid', () => {
    const next = jasmine.createSpy();
    service.getById(1).subscribe(next);

    http.expectOne({ method: 'GET', url: `${url}/1` }).flush(AZURE);
    expect(next).toHaveBeenCalledOnceWith(AZURE);
  });

  it('creates with POST', () => {
    const request = { pkid: 0, title: 'x' } as CourseRequest;
    service.create(request).subscribe();

    const call = http.expectOne({ method: 'POST', url });
    expect(call.request.body).toEqual(request);
    call.flush(AZURE);
  });

  it('updates with PUT, without an id in the URL', () => {
    const request = { pkid: 1, title: 'x' } as CourseRequest;
    service.update(request).subscribe();

    const call = http.expectOne({ method: 'PUT', url });
    expect(call.request.body).toEqual(request);
    call.flush(null);
  });

  it('deletes by pkid', () => {
    const next = jasmine.createSpy();
    service.delete(1).subscribe(next);

    http.expectOne({ method: 'DELETE', url: `${url}/1` }).flush(null);
    expect(next).toHaveBeenCalled();
  });
});
