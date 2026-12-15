export interface Partner {
  pkid: number;
  name: string;
  appKey: string;
  nameOnPartnerMenu: string;
  nameOnCourseDetailPage: string;
  displayOrder: number;
  imageFilename: string | null;
}

/** pkid identifies the partner on update; it is ignored on create. */
export type PartnerRequest = Partner;

export interface PartnerQuery {
  keyword: string | null;
}
