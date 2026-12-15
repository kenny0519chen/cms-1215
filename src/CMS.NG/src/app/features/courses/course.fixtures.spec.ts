import { Course, CourseListItem } from './course.model';

/** Test data shared by the Course specs. */
export const AZURE_LIST_ITEM: CourseListItem = {
  pkid: 1,
  displayOrder: 10,
  courseId: 'AZ900',
  prodCourseId: 'PAZ900',
  title: 'Azure 基礎',
  partner: { pkid: 1, name: '微軟' },
  courseGroup: { pkid: 1, description: '雲端' },
  publishStatus: { pkid: 2, description: '已上架' },
  scheduleOn: '2026-01-01',
  scheduleOff: '2026-12-31',
  hour: 8,
  listPrice: 12000,
  learningCredit: 1.5,
  canRepeat: true,
};

export const CCNA_LIST_ITEM: CourseListItem = {
  pkid: 2,
  displayOrder: 20,
  courseId: 'CCNA',
  prodCourseId: 'PCCNA',
  title: '思科網路',
  partner: { pkid: 2, name: '思科' },
  courseGroup: null,
  publishStatus: { pkid: 1, description: '草稿' },
  scheduleOn: '2026-03-01',
  scheduleOff: '2027-03-01',
  hour: 40,
  listPrice: 30000,
  learningCredit: 0,
  canRepeat: false,
};

export const AZURE: Course = {
  ...AZURE_LIST_ITEM,
  officialTitle: 'Azure Fundamentals',
  friendlyUrl: 'azure-900',
  material: '講義',
  objective: '目標',
  target: '對象',
  prerequisites: '無',
  outline: '大綱',
  towardCertOrExam: 'AZ-900',
  note: '備註',
  otherInfo: '其他',
};

export const CCNA: Course = {
  ...CCNA_LIST_ITEM,
  officialTitle: null,
  friendlyUrl: 'ccna',
  material: null,
  objective: null,
  target: null,
  prerequisites: null,
  outline: null,
  towardCertOrExam: null,
  note: null,
  otherInfo: null,
};

export const PARTNER_LOOKUP = [
  { pkid: 1, name: '微軟' },
  { pkid: 2, name: '思科' },
];
export const GROUP_LOOKUP = [{ pkid: 1, description: '雲端' }];
export const STATUS_LOOKUP = [
  { pkid: 1, description: '草稿' },
  { pkid: 2, description: '已上架' },
];
