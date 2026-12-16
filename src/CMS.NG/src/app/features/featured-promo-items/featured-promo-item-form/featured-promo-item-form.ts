import { Component, inject, input, OnInit, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RowAuditBadge } from '@core/components/row-audit-badge/row-audit-badge';
import { LookupService, PromotionLookup } from '@core/services/lookup.service';
import { httpErrorMessage } from '@core/utils/http-error.util';
import { MessageService } from 'primeng/api';
import { AutoComplete } from 'primeng/autocomplete';
import { ButtonModule } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { catchError, of, Subject, switchMap } from 'rxjs';
import { FeaturedPromoItemContent } from '../featured-promo-item.model';

const requiredText = (maxLength: number) => [
  Validators.required,
  Validators.maxLength(maxLength),
  Validators.pattern(/\S/),
];

/** The autocomplete holds plain text until a promotion is found for it. */
const promotionFound = ({ value }: AbstractControl) =>
  value && typeof value === 'object' ? null : { promotion: true };

/** The inline form of one slot. The list saves the submitted content, because it knows the date, center and slot. */
@Component({
  selector: 'app-featured-promo-item-form',
  imports: [RowAuditBadge, ReactiveFormsModule, AutoComplete, ButtonModule, InputText],
  templateUrl: './featured-promo-item-form.html',
  styleUrl: './featured-promo-item-form.scss',
})
export class FeaturedPromoItemForm implements OnInit {
  private readonly lookups = inject(LookupService);
  private readonly messages = inject(MessageService);

  /** Existing or pasted values; null starts with an empty form. */
  readonly content = input<FeaturedPromoItemContent | null>(null);
  /** The pkid of an existing item, for its history badge; 0 when adding or pasting. */
  readonly pkid = input(0);
  readonly saving = input(false);
  readonly submitted = output<FeaturedPromoItemContent>();
  readonly cancelled = output<void>();

  readonly suggestions = signal<PromotionLookup[]>([]);
  readonly focused = signal(false);
  private readonly keyword$ = new Subject<string>();

  readonly form = inject(NonNullableFormBuilder).group({
    promotion: [null as PromotionLookup | string | null, promotionFound],
    topic: ['', requiredText(100)],
    description: ['', requiredText(300)],
  });

  constructor() {
    this.keyword$
      .pipe(
        switchMap((keyword) =>
          this.lookups.findPromotions(keyword).pipe(
            catchError((error) => {
              this.messages.add({ severity: 'error', summary: '查詢促銷代碼失敗', detail: httpErrorMessage(error) });
              return of([]);
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((promotions) => {
        if (this.focused()) {
          this.suggestions.set(promotions);
        } else {
          // The user typed a code and moved on before the results arrived: keep the list closed.
          this.selectExactMatch(promotions);
          this.suggestions.set([]);
        }
      });
  }

  ngOnInit(): void {
    const content = this.content();
    if (content) {
      const { promotion, topic, description } = content;
      this.form.setValue({ promotion, topic, description });
    }
  }

  search(keyword: string): void {
    this.keyword$.next(keyword);
  }

  onPromoCodeBlur(): void {
    this.focused.set(false);
    this.selectExactMatch(this.suggestions());
  }

  showError(name: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[name];
    return control.invalid && control.touched;
  }

  submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;

    const { promotion, topic, description } = this.form.getRawValue();
    this.submitted.emit({
      promotion: promotion as PromotionLookup,
      topic: topic.trim(),
      description: description.trim(),
    });
  }

  /** Accepts a fully typed PromoCode without a click on the suggestion. */
  private selectExactMatch(promotions: PromotionLookup[]): void {
    const typed = this.form.controls.promotion.value;
    if (typeof typed !== 'string') return;
    const code = typed.trim().toLowerCase();
    const match = promotions.find((promotion) => promotion.promoCode.toLowerCase() === code);
    if (match) this.form.controls.promotion.setValue(match);
  }
}
