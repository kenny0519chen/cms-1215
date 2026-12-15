import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { LookupService } from '@core/services/lookup.service';
import { environment } from '@env/environment';
import { DRAFT, PUBLISHED } from './publish-status.fixtures.spec';
import { PublishStatusService } from './publish-status.service';

describe('PublishStatusService', () => {
  const url = `${environment.apiUrl}/publish-statuses`;
  let service: PublishStatusService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(PublishStatusService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('gets all statuses', () => {
    const next = jasmine.createSpy();
    service.getAll().subscribe(next);

    http.expectOne({ method: 'GET', url }).flush([DRAFT, PUBLISHED]);
    expect(next).toHaveBeenCalledOnceWith([DRAFT, PUBLISHED]);
  });

  it('posts the filters to /query', () => {
    const query = { keyword: '草', isDraft: true, isPublished: false, isDiscontinued: null };
    service.query(query).subscribe();

    const call = http.expectOne({ method: 'POST', url: `${url}/query` });
    expect(call.request.body).toEqual(query);
    call.flush([DRAFT]);
  });

  it('gets a status by pkid', () => {
    const next = jasmine.createSpy();
    service.getById(1).subscribe(next);

    http.expectOne({ method: 'GET', url: `${url}/1` }).flush(DRAFT);
    expect(next).toHaveBeenCalledOnceWith(DRAFT);
  });

  it('creates with POST', () => {
    service.create(DRAFT).subscribe();

    const call = http.expectOne({ method: 'POST', url });
    expect(call.request.body).toEqual(DRAFT);
    call.flush(DRAFT);
  });

  it('updates with PUT, without an id in the URL', () => {
    service.update(DRAFT).subscribe();

    const call = http.expectOne({ method: 'PUT', url });
    expect(call.request.body).toEqual(DRAFT);
    call.flush(null);
  });

  it('deletes by pkid', () => {
    const next = jasmine.createSpy();
    service.delete(0).subscribe(next);

    http.expectOne({ method: 'DELETE', url: `${url}/0` }).flush(null);
    expect(next).toHaveBeenCalled();
  });

  it('has a lookup for dropdowns', () => {
    const next = jasmine.createSpy();
    TestBed.inject(LookupService).getPublishStatuses().subscribe(next);

    const items = [{ pkid: 1, description: '草稿' }];
    http.expectOne({ method: 'GET', url: `${environment.apiUrl}/lookups/publish-statuses` }).flush(items);
    expect(next).toHaveBeenCalledOnceWith(items);
  });
});
