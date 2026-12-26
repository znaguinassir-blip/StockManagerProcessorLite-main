import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { dataTableResultsTranslationKey } from '../i18n/data-table-results-key';
import { SmpIconComponent } from './smp-icon.component';

export type SmpPageItem = number | 'ellipsis';

@Component({
  selector: 'app-smp-pagination',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, TranslatePipe, SmpIconComponent],
  template: `
    <nav
      class="smp-pag-root"
      [class.is-compact]="compact"
      [class.is-loading]="loading"
      *ngIf="shouldRender"
      [attr.aria-label]="ariaLabel || ('shared.data_table_pagination_nav' | translate)"
      [attr.aria-busy]="loading ? 'true' : null"
    >
      <!-- Left: range & total summary -->
      <div class="smp-pag-meta" aria-live="polite">
        <span class="smp-pag-range tabular" *ngIf="totalElements > 0 && pageSize > 0; else totalOnly">
          {{ 'shared.data_table_range' | translate:{ from: rangeStart, to: rangeEnd, total: totalElements } }}
        </span>
        <ng-template #totalOnly>
          <span class="smp-pag-range tabular" *ngIf="totalElements > 0; else zeroResults">
            {{ resultsTranslationKey() | translate:{ count: totalElements } }}
          </span>
          <ng-template #zeroResults>
            <span class="smp-pag-range">{{ 'shared.data_table_zero_results' | translate }}</span>
          </ng-template>
        </ng-template>
        <span class="smp-pag-pages sr-only">
          {{ 'shared.data_table_page' | translate:{ page: safePage + 1, total: resolvedTotalPages } }}
        </span>
      </div>

      <!-- Right: page size selector + navigation controls -->
      <div class="smp-pag-actions">
        <label class="smp-pag-size" *ngIf="pageSizeSelectorVisible && !compact">
          <span class="smp-pag-size-label">{{ 'shared.data_table_rows_per_page' | translate }} :</span>
          <select
            class="smp-pag-select tabular"
            [value]="pageSize"
            [disabled]="controlsDisabled"
            [attr.aria-label]="'shared.data_table_rows_per_page' | translate"
            (change)="onPageSizeSelect($any($event.target).value)"
          >
            <option *ngFor="let opt of effectiveSizeOptions; trackBy: trackByOption" [value]="opt" [selected]="opt === pageSize">
              {{ opt }}
            </option>
          </select>
        </label>

        <div class="smp-pag-controls" *ngIf="resolvedTotalPages > 1">
          <!-- First page -->
          <button
            *ngIf="showFirstLast && !compact"
            type="button"
            class="smp-pag-edge"
            [disabled]="controlsDisabled || safePage <= 0"
            [attr.aria-label]="'shared.data_table_first' | translate"
            [title]="'shared.data_table_first' | translate"
            (click)="goTo(0)"
          >
            <smp-icon name="chevrons-left" size="xs" [rtlFlip]="true" />
          </button>

          <!-- Previous page (keeps .smp-pag-btn for existing specs) -->
          <button
            type="button"
            class="smp-pag-btn"
            [disabled]="controlsDisabled || safePage <= 0"
            [attr.aria-label]="'shared.data_table_prev' | translate"
            [title]="'shared.data_table_prev' | translate"
            (click)="goTo(safePage - 1)"
          >
            <smp-icon name="chevron-left" size="xs" [rtlFlip]="true" />
            <span class="smp-pag-btn-label" *ngIf="showTextLabels">{{ 'shared.data_table_prev' | translate }}</span>
          </button>

          <!-- Numbered pages with ellipsis -->
          <div class="smp-pag-numbers" *ngIf="showPageNumbers && !compact">
            <ng-container *ngFor="let item of pageItems; trackBy: trackByPageItem">
              <span *ngIf="item === 'ellipsis'" class="smp-pag-ellipsis" aria-hidden="true">&hellip;</span>
              <button
                *ngIf="item !== 'ellipsis'"
                type="button"
                class="smp-pag-num tabular"
                [class.is-active]="item === safePage"
                [disabled]="controlsDisabled"
                [attr.aria-current]="item === safePage ? 'page' : null"
                [attr.aria-label]="'shared.data_table_page_number' | translate:{ page: item + 1 }"
                (click)="goTo(item)"
              >
                {{ item + 1 }}
              </button>
            </ng-container>
          </div>

          <!-- Compact / mobile page counter -->
          <span class="smp-pag-mobile-indicator tabular" [class.is-always-visible]="compact || !showPageNumbers">
            {{ safePage + 1 }} / {{ resolvedTotalPages }}
          </span>

          <!-- Next page (keeps .smp-pag-btn for existing specs) -->
          <button
            type="button"
            class="smp-pag-btn"
            [disabled]="controlsDisabled || safePage + 1 >= resolvedTotalPages"
            [attr.aria-label]="'shared.data_table_next' | translate"
            [title]="'shared.data_table_next' | translate"
            (click)="goTo(safePage + 1)"
          >
            <span class="smp-pag-btn-label" *ngIf="showTextLabels">{{ 'shared.data_table_next' | translate }}</span>
            <smp-icon name="chevron-right" size="xs" [rtlFlip]="true" />
          </button>

          <!-- Last page -->
          <button
            *ngIf="showFirstLast && !compact"
            type="button"
            class="smp-pag-edge"
            [disabled]="controlsDisabled || safePage + 1 >= resolvedTotalPages"
            [attr.aria-label]="'shared.data_table_last' | translate"
            [title]="'shared.data_table_last' | translate"
            (click)="goTo(resolvedTotalPages - 1)"
          >
            <smp-icon name="chevrons-right" size="xs" [rtlFlip]="true" />
          </button>
        </div>
      </div>
    </nav>
  `,
  styles: [`
    :host {
      display: block;
      min-width: 0;
    }

    .smp-pag-root {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px 16px;
      padding: 10px 0 4px;
      border-top: 1px solid var(--smp-border);
      margin-top: 10px;
      min-width: 0;
      transition: opacity var(--smp-transition-fast, 140ms ease);
    }

    .smp-pag-root.is-loading {
      opacity: 0.65;
    }

    .smp-pag-meta {
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .smp-pag-range {
      font-size: 0.8rem;
      line-height: 1.3;
      color: var(--smp-muted);
      font-weight: 500;
    }

    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }

    .smp-pag-actions {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px 14px;
      margin-inline-start: auto;
    }

    .smp-pag-size {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--smp-muted);
      font-size: 0.78rem;
      font-weight: 600;
      white-space: nowrap;
    }

    .smp-pag-select {
      height: 32px;
      min-width: 58px;
      padding-inline: 8px 6px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-sm, 8px);
      background: var(--smp-surface);
      color: var(--smp-text);
      font: inherit;
      font-size: 0.78rem;
      font-weight: 700;
      cursor: pointer;
      box-sizing: border-box;
      transition: border-color var(--smp-transition-fast, 140ms ease), background var(--smp-transition-fast, 140ms ease);
    }

    .smp-pag-select:hover:not(:disabled) {
      border-color: var(--smp-border-strong);
      background: var(--smp-surface-soft);
    }

    .smp-pag-select:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .smp-pag-select:focus-visible {
      outline: 2px solid var(--smp-focus-ring, var(--smp-primary));
      outline-offset: 2px;
    }

    .smp-pag-controls {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    .smp-pag-numbers {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      margin-inline: 2px;
    }

    .smp-pag-edge,
    .smp-pag-btn,
    .smp-pag-num {
      box-sizing: border-box;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      min-width: 32px;
      height: 32px;
      padding-inline: 8px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-sm, 8px);
      background: var(--smp-surface);
      color: var(--smp-text);
      font: inherit;
      font-size: 0.78rem;
      font-weight: 600;
      line-height: 1;
      cursor: pointer;
      white-space: nowrap;
      transition: background var(--smp-transition-fast, 140ms ease),
        border-color var(--smp-transition-fast, 140ms ease),
        color var(--smp-transition-fast, 140ms ease);
    }

    .smp-pag-edge,
    .smp-pag-num {
      padding-inline: 6px;
    }

    .smp-pag-edge {
      color: var(--smp-muted);
    }

    .smp-pag-edge:hover:not(:disabled),
    .smp-pag-btn:hover:not(:disabled),
    .smp-pag-num:hover:not(:disabled):not(.is-active) {
      background: var(--smp-surface-soft);
      border-color: var(--smp-border-strong);
      color: var(--smp-text);
    }

    .smp-pag-num.is-active {
      background: var(--smp-primary);
      border-color: var(--smp-primary);
      color: #fff;
      font-weight: 700;
      cursor: default;
    }

    .smp-pag-edge:disabled,
    .smp-pag-btn:disabled,
    .smp-pag-num:disabled {
      opacity: 0.42;
      cursor: not-allowed;
    }

    .smp-pag-edge:focus-visible,
    .smp-pag-btn:focus-visible,
    .smp-pag-num:focus-visible {
      outline: 2px solid var(--smp-focus-ring, var(--smp-primary));
      outline-offset: 2px;
    }

    .smp-pag-ellipsis {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 22px;
      height: 32px;
      color: var(--smp-muted);
      font-size: 0.84rem;
      user-select: none;
    }

    .smp-pag-mobile-indicator {
      display: none;
      align-items: center;
      justify-content: center;
      min-width: 52px;
      height: 32px;
      padding-inline: 8px;
      font-size: 0.78rem;
      font-weight: 700;
      color: var(--smp-text-secondary);
      white-space: nowrap;
    }

    .smp-pag-mobile-indicator.is-always-visible {
      display: inline-flex;
    }

    .tabular {
      font-variant-numeric: tabular-nums;
    }

    /* Compact variant for narrow sidebars, dropdowns, and inline selectors */
    .smp-pag-root.is-compact {
      padding: 6px 0 2px;
      margin-top: 6px;
      gap: 6px;
    }

    .smp-pag-root.is-compact .smp-pag-range {
      font-size: 0.74rem;
    }

    .smp-pag-root.is-compact .smp-pag-btn,
    .smp-pag-root.is-compact .smp-pag-mobile-indicator {
      height: 28px;
      min-width: 28px;
      font-size: 0.74rem;
    }

    /* Tablet & mobile: condense page numbers into compact indicator while keeping all essential controls */
    @media (max-width: 680px) {
      .smp-pag-root {
        flex-direction: column;
        align-items: stretch;
        gap: 8px;
      }

      .smp-pag-meta {
        justify-content: center;
        text-align: center;
      }

      .smp-pag-actions {
        margin-inline-start: 0;
        justify-content: space-between;
        width: 100%;
      }

      .smp-pag-numbers {
        display: none;
      }

      .smp-pag-mobile-indicator {
        display: inline-flex;
      }

      .smp-pag-edge,
      .smp-pag-btn,
      .smp-pag-select {
        min-height: 36px;
        height: 36px;
        min-width: 36px;
      }
    }

    @media (max-width: 440px) {
      .smp-pag-actions {
        justify-content: center;
      }
    }
  `],
})
export class SmpPaginationComponent {
  private readonly translate = inject(TranslateService);

  @Input() page = 0;
  @Input() totalPages = 0;
  @Input() totalElements = 0;
  @Input() pageSize = 20;
  @Input() pageSizeOptions: number[] = [10, 20, 50, 100];
  @Input() loading = false;
  @Input() disabled = false;
  @Input() showPageSize?: boolean;
  @Input() showWhenSinglePage = false;
  @Input() showFirstLast = true;
  @Input() showPageNumbers = true;
  @Input() showTextLabels = false;
  @Input() compact = false;
  @Input() ariaLabel = '';

  @Output() pageChange = new EventEmitter<number>();
  @Output() pageSizeChange = new EventEmitter<number>();

  readonly trackByOption = (_i: number, opt: number) => opt;
  readonly trackByPageItem = (i: number, item: SmpPageItem) =>
    item === 'ellipsis' ? `e-${i}` : `p-${item}`;

  get resolvedTotalPages(): number {
    if (this.totalPages > 0) return Math.floor(this.totalPages);
    if (this.totalElements > 0 && this.pageSize > 0) {
      return Math.ceil(this.totalElements / this.pageSize);
    }
    return 0;
  }

  get safePage(): number {
    const total = this.resolvedTotalPages;
    if (total <= 0) return 0;
    return Math.max(0, Math.min(Math.floor(this.page), total - 1));
  }

  get rangeStart(): number {
    if (this.totalElements <= 0 || this.pageSize <= 0) return 0;
    return Math.min(this.safePage * this.pageSize + 1, this.totalElements);
  }

  get rangeEnd(): number {
    if (this.totalElements <= 0 || this.pageSize <= 0) return 0;
    return Math.min((this.safePage + 1) * this.pageSize, this.totalElements);
  }

  get controlsDisabled(): boolean {
    return this.loading || this.disabled;
  }

  get pageSizeSelectorVisible(): boolean {
    if (this.showPageSize === true) return true;
    if (this.showPageSize === false) return false;
    return this.pageSizeChange.observed;
  }

  get shouldRender(): boolean {
    if (this.resolvedTotalPages > 1) return true;
    if ((this.showWhenSinglePage || this.pageSizeSelectorVisible) && this.totalElements > 0) {
      return true;
    }
    return false;
  }

  get effectiveSizeOptions(): number[] {
    const base = Array.isArray(this.pageSizeOptions) && this.pageSizeOptions.length > 0
      ? this.pageSizeOptions.filter((n) => Number.isFinite(n) && n > 0)
      : [10, 20, 50, 100];
    if (this.pageSize > 0 && !base.includes(this.pageSize)) {
      return [...base, this.pageSize].sort((a, b) => a - b);
    }
    return base;
  }

  get pageItems(): SmpPageItem[] {
    const total = this.resolvedTotalPages;
    const current = this.safePage;
    if (total <= 0) return [];
    if (total <= 7) {
      return Array.from({ length: total }, (_, i) => i);
    }

    const items: SmpPageItem[] = [];
    const windowStart = Math.max(1, current - 1);
    const windowEnd = Math.min(total - 2, current + 1);

    items.push(0);

    if (windowStart > 1) {
      items.push(windowStart === 2 ? 1 : 'ellipsis');
    }

    for (let i = windowStart; i <= windowEnd; i++) {
      items.push(i);
    }

    if (windowEnd < total - 2) {
      items.push(windowEnd === total - 3 ? total - 2 : 'ellipsis');
    }

    items.push(total - 1);
    return items;
  }

  resultsTranslationKey(): string {
    return dataTableResultsTranslationKey(this.translate.currentLang, this.totalElements);
  }

  goTo(targetPage: number): void {
    if (this.controlsDisabled) return;
    const total = this.resolvedTotalPages;
    if (total <= 0) return;
    const safe = Math.max(0, Math.min(Math.floor(targetPage), total - 1));
    if (safe !== this.safePage) {
      this.pageChange.emit(safe);
    }
  }

  onPageSizeSelect(rawValue: string | number): void {
    if (this.controlsDisabled) return;
    const nextSize = Number(rawValue);
    if (!Number.isFinite(nextSize) || nextSize <= 0 || nextSize === this.pageSize) {
      return;
    }
    this.pageSizeChange.emit(Math.floor(nextSize));
  }
}
