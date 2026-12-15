import { PromotionLookup, TrainingCenterLookup } from '@core/services/lookup.service';

/** Slots of a day, in display order. */
export const SLOTS = [1, 2, 3];

/** What the user edits, and what copy and paste carry over. */
export interface FeaturedPromoItemContent {
  promotion: PromotionLookup;
  topic: string;
  description: string;
}

export interface FeaturedPromoItem extends FeaturedPromoItemContent {
  pkid: number;
  /** yyyy-MM-dd */
  scheduleOn: string;
  slot: number;
  trainingCenter: TrainingCenterLookup;
}

export interface FeaturedPromoItemQuery {
  trainingCenterPkid: number;
  /** Inclusive range, yyyy-MM-dd. */
  scheduleOnFrom: string;
  scheduleOnTo: string;
}

export interface FeaturedPromoItemRequest {
  /** 0 when adding. */
  pkid: number;
  scheduleOn: string;
  trainingCenterPkid: number;
  slot: number;
  promotionPkid: number;
  topic: string;
  description: string;
}
