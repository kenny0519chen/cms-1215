export interface PublishStatus {
  /** Chosen by the user (0–255); cannot be changed after creation. */
  pkid: number;
  description: string;
  isDraft: boolean;
  isPublished: boolean;
  isDiscontinued: boolean;
}

export type PublishStatusRequest = PublishStatus;

export interface PublishStatusQuery {
  keyword: string | null;
  isDraft: boolean | null;
  isPublished: boolean | null;
  isDiscontinued: boolean | null;
}
