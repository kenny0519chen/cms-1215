export interface CoursePartnerRef {
  pkid: number;
  name: string;
}

export interface CourseGroupRef {
  pkid: number;
  description: string;
}

export interface CoursePublishStatusRef {
  pkid: number;
  description: string;
}

/** A course as listed: no long texts. Dates are 'yyyy-MM-dd'. */
export interface CourseListItem {
  pkid: number;
  displayOrder: number;
  courseId: string;
  prodCourseId: string;
  title: string;
  partner: CoursePartnerRef;
  courseGroup: CourseGroupRef | null;
  publishStatus: CoursePublishStatusRef;
  scheduleOn: string;
  scheduleOff: string;
  hour: number;
  listPrice: number;
  learningCredit: number;
  canRepeat: boolean;
}

export interface Course extends CourseListItem {
  officialTitle: string | null;
  friendlyUrl: string;
  material: string | null;
  objective: string | null;
  target: string | null;
  prerequisites: string | null;
  outline: string | null;
  towardCertOrExam: string | null;
  note: string | null;
  otherInfo: string | null;
}

/** pkid identifies the course on update; it is ignored on create. */
export interface CourseRequest {
  pkid: number;
  title: string;
  officialTitle: string | null;
  courseId: string;
  prodCourseId: string;
  friendlyUrl: string;
  displayOrder: number;
  partnerPkid: number;
  courseGroupPkid: number | null;
  publishStatusPkid: number;
  scheduleOn: string;
  scheduleOff: string;
  hour: number;
  listPrice: number;
  learningCredit: number;
  canRepeat: boolean;
  material: string | null;
  objective: string | null;
  target: string | null;
  prerequisites: string | null;
  outline: string | null;
  towardCertOrExam: string | null;
  note: string | null;
  otherInfo: string | null;
}

export interface CourseQuery {
  keyword: string | null;
  partnerPkid: number | null;
  courseGroupPkid: number | null;
  publishStatusPkid: number | null;
  canRepeat: boolean | null;
  scheduleOnFrom: string | null;
  scheduleOnTo: string | null;
  scheduleOffFrom: string | null;
  scheduleOffTo: string | null;
}
