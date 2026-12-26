import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { animate, style, transition, trigger } from '@angular/animations';
import { TranslatePipe } from '@ngx-translate/core';
import { DiagnosticStep } from '../../core/services/startup-diagnostic.service';
import { APP_VERSION } from '../../core/config/version';

@Component({
  selector: 'app-splash-screen',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, TranslatePipe],
  template: `
    <div class="splash-screen" [@fadeIn] [class.outro]="mode === 'outro'" role="status" aria-live="polite">
      <div class="splash-shell">
        <div class="splash-brand">
          <img src="assets/icone_512.webp" alt="SMP Lite" class="logo-img" />
          <div class="brand-copy">
            <h1 class="brand-title">SMP Lite</h1>
            <p class="brand-sub">{{ 'splash.tagline' | translate }}</p>
          </div>
        </div>

        <ng-container *ngIf="mode !== 'outro' && !hasFailure">
          <div class="progress-block">
            <div class="progress-track" role="progressbar" [attr.aria-valuenow]="progressPct" aria-valuemin="0" aria-valuemax="100">
              <div class="progress-fill" [style.width.%]="progressPct"></div>
            </div>
            <div class="progress-meta">
              <span class="progress-status">{{ currentStepLabel | translate }}</span>
              <span class="progress-pct">{{ progressPct }}%</span>
            </div>
          </div>

          <ul class="check-list">
            <li
              *ngFor="let d of diagnostics; trackBy: trackByKey"
              class="check-row"
              [class.is-ok]="d.state === 'OK'"
              [class.is-checking]="d.state === 'CHECKING'"
              [class.is-failed]="d.state === 'FAILED'"
            >
              <span class="check-glyph" aria-hidden="true">
                <svg *ngIf="d.state === 'OK'" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" width="14" height="14">
                  <path d="M4.5 10.5l3.5 3.5 7.5-8" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
                <span *ngIf="d.state === 'CHECKING'" class="spinner-ring"></span>
                <span *ngIf="d.state === 'WAITING'" class="wait-dash"></span>
              </span>
              <span class="check-label">{{ d.label | translate }}</span>
              <span class="check-state">{{ stateLabelKey(d.state) | translate }}</span>
            </li>
          </ul>
        </ng-container>

        <ng-container *ngIf="mode !== 'outro' && hasFailure">
          <div class="error-panel" role="alert">
            <div class="error-heading">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="22" height="22" aria-hidden="true">
                <circle cx="12" cy="12" r="9"/>
                <path d="M12 8v5M12 16h.01" stroke-linecap="round"/>
              </svg>
              <h2>{{ 'splash.backend_failed' | translate }}</h2>
            </div>
            <p class="error-desc">{{ 'splash.backend_error_desc' | translate }}</p>

            <div class="error-actions">
              <button class="btn-primary" type="button" (click)="retry.emit()">
                {{ 'splash.retry' | translate }}
              </button>
              <button class="btn-secondary" type="button" (click)="quit.emit()">
                {{ 'splash.quit' | translate }}
              </button>
            </div>

            <button class="details-toggle" type="button" [attr.aria-expanded]="showDetails" (click)="showDetails = !showDetails">
              {{ showDetails ? ('splash.hide_details' | translate) : ('splash.show_details' | translate) }}
            </button>

            <div class="tech-details" *ngIf="showDetails">
              <div class="tech-row" *ngIf="endpoint">
                <span>{{ 'splash.tech_endpoint' | translate }}</span>
                <code>{{ endpoint }}</code>
              </div>
              <div class="tech-row" *ngIf="latencyMs !== null">
                <span>{{ 'splash.tech_latency' | translate }}</span>
                <code>{{ latencyMs }} ms</code>
              </div>
              <div class="tech-row" *ngFor="let d of failedSteps; trackBy: trackByKey">
                <span>{{ d.label | translate }}</span>
                <code>{{ d.detail || (d.message ? (d.message | translate) : ('splash.step_failed' | translate)) }}</code>
              </div>
            </div>
          </div>
        </ng-container>

        <p class="outro-text" *ngIf="mode === 'outro'">{{ 'splash.closing' | translate }}</p>

        <footer class="splash-footer">
          <span>{{ 'entry.version_label' | translate }} {{ version }}</span>
          <span aria-hidden="true">·</span>
          <span>{{ (previewMode ? 'splash.mode_preview' : 'splash.mode_production') | translate }}</span>
        </footer>
      </div>
    </div>
  `,
  styles: [`
    .splash-screen {
      position: fixed;
      inset: 0;
      display: grid;
      place-items: center;
      padding: 24px;
      background: var(--smp-bg);
      color: var(--smp-text);
      font-family: var(--smp-font-family);
      z-index: 9999;
    }
    .splash-screen.outro {
      background: #0f172a;
      color: #f8fafc;
    }
    .splash-shell {
      width: min(440px, 100%);
      background: var(--smp-surface);
      border: 1px solid var(--smp-border);
      border-radius: 14px;
      padding: 36px 32px 24px;
      display: flex;
      flex-direction: column;
      gap: 24px;
    }
    .splash-screen.outro .splash-shell {
      background: #111827;
      border-color: rgba(255, 255, 255, 0.12);
    }
    .splash-brand {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .logo-img {
      width: 48px;
      height: 48px;
      object-fit: contain;
      flex-shrink: 0;
    }
    .brand-copy {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .brand-title {
      margin: 0;
      font-size: 1.35rem;
      font-weight: 700;
      letter-spacing: -0.025em;
      color: var(--smp-text);
      line-height: 1.2;
    }
    .splash-screen.outro .brand-title { color: #f8fafc; }
    .brand-sub {
      margin: 0;
      font-size: 0.82rem;
      font-weight: 500;
      color: var(--smp-text-secondary);
      line-height: 1.3;
    }
    .splash-screen.outro .brand-sub { color: #94a3b8; }

    .progress-block {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .progress-track {
      width: 100%;
      height: 4px;
      border-radius: 2px;
      background: var(--smp-border);
      overflow: hidden;
    }
    .progress-fill {
      height: 100%;
      background: var(--smp-primary);
      transition: width 260ms cubic-bezier(0.16, 1, 0.3, 1);
    }
    .progress-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      font-size: 0.8rem;
      color: var(--smp-text-secondary);
    }
    .progress-status {
      font-weight: 500;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .progress-pct {
      font-variant-numeric: tabular-nums;
      font-weight: 600;
      color: var(--smp-text);
      flex-shrink: 0;
    }

    .check-list {
      list-style: none;
      margin: 0;
      padding: 0;
      border-top: 1px solid var(--smp-border-soft);
    }
    .check-row {
      display: grid;
      grid-template-columns: 18px 1fr auto;
      align-items: center;
      gap: 10px;
      padding: 10px 0;
      border-bottom: 1px solid var(--smp-border-soft);
      font-size: 0.84rem;
      color: var(--smp-text-tertiary);
    }
    .check-row.is-ok { color: var(--smp-text); }
    .check-row.is-checking { color: var(--smp-primary); }
    .check-row.is-failed { color: var(--smp-danger); }
    .check-glyph {
      width: 16px;
      height: 16px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .check-row.is-ok .check-glyph { color: var(--smp-success); }
    .spinner-ring {
      width: 13px;
      height: 13px;
      border: 2px solid var(--smp-border);
      border-top-color: var(--smp-primary);
      border-radius: 50%;
      animation: smp-splash-spin 0.7s linear infinite;
    }
    .wait-dash {
      width: 8px;
      height: 2px;
      border-radius: 1px;
      background: var(--smp-border-strong);
    }
    .check-label { font-weight: 500; }
    .check-state {
      font-size: 0.76rem;
      font-weight: 500;
      color: var(--smp-text-tertiary);
      white-space: nowrap;
    }
    .check-row.is-ok .check-state { color: var(--smp-success-text, var(--smp-success)); }
    .check-row.is-checking .check-state { color: var(--smp-primary); }

    .error-panel {
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding-top: 4px;
      border-top: 1px solid var(--smp-border-soft);
    }
    .error-heading {
      display: flex;
      align-items: center;
      gap: 10px;
      color: var(--smp-danger);
    }
    .error-heading h2 {
      margin: 0;
      font-size: 1rem;
      font-weight: 700;
      color: var(--smp-text);
    }
    .error-desc {
      margin: 0;
      font-size: 0.85rem;
      line-height: 1.5;
      color: var(--smp-text-secondary);
    }
    .error-actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    .btn-primary, .btn-secondary {
      min-height: 40px;
      padding: 8px 16px;
      border-radius: 8px;
      font-family: inherit;
      font-size: 0.86rem;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: background 150ms cubic-bezier(0.16, 1, 0.3, 1), border-color 150ms cubic-bezier(0.16, 1, 0.3, 1);
    }
    .btn-primary {
      background: var(--smp-primary);
      color: #fff;
      border: 1px solid var(--smp-primary);
    }
    .btn-primary:hover { background: var(--smp-primary-hover); }
    .btn-secondary {
      background: var(--smp-surface);
      color: var(--smp-text);
      border: 1px solid var(--smp-border);
    }
    .btn-secondary:hover { background: var(--smp-surface-soft); border-color: var(--smp-border-strong); }
    .details-toggle {
      align-self: flex-start;
      background: none;
      border: 0;
      padding: 4px 0;
      font-family: inherit;
      font-size: 0.8rem;
      font-weight: 600;
      color: var(--smp-text-secondary);
      cursor: pointer;
      text-decoration: underline;
    }
    .details-toggle:hover { color: var(--smp-text); }
    .tech-details {
      background: var(--smp-surface-soft);
      border: 1px solid var(--smp-border);
      border-radius: 8px;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .tech-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 12px;
      font-size: 0.78rem;
      color: var(--smp-text-secondary);
    }
    .tech-row code {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-variant-numeric: tabular-nums;
      color: var(--smp-text);
      overflow-wrap: anywhere;
      text-align: end;
    }
    .outro-text {
      margin: 0;
      font-size: 0.9rem;
      color: #94a3b8;
    }
    .splash-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 0.75rem;
      color: var(--smp-text-tertiary);
      font-variant-numeric: tabular-nums;
      padding-top: 4px;
    }
    @keyframes smp-splash-spin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) {
      .progress-fill { transition: none; }
      .spinner-ring { animation: none; border-top-color: var(--smp-primary); opacity: 0.75; }
    }
  `],
  animations: [
    trigger('fadeIn', [
      transition(':enter', [style({ opacity: 0 }), animate('180ms ease-out', style({ opacity: 1 }))]),
      transition(':leave', [style({ opacity: 1 }), animate('160ms ease-out', style({ opacity: 0 }))]),
    ]),
  ],
})
export class SplashScreenComponent {
  readonly version = APP_VERSION;
  @Input() mode: 'intro' | 'outro' = 'intro';
  @Input() diagnostics: DiagnosticStep[] = [];
  @Input() endpoint = '';
  @Input() latencyMs: number | null = null;
  @Input() previewMode = false;
  @Output() retry = new EventEmitter<void>();
  @Output() quit = new EventEmitter<void>();

  showDetails = false;

  readonly trackByKey = (_i: number, d: DiagnosticStep) => d.key;

  get hasFailure(): boolean {
    return this.mode !== 'outro' && this.diagnostics.some((d) => d.state === 'FAILED');
  }

  get failedSteps(): DiagnosticStep[] {
    return this.diagnostics.filter((d) => d.state === 'FAILED');
  }

  get currentStepLabel(): string {
    const active = this.diagnostics.find((d) => d.state === 'CHECKING');
    if (active) return active.label;
    const waiting = this.diagnostics.find((d) => d.state === 'WAITING');
    if (waiting) return waiting.label;
    return 'splash.step_ok';
  }

  stateLabelKey(state: string): string {
    switch (state) {
      case 'OK': return 'splash.step_ok';
      case 'FAILED': return 'splash.step_failed';
      case 'CHECKING': return 'splash.step_checking';
      default: return 'splash.step_waiting';
    }
  }

  // Strictly real completion ratio — never reaches 100% until every step is OK
  get progressPct(): number {
    const steps = this.diagnostics;
    if (steps.length === 0) return 0;
    const done = steps.filter((s) => s.state === 'OK').length;
    return Math.round((done / steps.length) * 100);
  }
}
