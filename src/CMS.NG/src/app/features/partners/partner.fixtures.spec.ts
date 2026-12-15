import { Partner } from './partner.model';

/** Test data shared by the Partner specs. */
export const MICROSOFT: Partner = {
  pkid: 1,
  name: '微軟',
  appKey: 'MS',
  nameOnPartnerMenu: 'Microsoft 課程',
  nameOnCourseDetailPage: 'Microsoft 原廠',
  displayOrder: 10,
  imageFilename: 'ms.png',
};

export const CISCO: Partner = {
  pkid: 2,
  name: '思科',
  appKey: 'CISCO',
  nameOnPartnerMenu: 'Cisco 課程',
  nameOnCourseDetailPage: 'Cisco 原廠',
  displayOrder: 20,
  imageFilename: null,
};
