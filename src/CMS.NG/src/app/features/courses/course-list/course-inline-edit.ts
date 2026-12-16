import { parseDateString, toDateString } from '@core/utils/date.util';
import { Course, CourseListItem, CourseRequest } from '../course.model';

/** The list columns that can be edited in place. pkid, partner and courseGroup are deliberately absent. */
export type EditableField =
  | 'displayOrder'
  | 'courseId'
  | 'prodCourseId'
  | 'title'
  | 'publishStatus'
  | 'scheduleOn'
  | 'scheduleOff'
  | 'hour'
  | 'listPrice'
  | 'learningCredit'
  | 'canRepeat';

/** What an editor holds: text, a number, a Date, a publish status pkid or a flag. */
export type Draft = string | number | boolean | Date | null;

const MAX_INT = 2147483647;
const ASCII = /^[ -~]*$/;

const TEXT_LIMITS: Partial<Record<EditableField, { label: string; max: number; ascii?: boolean }>> = {
  title: { label: '課程名稱', max: 200 },
  courseId: { label: '簡介代碼', max: 50, ascii: true },
  prodCourseId: { label: '科目代碼', max: 50, ascii: true },
};

const NUMBER_LIMITS: Partial<Record<EditableField, { label: string; min: number; max: number; integer: boolean }>> = {
  displayOrder: { label: '顯示順序', min: -MAX_INT - 1, max: MAX_INT, integer: true },
  hour: { label: '時數', min: 0, max: 32767, integer: false },
  listPrice: { label: '定價', min: 0, max: 999999999, integer: false },
  learningCredit: { label: '點數', min: 0, max: 99999999.9, integer: false },
};

const DATE_LABELS: Partial<Record<EditableField, string>> = {
  scheduleOn: '上架日期',
  scheduleOff: '下架日期',
};

export const isEditableField = (field: string): field is EditableField =>
  field in TEXT_LIMITS || field in NUMBER_LIMITS || field in DATE_LABELS || field === 'publishStatus' || field === 'canRepeat';

/** The value an editor starts with. */
export function initialDraft(course: CourseListItem, field: EditableField): Draft {
  switch (field) {
    case 'publishStatus':
      return course.publishStatus.pkid;
    case 'scheduleOn':
    case 'scheduleOff':
      return parseDateString(course[field]);
    default:
      return course[field];
  }
}

/** The error message for an invalid edit, or null when the value may be saved. */
export function validate(field: EditableField, draft: Draft, course: CourseListItem): string | null {
  const text = TEXT_LIMITS[field];
  if (text) {
    if (typeof draft !== 'string' || !draft.trim()) return `${text.label}為必填`;
    if (draft.trim().length > text.max) return `${text.label}最多 ${text.max} 個字`;
    if (text.ascii && !ASCII.test(draft.trim())) return `${text.label}只能使用英數字與半形符號`;
    return null;
  }

  const num = NUMBER_LIMITS[field];
  if (num) {
    if (typeof draft !== 'number' || !Number.isFinite(draft)) return `${num.label}為必填，且必須是數字`;
    if (num.integer && !Number.isInteger(draft)) return `${num.label}必須是整數`;
    if (draft < num.min) return num.min === 0 ? `${num.label}不可為負數` : `${num.label}不可小於 ${num.min}`;
    if (draft > num.max) return `${num.label}不可大於 ${num.max}`;
    return null;
  }

  const dateLabel = DATE_LABELS[field];
  if (dateLabel) {
    if (!(draft instanceof Date) || Number.isNaN(draft.getTime())) return `${dateLabel}必須是有效日期`;
    const date = toDateString(draft);
    if (field === 'scheduleOn' && date > course.scheduleOff) return '上架日期不可晚於下架日期';
    if (field === 'scheduleOff' && date < course.scheduleOn) return '上架日期不可晚於下架日期';
    return null;
  }

  if (field === 'publishStatus') return typeof draft === 'number' ? null : '上架狀態為必填';
  return typeof draft === 'boolean' ? null : '允許重聽必須是「是」或「否」';
}

/** The value as it is stored, so that a draft can be compared with the course and sent to the API. */
export function normalize(field: EditableField, draft: Draft): string | number | boolean | null {
  if (draft instanceof Date) return toDateString(draft);
  if (typeof draft === 'string') return draft.trim();
  return draft;
}

export function isUnchanged(field: EditableField, draft: Draft, course: CourseListItem): boolean {
  return normalize(field, draft) === normalize(field, initialDraft(course, field));
}

/** The full request that saves a course unchanged; the list item alone lacks the long texts. */
export function toCourseRequest(course: Course): CourseRequest {
  return {
    pkid: course.pkid,
    title: course.title,
    officialTitle: course.officialTitle,
    courseId: course.courseId,
    prodCourseId: course.prodCourseId,
    friendlyUrl: course.friendlyUrl,
    displayOrder: course.displayOrder,
    partnerPkid: course.partner.pkid,
    courseGroupPkid: course.courseGroup?.pkid ?? null,
    publishStatusPkid: course.publishStatus.pkid,
    scheduleOn: course.scheduleOn,
    scheduleOff: course.scheduleOff,
    hour: course.hour,
    listPrice: course.listPrice,
    learningCredit: course.learningCredit,
    canRepeat: course.canRepeat,
    material: course.material,
    objective: course.objective,
    target: course.target,
    prerequisites: course.prerequisites,
    outline: course.outline,
    towardCertOrExam: course.towardCertOrExam,
    note: course.note,
    otherInfo: course.otherInfo,
  };
}

/** The request with one validated edit applied. */
export function withEdit(request: CourseRequest, field: EditableField, draft: Draft): CourseRequest {
  const value = normalize(field, draft);
  return field === 'publishStatus' ? { ...request, publishStatusPkid: value as number } : { ...request, [field]: value };
}
