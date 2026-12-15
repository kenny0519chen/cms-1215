import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LookupService, TrainingCenterLookup } from '@core/services/lookup.service';
import { addDays, parseDateString, startOfWeek, toDateString } from '@core/utils/date.util';
import { escapeHtml } from '@core/utils/html.util';
import { httpErrorMessage } from '@core/utils/http-error.util';
import { readSession, writeSession } from '@core/utils/session-storage.util';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { TabsModule } from 'primeng/tabs';
import { catchError, EMPTY, Observable, Subject, switchMap } from 'rxjs';
import { FeaturedPromoItemForm } from '../featured-promo-item-form/featured-promo-item-form';
import {
  FeaturedPromoItem,
  FeaturedPromoItemContent,
  FeaturedPromoItemRequest,
  SLOTS,
} from '../featured-promo-item.model';
import { FeaturedPromoItemService } from '../featured-promo-item.service';

const FILTERS_KEY = 'featured-promo-item-list-filters';

interface SavedFilters {
  trainingCenterPkid: number | null;
  /** yyyy-MM-dd */
  weekStart: string | null;
}

/** The slot whose form is open. */
interface Editing {
  /** 0 when adding. */
  pkid: number;
  scheduleOn: string;
  trainingCenterPkid: number;
  slot: number;
  content: FeaturedPromoItemContent | null;
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

const shortDate = (date: Date) => `${date.getMonth() + 1}/${date.getDate()}`;

@Component({
  selector: 'app-featured-promo-item-list',
  imports: [ButtonModule, TabsModule, FeaturedPromoItemForm],
  templateUrl: './featured-promo-item-list.html',
  styleUrl: './featured-promo-item-list.scss',
})
export class FeaturedPromoItemList implements OnInit {
  private readonly service = inject(FeaturedPromoItemService);
  private readonly lookups = inject(LookupService);
  private readonly messages = inject(MessageService);
  private readonly confirmation = inject(ConfirmationService);

  private readonly saved = readSession<SavedFilters>(FILTERS_KEY, { trainingCenterPkid: null, weekStart: null });
  private readonly load$ = new Subject<void>();

  readonly lastSlot = SLOTS[SLOTS.length - 1];

  readonly centers = signal<TrainingCenterLookup[]>([]);
  readonly centerPkid = signal<number | null>(null);
  /** The Monday of the week shown. */
  readonly weekStart = signal(startOfWeek(parseDateString(this.saved.weekStart) ?? new Date()));
  readonly weekLabel = computed(
    () => `${shortDate(this.weekStart())} -- ${shortDate(addDays(this.weekStart(), 6))}`,
  );

  /** Slots are only shown once loaded, so that a taken slot never looks empty. */
  readonly status = signal<'loading' | 'loaded' | 'empty'>('loading');
  readonly items = signal<FeaturedPromoItem[]>([]);
  readonly days = computed(() =>
    WEEKDAYS.map((_, index) => {
      const day = addDays(this.weekStart(), index);
      const date = toDateString(day);
      return {
        date,
        label: `${shortDate(day)} (${WEEKDAYS[day.getDay()]})`,
        rows: SLOTS.map((slot) => ({
          slot,
          item: this.items().find((item) => item.scheduleOn === date && item.slot === slot) ?? null,
        })),
      };
    }),
  );

  readonly editing = signal<Editing | null>(null);
  readonly copied = signal<FeaturedPromoItemContent | null>(null);
  /** A change is being sent. */
  readonly busy = signal(false);
  /** An open form locks the other slots: moving or deleting would change the data under it. */
  readonly locked = computed(() => this.busy() || this.editing() !== null);

  constructor() {
    this.load$
      .pipe(
        // Drops the response for a tab or week that the user has already left.
        switchMap(() =>
          this.service
            .query({
              trainingCenterPkid: this.centerPkid()!,
              scheduleOnFrom: toDateString(this.weekStart()),
              scheduleOnTo: toDateString(addDays(this.weekStart(), 6)),
            })
            .pipe(
              catchError((error) => {
                this.status.set('empty');
                this.showError('載入失敗', error);
                return EMPTY;
              }),
            ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((items) => {
        this.items.set(items);
        this.status.set('loaded');
      });
  }

  ngOnInit(): void {
    this.lookups.getTrainingCenters().subscribe({
      next: (centers) => {
        this.centers.set(centers);
        const center = centers.find(({ pkid }) => pkid === this.saved.trainingCenterPkid) ?? centers[0];
        if (!center) {
          this.status.set('empty');
          return;
        }
        this.centerPkid.set(center.pkid);
        this.load$.next();
      },
      error: (error) => {
        this.status.set('empty');
        this.showError('載入上課地點失敗', error);
      },
    });
  }

  selectCenter(value: string | number | undefined): void {
    this.centerPkid.set(Number(value));
    this.applyFilters();
  }

  changeWeek(weeks: number): void {
    this.weekStart.update((monday) => addDays(monday, weeks * 7));
    this.applyFilters();
  }

  isEditing(date: string, slot: number): boolean {
    const editing = this.editing();
    return editing?.scheduleOn === date && editing.slot === slot;
  }

  edit(date: string, slot: number, item: FeaturedPromoItem | null): void {
    this.openForm(date, slot, item?.pkid ?? 0, item);
  }

  paste(date: string, slot: number): void {
    this.openForm(date, slot, 0, this.copied());
  }

  save({ promotion, topic, description }: FeaturedPromoItemContent): void {
    const editing = this.editing();
    if (!editing || this.busy()) return;

    const request: FeaturedPromoItemRequest = {
      pkid: editing.pkid,
      scheduleOn: editing.scheduleOn,
      trainingCenterPkid: editing.trainingCenterPkid,
      slot: editing.slot,
      promotionPkid: promotion.pkid,
      topic,
      description,
    };
    const save$: Observable<unknown> = request.pkid ? this.service.update(request) : this.service.create(request);
    this.send(save$, '儲存失敗', () => {
      this.messages.add({ severity: 'success', summary: '已儲存', detail: topic });
      // The user may have left the slot meanwhile and opened another one.
      if (this.editing() === editing) this.editing.set(null);
    });
  }

  move(item: FeaturedPromoItem, slot: number): void {
    this.send(this.service.move(item.pkid, slot), '移動失敗');
  }

  confirmDelete(item: FeaturedPromoItem): void {
    this.confirmation.confirm({
      header: '刪除上稿',
      message: `確定要刪除 ${item.scheduleOn} 順位 ${item.slot} 的 <b>${escapeHtml(item.promotion.promoCode)}</b>「${escapeHtml(item.topic)}」？`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary' },
      accept: () =>
        this.send(this.service.delete(item.pkid), '刪除失敗', () =>
          this.messages.add({ severity: 'success', summary: '已刪除', detail: item.topic }),
        ),
    });
  }

  private openForm(scheduleOn: string, slot: number, pkid: number, content: FeaturedPromoItemContent | null): void {
    this.editing.set({ pkid, scheduleOn, trainingCenterPkid: this.centerPkid()!, slot, content });
  }

  private applyFilters(): void {
    writeSession(FILTERS_KEY, {
      trainingCenterPkid: this.centerPkid(),
      weekStart: toDateString(this.weekStart()),
    } satisfies SavedFilters);
    this.editing.set(null);
    this.status.set('loading');
    this.load$.next();
  }

  /** Sends a change, then reloads the slots. */
  private send(change$: Observable<unknown>, failure: string, done?: () => void): void {
    this.busy.set(true);
    change$.subscribe({
      next: () => {
        this.busy.set(false);
        done?.();
        this.load$.next();
      },
      error: (error) => {
        this.busy.set(false);
        this.showError(failure, error);
      },
    });
  }

  private showError(summary: string, error: unknown): void {
    this.messages.add({ severity: 'error', summary, detail: httpErrorMessage(error) });
  }
}
