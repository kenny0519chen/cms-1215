import { PublishStatus } from './publish-status.model';

/** Test data shared by the PublishStatus specs. */
export const DRAFT: PublishStatus = {
  pkid: 1,
  description: '草稿',
  isDraft: true,
  isPublished: false,
  isDiscontinued: false,
};

export const PUBLISHED: PublishStatus = {
  pkid: 2,
  description: '已發布',
  isDraft: false,
  isPublished: true,
  isDiscontinued: false,
};
