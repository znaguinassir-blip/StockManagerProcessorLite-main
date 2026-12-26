import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { catchError, finalize, of } from 'rxjs';
import { EMPTY_PAGE, PagedResponse } from '../../../core/models/paged-response.model';
import { AuthSessionService } from '../../../core/services/auth-session.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { EmptyStateComponent } from '../../../shared/ui/empty-state.component';
import { ErrorStateComponent } from '../../../shared/ui/error-state.component';
import { PageHeaderComponent } from '../../../shared/ui/page-header.component';
import { SkeletonListComponent } from '../../../shared/ui/skeleton-list.component';
import { SmpButtonComponent } from '../../../shared/ui/smp-button.component';
import { SmpPaginationComponent } from '../../../shared/ui/smp-pagination.component';
import { StatusBadgeComponent, StatusTone } from '../../../shared/ui/status-badge.component';
import { AgentSessionDetailPanelComponent } from '../components/agent-session-detail-panel.component';
import { AgentDailySessionRepository } from '../data/agent-daily-session.repository';
import {
  AgentDailySession,
  AgentDailySessionDetail,
  AgentDailySessionFilter,
  AgentPresenceSummary,
  AgentSessionsSummary,
} from '../models/agent-daily-session.model';
import {
  SessionAnomalyCode,
  detectSessionAnomalies,
  formatSessionDuration,
  formatTimeLocal,
  sessionInitials,
  sessionStatusTone,
} from '../utils/agent-session-insights';

type StatusQuickTab = '' | 'OPEN' | 'CLOSED';

@Component({
  selector: 'app-agent-sessions-audit-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    TranslatePipe,
    PageHeaderComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    SkeletonListComponent,
    SmpButtonComponent,
    SmpPaginationComponent,
    StatusBadgeComponent,
    AgentSessionDetailPanelComponent,
  ],
  template: `
    <div class="supervision-root">
      <!-- Compact Header -->
      <app-page-header
        [eyebrow]="'pos_management.session_audit.eyebrow' | translate"
        [title]="'pos_management.session_audit.title' | translate"
        [description]="'pos_management.session_audit.description' | translate"
      >
        <a smpButton variant="secondary" size="sm" routerLink="/app/sessions">
          {{ 'sessions_ui.workspace.tab_calendar' | translate }}
        </a>
        <a *ngIf="authSession.role() === 'ADMIN'" smpButton variant="secondary" size="sm" routerLink="/app/sessions/by-agent">
          {{ 'sessions_ui.workspace.tab_by_agent' | translate }}
        </a>
        <button
          smpButton
          variant="secondary"
          size="sm"
          type="button"
          [loading]="loading()"
          (click)="refreshAll()"
        >
          {{ 'pos_management.session_audit.refresh_btn' | translate }}
        </button>
      </app-page-header>

      <!-- Level 1: 4 Clean Pagination-Independent KPIs -->
      <section class="kpi-strip" [attr.aria-label]="'pos_management.session_audit.kpi_region_aria' | translate">
        <article class="kpi-box tone-primary">
          <span class="kpi-label">{{ 'pos_management.session_audit.kpi_active_agents' | translate }}</span>
          <strong class="kpi-value tabular">{{ kpiActiveAgents() }}</strong>
          <small class="kpi-hint">{{ 'pos_management.session_audit.kpi_active_agents_hint' | translate }}</small>
        </article>
        <article class="kpi-box tone-success">
          <span class="kpi-label">{{ 'pos_management.session_audit.kpi_open_sessions' | translate }}</span>
          <strong class="kpi-value tabular">{{ kpiOpenSessions() }}</strong>
          <small class="kpi-hint">{{ 'pos_management.session_audit.kpi_open_hint' | translate }}</small>
        </article>
        <article class="kpi-box tone-neutral">
          <span class="kpi-label">{{ 'pos_management.session_audit.kpi_closed_sessions' | translate }}</span>
          <strong class="kpi-value tabular">{{ kpiClosedSessions() }}</strong>
          <small class="kpi-hint">{{ 'pos_management.session_audit.kpi_closed_hint' | translate }}</small>
        </article>
        <article class="kpi-box tone-violet">
          <span class="kpi-label">{{ 'pos_management.session_audit.kpi_total_sales' | translate }}</span>
          <strong class="kpi-value tabular">{{ kpiTotalSales() }}</strong>
          <small class="kpi-hint">{{ kpiSalesScopeHint() }}</small>
        </article>
      </section>

      <!-- Compact Filters Toolbar -->
      <section class="smp-card filter-bar" [attr.aria-label]="'pos_management.session_audit.filter_pill' | translate">
        <div class="filter-row">
          <div class="search-wrap">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <circle cx="11" cy="11" r="7"></circle>
              <path d="M20 20l-3.5-3.5"></path>
            </svg>
            <input
              type="search"
              [(ngModel)]="filter.agentId"
              name="agentId"
              [placeholder]="'pos_management.session_audit.search_agent_ph' | translate"
              [attr.aria-label]="'pos_management.session_audit.agent_label' | translate"
              (keyup.enter)="load(0)"
            />
          </div>

          <select
            class="ctrl"
            [(ngModel)]="filter.period"
            name="period"
            [attr.aria-label]="'pos_management.session_audit.period_label' | translate"
            (ngModelChange)="onPeriodChange()"
          >
            <option value="ALL">{{ 'pos_management.session_audit.period_all_dates' | translate }}</option>
            <option value="TODAY">{{ 'pos_management.session_audit.period_today' | translate }}</option>
            <option value="WEEK">{{ 'pos_management.session_audit.period_week' | translate }}</option>
            <option value="MONTH">{{ 'pos_management.session_audit.period_month' | translate }}</option>
            <option value="YEAR">{{ 'pos_management.session_audit.period_year' | translate }}</option>
            <option value="CUSTOM">{{ 'pos_management.session_audit.period_custom' | translate }}</option>
          </select>

          <div class="status-seg" role="tablist" [attr.aria-label]="'pos_management.session_audit.cycle_label' | translate">
            <button
              type="button"
              role="tab"
              class="seg-btn"
              [attr.aria-selected]="filter.status === ''"
              [class.active]="filter.status === ''"
              (click)="setQuickStatus('')"
            >
              {{ 'pos_management.session_audit.status_all' | translate }}
            </button>
            <button
              type="button"
              role="tab"
              class="seg-btn"
              [attr.aria-selected]="filter.status === 'OPEN'"
              [class.active]="filter.status === 'OPEN'"
              (click)="setQuickStatus('OPEN')"
            >
              {{ 'pos_management.session_audit.status_open_plural' | translate }}
            </button>
            <button
              type="button"
              role="tab"
              class="seg-btn"
              [attr.aria-selected]="filter.status === 'CLOSED'"
              [class.active]="filter.status === 'CLOSED'"
              (click)="setQuickStatus('CLOSED')"
            >
              {{ 'pos_management.session_audit.status_closed_plural' | translate }}
            </button>
          </div>

          <div class="filter-actions">
            <button
              type="button"
              class="toggle-adv"
              [attr.aria-expanded]="showAdvanced()"
              (click)="showAdvanced.set(!showAdvanced())"
            >
              {{ 'pos_management.session_audit.more_filters' | translate }}
            </button>
            <button
              *ngIf="hasActiveFilters()"
              smpButton
              variant="secondary"
              size="sm"
              type="button"
              (click)="resetFilters()"
            >
              {{ 'pos_management.session_audit.reset_btn' | translate }}
            </button>
            <button smpButton variant="primary" size="sm" type="button" (click)="load(0)">
              {{ 'pos_management.session_audit.apply_btn' | translate }}
            </button>
          </div>
        </div>

        <div class="advanced-row" *ngIf="showAdvanced() || filter.period === 'CUSTOM'">
          <label *ngIf="filter.period === 'CUSTOM'">
            <span>{{ 'pos_management.session_audit.date_from' | translate }}</span>
            <input type="date" class="ctrl" [(ngModel)]="filter.dateFrom" name="dateFrom" />
          </label>
          <label *ngIf="filter.period === 'CUSTOM'">
            <span>{{ 'pos_management.session_audit.date_to' | translate }}</span>
            <input type="date" class="ctrl" [(ngModel)]="filter.dateTo" name="dateTo" />
          </label>
          <label *ngIf="showAdvanced()">
            <span>{{ 'pos_management.session_audit.cycle_label' | translate }}</span>
            <select class="ctrl" [(ngModel)]="filter.status" name="statusAdvanced">
              <option value="">{{ 'pos_management.session_audit.status_all' | translate }}</option>
              <option value="OPEN">{{ 'pos_management.session_audit.status_open' | translate }}</option>
              <option value="SCHEDULED">{{ 'sessions_ui.status.SCHEDULED' | translate }}</option>
              <option value="CLOSED">{{ 'pos_management.session_audit.status_closed' | translate }}</option>
              <option value="CANCELLED">{{ 'sessions_ui.status.CANCELLED' | translate }}</option>
            </select>
          </label>
          <label *ngIf="showAdvanced()">
            <span>{{ 'pos_management.session_audit.presence_label' | translate }}</span>
            <select class="ctrl" [(ngModel)]="filter.presenceStatus" name="presenceStatus">
              <option value="">{{ 'pos_management.session_audit.status_all' | translate }}</option>
              <option value="PRESENT">{{ 'pos_management.session_audit.presence_present' | translate }}</option>
              <option value="ABSENT">{{ 'pos_management.session_audit.presence_absent' | translate }}</option>
              <option value="SUSPENDED">{{ 'pos_management.session_audit.presence_suspended' | translate }}</option>
              <option value="DISABLED">{{ 'pos_management.session_audit.presence_disabled' | translate }}</option>
            </select>
          </label>
        </div>
      </section>

      <!-- Workspace Layout: Table + Shared Detail Side Panel -->
      <div class="workspace-grid" [class.has-selection]="!!selectedSession()">
        <div class="table-column">
          <app-skeleton-list *ngIf="loading()" [rows]="6" />

          <app-error-state
            *ngIf="!loading() && error()"
            [title]="'pos_management.session_audit.error_title' | translate"
            [description]="error()!"
            (retry)="load(page().page)"
          />

          <section class="smp-card table-card" *ngIf="!loading() && !error() && page().content.length; else emptyTpl">
            <header class="table-head">
              <div>
                <h2>{{ 'pos_management.session_audit.section_sessions' | translate }}</h2>
                <small class="tabular">
                  {{ 'pos_management.session_audit.results_count' | translate:{ count: page().totalElements } }}
                </small>
              </div>
              <small class="readonly-hint">{{ 'pos_management.session_audit.readonly_notice' | translate }}</small>
            </header>

            <!-- Desktop / Tablet Semantic Table -->
            <div class="table-scroll">
              <table class="sessions-table">
                <thead>
                  <tr>
                    <th scope="col">{{ 'pos_management.session_audit.table_agent' | translate }}</th>
                    <th scope="col" class="col-ref">{{ 'pos_management.session_audit.table_ref' | translate }}</th>
                    <th scope="col">{{ 'pos_management.session_audit.table_date' | translate }}</th>
                    <th scope="col">{{ 'pos_management.session_audit.table_start' | translate }}</th>
                    <th scope="col" class="col-end">{{ 'pos_management.session_audit.table_end' | translate }}</th>
                    <th scope="col">{{ 'pos_management.session_audit.table_duration' | translate }}</th>
                    <th scope="col" class="num col-count">{{ 'pos_management.session_audit.table_sales_count' | translate }}</th>
                    <th scope="col" class="num">{{ 'pos_management.session_audit.table_amount' | translate }}</th>
                    <th scope="col">{{ 'pos_management.session_audit.table_status' | translate }}</th>
                    <th scope="col" class="end">{{ 'pos_management.session_audit.table_action' | translate }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    *ngFor="let session of page().content; trackBy: trackBySession"
                    class="session-row"
                    [class.is-selected]="selectedSession()?.id === session.id"
                    tabindex="0"
                    (click)="selectSession(session)"
                    (keydown.enter)="selectSession(session)"
                    (keydown.space)="$event.preventDefault(); selectSession(session)"
                  >
                    <td>
                      <div class="agent-cell">
                        <span class="avatar" aria-hidden="true">{{ initials(session) }}</span>
                        <div class="agent-meta">
                          <strong>{{ session.agentName || ('pos_management.session_audit.unassigned' | translate) }}</strong>
                          <small *ngIf="session.agentId">{{ session.agentId }}</small>
                        </div>
                      </div>
                    </td>
                    <td class="col-ref tabular">
                      <span class="ref-code">{{ session.id || '—' }}</span>
                    </td>
                    <td class="tabular">{{ session.sessionDate || '—' }}</td>
                    <td class="tabular">{{ timeOrDash(session.openedAt || session.scheduledStart) }}</td>
                    <td class="col-end tabular">{{ session.status === 'OPEN' ? ('pos_management.session_audit.in_progress' | translate) : timeOrDash(session.closedAt || session.scheduledEnd) }}</td>
                    <td class="tabular">{{ formatDuration(session) }}</td>
                    <td class="num col-count tabular">{{ countOrDash(session.salesInvoiceCount, session.legacySnapshot) }}</td>
                    <td class="num tabular amount-cell">{{ salesAmountOrDash(session) }}</td>
                    <td>
                      <div class="status-cell">
                        <app-status-badge [label]="statusLabel(session.status)" [tone]="statusTone(session.status)" />
                        <app-status-badge
                          *ngIf="hasAnomaly(session.id, 'OVERLAP')"
                          [label]="'sessions_ui.calendar.badge_overlap' | translate"
                          tone="danger"
                          [showIndicator]="false"
                        />
                        <app-status-badge
                          *ngIf="hasAnomaly(session.id, 'INVALID_WINDOW')"
                          [label]="'sessions_ui.calendar.badge_invalid_window' | translate"
                          tone="danger"
                          [showIndicator]="false"
                        />
                        <app-status-badge
                          *ngIf="session.autoClosed"
                          [label]="'sessions_ui.badges.auto_closed' | translate"
                          tone="warning"
                          [showIndicator]="false"
                        />
                        <app-status-badge
                          *ngIf="session.cashStatus === 'SHORTAGE'"
                          [label]="'sessions_ui.badges.variance_shortage' | translate"
                          tone="danger"
                          [showIndicator]="false"
                        />
                        <app-status-badge
                          *ngIf="session.cashStatus === 'SURPLUS'"
                          [label]="'sessions_ui.badges.variance_surplus' | translate"
                          tone="warning"
                          [showIndicator]="false"
                        />
                        <app-status-badge
                          *ngIf="session.legacySnapshot"
                          [label]="'sessions_ui.badges.legacy_partial' | translate"
                          tone="secondary"
                          [showIndicator]="false"
                        />
                      </div>
                    </td>
                    <td class="end" (click)="$event.stopPropagation()">
                      <button
                        type="button"
                        class="inspect-btn"
                        [attr.aria-label]="'pos_management.session_audit.inspect_aria' | translate:{ ref: session.id || '' }"
                        (click)="selectSession(session)"
                      >
                        {{ 'pos_management.session_audit.table_details' | translate }}
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <!-- Mobile Compact Card List -->
            <div class="mobile-list">
              <article
                *ngFor="let session of page().content; trackBy: trackBySession"
                class="mobile-card"
                [class.is-selected]="selectedSession()?.id === session.id"
                (click)="selectSession(session)"
              >
                <div class="mobile-top">
                  <div class="agent-cell">
                    <span class="avatar sm" aria-hidden="true">{{ initials(session) }}</span>
                    <div class="agent-meta">
                      <strong>{{ session.agentName || ('pos_management.session_audit.unassigned' | translate) }}</strong>
                      <small class="tabular">{{ session.id || '—' }} · {{ session.sessionDate || '—' }}</small>
                    </div>
                  </div>
                  <app-status-badge [label]="statusLabel(session.status)" [tone]="statusTone(session.status)" />
                </div>
                <div class="mobile-mid tabular">
                  <span>{{ timeOrDash(session.openedAt || session.scheduledStart) }} → {{ session.status === 'OPEN' ? ('pos_management.session_audit.in_progress' | translate) : timeOrDash(session.closedAt || session.scheduledEnd) }}</span>
                  <span>{{ formatDuration(session) }}</span>
                </div>
                <div class="mobile-bot tabular">
                  <small>{{ countOrDash(session.salesInvoiceCount, session.legacySnapshot) }} {{ 'pos_management.session_audit.sales_short' | translate }}</small>
                  <strong>{{ salesAmountOrDash(session) }}</strong>
                </div>
              </article>
            </div>

            <app-smp-pagination
              [page]="page().page"
              [totalPages]="page().totalPages"
              [totalElements]="page().totalElements"
              [pageSize]="pageSize()"
              [pageSizeOptions]="[10, 20, 50]"
              [showWhenSinglePage]="true"
              [loading]="loading()"
              (pageChange)="load($event)"
              (pageSizeChange)="onPageSizeChange($event)"
            />
          </section>

          <ng-template #emptyTpl>
            <app-empty-state
              *ngIf="!loading() && !error()"
              icon="SE"
              [title]="'pos_management.session_audit.empty_title' | translate"
              [description]="'pos_management.session_audit.empty_desc' | translate"
            />
          </ng-template>
        </div>

        <!-- Level 2: Shared Detail Side Panel / Drawer -->
        <app-agent-session-detail-panel
          *ngIf="selectedSession() as sel"
          [session]="sel"
          [detail]="detail()"
          [loading]="detailLoading()"
          [error]="detailError()"
          [anomalies]="sessionAnomalies(sel.id)"
          [fullViewRoute]="sel.id ? detailRoute(sel.id) : null"
          overlayMode="auto"
          (close)="closeDetail()"
          (retry)="loadDetail($event)"
        />
      </div>
    </div>
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .supervision-root { display: grid; gap: 14px; min-width: 0; }

    /* Level 1 KPIs */
    .kpi-strip { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
    .kpi-box {
      position: relative;
      overflow: hidden;
      display: grid;
      gap: 4px;
      padding: 14px 16px;
      border-radius: 12px;
      border: 1px solid var(--smp-border);
      background: var(--smp-surface);
      box-shadow: var(--smp-shadow-sm);
    }
    .kpi-box::before {
      content: '';
      position: absolute;
      inset-block: 0;
      inset-inline-start: 0;
      width: 4px;
      background: var(--smp-primary);
    }
    .kpi-box.tone-success::before { background: var(--smp-success); }
    .kpi-box.tone-neutral::before { background: var(--smp-text-tertiary); }
    .kpi-box.tone-violet::before { background: var(--smp-violet); }
    .kpi-label { font-size: 0.78rem; font-weight: 700; color: var(--smp-text-secondary); }
    .kpi-value { font-size: clamp(1.35rem, 2.2vw, 1.85rem); font-weight: 800; letter-spacing: -0.03em; line-height: 1.1; color: var(--smp-text); }
    .kpi-hint { font-size: 0.74rem; color: var(--smp-muted); }

    /* Filter Bar */
    .filter-bar { padding: 12px 14px; display: grid; gap: 10px; min-width: 0; }
    .filter-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; min-width: 0; }
    .search-wrap { position: relative; display: flex; align-items: center; flex: 1 1 220px; min-width: 180px; }
    .search-wrap svg { position: absolute; inset-inline-start: 11px; color: var(--smp-muted); pointer-events: none; }
    .search-wrap input {
      width: 100%;
      height: 36px;
      padding-block: 0;
      padding-inline-start: 34px;
      padding-inline-end: 10px;
      border: 1px solid var(--smp-border);
      border-radius: 9px;
      background: var(--smp-surface-soft);
      color: var(--smp-text);
      font: inherit;
      font-size: 0.84rem;
      outline: 0;
      box-sizing: border-box;
    }
    .ctrl {
      height: 36px;
      padding-inline: 10px;
      border: 1px solid var(--smp-border);
      border-radius: 9px;
      background: var(--smp-surface-soft);
      color: var(--smp-text);
      font: inherit;
      font-size: 0.84rem;
      font-weight: 600;
      outline: 0;
      box-sizing: border-box;
    }
    .search-wrap input:focus, .ctrl:focus { border-color: var(--smp-primary); box-shadow: 0 0 0 3px var(--smp-primary-alpha); }

    .status-seg {
      display: inline-flex;
      padding: 3px;
      gap: 2px;
      border-radius: 9px;
      border: 1px solid var(--smp-border);
      background: var(--smp-surface-soft);
    }
    .seg-btn {
      border: 0;
      background: transparent;
      color: var(--smp-text-secondary);
      font: inherit;
      font-size: 0.8rem;
      font-weight: 700;
      padding: 6px 11px;
      border-radius: 7px;
      cursor: pointer;
      white-space: nowrap;
      transition: background var(--smp-transition-fast), color var(--smp-transition-fast);
    }
    .seg-btn:hover { color: var(--smp-text); }
    .seg-btn.active { background: var(--smp-surface); color: var(--smp-primary); box-shadow: var(--smp-shadow-sm); }

    .filter-actions { display: flex; align-items: center; gap: 8px; margin-inline-start: auto; }
    .toggle-adv {
      border: 0;
      background: transparent;
      color: var(--smp-text-secondary);
      font: inherit;
      font-size: 0.8rem;
      font-weight: 600;
      cursor: pointer;
      padding: 6px 8px;
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    .toggle-adv:hover { color: var(--smp-primary); }

    .advanced-row { display: flex; flex-wrap: wrap; gap: 12px; padding-top: 10px; border-top: 1px solid var(--smp-border-soft); }
    .advanced-row label { display: grid; gap: 5px; min-width: 160px; font-size: 0.76rem; font-weight: 700; color: var(--smp-muted); }

    /* Master-Detail Grid */
    .workspace-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; align-items: start; min-width: 0; }
    .workspace-grid.has-selection { grid-template-columns: minmax(0, 1fr) 410px; }
    .table-column { min-width: 0; display: grid; gap: 12px; }
    .table-card { padding: 14px 16px; display: grid; gap: 12px; min-width: 0; }
    .table-head { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 8px 14px; }
    .table-head h2 { margin: 0; font-size: 1rem; font-weight: 800; letter-spacing: -0.02em; }
    .table-head small { color: var(--smp-muted); }
    .readonly-hint { font-size: 0.76rem; }

    /* Table */
    .table-scroll { overflow-x: auto; min-width: 0; }
    .sessions-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 0.84rem; }
    .sessions-table thead th {
      text-align: start;
      font-size: 0.72rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--smp-muted);
      padding: 8px 10px;
      border-bottom: 1px solid var(--smp-border);
      white-space: nowrap;
    }
    .sessions-table th.num, .sessions-table td.num, .sessions-table th.end, .sessions-table td.end { text-align: end; }
    .session-row { cursor: pointer; transition: background var(--smp-transition-fast); }
    .session-row td {
      padding: 10px;
      border-bottom: 1px solid var(--smp-border-soft);
      vertical-align: middle;
      color: var(--smp-text);
      white-space: nowrap;
    }
    .session-row:hover td { background: var(--smp-surface-soft); }
    .session-row.is-selected td { background: var(--smp-primary-soft); }
    .session-row:focus-visible { outline: 2px solid var(--smp-primary); outline-offset: -2px; }

    .agent-cell { display: flex; align-items: center; gap: 9px; min-width: 0; }
    .avatar {
      width: 34px;
      height: 34px;
      border-radius: 10px;
      display: grid;
      place-items: center;
      background: var(--smp-primary-soft);
      color: var(--smp-primary);
      font-size: 0.74rem;
      font-weight: 800;
      flex-shrink: 0;
    }
    .avatar.sm { width: 30px; height: 30px; font-size: 0.7rem; }
    .agent-meta { min-width: 0; display: grid; gap: 1px; }
    .agent-meta strong { font-size: 0.84rem; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .agent-meta small { font-size: 0.72rem; color: var(--smp-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ref-code { font-size: 0.78rem; font-weight: 600; color: var(--smp-text-secondary); }
    .amount-cell { font-weight: 800; }
    .status-cell { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; }

    .inspect-btn {
      border: 1px solid var(--smp-border);
      background: var(--smp-surface);
      color: var(--smp-primary);
      font: inherit;
      font-size: 0.78rem;
      font-weight: 700;
      padding: 5px 10px;
      border-radius: 7px;
      cursor: pointer;
    }
    .inspect-btn:hover { border-color: var(--smp-primary); background: var(--smp-primary-soft); }

    /* Mobile List */
    .mobile-list { display: none; gap: 8px; }
    .mobile-card {
      border: 1px solid var(--smp-border);
      border-radius: 12px;
      background: var(--smp-surface-soft);
      padding: 12px;
      display: grid;
      gap: 8px;
      cursor: pointer;
    }
    .mobile-card.is-selected { border-color: var(--smp-primary); background: var(--smp-primary-soft); }
    .mobile-top, .mobile-mid, .mobile-bot { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .mobile-mid { font-size: 0.78rem; color: var(--smp-text-secondary); }
    .mobile-bot small { color: var(--smp-muted); font-size: 0.76rem; }
    .mobile-bot strong { font-size: 0.92rem; }

    .tabular { font-variant-numeric: tabular-nums; }

    @media (max-width: 1439px) {
      .workspace-grid.has-selection { grid-template-columns: minmax(0, 1fr); }
    }
    @media (max-width: 1280px) {
      .col-ref, .col-end, .col-count { display: none; }
    }
    @media (max-width: 1024px) {
      .kpi-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .filter-actions { margin-inline-start: 0; width: 100%; justify-content: flex-end; }
    }
    @media (max-width: 768px) {
      .table-scroll { display: none; }
      .mobile-list { display: grid; }
      .kpi-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
      .kpi-box { padding: 11px 12px; }
      .status-seg { width: 100%; }
      .seg-btn { flex: 1; text-align: center; }
    }
    @media (max-width: 420px) {
      .kpi-strip { grid-template-columns: minmax(0, 1fr); }
    }
  `],
})
export class AgentSessionsAuditPage implements OnInit {
  private readonly repository = inject(AgentDailySessionRepository);
  readonly authSession = inject(AuthSessionService);
  private readonly translate = inject(TranslateService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  readonly currencySvc = inject(CurrencyService);

  readonly trackBySession = (i: number, s: AgentDailySession) => s.id || `${s.agentId}-${s.sessionDate}-${i}`;

  readonly page = signal<PagedResponse<AgentDailySession>>(EMPTY_PAGE as PagedResponse<AgentDailySession>);
  readonly pageSize = signal(10);
  readonly summary = signal<(AgentSessionsSummary & { activeAgents?: number }) | null>(null);
  readonly presenceSummary = signal<AgentPresenceSummary | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly showAdvanced = signal(false);

  // Side detail panel state
  readonly selectedSession = signal<AgentDailySession | null>(null);
  readonly detail = signal<AgentDailySessionDetail | null>(null);
  readonly detailLoading = signal(false);
  readonly detailError = signal<string | null>(null);

  filter: AgentDailySessionFilter = {
    period: 'ALL',
    status: '',
    presenceStatus: '',
    agentId: '',
    dateFrom: '',
    dateTo: '',
  };

  readonly anomalyResult = computed(() => detectSessionAnomalies(this.page().content));

  // Pagination-independent KPIs: prefer server-computed summary/presenceSummary.
  readonly kpiActiveAgents = computed(() => {
    const p = this.presenceSummary();
    if (p && typeof p.activeAgents === 'number') return String(p.activeAgents);
    const s = this.summary();
    if (s && typeof s.activeAgents === 'number') return String(s.activeAgents);
    if (s && typeof s.present === 'number') return String(s.present);
    const pg = this.page();
    if (pg.totalPages <= 1 && pg.content.length) {
      return String(new Set(pg.content.filter((r) => r.agentId).map((r) => r.agentId)).size);
    }
    return '—';
  });

  readonly kpiOpenSessions = computed(() => {
    const s = this.summary();
    if (s && typeof s.open === 'number') return String(s.open);
    const pg = this.page();
    if (pg.totalPages <= 1) return String(pg.content.filter((r) => r.status === 'OPEN').length);
    return '—';
  });

  readonly kpiClosedSessions = computed(() => {
    const s = this.summary();
    if (s && typeof s.closed === 'number') return String(s.closed);
    const pg = this.page();
    if (pg.totalPages <= 1) return String(pg.content.filter((r) => r.status === 'CLOSED').length);
    return '—';
  });

  readonly kpiTotalSales = computed(() => {
    const s = this.summary();
    if (s && typeof s.totalRevenue === 'number') return this.money(s.totalRevenue);
    const pg = this.page();
    if (pg.totalPages <= 1 && pg.content.length) {
      const numericValues = pg.content
        .map((r) => r.totalRevenue ?? r.totalSalesAmount)
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      if (!numericValues.length) return '—';
      return this.money(numericValues.reduce((acc, v) => acc + v, 0));
    }
    return '—';
  });

  readonly kpiSalesScopeHint = computed(() => {
    return this.summary()
      ? this.translate.instant('pos_management.session_audit.kpi_global_hint')
      : this.translate.instant('pos_management.session_audit.kpi_unavailable_hint');
  });

  ngOnInit(): void {
    this.translate.onLangChange
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.cdr.detectChanges());
    this.refreshAll();
  }

  refreshAll(): void {
    this.load(this.page().page || 0);
    if (this.authSession.role() === 'ADMIN') {
      this.repository.getPresenceSummary()
        .pipe(
          catchError(() => of(null)),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe((summary) => this.presenceSummary.set(summary));
    }
  }

  load(targetPage: number): void {
    this.loading.set(true);
    this.error.set(null);
    const req$ = this.authSession.role() === 'ADMIN'
      ? this.repository.getAllSessions(Math.max(0, targetPage), this.pageSize(), this.filter)
      : this.repository.getHistory(Math.max(0, targetPage), this.pageSize(), this.filter);

    req$
      .pipe(
        catchError((err) => {
          this.error.set(err?.error?.message || this.translate.instant('pos_management.session_audit.error_loading'));
          return of(EMPTY_PAGE as PagedResponse<AgentDailySession>);
        }),
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((response) => {
        const normalized: PagedResponse<AgentDailySession> = {
          ...(response as PagedResponse<AgentDailySession>),
          pageSize: response.pageSize ?? (response as { size?: number }).size ?? this.pageSize(),
        };
        this.page.set(normalized);
        const s = (response as { summary?: AgentSessionsSummary & { activeAgents?: number } }).summary;
        this.summary.set(s ?? null);
        const currentSel = this.selectedSession();
        if (currentSel?.id) {
          const fresh = normalized.content.find((x) => x.id === currentSel.id);
          if (fresh) this.selectedSession.set(fresh);
        }
      });
  }

  setQuickStatus(status: StatusQuickTab): void {
    this.filter.status = status;
    this.load(0);
  }

  onPeriodChange(): void {
    if (this.filter.period !== 'CUSTOM') {
      this.filter.dateFrom = '';
      this.filter.dateTo = '';
      this.load(0);
    }
  }

  onPageSizeChange(nextSize: number): void {
    this.pageSize.set(nextSize);
    this.load(0);
  }

  hasActiveFilters(): boolean {
    return Boolean(
      this.filter.agentId?.trim() ||
      this.filter.status ||
      this.filter.presenceStatus ||
      (this.filter.period && this.filter.period !== 'ALL') ||
      this.filter.dateFrom ||
      this.filter.dateTo,
    );
  }

  resetFilters(): void {
    this.filter = {
      period: 'ALL',
      status: '',
      presenceStatus: '',
      agentId: '',
      dateFrom: '',
      dateTo: '',
    };
    this.load(0);
  }

  selectSession(session: AgentDailySession): void {
    this.selectedSession.set(session);
    this.detail.set(null);
    this.detailError.set(null);
    if (session.id) {
      this.loadDetail(session.id);
    }
  }

  detailRoute(sessionId: string): string[] {
    return this.authSession.role() === 'ADMIN'
      ? ['/app/agent-sessions', sessionId]
      : ['/app/sessions', sessionId];
  }

  loadDetail(sessionId: string): void {
    this.detailLoading.set(true);
    this.detailError.set(null);
    const req$ = this.authSession.role() === 'ADMIN'
      ? this.repository.getSessionDetail(sessionId, 0, 20)
      : this.repository.getAgentSessionDetail(sessionId, 0, 20);

    req$
      .pipe(
        catchError((err) => {
          if (this.selectedSession()?.id === sessionId) {
            this.detailError.set(err?.error?.message || this.translate.instant('pos_management.session_detail.error_loading'));
          }
          return of(null);
        }),
        finalize(() => {
          if (this.selectedSession()?.id === sessionId) {
            this.detailLoading.set(false);
          }
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((data) => {
        if (data && this.selectedSession()?.id === sessionId) {
          this.detail.set(data);
        }
      });
  }

  closeDetail(): void {
    this.selectedSession.set(null);
    this.detail.set(null);
    this.detailLoading.set(false);
    this.detailError.set(null);
  }

  sessionAnomalies(id?: string): SessionAnomalyCode[] {
    return id ? (this.anomalyResult().byId.get(id) ?? []) : [];
  }

  hasAnomaly(id: string | undefined, code: SessionAnomalyCode): boolean {
    return this.sessionAnomalies(id).includes(code);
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
    return this.moneyOrDash(session.totalRevenue ?? session.totalSalesAmount, session.legacySnapshot);
  }

  countOrDash(value?: number | null, legacy?: boolean): string {
    if (value === undefined || value === null) return legacy ? 'N/D' : '—';
    return Number(value).toLocaleString(this.currencySvc.locale(), { maximumFractionDigits: 0 });
  }

  timeOrDash(value?: string | null): string {
    return formatTimeLocal(value, this.currencySvc.locale());
  }

  formatDuration(session: AgentDailySession): string {
    return formatSessionDuration(session);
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
}
