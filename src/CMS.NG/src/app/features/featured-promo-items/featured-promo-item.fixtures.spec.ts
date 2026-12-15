import { FeaturedPromoItem } from './featured-promo-item.model';

/** Test data shared by the FeaturedPromoItem specs: the week of Monday 2026-03-16. */
export const CENTERS = [
  { pkid: 2, name: '台北' },
  { pkid: 1, name: '新竹' },
];

export const GOOGLE = { pkid: 10, promoCode: '251211_GoogleAI' };
export const N8N = { pkid: 11, promoCode: '20251215_n8n' };

/** Monday, slot 1. */
export const MONDAY_1: FeaturedPromoItem = {
  pkid: 101,
  scheduleOn: '2026-03-16',
  slot: 1,
  trainingCenter: CENTERS[0],
  promotion: GOOGLE,
  topic: 'Google AI工具一次掌握',
  description: '不需技術基礎',
};

/** Sunday, slot 3. */
export const SUNDAY_3: FeaturedPromoItem = {
  pkid: 102,
  scheduleOn: '2026-03-22',
  slot: 3,
  trainingCenter: CENTERS[0],
  promotion: N8N,
  topic: 'n8n自動化三部曲',
  description: '從自動化新手到企業級AI架構師學習路徑',
};
