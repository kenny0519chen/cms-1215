/** A group as the menu editor saves it. Its position is not part of it: new groups are placed last. */
export interface MenuGroupRequest {
  pkid: number;
  labelZh: string;
  labelEn: string;
  icon: string;
}

/** Which way a group or item moves among its siblings. */
export type MoveDirection = 'up' | 'down';
