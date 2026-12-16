import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { LookupService } from '@core/services/lookup.service';
import { MessageService } from 'primeng/api';
import { of, Subject, throwError } from 'rxjs';
import { AZURE, CCNA, GROUP_LOOKUP, PARTNER_LOOKUP, STATUS_LOOKUP } from '../course.fixtures.spec';
import { Course, CourseRequest } from '../course.model';
import { CourseService } from '../course.service';
import { CourseForm } from './course-form';
import { provideNoRowAudit } from '@core/components/row-audit-badge/row-audit.testing.spec';

describe('CourseForm', () => {
  let service: jasmine.SpyObj<CourseService>;
  let lookups: jasmine.SpyObj<LookupService>;
  let messages: jasmine.SpyObj<MessageService>;
  let navigate: jasmine.Spy;
  let fixture: ComponentFixture<CourseForm>;

  const { pkid: _pkid, ...AZURE_REQUEST_FIELDS } = {
    pkid: 1,
    title: 'Azure 基礎',
    officialTitle: 'Azure Fundamentals',
    courseId: 'AZ900',
    prodCourseId: 'PAZ900',
    friendlyUrl: 'azure-900',
    displayOrder: 10,
    partnerPkid: 1,
    courseGroupPkid: 1,
    publishStatusPkid: 2,
    scheduleOn: '2026-01-01',
    scheduleOff: '2026-12-31',
    hour: 8,
    listPrice: 12000,
    learningCredit: 1.5,
    canRepeat: true,
    material: '講義',
    objective: '目標',
    target: '對象',
    prerequisites: '無',
    outline: '大綱',
    towardCertOrExam: 'AZ-900',
    note: '備註',
    otherInfo: '其他',
  };
  const AZURE_REQUEST: CourseRequest = { pkid: 1, ...AZURE_REQUEST_FIELDS };

  beforeEach(() => {
    service = jasmine.createSpyObj<CourseService>('CourseService', ['getById', 'create', 'update']);
    service.getById.and.returnValue(of(AZURE));
    service.create.and.returnValue(of(AZURE));
    service.update.and.returnValue(of(undefined));
    lookups = jasmine.createSpyObj<LookupService>('LookupService', [
      'getPartners',
      'getCourseGroups',
      'getPublishStatuses',
    ]);
    lookups.getPartners.and.returnValue(of(PARTNER_LOOKUP));
    lookups.getCourseGroups.and.returnValue(of(GROUP_LOOKUP));
    lookups.getPublishStatuses.and.returnValue(of(STATUS_LOOKUP));
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      imports: [CourseForm],
      providers: [
        provideNoRowAudit(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: CourseService, useValue: service },
        { provide: LookupService, useValue: lookups },
        { provide: MessageService, useValue: messages },
      ],
    });
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  async function render(id?: string): Promise<CourseForm> {
    fixture = TestBed.createComponent(CourseForm);
    fixture.componentRef.setInput('id', id);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    return fixture.componentInstance;
  }

  const title = () => fixture.nativeElement.querySelector('h1').textContent;
  const submit = () => fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));

  /** A valid add form, with whitespace around the texts. */
  function fillValid(component: CourseForm): void {
    component.form.patchValue({
      title: ' 甲骨文 ',
      courseId: ' ORA1 ',
      prodCourseId: 'PORA1',
      friendlyUrl: ' oracle-1 ',
      displayOrder: 0,
      partnerPkid: 2,
      publishStatusPkid: 1,
      scheduleOn: new Date(2026, 4, 1),
      scheduleOff: new Date(2026, 5, 30),
    });
  }

  describe('add', () => {
    it('starts with database defaults, loads the lookups and does not show a pkid', async () => {
      const component = await render();

      expect(title()).toBe('新增課程');
      expect(service.getById).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelector('#pkid')).toBeNull();
      expect(component.partners()).toEqual(PARTNER_LOOKUP);
      expect(component.courseGroups()).toEqual(GROUP_LOOKUP);
      expect(component.publishStatuses()).toEqual(STATUS_LOOKUP);
      const value = component.form.getRawValue();
      expect(value.title).toBe('');
      expect(value.partnerPkid).toBeNull();
      expect(value.courseGroupPkid).toBeNull();
      expect([value.hour, value.listPrice, value.learningCredit, value.canRepeat]).toEqual([0, 0, 0, false]);
    });

    it('creates the course with trimmed text, ISO dates and blank optional text as null', async () => {
      const component = await render();
      fillValid(component);

      submit();

      expect(service.create).toHaveBeenCalledOnceWith({
        pkid: 0,
        title: '甲骨文',
        officialTitle: null,
        courseId: 'ORA1',
        prodCourseId: 'PORA1',
        friendlyUrl: 'oracle-1',
        displayOrder: 0,
        partnerPkid: 2,
        courseGroupPkid: null,
        publishStatusPkid: 1,
        scheduleOn: '2026-05-01',
        scheduleOff: '2026-06-30',
        hour: 0,
        listPrice: 0,
        learningCredit: 0,
        canRepeat: false,
        material: null,
        objective: null,
        target: null,
        prerequisites: null,
        outline: null,
        towardCertOrExam: null,
        note: null,
        otherInfo: null,
      });
      expect(navigate).toHaveBeenCalledOnceWith(['/courses']);
    });

    it('shows an error for each required field instead of saving', async () => {
      await render();

      submit();
      await fixture.whenStable();

      expect(service.create).not.toHaveBeenCalled();
      // title, courseId, prodCourseId, friendlyUrl, displayOrder, partner, status, scheduleOn, scheduleOff
      expect(fixture.nativeElement.querySelectorAll('.error').length).toBe(9);
    });

    it('validates each field', async () => {
      const { controls } = (await render()).form;
      const invalid = (control: { setValue(v: never): void; invalid: boolean }, value: unknown) => {
        control.setValue(value as never);
        return control.invalid;
      };

      const requiredText = [
        { control: controls.title, max: 200 },
        { control: controls.courseId, max: 50 },
        { control: controls.prodCourseId, max: 50 },
        { control: controls.friendlyUrl, max: 100 },
      ];
      for (const { control, max } of requiredText) {
        expect(invalid(control, '  ')).toBeTrue();
        expect(invalid(control, 'x'.repeat(max + 1))).toBeTrue();
        expect(invalid(control, 'x'.repeat(max))).toBeFalse();
      }
      expect(invalid(controls.courseId, '課程')).toBeTrue();
      expect(invalid(controls.prodCourseId, '課程')).toBeTrue();
      expect(invalid(controls.friendlyUrl, '課程')).toBeFalse();

      const optionalText = [
        { control: controls.officialTitle, max: 300 },
        { control: controls.material, max: 500 },
        { control: controls.objective, max: 4000 },
        { control: controls.target, max: 500 },
        { control: controls.prerequisites, max: 4000 },
        { control: controls.note, max: 4000 },
        { control: controls.otherInfo, max: 4000 },
      ];
      for (const { control, max } of optionalText) {
        expect(invalid(control, '')).toBeFalse();
        expect(invalid(control, 'x'.repeat(max + 1))).toBeTrue();
        expect(invalid(control, 'x'.repeat(max))).toBeFalse();
      }
      expect(invalid(controls.outline, 'x'.repeat(10000))).toBeFalse();

      expect(invalid(controls.displayOrder, null)).toBeTrue();
      expect(invalid(controls.displayOrder, 2147483648)).toBeTrue();
      expect(invalid(controls.displayOrder, -1)).toBeFalse();
      expect(invalid(controls.hour, -1)).toBeTrue();
      expect(invalid(controls.hour, 32768)).toBeTrue();
      expect(invalid(controls.hour, null)).toBeTrue();
      expect(invalid(controls.hour, 32767)).toBeFalse();
      expect(invalid(controls.listPrice, -1)).toBeTrue();
      expect(invalid(controls.listPrice, 1000000000)).toBeTrue();
      expect(invalid(controls.listPrice, 999999999)).toBeFalse();
      expect(invalid(controls.learningCredit, -0.1)).toBeTrue();
      expect(invalid(controls.learningCredit, 100000000)).toBeTrue();
      expect(invalid(controls.learningCredit, 99999999.9)).toBeFalse();
      expect(invalid(controls.partnerPkid, null)).toBeTrue();
      expect(invalid(controls.publishStatusPkid, null)).toBeTrue();
      expect(invalid(controls.scheduleOn, null)).toBeTrue();
      expect(invalid(controls.scheduleOff, null)).toBeTrue();
      expect(invalid(controls.courseGroupPkid, null)).toBeFalse();
    });

    it('shows the server message and stays on the page when saving fails', async () => {
      service.create.and.returnValue(
        throwError(() => new HttpErrorResponse({ status: 400, error: { detail: '所選的原廠不存在' } })),
      );
      const component = await render();
      fillValid(component);

      component.save();

      expect(messages.add).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ severity: 'error', detail: '所選的原廠不存在' }),
      );
      expect(navigate).not.toHaveBeenCalled();
      expect(component.saving()).toBeFalse();
    });
  });

  describe('edit', () => {
    it('loads the course and shows its pkid read-only', async () => {
      const component = await render('1');

      expect(title()).toBe('編輯課程');
      expect(service.getById).toHaveBeenCalledOnceWith(1);
      const pkid = fixture.nativeElement.querySelector('#pkid');
      expect(pkid.value).toBe('1');
      expect(pkid.disabled).toBeTrue();
      const value = component.form.getRawValue();
      expect(value.partnerPkid).toBe(1);
      expect(value.courseGroupPkid).toBe(1);
      expect(value.scheduleOn).toEqual(new Date(2026, 0, 1));
    });

    it('updates the course without changing unedited fields', async () => {
      const component = await render('1');
      component.form.patchValue({ title: 'New', displayOrder: 5 });

      submit();

      expect(service.create).not.toHaveBeenCalled();
      expect(service.update).toHaveBeenCalledOnceWith({ ...AZURE_REQUEST, title: 'New', displayOrder: 5 });
      expect(navigate).toHaveBeenCalledOnceWith(['/courses']);
    });

    it('keeps a missing group and missing texts as null', async () => {
      service.getById.and.returnValue(of(CCNA));
      const component = await render('2');

      component.save();

      const sent = service.update.calls.mostRecent().args[0];
      expect(sent.courseGroupPkid).toBeNull();
      expect(sent.officialTitle).toBeNull();
      expect(sent.outline).toBeNull();
      expect(sent.canRepeat).toBeFalse();
    });

    it('cannot be saved before the course has loaded', async () => {
      const response = new Subject<Course>();
      service.getById.and.returnValue(response);
      const component = await render('1');
      expect(component.ready()).toBeFalse();
      component.form.patchValue({ title: 'Too early' });

      component.save();
      expect(service.update).not.toHaveBeenCalled();

      response.next(AZURE);
      response.complete();
      component.save();
      expect(service.update).toHaveBeenCalledOnceWith(AZURE_REQUEST);
    });

    it('cannot be saved before the lookups have loaded', async () => {
      const partners = new Subject<typeof PARTNER_LOOKUP>();
      lookups.getPartners.and.returnValue(partners);
      const component = await render('1');

      component.save();
      expect(component.ready()).toBeFalse();
      expect(service.update).not.toHaveBeenCalled();

      partners.next(PARTNER_LOOKUP);
      partners.complete();
      expect(component.ready()).toBeTrue();
    });

    it('cannot be saved when the course failed to load', async () => {
      service.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      const component = await render('99');

      component.save();

      expect(component.error()).toContain('找不到資料');
      expect(service.update).not.toHaveBeenCalled();
    });
  });
});
