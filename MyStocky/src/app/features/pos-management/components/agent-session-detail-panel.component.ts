import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  HostListener,
  Input,
  Output,
  inject,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { CurrencyService } from '../../../core/services/currency.service';
import { SmpEnumPipe } from '../../../shared/pipes/smp-enum.pipe';
import { SkeletonListComponent } from '../../../shared/ui/skeleton-list.component';
import { SmpButtonComponent } from '../../../shared/ui/smp-button.component';
import { StatusBadgeComponent, StatusTone } from '../../../shared/ui/status-badge.component';
import {
  AgentDailySession,
  AgentDailySessionDetail,
  AgentDailySessionEvent,
} from '../models/agent-daily-session.model';
import {
  SessionAnomalyCode,
  formatDateTimeLocal,
  formatSessionDuration,
  formatTimeLocal,
  sessionInitials,
  sessionStatusTone,
} from '../utils/agent-session-insights';

interface PaymentBreakdownRow {
  mode: string;
  count: number;
  amount: number;
  percent: number;
}

@Component({
  selector: 'app-agent-session-detail-panel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    RouterLink,
    TranslatePipe,
    SkeletonListComponent,
    SmpButtonComponent,
    StatusBadgeComponent,
    SmpEnumPipe,
  ],
  template: `
    <ng-container *ngIf="session as sel">
      <div
        class="drawer-backdrop"
        [class.force-overlay]="overlayMode === 'drawer'"
        (click)="close.emit()"
        aria-hidden="true"
      ></div>

      <aside
        class="detail-panel smp-card"
        [class.force-overlay]="overlayMode === 'drawer'"
        role="dialog"
        aria-modal="false"
        [attr.aria-label]="'pos_management.session_audit.detail.panel_title' | translate"
      >
        <header class="detail-header">
          <div class="detail-title-wrap">
            <span class="detail-eyebrow">{{ 'pos_management.session_audit.detail.panel_title' | translate }}</span>
            <h2 class="tabular">{{ sel.id || '—' }}</h2>
          </div>
          <button
            type="button"
            class="close-btn"
            [attr.aria-label]="'pos_management.session_audit.detail.close_aria' | translate"
            (click)="close.emit()"
          >
            ×
          </button>
        </header>

        <div class="detail-body">
          <!-- 1. Identification -->
          <section class="detail-section">
            <div class="section-label-row">
              <h3>{{ 'pos_management.session_audit.detail.identification' | translate }}</h3>
              <app-status-badge [label]="statusLabel(activeSession(sel).status)" [tone]="statusTone(activeSession(sel).status)" />
            </div>

            <div class="identity-card">
              <span class="avatar md" aria-hidden="true">{{ initials(activeSession(sel)) }}</span>
              <div class="agent-meta">
                <strong>{{ activeSession(sel).agentName || ('pos_management.session_audit.unassigned' | translate) }}</strong>
                <small class="tabular">{{ activeSession(sel).agentId || '—' }}</small>
              </div>
            </div>

            <dl class="kv-grid">
              <div>
                <dt>{{ 'pos_management.session_audit.table_ref' | translate }}</dt>
                <dd class="tabular">{{ sel.id || '—' }}</dd>
              </div>
              <div>
                <dt>{{ 'pos_management.session_audit.table_date' | translate }}</dt>
                <dd class="tabular">{{ activeSession(sel).sessionDate || '—' }}</dd>
              </div>
            </dl>

            <p class="anomaly-note" *ngIf="anomalies.includes('OVERLAP')" role="alert">
              {{ 'sessions_ui.calendar.anomaly_overlap_note' | translate }}
            </p>
            <p class="anomaly-note" *ngIf="anomalies.includes('INVALID_WINDOW')" role="alert">
              {{ 'sessions_ui.calendar.anomaly_window_note' | translate }}
            </p>

            <p class="immutable-note" *ngIf="activeSession(sel).status === 'CLOSED'" role="note">
              {{ 'pos_management.session_audit.detail.closed_immutable' | translate }}
            </p>
            <p class="legacy-note" *ngIf="activeSession(sel).legacySnapshot" role="note">
              {{ 'pos_management.session_audit.detail.legacy_notice' | translate }}
            </p>

            <div class="flag-row" *ngIf="activeSession(sel).autoClosed || activeSession(sel).cashStatus === 'SHORTAGE' || activeSession(sel).cashStatus === 'SURPLUS' || anomalies.includes('OVERLAP') || anomalies.includes('INVALID_WINDOW')">
              <app-status-badge *ngIf="anomalies.includes('OVERLAP')" [label]="'sessions_ui.calendar.badge_overlap' | translate" tone="danger" />
              <app-status-badge *ngIf="anomalies.includes('INVALID_WINDOW')" [label]="'sessions_ui.calendar.badge_invalid_window' | translate" tone="danger" />
              <app-status-badge *ngIf="activeSession(sel).autoClosed" [label]="'sessions_ui.badges.auto_closed' | translate" tone="warning" />
              <app-status-badge *ngIf="activeSession(sel).cashStatus === 'SHORTAGE'" [label]="'sessions_ui.badges.variance_shortage' | translate" tone="danger" />
              <app-status-badge *ngIf="activeSession(sel).cashStatus === 'SURPLUS'" [label]="'sessions_ui.badges.variance_surplus' | translate" tone="warning" />
            </div>
          </section>

          <!-- 2. Horaires -->
          <section class="detail-section">
            <h3>{{ 'pos_management.session_audit.detail.schedule' | translate }}</h3>
            <dl class="kv-grid three">
              <div>
                <dt>{{ 'pos_management.session_audit.table_start' | translate }}</dt>
                <dd class="tabular">{{ timeOrDash(activeSession(sel).openedAt || activeSession(sel).scheduledStart) }}</dd>
              </div>
              <div>
                <dt>{{ 'pos_management.session_audit.table_end' | translate }}</dt>
                <dd class="tabular">
                  {{ activeSession(sel).status === 'OPEN' && !activeSession(sel).closedAt
                    ? ('pos_management.session_audit.in_progress' | translate)
                    : timeOrDash(activeSession(sel).closedAt || activeSession(sel).scheduledEnd) }}
                </dd>
              </div>
              <div>
                <dt>{{ 'pos_management.session_audit.table_duration' | translate }}</dt>
                <dd class="tabular">{{ duration(activeSession(sel)) }}</dd>
              </div>
            </dl>
            <p class="note-line" *ngIf="activeSession(sel).closeNote">
              <strong>{{ 'pos_management.session_audit.detail.note' | translate }} :</strong> {{ activeSession(sel).closeNote }}
            </p>
            <p class="note-line" *ngIf="activeSession(sel).notes && !activeSession(sel).closeNote">
              <strong>{{ 'sessions_ui.schedule.notes' | translate }} :</strong> {{ activeSession(sel).notes }}
            </p>
          </section>

          <div class="detail-loading" *ngIf="loading">
            <app-skeleton-list [rows]="3" />
          </div>

          <div class="detail-error" *ngIf="!loading && error" role="alert">
            <p>{{ error }}</p>
            <button *ngIf="sel.id" smpButton variant="secondary" size="sm" type="button" (click)="retry.emit(sel.id!)">
              {{ 'error.retry_btn' | translate }}
            </button>
          </div>

          <ng-container *ngIf="!loading && !error">
            <!-- 3. Résumé commercial -->
            <section class="detail-section">
              <h3>{{ 'pos_management.session_audit.detail.sales_summary' | translate }}</h3>
              <dl class="kv-grid">
                <div>
                  <dt>{{ 'pos_management.session_audit.detail.sales_count' | translate }}</dt>
                  <dd class="tabular">{{ countOrDash(activeSession(sel).salesInvoiceCount, activeSession(sel).legacySnapshot) }}</dd>
                </div>
                <div>
                  <dt>{{ 'pos_management.session_audit.detail.total_amount' | translate }}</dt>
                  <dd class="tabular strong">{{ salesAmountOrDash(activeSession(sel)) }}</dd>
                </div>
                <div>
                  <dt>{{ 'pos_management.session_audit.detail.collected_amount' | translate }}</dt>
                  <dd class="tabular">{{ moneyOrDash(activeSession(sel).totalRevenue ?? detail?.totalCollected, activeSession(sel).legacySnapshot) }}</dd>
                </div>
                <div>
                  <dt>{{ 'pos_management.session_audit.detail.remaining_amount' | translate }}</dt>
                  <dd class="tabular">{{ moneyOrDash(activeSession(sel).remainingToCollect ?? detail?.remainingToCollect, activeSession(sel).legacySnapshot) }}</dd>
                </div>
              </dl>

              <div class="payment-breakdown" *ngIf="paymentBreakdown().length; else noPaymentsTpl">
                <span class="sub-label">{{ 'pos_management.session_audit.detail.payment_breakdown' | translate }}</span>
                <div class="pay-row" *ngFor="let row of paymentBreakdown(); trackBy: trackByMode">
                  <div class="pay-head">
                    <strong>{{ row.mode }}</strong>
                    <span class="tabular">{{ row.count }} · {{ money(row.amount) }}</span>
                  </div>
                  <div class="pay-track" aria-hidden="true">
                    <span class="pay-fill" [style.width.%]="row.percent"></span>
                  </div>
                </div>
              </div>
              <ng-template #noPaymentsTpl>
                <p class="empty-inline">{{ 'pos_management.session_audit.detail.no_payments' | translate }}</p>
              </ng-template>
            </section>

            <!-- 4. Factures associées -->
            <section class="detail-section">
              <div class="section-label-row">
                <h3>{{ 'pos_management.session_audit.detail.invoices_title' | translate }}</h3>
                <small class="tabular">{{ detail?.invoices?.totalElements ?? 0 }}</small>
              </div>

              <div class="item-list" *ngIf="detail?.invoices?.content?.length; else noInvoicesTpl">
                <article class="item-row" *ngFor="let inv of detail?.invoices?.content; trackBy: trackByIndex">
                  <div class="item-main">
                    <a *ngIf="inv.id; else invRefText" class="item-link tabular" [routerLink]="['/app/invoices/sale', inv.id]">
                      {{ inv.numeroFacture || inv.id }}
                    </a>
                    <ng-template #invRefText><strong class="tabular">{{ inv.numeroFacture || '—' }}</strong></ng-template>
                    <small class="tabular">
                      {{ dateTimeOrDash(inv.dateCreation) }}
                      <ng-container *ngIf="inv.statut"> · {{ inv.statut | smpEnum:'invoice_status' }}</ng-container>
                      <ng-container *ngIf="!inv.agentName || inv.origin === 'LEGACY'">
                        · <span class="unassigned-tag">{{ 'pos_management.session_audit.unassigned' | translate }}</span>
                      </ng-container>
                    </small>
                  </div>
                  <strong class="tabular item-amount">{{ money(inv.montantTTC) }}</strong>
                </article>
              </div>
              <ng-template #noInvoicesTpl>
                <p class="empty-inline">{{ 'pos_management.session_audit.detail.no_invoices' | translate }}</p>
              </ng-template>
            </section>

            <!-- 5. Historique chronologique -->
            <section class="detail-section">
              <div class="section-label-row">
                <h3>{{ 'pos_management.session_audit.detail.timeline_title' | translate }}</h3>
                <small class="tabular">{{ timelineEvents().length }}</small>
              </div>

              <ol class="timeline-list" *ngIf="timelineEvents().length; else noEventsTpl">
                <li class="timeline-item" *ngFor="let ev of timelineEvents(); trackBy: trackByIndex">
                  <span class="tl-dot" aria-hidden="true"></span>
                  <div class="tl-content">
                    <div class="tl-head">
                      <strong>{{ ev.label || ev.eventType || '—' }}</strong>
                      <time class="tabular">{{ timeOrDash(ev.timestamp) }}</time>
                    </div>
                    <small *ngIf="ev.details || ev.entityType">{{ ev.details || ev.entityType }}</small>
                    <span class="tl-amount tabular" *ngIf="ev.amount !== undefined && ev.amount !== null">{{ money(ev.amount) }}</span>
                  </div>
                </li>
              </ol>
              <ng-template #noEventsTpl>
                <p class="empty-inline">{{ 'pos_management.session_audit.detail.no_events' | translate }}</p>
              </ng-template>
            </section>
          </ng-container>
        </div>

        <footer class="detail-footer" *ngIf="sel.id">
          <a *ngIf="fullViewRoute" smpButton variant="primary" size="sm" [routerLink]="fullViewRoute">
            {{ 'pos_management.session_audit.detail.open_full_view' | translate }}
          </a>
          <button smpButton variant="secondary" size="sm" type="button" (click)="close.emit()">
            {{ 'pos_management.session_audit.detail.close_btn' | translate }}
          </button>
        </footer>
      </aside>
    </ng-container>
  `,
  styles: [`
    :host { display: contents; }

    .drawer-backdrop { display: none; }
    .drawer-backdrop.force-overlay {
      display: block;
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.36);
      z-index: 90;
    }

    .detail-panel {
      position: sticky;
      top: 14px;
      max-height: calc(100dvh - 84px);
      display: flex;
      flex-direction: column;
      padding: 0;
      overflow: hidden;
      min-width: 0;
    }

    .detail-panel.force-overlay {
      position: fixed;
      inset-block: 0;
      inset-inline-end: 0;
      top: 0;
      width: min(440px, 100vw);
      max-height: 100dvh;
      border-radius: 0;
      z-index: 100;
      box-shadow: var(--smp-shadow-xl);
    }

    .detail-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      padding: 14px 16px;
      border-bottom: 1px solid var(--smp-border);
    }
    .detail-title-wrap { display: grid; gap: 2px; min-width: 0; }
    .detail-eyebrow { font-size: 0.7rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--smp-muted); }
    .detail-header h2 { margin: 0; font-size: 1rem; font-weight: 800; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--smp-text); }

    .close-btn {
      width: 30px;
      height: 30px;
      border: 1px solid var(--smp-border);
      border-radius: 8px;
      background: var(--smp-surface-soft);
      color: var(--smp-text);
      font-size: 1.2rem;
      line-height: 1;
      cursor: pointer;
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }
    .close-btn:hover { background: var(--smp-muted-soft); }

    .detail-body {
      overflow-y: auto;
      padding: 14px 16px;
      display: grid;
      gap: 14px;
    }

    .detail-section {
      display: grid;
      gap: 9px;
      padding-bottom: 14px;
      border-bottom: 1px solid var(--smp-border-soft);
    }
    .detail-section:last-child { border-bottom: 0; padding-bottom: 0; }
    .detail-section h3 { margin: 0; font-size: 0.82rem; font-weight: 800; color: var(--smp-text); }

    .section-label-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
    }
    .section-label-row small { color: var(--smp-muted); font-size: 0.74rem; font-weight: 700; }

    .identity-card {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px;
      border-radius: 10px;
      border: 1px solid var(--smp-border);
      background: var(--smp-surface-soft);
    }
    .avatar.md {
      width: 40px;
      height: 40px;
      border-radius: 10px;
      display: grid;
      place-items: center;
      background: var(--smp-primary-soft);
      color: var(--smp-primary);
      font-size: 0.86rem;
      font-weight: 800;
      flex-shrink: 0;
    }
    .agent-meta { min-width: 0; display: grid; gap: 1px; }
    .agent-meta strong { font-size: 0.86rem; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--smp-text); }
    .agent-meta small { font-size: 0.72rem; color: var(--smp-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

    .kv-grid { margin: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
    .kv-grid.three { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .kv-grid div {
      padding: 8px 10px;
      border-radius: 9px;
      border: 1px solid var(--smp-border-soft);
      background: var(--smp-surface-soft);
      display: grid;
      gap: 2px;
      min-width: 0;
    }
    .kv-grid dt { font-size: 0.69rem; font-weight: 700; color: var(--smp-muted); }
    .kv-grid dd {
      margin: 0;
      font-size: 0.82rem;
      font-weight: 700;
      color: var(--smp-text);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .kv-grid dd.strong { color: var(--smp-primary); }

    .anomaly-note,
    .immutable-note,
    .legacy-note,
    .note-line {
      margin: 0;
      font-size: 0.76rem;
      line-height: 1.45;
      padding: 8px 10px;
      border-radius: 8px;
    }
    .anomaly-note {
      background: var(--smp-danger-soft);
      color: var(--smp-danger);
      border: 1px solid var(--smp-danger-border);
      font-weight: 600;
    }
    .immutable-note {
      background: var(--smp-muted-soft);
      color: var(--smp-text-secondary);
      border: 1px solid var(--smp-border);
    }
    .legacy-note {
      background: var(--smp-warning-soft);
      color: var(--smp-warning-text);
      border: 1px solid var(--smp-warning-border);
    }
    .note-line {
      background: var(--smp-surface-soft);
      color: var(--smp-text-secondary);
      border: 1px dashed var(--smp-border-strong);
    }

    .flag-row { display: flex; flex-wrap: wrap; gap: 6px; }

    .payment-breakdown { display: grid; gap: 7px; margin-top: 2px; }
    .sub-label { font-size: 0.72rem; font-weight: 700; color: var(--smp-muted); }
    .pay-row { display: grid; gap: 4px; }
    .pay-head { display: flex; justify-content: space-between; font-size: 0.78rem; gap: 8px; }
    .pay-head strong { font-weight: 700; color: var(--smp-text); }
    .pay-head span { color: var(--smp-text-secondary); }
    .pay-track { height: 6px; border-radius: 99px; background: var(--smp-muted-soft); overflow: hidden; }
    .pay-fill { display: block; height: 100%; border-radius: 99px; background: var(--smp-primary); }

    .item-list { display: grid; gap: 6px; }
    .item-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      padding: 9px 10px;
      border-radius: 9px;
      border: 1px solid var(--smp-border-soft);
      background: var(--smp-surface-soft);
    }
    .item-main { display: grid; gap: 2px; min-width: 0; }
    .item-link { color: var(--smp-primary); font-weight: 700; font-size: 0.82rem; text-decoration: none; }
    .item-link:hover { text-decoration: underline; }
    .item-main small { font-size: 0.72rem; color: var(--smp-muted); }
    .item-amount { font-size: 0.82rem; white-space: nowrap; color: var(--smp-text); }
    .unassigned-tag { color: var(--smp-warning-text); font-weight: 700; }

    .timeline-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
    .timeline-item { display: grid; grid-template-columns: 12px minmax(0, 1fr); gap: 9px; align-items: start; }
    .tl-dot { width: 9px; height: 9px; border-radius: 50%; margin-top: 5px; background: var(--smp-primary); }
    .tl-content { display: grid; gap: 2px; min-width: 0; }
    .tl-head { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; }
    .tl-head strong { font-size: 0.8rem; font-weight: 700; color: var(--smp-text); }
    .tl-head time { font-size: 0.72rem; color: var(--smp-muted); flex-shrink: 0; }
    .tl-content small { font-size: 0.73rem; color: var(--smp-text-secondary); }
    .tl-amount { font-size: 0.75rem; font-weight: 700; color: var(--smp-success-text); }

    .empty-inline {
      margin: 0;
      font-size: 0.78rem;
      color: var(--smp-muted);
      padding: 8px 10px;
      border-radius: 8px;
      background: var(--smp-surface-soft);
    }

    .detail-error {
      display: grid;
      gap: 8px;
      padding: 10px;
      border-radius: 9px;
      background: var(--smp-danger-soft);
      color: var(--smp-danger);
      font-size: 0.8rem;
      justify-items: start;
    }
    .detail-error p { margin: 0; }

    .detail-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      padding: 12px 16px;
      border-top: 1px solid var(--smp-border);
      background: var(--smp-surface);
    }

    .tabular { font-variant-numeric: tabular-nums; }

    @media (max-width: 1439px) {
      .drawer-backdrop {
        display: block;
        position: fixed;
        inset: 0;
        background: rgba(15, 23, 42, 0.36);
        z-index: 90;
      }

      .detail-panel {
        position: fixed;
        inset-block: 0;
        inset-inline-end: 0;
        top: 0;
        width: min(440px, 100vw);
        max-height: 100dvh;
        border-radius: 0;
        z-index: 100;
        box-shadow: var(--smp-shadow-xl);
      }
    }

    @media (max-width: 768px) {
      .kv-grid.three { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
  `],
})
export class AgentSessionDetailPanelComponent {
  private readonly translate = inject(TranslateService);
  private readonly currencySvc = inject(CurrencyService);

  @Input() session: AgentDailySession | null = null;
  @Input() detail: AgentDailySessionDetail | null = null;
  @Input() loading = false;
  @Input() error: string | null = null;
  @Input() anomalies: SessionAnomalyCode[] = [];
  @Input() fullViewRoute: string[] | null = null;
  @Input() overlayMode: 'auto' | 'drawer' = 'auto';

  @Output() close = new EventEmitter<void>();
  @Output() retry = new EventEmitter<string>();

  readonly trackByIndex = (i: number) => i;
  readonly trackByMode = (_i: number, row: PaymentBreakdownRow) => row.mode;

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.session) {
      this.close.emit();
    }
  }

  activeSession(fallback: AgentDailySession): AgentDailySession {
    return this.detail?.session ?? fallback;
  }

  initials(session: AgentDailySession): string {
    return sessionInitials(session);
  }

  money(value?: number | null): string {
    return this.currencySvc.format(value);
  }

  moneyOrDash(value?: number | null, legacy?: boolean): string {
    if (value === undefined || value === null) return legacy ? 'N/D' : '—';
    return this.currencySvc.format(value);
  }

  salesAmountOrDash(session: AgentDailySession): string {
    const val = session.totalRevenue ?? session.totalSalesAmount ?? this.detail?.totalSold;
    return this.moneyOrDash(val, session.legacySnapshot);
  }

  countOrDash(value?: number | null, legacy?: boolean): string {
    if (value === undefined || value === null) return legacy ? 'N/D' : '—';
    return Number(value).toLocaleString(this.currencySvc.locale(), { maximumFractionDigits: 0 });
  }

  timeOrDash(value?: string | null): string {
    return formatTimeLocal(value, this.currencySvc.locale());
  }

  dateTimeOrDash(value?: string | null): string {
    return formatDateTimeLocal(value, this.currencySvc.locale());
  }

  duration(session: AgentDailySession): string {
    return formatSessionDuration(session, this.detail?.durationMinutes);
  }

  statusLabel(status?: string): string {
    const normalized = (status || '').toLowerCase();
    if (normalized === 'open' || normalized === 'closed' || normalized === 'suspended') {
      return this.translate.instant(`pos_management.session_audit.status_${normalized}`);
    }
    if (normalized === 'scheduled' || normalized === 'cancelled') {
      return this.translate.instant(`sessions_ui.status.${normalized.toUpperCase()}`);
    }
    return status || '—';
  }

  statusTone(status?: string): StatusTone {
    return sessionStatusTone(status);
  }

  paymentBreakdown(): PaymentBreakdownRow[] {
    const payments = this.detail?.payments?.content ?? [];
    if (!payments.length) return [];
    const grouped = new Map<string, { count: number; amount: number }>();
    let total = 0;
    for (const p of payments) {
      const mode = (p.modePaiement || this.translate.instant('pos_management.session_audit.unassigned')).toUpperCase();
      const amount = Number(p.montant ?? 0);
      total += amount;
      const cur = grouped.get(mode) ?? { count: 0, amount: 0 };
      cur.count += 1;
      cur.amount += amount;
      grouped.set(mode, cur);
    }
    return Array.from(grouped.entries())
      .map(([mode, stats]) => ({
        mode,
        count: stats.count,
        amount: stats.amount,
        percent: total > 0 ? Math.max(4, Math.round((stats.amount / total) * 100)) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);
  }

  timelineEvents(): AgentDailySessionEvent[] {
    const data = this.detail;
    if (!data) return [];
    const ext = (data as AgentDailySessionDetail & { auditEvents?: AgentDailySessionEvent[] }).auditEvents;
    const raw = Array.isArray(ext) && ext.length ? ext : (data.activity?.content ?? []);
    return [...raw].sort((a, b) => String(a.timestamp || '').localeCompare(String(b.timestamp || '')));
  }
}
