import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { LookupService } from '@core/services/lookup.service';
import { environment } from '@env/environment';
import { CENTERS, MONDAY_1, N8N } from './featured-promo-item.fixtures.spec';
import { FeaturedPromoItemRequest } from './featured-promo-item.model';
import { FeaturedPromoItemService } from './featured-promo-item.service';

describe('FeaturedPromoItemService', () => {
  const url = `${environment.apiUrl}/featured-promo-items`;
  const request: FeaturedPromoItemRequest = {
    pkid: 101,
    scheduleOn: '2026-03-16',
    trainingCenterPkid: 2,
    slot: 1,
    promotionPkid: 10,
    topic: 't',
    description: 'd',
  };
  let service: FeaturedPromoItemService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(FeaturedPromoItemService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('posts the training center and week to /query', () => {
    const query = { trainingCenterPkid: 2, scheduleOnFrom: '2026-03-16', scheduleOnTo: '2026-03-22' };
    const next = jasmine.createSpy();
    service.query(query).subscribe(next);

    const call = http.expectOne({ method: 'POST', url: `${url}/query` });
    expect(call.request.body).toEqual(query);
    call.flush([MONDAY_1]);
    expect(next).toHaveBeenCalledOnceWith([MONDAY_1]);
  });

  it('creates with POST', () => {
    service.create(request).subscribe();

    const call = http.expectOne({ method: 'POST', url });
    expect(call.request.body).toEqual(request);
    call.flush(MONDAY_1);
  });

  it('updates with PUT, without an id in the URL', () => {
    service.update(request).subscribe();

    const call = http.expectOne({ method: 'PUT', url });
    expect(call.request.body).toEqual(request);
    call.flush(null);
  });

  it('moves by sending the new slot', () => {
    service.move(101, 2).subscribe();

    const call = http.expectOne({ method: 'PUT', url: `${url}/101/slot` });
    expect(call.request.body).toEqual({ slot: 2 });
    call.flush(null);
  });

  it('deletes by pkid', () => {
    const next = jasmine.createSpy();
    service.delete(101).subscribe(next);

    http.expectOne({ method: 'DELETE', url: `${url}/101` }).flush(null);
    expect(next).toHaveBeenCalled();
  });

  it('looks up training centers and promotions', () => {
    const lookups = TestBed.inject(LookupService);
    const next = jasmine.createSpy();
    lookups.getTrainingCenters().subscribe(next);
    lookups.findPromotions('a&b').subscribe(next);

    http.expectOne(`${environment.apiUrl}/lookups/training-centers`).flush(CENTERS);
    http.expectOne(`${environment.apiUrl}/lookups/promotions?keyword=a%26b`).flush([N8N]);
    expect(next.calls.allArgs()).toEqual([[CENTERS], [[N8N]]]);
  });
});
