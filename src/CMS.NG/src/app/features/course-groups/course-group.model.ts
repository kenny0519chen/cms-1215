export interface CourseGroup {
  pkid: number;
  description: string;
}

/** pkid identifies the course group on update; it is ignored on create. */
export type CourseGroupRequest = CourseGroup;

export interface CourseGroupQuery {
  keyword: string | null;
}
