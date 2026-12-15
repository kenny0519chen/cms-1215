import { Routes } from '@angular/router';

export const featuredPromoItemsRoutes: Routes = [
  {
    path: '',
    title: '上稿作業 FeaturedPromoItem',
    loadComponent: () =>
      import('./featured-promo-item-list/featured-promo-item-list').then((m) => m.FeaturedPromoItemList),
  },
];
