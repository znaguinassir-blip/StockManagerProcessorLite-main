import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';

export interface SmpFilterOption {
  value: string;
  label: string;
  count?: number;
}

@Component({
  selector: 'app-smp-filter-bar',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="fb-root" role="region" [attr.aria-label]="ariaLabel">
      <div class="fb-search-wrap">
        <svg class="fb-search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="15" height="15" aria-hidden="true">
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <input
          type="search"
          class="fb-search"
          [ngModel]="search"
          (ngModelChange)="searchChange.emit($event)"
          [placeholder]="placeholder"
          [attr.aria-label]="placeholder"
        />
      </div>

      <div class="fb-chips" role="group" *ngIf="options.length">
        <button
          *ngFor="let opt of options"
          type="button"
          class="fb-chip"
          [class.active]="activeValue === opt.value"
          [attr.aria-pressed]="activeValue === opt.value"
          (click)="activeValueChange.emit(opt.value)"
        >
          <span>{{ opt.label }}</span>
          <b *ngIf="opt.count != null">{{ opt.count }}</b>
        </button>
      </div>

      <div class="fb-end">
        <ng-content select="[filterBarActions]" />
      </div>
    </div>
  `,
  styles: [`
    .fb-root {
      display: flex; flex-wrap: wrap; align-items: center; gap: 10px;
      padding: 10px 14px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface-soft);
    }
    .fb-search-wrap { position: relative; flex: 1 1 240px; min-width: 190px; }
    .fb-search-icon { position: absolute; inset-inline-start: 10px; top: 50%; transform: translateY(-50%); color: var(--smp-muted); pointer-events: none; }
    .fb-search {
      box-sizing: border-box;
      width: 100%; height: 36px;
      padding-inline-start: 32px; padding-inline-end: 10px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-sm);
      background: var(--smp-surface);
      color: var(--smp-text);
      font: inherit; font-size: .82rem; font-weight: 500;
      transition: border-color var(--smp-transition-fast), box-shadow var(--smp-transition-fast);
    }
    .fb-search:focus { outline: none; border-color: var(--smp-primary); box-shadow: 0 0 0 2px var(--smp-primary-soft); }
    .fb-chips {
      display: flex; flex-wrap: wrap; align-items: center; gap: 2px;
      padding: 2px; border-radius: var(--smp-radius-sm);
      border: 1px solid var(--smp-border); background: var(--smp-surface);
    }
    .fb-chip {
      display: inline-flex; align-items: center; gap: 5px;
      height: 30px; padding: 0 10px;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: var(--smp-muted);
      font: inherit; font-size: .75rem; font-weight: 600;
      cursor: pointer; white-space: nowrap;
      transition: background var(--smp-transition-fast), color var(--smp-transition-fast);
    }
    .fb-chip:hover:not(.active) { color: var(--smp-text); background: var(--smp-surface-soft); }
    .fb-chip.active { background: var(--smp-primary); color: #fff; }
    .fb-chip b { font-size: .7rem; font-weight: 600; opacity: .78; font-variant-numeric: tabular-nums; }
    .fb-end { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-inline-start: auto; }
    .fb-end:empty { display: none; }
  `],
})
export class SmpFilterBarComponent {
  @Input() search = '';
  @Input() placeholder = 'Rechercher…';
  @Input() ariaLabel = 'Filtres';
  @Input() options: SmpFilterOption[] = [];
  @Input() activeValue = 'ALL';
  @Output() readonly searchChange = new EventEmitter<string>();
  @Output() readonly activeValueChange = new EventEmitter<string>();
}
