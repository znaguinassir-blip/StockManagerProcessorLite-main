import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

@Component({
  selector: 'app-page-header',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  template: `
    <section class="page-header">
      <div class="copy">
        <span class="header-eyebrow" *ngIf="eyebrow">{{ eyebrow }}</span>
        <h2 class="header-title">{{ title }}</h2>
        <h3 class="header-subtitle" *ngIf="subtitle">{{ subtitle }}</h3>
        <p class="header-desc" *ngIf="description">{{ description }}</p>
      </div>
      <div class="actions" *ngIf="hasActions">
        <ng-content />
      </div>
    </section>
  `,
  styles: [
    `
      .page-header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 16px;
        margin-bottom: 14px;
        padding: 14px 16px;
        border: 1px solid var(--smp-border);
        border-radius: var(--smp-radius-md);
        background: var(--smp-surface);
      }
      .copy {
        display: grid;
        gap: 3px;
        min-width: 0;
      }
      .header-eyebrow {
        color: var(--smp-muted);
        font-size: 0.72rem;
        font-weight: 600;
        line-height: 1.25;
      }
      .header-title {
        margin: 0;
        font-size: clamp(1.12rem, 1.5vw, 1.32rem);
        font-weight: 700;
        letter-spacing: -0.02em;
        line-height: 1.25;
        color: var(--smp-text);
      }
      .header-subtitle {
        margin: 0;
        font-size: var(--smp-text-md, 0.96rem);
        color: var(--smp-text-secondary);
        font-weight: 600;
      }
      .header-desc {
        margin: 2px 0 0;
        max-width: 72ch;
        color: var(--smp-muted);
        font-size: var(--smp-text-sm, 0.84rem);
        line-height: 1.45;
      }
      .actions {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        flex-wrap: wrap;
        gap: 8px;
        flex-shrink: 0;
      }
      @media (max-width: 820px) {
        .page-header { display: grid; gap: 12px; }
        .actions { justify-content: flex-start; }
      }
    `,
  ],
})
export class PageHeaderComponent {
  @Input({ required: true }) title = '';
  @Input() subtitle = '';
  @Input() eyebrow = '';
  @Input() description = '';
  @Input() hasActions = true;
}
