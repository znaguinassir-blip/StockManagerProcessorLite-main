import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SmpIconComponent } from '../../../../shared/ui/smp-icon.component';

export interface ResumeLine {
  label: string;
  beforeQty: number;
  afterQty: number;
  unit: string;
}

@Component({
  selector: 'app-stock-resume',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, TranslatePipe, SmpIconComponent],
  template: `
    <section class="resume-card" [attr.data-tone]="tone">
      <div class="resume-header">
        <span class="resume-kicker" [style.--smp-role-accent]="toneColor">
          {{ 'stock.movement.resume.pill' | translate }}
        </span>
      </div>

      <ng-container *ngIf="lines && lines.length > 0; else singleMode">
        <div class="resume-lines">
          <div class="resume-line" *ngFor="let line of lines">
            <span class="resume-label">{{ line.label }}</span>
            <div class="resume-flow">
              <span class="resume-qty">{{ line.beforeQty }} <small>{{ line.unit }}</small></span>
              <smp-icon name="arrow-right" size="xs" [rtlFlip]="true" class="resume-arrow" />
              <span class="resume-qty strong">{{ line.afterQty }} <small>{{ line.unit }}</small></span>
            </div>
            <span
              class="resume-delta"
              [class.positive]="line.afterQty > line.beforeQty"
              [class.negative]="line.afterQty < line.beforeQty"
              [class.neutral]="line.afterQty === line.beforeQty"
            >
              {{ line.afterQty >= line.beforeQty ? '+' : '' }}{{ line.afterQty - line.beforeQty }} {{ line.unit }}
            </span>
          </div>
        </div>
      </ng-container>

      <ng-template #singleMode>
        <div class="resume-single-grid">
          <div class="resume-metric">
            <span class="resume-step">{{ 'stock.movement.resume.before' | translate }}</span>
            <span class="resume-step-value">
              {{ beforeQty }} <small>{{ unit }}</small>
            </span>
          </div>

          <div class="resume-flow-sep" aria-hidden="true">
            <smp-icon name="arrow-right" size="sm" [rtlFlip]="true" />
          </div>

          <div
            class="resume-metric variation"
            [class.positive]="variationQty > 0"
            [class.negative]="variationQty < 0"
            [class.neutral]="variationQty === 0"
          >
            <span class="resume-step">{{ 'stock.movement.resume.variation' | translate }}</span>
            <span class="resume-step-value delta">
              {{ variationQty > 0 ? '+' : '' }}{{ variationQty }} <small>{{ unit }}</small>
            </span>
          </div>

          <div class="resume-flow-sep" aria-hidden="true">
            <smp-icon name="arrow-right" size="sm" [rtlFlip]="true" />
          </div>

          <div class="resume-metric projected" [style.--smp-role-accent]="toneColor" [style.--smp-role-soft]="toneSoft">
            <span class="resume-step">{{ 'stock.movement.resume.after' | translate }}</span>
            <span class="resume-step-value strong">
              {{ afterQty }} <small>{{ unit }}</small>
            </span>
          </div>
        </div>
      </ng-template>
    </section>
  `,
  styles: [`
    .resume-card {
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-sm, 8px);
      padding: var(--smp-space-4);
      display: grid;
      gap: var(--smp-space-3);
      background: var(--smp-surface-soft);
    }
    .resume-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--smp-space-2);
    }
    .resume-kicker {
      font-size: var(--smp-text-xs);
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--smp-role-accent, var(--smp-muted));
    }
    .resume-lines {
      display: grid;
      gap: 0;
    }
    .resume-line {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto auto;
      gap: var(--smp-space-3);
      align-items: center;
      padding: 8px 0;
      border-bottom: 1px solid var(--smp-border-soft);
    }
    .resume-line:first-child { padding-top: 0; }
    .resume-line:last-child { border-bottom: 0; padding-bottom: 0; }
    .resume-label {
      font-weight: 650;
      font-size: var(--smp-text-sm);
      color: var(--smp-text);
      overflow-wrap: anywhere;
    }
    .resume-flow {
      display: flex;
      align-items: center;
      gap: 6px;
      font-variant-numeric: tabular-nums;
    }
    .resume-qty {
      font-size: var(--smp-text-sm);
      font-weight: 600;
      color: var(--smp-text);
      white-space: nowrap;
    }
    .resume-qty small {
      font-size: var(--smp-text-xs);
      font-weight: 500;
      color: var(--smp-muted);
    }
    .resume-qty.strong { font-weight: 750; }
    .resume-arrow { color: var(--smp-muted); flex-shrink: 0; }
    .resume-delta {
      font-weight: 700;
      font-size: var(--smp-text-sm);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .resume-delta.positive { color: var(--smp-success-text, var(--smp-success)); }
    .resume-delta.negative { color: var(--smp-danger); }
    .resume-delta.neutral { color: var(--smp-muted); }

    .resume-single-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) auto minmax(0, 1fr);
      gap: var(--smp-space-2);
      align-items: stretch;
    }
    .resume-flow-sep {
      display: grid;
      place-items: center;
      color: var(--smp-muted);
    }
    .resume-metric {
      display: grid;
      align-content: center;
      gap: 4px;
      padding: 10px 12px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-sm, 8px);
      background: var(--smp-surface);
      min-width: 0;
    }
    .resume-metric.variation.positive {
      background: var(--smp-success-soft);
      border-color: var(--smp-success-border, color-mix(in srgb, var(--smp-success) 35%, var(--smp-border)));
    }
    .resume-metric.variation.negative {
      background: var(--smp-danger-soft);
      border-color: var(--smp-danger-border, color-mix(in srgb, var(--smp-danger) 35%, var(--smp-border)));
    }
    .resume-metric.projected {
      background: var(--smp-role-soft, var(--smp-primary-soft));
      border-color: color-mix(in srgb, var(--smp-role-accent, var(--smp-primary)) 35%, var(--smp-border));
    }
    .resume-step {
      color: var(--smp-muted);
      font-size: var(--smp-text-xs);
      font-weight: 650;
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }
    .resume-step-value {
      font-size: 1.15rem;
      font-weight: 700;
      color: var(--smp-text);
      font-variant-numeric: tabular-nums;
      line-height: 1.2;
      overflow-wrap: anywhere;
    }
    .resume-step-value small {
      font-size: var(--smp-text-xs);
      font-weight: 600;
      color: var(--smp-muted);
    }
    .resume-step-value.strong {
      font-weight: 800;
      font-size: 1.25rem;
    }
    .resume-metric.variation.positive .resume-step-value { color: var(--smp-success-text, var(--smp-success)); }
    .resume-metric.variation.negative .resume-step-value { color: var(--smp-danger); }
    .resume-metric.variation.neutral .resume-step-value { color: var(--smp-muted); }

    @media (max-width: 640px) {
      .resume-single-grid {
        grid-template-columns: minmax(0, 1fr);
      }
      .resume-flow-sep { display: none; }
      .resume-line {
        grid-template-columns: minmax(0, 1fr) auto;
      }
      .resume-flow {
        grid-column: 1 / -1;
      }
    }
  `],
})
export class StockResumeComponent {
  @Input() lines?: ResumeLine[];
  @Input() beforeQty = 0;
  @Input() variationQty = 0;
  @Input() afterQty = 0;
  @Input() unit = '';
  @Input() tone: 'violet' | 'green' | 'red' | 'orange' | 'blue' = 'green';

  private readonly toneMap: Record<string, string> = {
    violet: 'var(--smp-violet)', green: 'var(--smp-success)',
    red: 'var(--smp-danger)', orange: 'var(--smp-warning)', blue: 'var(--smp-primary)',
  };
  private readonly softMap: Record<string, string> = {
    violet: 'var(--smp-violet-soft)', green: 'var(--smp-success-soft)',
    red: 'var(--smp-danger-soft)', orange: 'var(--smp-warning-soft)', blue: 'var(--smp-primary-soft)',
  };

  get toneColor(): string { return this.toneMap[this.tone] || 'var(--smp-primary)'; }
  get toneSoft(): string { return this.softMap[this.tone] || 'var(--smp-primary-soft)'; }
}
