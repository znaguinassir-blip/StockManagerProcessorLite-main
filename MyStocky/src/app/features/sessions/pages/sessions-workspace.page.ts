import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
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
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { catchError, finalize, of } from 'rxjs';
import { ApiUrlService } from '../../../core/services/api-url.service';
import { AuthSessionService } from '../../../core/services/auth-session.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { EmptyStateComponent } from '../../../shared/ui/empty-state.component';
import { ErrorStateComponent } from '../../../shared/ui/error-state.component';
import { PageHeaderComponent } from '../../../shared/ui/page-header.component';
import { SkeletonListComponent } from '../../../shared/ui/skeleton-list.component';
import { SmpButtonComponent } from '../../../shared/ui/smp-button.component';
import { StatusBadgeComponent, StatusTone } from '../../../shared/ui/status-badge.component';
import { AgentSessionDetailPanelComponent } from '../../pos-management/components/agent-session-detail-panel.component';
import { AgentDailySessionRepository } from '../../pos-management/data/agent-daily-session.repository';
import {
  AgentDailySession,
  AgentDailySessionDetail,
} from '../../pos-management/models/agent-daily-session.model';
import {
  SessionAnomalyCode,
  detectSessionAnomalies,
  formatSessionDuration,
  formatTimeLocal,
  formatWindowLocal,
  getSessionDateKey,
  hasAlertAnomaly,
  sessionInitials,
  sessionSortKey,
  sessionStatusTone,
  toLocalDateKey,
} from '../../pos-management/utils/agent-session-insights';

interface UserOption {
  id: string;
  fullName: string;
  role: string;
}

interface CalendarCell {
  date: Date;
  key: string;
  inMonth: boolean;
  isToday: boolean;
  sessions: AgentDailySession[];
  hasAlert: boolean;
  openCount: number;
  closedCount: number;
  scheduledCount: number;
}

interface AgentGroup {
  agentId: string;
  agentName: string;
  sessionCount: number;
  openCount: number;
  closedCount: number;
  alertCount: number;
  invoiceCount: number | null;
  totalRevenue: number | null;
}

type CalendarStatusFilter = '' | 'OPEN' | 'CLOSED' | 'SCHEDULED' | 'CANCELLED' | 'ANOMALY';

@Component({
  selector: 'app-sessions-workspace-page',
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
    StatusBadgeComponent,
    AgentSessionDetailPanelComponent,
  ],
  template: `
    <div class="calendar-page">
      <!-- Harmonized Header -->
      <app-page-header
        [eyebrow]="'sessions_ui.calendar.eyebrow_plan' | translate"
        [title]="(mode() === 'by-agent' ? 'sessions_ui.workspace.title_by_agent' : 'sessions_ui.calendar.page_title') | translate"
        [description]="(mode() === 'by-agent' ? 'sessions_ui.calendar.by_agent_desc' : 'sessions_ui.calendar.page_desc') | translate"
      >
        <a *ngIf="isAdmin()" smpButton variant="secondary" size="sm" routerLink="/app/agent-sessions">
          {{ 'pos_management.session_audit.title' | translate }}
        </a>
        <a smpButton variant="secondary" size="sm" routerLink="/app/pos-management/daily-session">
          {{ 'sessions_ui.workspace.my_cockpit' | translate }}
        </a>
        <button smpButton variant="secondary" size="sm" type="button" [loading]="loading()" (click)="load()">
          {{ 'sessions_ui.common.refresh' | translate }}
        </button>
      </app-page-header>

      <!-- Complementary Navigation Tabs -->
      <nav class="mode-tabs" role="tablist" [attr.aria-label]="'sessions_ui.workspace.eyebrow' | translate">
        <a routerLink="/app/sessions" class="mode-tab" [class.active]="mode() !== 'by-agent'">
          {{ 'sessions_ui.workspace.tab_calendar' | translate }}
        </a>
        <a *ngIf="isAdmin()" routerLink="/app/sessions/by-agent" class="mode-tab" [class.active]="mode() === 'by-agent'">
          {{ 'sessions_ui.workspace.tab_by_agent' | translate }}
        </a>
      </nav>

      <!-- Compact Filters Bar (shared visual style with /app/agent-sessions) -->
      <section class="smp-card filter-bar" [attr.aria-label]="'pos_management.session_audit.filter_pill' | translate">
        <div class="filter-row">
          <div class="search-wrap">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <circle cx="11" cy="11" r="7"></circle>
              <path d="M20 20l-3.5-3.5"></path>
            </svg>
            <input
              type="search"
              [(ngModel)]="searchQuery"
              name="searchQuery"
              (ngModelChange)="searchTerm.set(searchQuery)"
              [placeholder]="'pos_management.session_audit.search_agent_ph' | translate"
              [attr.aria-label]="'pos_management.session_audit.agent_label' | translate"
            />
          </div>

          <select
            *ngIf="isAdmin()"
            class="ctrl"
            [ngModel]="agentFilter()"
            name="agentFilter"
            [attr.aria-label]="'pos_management.session_audit.agent_label' | translate"
            (ngModelChange)="setAgentFilter($event)"
          >
            <option value="">{{ 'sessions_ui.filter.all_agents' | translate }}</option>
            <option *ngFor="let u of users()" [value]="u.id">{{ u.fullName }}</option>
          </select>

          <div class="status-seg" role="tablist" [attr.aria-label]="'sessions_ui.table.status' | translate">
            <button
              *ngFor="let st of statusTabs"
              type="button"
              role="tab"
              class="seg-btn"
              [attr.aria-selected]="statusFilter() === st.value"
              [class.active]="statusFilter() === st.value"
              (click)="statusFilter.set(st.value)"
            >
              {{ st.labelKey | translate }}
            </button>
          </div>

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
        </div>

        <div class="legend-row">
          <div class="legend-items" aria-label="Légende">
            <span class="leg-item"><i class="dot dot-open"></i>{{ 'pos_management.session_audit.status_open' | translate }} ({{ visibleStats().open }})</span>
            <span class="leg-item"><i class="dot dot-closed"></i>{{ 'pos_management.session_audit.status_closed' | translate }} ({{ visibleStats().closed }})</span>
            <span class="leg-item"><i class="dot dot-scheduled"></i>{{ 'sessions_ui.status.SCHEDULED' | translate }} ({{ visibleStats().scheduled }})</span>
            <span class="leg-item"><i class="dot dot-alert"></i>{{ 'sessions_ui.calendar.anomaly_legend' | translate }} ({{ visibleStats().alerts }})</span>
          </div>
          <small class="scope-note" *ngIf="isTruncated(); else scopeLoadedTpl">
            {{ 'sessions_ui.calendar.truncated_warning' | translate:{ loaded: sessions().length, total: totalServerElements() } }}
          </small>
          <ng-template #scopeLoadedTpl>
            <small class="scope-note">{{ 'sessions_ui.calendar.readonly_scope' | translate }}</small>
          </ng-template>
        </div>
      </section>

      <!-- Overlap / Conflict Warning Banner (read-only visual alert) -->
      <section class="overlap-banner" *ngIf="anomalyData().overlaps.length && !loading()" role="alert">
        <div class="overlap-head">
          <strong>{{ 'sessions_ui.calendar.overlap_banner_title' | translate:{ count: anomalyData().overlaps.length } }}</strong>
          <span>{{ 'sessions_ui.calendar.overlap_banner_hint' | translate }}</span>
        </div>
        <div class="overlap-chips">
          <span class="overlap-chip tabular" *ngFor="let ov of anomalyData().overlaps">
            {{ ov.agentName }} · {{ ov.dateKey }} ({{ ov.sessionIds.join(' ↔ ') }})
          </span>
        </div>
      </section>

      <app-skeleton-list *ngIf="loading()" [rows]="6" />

      <app-error-state
        *ngIf="!loading() && error()"
        [title]="'pos_management.session_audit.error_title' | translate"
        [description]="error()!"
        (retry)="load()"
      />

      <!-- ═══════ BY AGENT MODE (ADMIN) ═══════ -->
      <section class="smp-card table-card" *ngIf="!loading() && !error() && mode() === 'by-agent' && isAdmin()">
        <div class="table-scroll" *ngIf="agentGroups().length; else emptyByAgentTpl">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col">{{ 'sessions_ui.table.agent' | translate }}</th>
                <th scope="col" class="num">{{ 'sessions_ui.kpi.total' | translate }}</th>
                <th scope="col" class="num">{{ 'sessions_ui.kpi.open' | translate }}</th>
                <th scope="col" class="num">{{ 'sessions_ui.kpi.closed' | translate }}</th>
                <th scope="col" class="num">{{ 'sessions_ui.calendar.anomaly_legend' | translate }}</th>
                <th scope="col" class="num">{{ 'sessions_ui.table.invoices' | translate }}</th>
                <th scope="col" class="num">{{ 'sessions_ui.table.collected' | translate }}</th>
                <th scope="col" class="end">{{ 'sessions_ui.table.actions' | translate }}</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let g of agentGroups()">
                <td>
                  <div class="agent-cell">
                    <span class="avatar sm" aria-hidden="true">{{ groupInitials(g.agentName) }}</span>
                    <strong>{{ g.agentName }}</strong>
                  </div>
                </td>
                <td class="num tabular">{{ g.sessionCount }}</td>
                <td class="num tabular accent-success">{{ g.openCount }}</td>
                <td class="num tabular">{{ g.closedCount }}</td>
                <td class="num tabular" [class.accent-danger]="g.alertCount > 0">{{ g.alertCount }}</td>
                <td class="num tabular">{{ g.invoiceCount === null ? 'N/D' : g.invoiceCount }}</td>
                <td class="num tabular strong">{{ g.totalRevenue === null ? 'N/D' : money(g.totalRevenue) }}</td>
                <td class="end">
                  <button type="button" class="inspect-btn" (click)="openAgentInCalendar(g.agentId)">
                    {{ 'sessions_ui.workspace.see_sessions' | translate }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <ng-template #emptyByAgentTpl>
          <app-empty-state
            icon="AG"
            [title]="'pos_management.session_audit.empty_title' | translate"
            [description]="'pos_management.session_audit.empty_desc' | translate"
          />
        </ng-template>
      </section>

      <!-- ═══════ CALENDAR MODE (MONTH / WEEK / DAY) ═══════ -->
      <div class="workspace-grid" [class.has-selection]="!!selectedSession()" *ngIf="!loading() && !error() && mode() !== 'by-agent'">
        <section class="smp-card cal-card">
          <div class="cal-toolbar">
            <div class="cal-nav">
              <button
                smpButton
                variant="secondary"
                size="sm"
                type="button"
                [attr.aria-label]="'sessions_ui.calendar.prev_period' | translate"
                (click)="shiftCursor(-1)"
              >
                ‹
              </button>
              <button smpButton variant="secondary" size="sm" type="button" (click)="goToday()">
                {{ 'sessions_ui.calendar.today' | translate }}
              </button>
              <button
                smpButton
                variant="secondary"
                size="sm"
                type="button"
                [attr.aria-label]="'sessions_ui.calendar.next_period' | translate"
                (click)="shiftCursor(1)"
              >
                ›
              </button>
              <h2 class="cal-title">{{ cursorLabel() }}</h2>
            </div>

            <div class="status-seg view-seg" role="tablist" [attr.aria-label]="'sessions_ui.workspace.tab_calendar' | translate">
              <button
                type="button"
                role="tab"
                class="seg-btn"
                [attr.aria-selected]="calendarView() === 'month'"
                [class.active]="calendarView() === 'month'"
                (click)="calendarView.set('month')"
              >
                {{ 'sessions_ui.calendar.month' | translate }}
              </button>
              <button
                type="button"
                role="tab"
                class="seg-btn"
                [attr.aria-selected]="calendarView() === 'week'"
                [class.active]="calendarView() === 'week'"
                (click)="calendarView.set('week')"
              >
                {{ 'sessions_ui.calendar.week' | translate }}
              </button>
              <button
                type="button"
                role="tab"
                class="seg-btn"
                [attr.aria-selected]="calendarView() === 'day'"
                [class.active]="calendarView() === 'day'"
                (click)="calendarView.set('day')"
              >
                {{ 'sessions_ui.calendar.day' | translate }}
              </button>
            </div>
          </div>

          <!-- MONTH VIEW (Desktop/Tablet Grid + Mobile Compact Dot Grid) -->
          <ng-container *ngIf="calendarView() === 'month'">
            <div class="month-grid">
              <div class="weekday-head" *ngFor="let wd of weekdayLabels()">{{ wd }}</div>
              <button
                type="button"
                *ngFor="let cell of monthCells()"
                class="day-cell"
                [class.muted]="!cell.inMonth"
                [class.today]="cell.isToday"
                [class.selected]="selectedDateKey() === cell.key"
                [class.has-alert]="cell.hasAlert"
                [attr.aria-label]="cell.key + ' (' + cell.sessions.length + ')'"
                (click)="onDayClick(cell)"
              >
                <div class="day-top">
                  <span class="day-num tabular">{{ cell.date.getDate() }}</span>
                  <span class="shift-count tabular" *ngIf="cell.sessions.length >= 2" [title]="'sessions_ui.calendar.multiple_shifts' | translate">
                    {{ cell.sessions.length }}
                  </span>
                </div>

                <!-- Desktop/Tablet pills -->
                <div class="cell-events">
                  <div
                    *ngFor="let s of cell.sessions.slice(0, 3); trackBy: trackById"
                    class="ev-bar"
                    [ngClass]="eventToneClass(s)"
                    [class.is-selected]="selectedSession()?.id === s.id"
                    (click)="$event.stopPropagation(); selectSession(s); selectedDateKey.set(cell.key)"
                  >
                    <span class="ev-dot" aria-hidden="true"></span>
                    <span class="ev-name">{{ s.agentName || ('pos_management.session_audit.unassigned' | translate) }}</span>
                    <span class="ev-time tabular">{{ timeShort(s.openedAt || s.scheduledStart) }}</span>
                    <span class="ev-warn" *ngIf="isAlert(s.id)" aria-hidden="true">!</span>
                  </div>
                  <span class="ev-more tabular" *ngIf="cell.sessions.length > 3">
                    +{{ cell.sessions.length - 3 }}
                  </span>
                </div>

                <!-- Mobile compact dots -->
                <div class="mobile-dots" aria-hidden="true">
                  <span class="dot dot-open" *ngIf="cell.openCount > 0"></span>
                  <span class="dot dot-closed" *ngIf="cell.closedCount > 0"></span>
                  <span class="dot dot-scheduled" *ngIf="cell.scheduledCount > 0"></span>
                  <span class="dot dot-alert" *ngIf="cell.hasAlert"></span>
                </div>
              </button>
            </div>

            <!-- Selected Day Agenda Strip (especially useful on Mobile & for multi-shift days) -->
            <div class="day-strip">
              <div class="day-strip-head">
                <div>
                  <strong class="tabular">{{ selectedDateLabel() }}</strong>
                  <small class="tabular">· {{ 'pos_management.session_audit.results_count' | translate:{ count: selectedDaySessions().length } }}</small>
                </div>
                <button
                  type="button"
                  class="link-btn"
                  (click)="jumpToDayView(selectedDateKey())"
                >
                  {{ 'sessions_ui.calendar.open_day_view' | translate }}
                </button>
              </div>

              <div class="agenda-list" *ngIf="selectedDaySessions().length; else emptySelectedDayTpl">
                <button
                  type="button"
                  class="agenda-card"
                  *ngFor="let s of selectedDaySessions(); trackBy: trackById"
                  [class.is-selected]="selectedSession()?.id === s.id"
                  [class.has-alert]="isAlert(s.id)"
                  (click)="selectSession(s)"
                >
                  <div class="agenda-left">
                    <span class="avatar sm" aria-hidden="true">{{ initials(s) }}</span>
                    <div class="agent-meta">
                      <strong>{{ s.agentName || ('pos_management.session_audit.unassigned' | translate) }}</strong>
                      <small class="tabular">{{ windowLabel(s) }} · {{ durationLabel(s) }}</small>
                    </div>
                  </div>
                  <div class="agenda-right">
                    <app-status-badge [label]="statusLabel(s.status)" [tone]="statusTone(s.status)" />
                    <app-status-badge
                      *ngIf="hasAnomaly(s.id, 'OVERLAP')"
                      [label]="'sessions_ui.calendar.badge_overlap' | translate"
                      tone="danger"
                      [showIndicator]="false"
                    />
                    <app-status-badge
                      *ngIf="!hasAnomaly(s.id, 'OVERLAP') && isAlert(s.id)"
                      [label]="'sessions_ui.calendar.anomaly_legend' | translate"
                      tone="warning"
                      [showIndicator]="false"
                    />
                    <strong class="tabular amount-sm">{{ amountLabel(s) }}</strong>
                  </div>
                </button>
              </div>
              <ng-template #emptySelectedDayTpl>
                <p class="empty-inline">{{ 'sessions_ui.calendar.empty_day' | translate }}</p>
              </ng-template>
            </div>
          </ng-container>

          <!-- WEEK VIEW -->
          <div *ngIf="calendarView() === 'week'" class="week-grid">
            <section
              class="week-col"
              *ngFor="let day of weekCells()"
              [class.today]="day.isToday"
              [class.has-alert]="day.hasAlert"
            >
              <header class="week-col-head">
                <div>
                  <span class="wk-day">{{ formatWeekdayShort(day.date) }}</span>
                  <strong class="tabular">{{ day.date.getDate() }}</strong>
                </div>
                <span class="shift-count tabular" *ngIf="day.sessions.length">{{ day.sessions.length }}</span>
              </header>
              <div class="week-events">
                <button
                  type="button"
                  *ngFor="let s of day.sessions; trackBy: trackById"
                  class="week-ev"
                  [ngClass]="eventToneClass(s)"
                  [class.is-selected]="selectedSession()?.id === s.id"
                  (click)="selectSession(s); selectedDateKey.set(day.key)"
                >
                  <div class="week-ev-top">
                    <strong>{{ s.agentName || ('pos_management.session_audit.unassigned' | translate) }}</strong>
                    <span class="ev-warn" *ngIf="isAlert(s.id)" aria-hidden="true">!</span>
                  </div>
                  <span class="tabular week-ev-time">{{ windowLabel(s) }}</span>
                  <div class="week-ev-bot">
                    <span>{{ statusLabel(s.status) }}</span>
                    <strong class="tabular">{{ amountLabel(s) }}</strong>
                  </div>
                </button>
                <p class="week-empty" *ngIf="!day.sessions.length">—</p>
              </div>
            </section>
          </div>

          <!-- DAY VIEW -->
          <div *ngIf="calendarView() === 'day'" class="day-agenda">
            <div class="agenda-list" *ngIf="dayViewSessions().length; else noDaySessionsTpl">
              <button
                type="button"
                class="day-card"
                *ngFor="let s of dayViewSessions(); trackBy: trackById"
                [class.is-selected]="selectedSession()?.id === s.id"
                [class.has-alert]="isAlert(s.id)"
                (click)="selectSession(s)"
              >
                <div class="day-card-time tabular">
                  <strong>{{ timeShort(s.openedAt || s.scheduledStart) }}</strong>
                  <span>{{ s.status === 'OPEN' && !s.closedAt ? ('pos_management.session_audit.in_progress' | translate) : timeShort(s.closedAt || s.scheduledEnd) }}</span>
                  <small>{{ durationLabel(s) }}</small>
                </div>
                <div class="day-card-body">
                  <div class="agent-cell">
                    <span class="avatar sm" aria-hidden="true">{{ initials(s) }}</span>
                    <div class="agent-meta">
                      <strong>{{ s.agentName || ('pos_management.session_audit.unassigned' | translate) }}</strong>
                      <small class="tabular">{{ s.id || '—' }}</small>
                    </div>
                  </div>
                  <div class="flag-row">
                    <app-status-badge [label]="statusLabel(s.status)" [tone]="statusTone(s.status)" />
                    <app-status-badge *ngIf="hasAnomaly(s.id, 'OVERLAP')" [label]="'sessions_ui.calendar.badge_overlap' | translate" tone="danger" [showIndicator]="false" />
                    <app-status-badge *ngIf="hasAnomaly(s.id, 'INVALID_WINDOW')" [label]="'sessions_ui.calendar.badge_invalid_window' | translate" tone="danger" [showIndicator]="false" />
                    <app-status-badge *ngIf="s.autoClosed" [label]="'sessions_ui.badges.auto_closed' | translate" tone="warning" [showIndicator]="false" />
                    <app-status-badge *ngIf="s.cashStatus === 'SHORTAGE'" [label]="'sessions_ui.badges.variance_shortage' | translate" tone="danger" [showIndicator]="false" />
                    <app-status-badge *ngIf="s.cashStatus === 'SURPLUS'" [label]="'sessions_ui.badges.variance_surplus' | translate" tone="warning" [showIndicator]="false" />
                    <app-status-badge *ngIf="s.legacySnapshot" [label]="'sessions_ui.badges.legacy_partial' | translate" tone="secondary" [showIndicator]="false" />
                  </div>
                </div>
                <div class="day-card-kpi tabular">
                  <strong>{{ amountLabel(s) }}</strong>
                  <small>{{ s.legacySnapshot && s.salesInvoiceCount == null ? 'N/D' : (s.salesInvoiceCount ?? 0) }} {{ 'pos_management.session_audit.sales_short' | translate }}</small>
                </div>
              </button>
            </div>
            <ng-template #noDaySessionsTpl>
              <app-empty-state
                icon="SE"
                [title]="'sessions_ui.calendar.empty_day' | translate"
                [description]="'sessions_ui.calendar.empty_day_desc' | translate"
              />
            </ng-template>
          </div>
        </section>

        <!-- Shared Session Detail Side Panel / Drawer -->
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
    .calendar-page { display: grid; gap: 14px; min-width: 0; }

    /* Tabs */
    .mode-tabs { display: flex; gap: 18px; border-bottom: 1px solid var(--smp-border); }
    .mode-tab {
      padding: 9px 2px;
      font-size: 0.88rem;
      font-weight: 700;
      color: var(--smp-muted);
      text-decoration: none;
      border-bottom: 2px solid transparent;
      margin-bottom: -1px;
      white-space: nowrap;
    }
    .mode-tab:hover { color: var(--smp-text); }
    .mode-tab.active { color: var(--smp-primary); border-bottom-color: var(--smp-primary); }

    /* Filter Bar (harmonized with /app/agent-sessions) */
    .filter-bar { padding: 12px 14px; display: grid; gap: 10px; min-width: 0; }
    .filter-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; min-width: 0; }
    .search-wrap { position: relative; display: flex; align-items: center; flex: 1 1 200px; min-width: 170px; }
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
      flex-wrap: wrap;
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
      font-size: 0.78rem;
      font-weight: 700;
      padding: 6px 10px;
      border-radius: 7px;
      cursor: pointer;
      white-space: nowrap;
      transition: background var(--smp-transition-fast), color var(--smp-transition-fast);
    }
    .seg-btn:hover { color: var(--smp-text); }
    .seg-btn.active { background: var(--smp-surface); color: var(--smp-primary); box-shadow: var(--smp-shadow-sm); }

    .legend-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px 16px;
      padding-top: 8px;
      border-top: 1px solid var(--smp-border-soft);
    }
    .legend-items { display: flex; flex-wrap: wrap; gap: 12px; font-size: 0.76rem; font-weight: 600; color: var(--smp-text-secondary); }
    .leg-item { display: inline-flex; align-items: center; gap: 6px; }
    .dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; flex-shrink: 0; }
    .dot-open { background: var(--smp-success); }
    .dot-closed { background: var(--smp-text-tertiary); }
    .dot-scheduled { background: var(--smp-primary); }
    .dot-alert { background: var(--smp-danger); }
    .scope-note { font-size: 0.74rem; color: var(--smp-muted); }

    /* Overlap alert banner */
    .overlap-banner {
      display: grid;
      gap: 8px;
      padding: 12px 14px;
      border-radius: 12px;
      background: var(--smp-danger-soft);
      border: 1px solid var(--smp-danger-border);
      color: var(--smp-danger);
    }
    .overlap-head { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: baseline; font-size: 0.84rem; }
    .overlap-head span { font-size: 0.78rem; color: var(--smp-text-secondary); }
    .overlap-chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .overlap-chip {
      padding: 3px 8px;
      border-radius: 6px;
      background: var(--smp-surface);
      border: 1px solid var(--smp-danger-border);
      font-size: 0.74rem;
      font-weight: 700;
      color: var(--smp-danger);
    }

    /* Master-detail layout */
    .workspace-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; align-items: start; min-width: 0; }
    .workspace-grid.has-selection { grid-template-columns: minmax(0, 1fr) 410px; }

    .cal-card { padding: 14px 16px; display: grid; gap: 14px; min-width: 0; }
    .cal-toolbar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; }
    .cal-nav { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .cal-title { margin: 0; margin-inline-start: 6px; font-size: 1.05rem; font-weight: 800; color: var(--smp-text); text-transform: capitalize; }

    /* Month Grid */
    .month-grid {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      border-top: 1px solid var(--smp-border);
      border-inline-start: 1px solid var(--smp-border);
      border-radius: 10px;
      overflow: hidden;
    }
    .weekday-head {
      padding: 8px 6px;
      text-align: center;
      font-size: 0.72rem;
      font-weight: 800;
      text-transform: uppercase;
      color: var(--smp-muted);
      background: var(--smp-surface-soft);
      border-inline-end: 1px solid var(--smp-border);
      border-bottom: 1px solid var(--smp-border);
    }
    .day-cell {
      min-height: 102px;
      border: 0;
      border-inline-end: 1px solid var(--smp-border);
      border-bottom: 1px solid var(--smp-border);
      background: var(--smp-surface);
      padding: 6px;
      text-align: start;
      display: grid;
      align-content: start;
      gap: 4px;
      cursor: pointer;
      min-width: 0;
      transition: background var(--smp-transition-fast);
    }
    .day-cell:hover { background: var(--smp-surface-soft); }
    .day-cell.muted { background: var(--smp-surface-soft); opacity: 0.55; }
    .day-cell.selected { background: var(--smp-primary-soft); box-shadow: inset 0 0 0 1px var(--smp-primary); }
    .day-cell.has-alert { box-shadow: inset 0 2px 0 var(--smp-danger); }
    .day-top { display: flex; justify-content: space-between; align-items: center; gap: 4px; }
    .day-num { font-size: 0.78rem; font-weight: 700; color: var(--smp-text-secondary); }
    .day-cell.today .day-num {
      display: inline-grid;
      place-items: center;
      min-width: 22px;
      height: 22px;
      padding-inline: 4px;
      border-radius: 99px;
      background: var(--smp-primary);
      color: #fff;
      font-weight: 800;
    }
    .shift-count {
      font-size: 0.66rem;
      font-weight: 800;
      padding: 1px 5px;
      border-radius: 99px;
      background: var(--smp-muted-soft);
      color: var(--smp-text-secondary);
    }

    .cell-events { display: grid; gap: 3px; min-width: 0; }
    .ev-bar {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 3px 5px;
      border-radius: 6px;
      font-size: 0.69rem;
      font-weight: 700;
      overflow: hidden;
      border: 1px solid transparent;
    }
    .ev-bar.is-selected { border-color: var(--smp-primary); }
    .ev-dot { width: 5px; height: 5px; border-radius: 50%; background: currentColor; flex-shrink: 0; }
    .ev-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; min-width: 0; }
    .ev-time { flex-shrink: 0; opacity: 0.85; font-size: 0.65rem; }
    .ev-warn {
      flex-shrink: 0;
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: var(--smp-danger);
      color: #fff;
      font-size: 0.64rem;
      font-weight: 900;
      display: grid;
      place-items: center;
    }
    .ev-open { background: var(--smp-success-soft); color: var(--smp-success-text); }
    .ev-closed { background: var(--smp-muted-soft); color: var(--smp-text-secondary); }
    .ev-scheduled { background: var(--smp-primary-soft); color: var(--smp-primary); }
    .ev-cancelled { background: var(--smp-danger-soft); color: var(--smp-danger); text-decoration: line-through; }
    .ev-alert { border-color: var(--smp-warning-border); background: var(--smp-warning-soft); color: var(--smp-warning-text); }
    .ev-overlap { border-color: var(--smp-danger-border); background: var(--smp-danger-soft); color: var(--smp-danger); }
    .ev-more { font-size: 0.68rem; color: var(--smp-muted); font-weight: 700; padding-inline-start: 2px; }
    .mobile-dots { display: none; justify-content: center; flex-wrap: wrap; gap: 3px; min-height: 8px; }

    /* Selected day strip below month grid */
    .day-strip { display: grid; gap: 10px; padding-top: 12px; border-top: 1px solid var(--smp-border-soft); }
    .day-strip-head { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 8px; }
    .day-strip-head strong { font-size: 0.92rem; color: var(--smp-text); text-transform: capitalize; }
    .day-strip-head small { color: var(--smp-muted); font-size: 0.78rem; margin-inline-start: 6px; }
    .link-btn { border: 0; background: transparent; color: var(--smp-primary); font: inherit; font-size: 0.8rem; font-weight: 700; cursor: pointer; padding: 0; }
    .link-btn:hover { text-decoration: underline; }

    .agenda-list { display: grid; gap: 8px; }
    .agenda-card {
      width: 100%;
      border: 1px solid var(--smp-border);
      border-radius: 10px;
      background: var(--smp-surface-soft);
      padding: 10px 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      text-align: start;
      cursor: pointer;
    }
    .agenda-card:hover { border-color: var(--smp-primary); }
    .agenda-card.is-selected { border-color: var(--smp-primary); background: var(--smp-primary-soft); }
    .agenda-card.has-alert { border-inline-start: 3px solid var(--smp-danger); }
    .agenda-left { display: flex; align-items: center; gap: 9px; min-width: 0; }
    .agenda-right { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
    .amount-sm { font-size: 0.86rem; color: var(--smp-text); }

    /* Week Grid */
    .week-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 8px; }
    .week-col {
      border: 1px solid var(--smp-border);
      border-radius: 10px;
      padding: 10px 8px;
      min-height: 260px;
      display: grid;
      align-content: start;
      gap: 8px;
      background: var(--smp-surface-soft);
      min-width: 0;
    }
    .week-col.today { border-color: var(--smp-primary); }
    .week-col.has-alert { border-top: 3px solid var(--smp-danger); }
    .week-col-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1px solid var(--smp-border);
      padding-bottom: 6px;
      gap: 4px;
    }
    .week-col-head div { display: grid; gap: 1px; }
    .wk-day { font-size: 0.72rem; font-weight: 700; color: var(--smp-muted); text-transform: uppercase; }
    .week-col-head strong { font-size: 1rem; font-weight: 800; color: var(--smp-text); }
    .week-events { display: grid; gap: 6px; }
    .week-ev {
      border: 1px solid transparent;
      border-radius: 8px;
      padding: 8px;
      text-align: start;
      display: grid;
      gap: 3px;
      font: inherit;
      font-size: 0.73rem;
      cursor: pointer;
    }
    .week-ev.is-selected { border-color: var(--smp-primary); box-shadow: 0 0 0 2px var(--smp-primary-alpha); }
    .week-ev-top { display: flex; justify-content: space-between; align-items: center; gap: 4px; }
    .week-ev-top strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .week-ev-time { opacity: 0.88; font-weight: 600; }
    .week-ev-bot { display: flex; justify-content: space-between; align-items: center; gap: 4px; font-size: 0.7rem; }
    .week-empty { margin: 0; color: var(--smp-muted); font-size: 0.78rem; text-align: center; padding-block: 16px; }

    /* Day Cards */
    .day-card {
      width: 100%;
      border: 1px solid var(--smp-border);
      border-radius: 12px;
      background: var(--smp-surface-soft);
      padding: 12px 14px;
      display: grid;
      grid-template-columns: 112px minmax(0, 1fr) auto;
      gap: 14px;
      align-items: center;
      text-align: start;
      cursor: pointer;
    }
    .day-card:hover { border-color: var(--smp-primary); }
    .day-card.is-selected { border-color: var(--smp-primary); background: var(--smp-primary-soft); }
    .day-card.has-alert { border-inline-start: 4px solid var(--smp-danger); }
    .day-card-time { display: grid; gap: 2px; font-size: 0.82rem; color: var(--smp-text); }
    .day-card-time small { color: var(--smp-muted); font-size: 0.72rem; }
    .day-card-body { display: grid; gap: 6px; min-width: 0; }
    .day-card-kpi { display: grid; gap: 2px; text-align: end; font-size: 0.88rem; color: var(--smp-text); }
    .day-card-kpi small { color: var(--smp-muted); font-size: 0.74rem; }

    /* Shared small helpers */
    .table-card { padding: 14px 16px; }
    .table-scroll { overflow-x: auto; }
    .data-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 0.84rem; }
    .data-table th {
      text-align: start;
      font-size: 0.72rem;
      font-weight: 800;
      text-transform: uppercase;
      color: var(--smp-muted);
      padding: 8px 10px;
      border-bottom: 1px solid var(--smp-border);
      white-space: nowrap;
    }
    .data-table td { padding: 10px; border-bottom: 1px solid var(--smp-border-soft); color: var(--smp-text); white-space: nowrap; }
    .data-table .num, .data-table .end { text-align: end; }
    .data-table .strong { font-weight: 800; }
    .accent-success { color: var(--smp-success-text); font-weight: 700; }
    .accent-danger { color: var(--smp-danger); font-weight: 800; }

    .agent-cell { display: flex; align-items: center; gap: 9px; min-width: 0; }
    .avatar.sm {
      width: 30px;
      height: 30px;
      border-radius: 9px;
      display: grid;
      place-items: center;
      background: var(--smp-primary-soft);
      color: var(--smp-primary);
      font-size: 0.7rem;
      font-weight: 800;
      flex-shrink: 0;
    }
    .agent-meta { min-width: 0; display: grid; gap: 1px; }
    .agent-meta strong { font-size: 0.84rem; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--smp-text); }
    .agent-meta small { font-size: 0.72rem; color: var(--smp-muted); }
    .flag-row { display: flex; flex-wrap: wrap; gap: 4px; }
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
    .empty-inline { margin: 0; font-size: 0.8rem; color: var(--smp-muted); padding: 10px; border-radius: 8px; background: var(--smp-surface-soft); }
    .tabular { font-variant-numeric: tabular-nums; }

    /* Responsive */
    @media (max-width: 1439px) {
      .workspace-grid.has-selection { grid-template-columns: minmax(0, 1fr); }
    }
    @media (max-width: 1200px) {
      .week-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .day-cell { min-height: 82px; }
      .ev-time { display: none; }
    }
    @media (max-width: 768px) {
      .week-grid { grid-template-columns: minmax(0, 1fr); }
      .week-col { min-height: 0; }
      .day-cell { min-height: 52px; padding: 6px 4px; justify-items: center; }
      .day-top { justify-content: center; }
      .shift-count { display: none; }
      .cell-events { display: none; }
      .mobile-dots { display: flex; }
      .day-card { grid-template-columns: minmax(0, 1fr); gap: 8px; }
      .day-card-kpi { text-align: start; display: flex; gap: 10px; align-items: baseline; }
      .status-seg { width: 100%; }
      .seg-btn { flex: 1; text-align: center; }
      .view-seg { width: 100%; }
    }
  `],
})
export class SessionsWorkspacePage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly sessionRepo = inject(AgentDailySessionRepository);
  private readonly authSession = inject(AuthSessionService);
  private readonly currencySvc = inject(CurrencyService);
  private readonly translate = inject(TranslateService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly http = inject(HttpClient);
  private readonly api = inject(ApiUrlService);
  private readonly destroyRef = inject(DestroyRef);

  readonly trackById = (i: number, item: AgentDailySession) => item.id ?? `${item.agentId}-${i}`;

  readonly statusTabs: { value: CalendarStatusFilter; labelKey: string }[] = [
    { value: '', labelKey: 'pos_management.session_audit.status_all' },
    { value: 'OPEN', labelKey: 'pos_management.session_audit.status_open_plural' },
    { value: 'CLOSED', labelKey: 'pos_management.session_audit.status_closed_plural' },
    { value: 'SCHEDULED', labelKey: 'sessions_ui.status.SCHEDULED' },
    { value: 'CANCELLED', labelKey: 'sessions_ui.status.CANCELLED' },
    { value: 'ANOMALY', labelKey: 'sessions_ui.calendar.anomaly_legend' },
  ];

  readonly mode = signal<'calendar' | 'by-agent'>('calendar');
  readonly calendarView = signal<'month' | 'week' | 'day'>('month');
  readonly statusFilter = signal<CalendarStatusFilter>('');
  readonly agentFilter = signal('');
  searchQuery = '';
  readonly searchTerm = signal('');

  readonly isAdmin = computed(() => this.authSession.role() === 'ADMIN');
  readonly sessions = signal<AgentDailySession[]>([]);
  readonly totalServerElements = signal(0);
  readonly users = signal<UserOption[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  // Shared detail panel state
  readonly selectedSession = signal<AgentDailySession | null>(null);
  readonly detail = signal<AgentDailySessionDetail | null>(null);
  readonly detailLoading = signal(false);
  readonly detailError = signal<string | null>(null);

  readonly cursorDate = signal(new Date());
  readonly selectedDateKey = signal(toLocalDateKey(new Date()));

  readonly anomalyData = computed(() => detectSessionAnomalies(this.sessions()));

  readonly filteredSessions = computed(() => {
    const q = this.searchTerm().trim().toLowerCase();
    const st = this.statusFilter();
    const ag = this.agentFilter();
    const anomalies = this.anomalyData().byId;
    return this.sessions().filter((s) => {
      if (ag && s.agentId !== ag) return false;
      if (st === 'ANOMALY') {
        if (!hasAlertAnomaly(s.id ? anomalies.get(s.id) : undefined)) return false;
      } else if (st && (s.status || '').toUpperCase() !== st) {
        return false;
      }
      if (!q) return true;
      return (
        String(s.id || '').toLowerCase().includes(q) ||
        String(s.agentName || '').toLowerCase().includes(q) ||
        String(s.agentId || '').toLowerCase().includes(q)
      );
    });
  });

  readonly visibleStats = computed(() => {
    const list = this.filteredSessions();
    const anomalies = this.anomalyData().byId;
    let open = 0;
    let closed = 0;
    let scheduled = 0;
    let alerts = 0;
    for (const s of list) {
      if (s.status === 'OPEN') open++;
      else if (s.status === 'CLOSED') closed++;
      else if (s.status === 'SCHEDULED') scheduled++;
      if (hasAlertAnomaly(s.id ? anomalies.get(s.id) : undefined)) alerts++;
    }
    return { open, closed, scheduled, alerts };
  });

  readonly isTruncated = computed(() => this.totalServerElements() > this.sessions().length);

  private readonly sessionsByDate = computed(() => {
    const map = new Map<string, AgentDailySession[]>();
    for (const s of this.filteredSessions()) {
      const key = getSessionDateKey(s);
      if (!key) continue;
      const list = map.get(key) ?? [];
      list.push(s);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => sessionSortKey(a) - sessionSortKey(b));
    }
    return map;
  });

  readonly weekdayLabels = computed(() => {
    const loc = this.currencySvc.locale();
    const base = new Date(2026, 0, 5); // Monday
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      return d.toLocaleDateString(loc, { weekday: 'short' });
    });
  });

  readonly cursorLabel = computed(() => {
    const d = this.cursorDate();
    const v = this.calendarView();
    const loc = this.currencySvc.locale();
    if (v === 'day') {
      return d.toLocaleDateString(loc, { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
    }
    if (v === 'week') {
      const start = this.startOfWeek(d);
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      return `${start.toLocaleDateString(loc, { day: '2-digit', month: 'short' })} – ${end.toLocaleDateString(loc, { day: '2-digit', month: 'short', year: 'numeric' })}`;
    }
    return d.toLocaleDateString(loc, { month: 'long', year: 'numeric' });
  });

  readonly selectedDateLabel = computed(() => {
    const dk = this.selectedDateKey();
    const d = new Date(`${dk}T00:00:00`);
    if (Number.isNaN(d.getTime())) return dk;
    return d.toLocaleDateString(this.currencySvc.locale(), { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
  });

  readonly monthCells = computed<CalendarCell[]>(() => {
    const cur = this.cursorDate();
    const year = cur.getFullYear();
    const month = cur.getMonth();
    const first = new Date(year, month, 1);
    const gridStart = this.startOfWeek(first);
    const todayKey = toLocalDateKey(new Date());
    const map = this.sessionsByDate();
    return Array.from({ length: 42 }, (_, idx) => {
      const date = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + idx);
      const key = toLocalDateKey(date);
      const list = map.get(key) ?? [];
      return this.buildCell(date, key, date.getMonth() === month, key === todayKey, list);
    });
  });

  readonly weekCells = computed<CalendarCell[]>(() => {
    const start = this.startOfWeek(this.cursorDate());
    const todayKey = toLocalDateKey(new Date());
    const map = this.sessionsByDate();
    return Array.from({ length: 7 }, (_, idx) => {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + idx);
      const key = toLocalDateKey(date);
      return this.buildCell(date, key, true, key === todayKey, map.get(key) ?? []);
    });
  });

  readonly dayViewSessions = computed(() => this.sessionsByDate().get(toLocalDateKey(this.cursorDate())) ?? []);
  readonly selectedDaySessions = computed(() => this.sessionsByDate().get(this.selectedDateKey()) ?? []);

  readonly agentGroups = computed<AgentGroup[]>(() => {
    const anomalies = this.anomalyData().byId;
    const map = new Map<string, {
      agentId: string;
      agentName: string;
      sessionCount: number;
      openCount: number;
      closedCount: number;
      alertCount: number;
      invoices: number[];
      revenues: number[];
    }>();
    for (const s of this.filteredSessions()) {
      const id = s.agentId || 'unassigned';
      const name = s.agentName || (s.agentId ? s.agentId : this.translate.instant('pos_management.session_audit.unassigned'));
      if (!map.has(id)) {
        map.set(id, { agentId: id, agentName: name, sessionCount: 0, openCount: 0, closedCount: 0, alertCount: 0, invoices: [], revenues: [] });
      }
      const g = map.get(id)!;
      g.sessionCount++;
      if (s.status === 'OPEN') g.openCount++;
      if (s.status === 'CLOSED') g.closedCount++;
      if (hasAlertAnomaly(s.id ? anomalies.get(s.id) : undefined)) g.alertCount++;
      if (typeof s.salesInvoiceCount === 'number') g.invoices.push(s.salesInvoiceCount);
      const rev = s.totalRevenue ?? s.totalSalesAmount;
      if (typeof rev === 'number' && Number.isFinite(rev)) g.revenues.push(rev);
    }
    return Array.from(map.values())
      .map((g) => ({
        agentId: g.agentId,
        agentName: g.agentName,
        sessionCount: g.sessionCount,
        openCount: g.openCount,
        closedCount: g.closedCount,
        alertCount: g.alertCount,
        invoiceCount: g.invoices.length ? g.invoices.reduce((a, b) => a + b, 0) : null,
        totalRevenue: g.revenues.length ? g.revenues.reduce((a, b) => a + b, 0) : null,
      }))
      .sort((a, b) => (b.totalRevenue ?? -1) - (a.totalRevenue ?? -1));
  });

  ngOnInit(): void {
    this.translate.onLangChange
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.cdr.detectChanges());
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data) => {
      const m = data['mode'];
      this.mode.set(m === 'by-agent' ? 'by-agent' : 'calendar');
    });
    if (this.isAdmin()) {
      this.loadUsers();
    }
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    // Explicitly send period: 'ALL' so real Java AdminDailySessionController does not silently default to 'TODAY'.
    const filter = {
      period: 'ALL',
      agentId: this.isAdmin() ? (this.agentFilter() || undefined) : undefined,
    };
    const obs$ = this.isAdmin()
      ? this.sessionRepo.getAllSessions(0, 200, filter)
      : this.sessionRepo.getHistory(0, 200, filter);

    obs$
      .pipe(
        catchError((err) => {
          this.error.set(err?.error?.message || this.translate.instant('pos_management.session_audit.error_loading'));
          return of(null);
        }),
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((res) => {
        if (res) {
          this.sessions.set(res.content ?? []);
          this.totalServerElements.set(res.totalElements ?? res.content?.length ?? 0);
        }
      });
  }

  private loadUsers(): void {
    this.http
      .get<{ content?: UserOption[] }>(this.api.url('/admin/users?page=0&pageSize=100'))
      .pipe(catchError(() => of({ content: [] })), takeUntilDestroyed(this.destroyRef))
      .subscribe((res) => this.users.set(res.content ?? []));
  }

  setAgentFilter(agentId: string): void {
    this.agentFilter.set(agentId || '');
    this.load();
  }

  openAgentInCalendar(agentId: string): void {
    this.agentFilter.set(agentId === 'unassigned' ? '' : agentId);
    this.mode.set('calendar');
    this.load();
  }

  hasActiveFilters(): boolean {
    return Boolean(this.searchTerm().trim() || this.statusFilter() || this.agentFilter());
  }

  resetFilters(): void {
    this.searchQuery = '';
    this.searchTerm.set('');
    this.statusFilter.set('');
    if (this.agentFilter()) {
      this.agentFilter.set('');
      this.load();
    }
  }

  shiftCursor(delta: number): void {
    const cur = new Date(this.cursorDate());
    const v = this.calendarView();
    if (v === 'day') cur.setDate(cur.getDate() + delta);
    else if (v === 'week') cur.setDate(cur.getDate() + delta * 7);
    else cur.setMonth(cur.getMonth() + delta);
    this.cursorDate.set(cur);
    this.selectedDateKey.set(toLocalDateKey(cur));
  }

  goToday(): void {
    const now = new Date();
    this.cursorDate.set(now);
    this.selectedDateKey.set(toLocalDateKey(now));
  }

  onDayClick(cell: CalendarCell): void {
    this.selectedDateKey.set(cell.key);
    this.cursorDate.set(new Date(cell.date));
    if (cell.sessions.length === 1) {
      this.selectSession(cell.sessions[0]);
    }
  }

  jumpToDayView(dateKey: string): void {
    const d = new Date(`${dateKey}T00:00:00`);
    if (!Number.isNaN(d.getTime())) {
      this.cursorDate.set(d);
      this.selectedDateKey.set(dateKey);
      this.calendarView.set('day');
    }
  }

  selectSession(session: AgentDailySession): void {
    this.selectedSession.set(session);
    this.detail.set(null);
    this.detailError.set(null);
    if (session.id) {
      this.loadDetail(session.id);
    }
  }

  loadDetail(sessionId: string): void {
    this.detailLoading.set(true);
    this.detailError.set(null);
    const req$ = this.isAdmin()
      ? this.sessionRepo.getSessionDetail(sessionId, 0, 20)
      : this.sessionRepo.getAgentSessionDetail(sessionId, 0, 20);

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

  detailRoute(sessionId: string): string[] {
    return this.isAdmin() ? ['/app/agent-sessions', sessionId] : ['/app/sessions', sessionId];
  }

  sessionAnomalies(id?: string): SessionAnomalyCode[] {
    return id ? (this.anomalyData().byId.get(id) ?? []) : [];
  }

  hasAnomaly(id: string | undefined, code: SessionAnomalyCode): boolean {
    return this.sessionAnomalies(id).includes(code);
  }

  isAlert(id?: string): boolean {
    return hasAlertAnomaly(this.sessionAnomalies(id));
  }

  eventToneClass(s: AgentDailySession): string {
    if (this.hasAnomaly(s.id, 'OVERLAP') || this.hasAnomaly(s.id, 'INVALID_WINDOW')) return 'ev-overlap';
    if (this.isAlert(s.id)) return 'ev-alert';
    return `ev-${(s.status || 'closed').toLowerCase()}`;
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

  initials(s: AgentDailySession): string {
    return sessionInitials(s);
  }

  groupInitials(name: string): string {
    return name.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?';
  }

  timeShort(value?: string | null): string {
    return formatTimeLocal(value, this.currencySvc.locale());
  }

  windowLabel(s: AgentDailySession): string {
    return formatWindowLocal(s, this.currencySvc.locale(), this.translate.instant('pos_management.session_audit.in_progress'));
  }

  durationLabel(s: AgentDailySession): string {
    return formatSessionDuration(s);
  }

  amountLabel(s: AgentDailySession): string {
    const val = s.totalRevenue ?? s.totalSalesAmount;
    if (val === undefined || val === null) return s.legacySnapshot ? 'N/D' : '—';
    return this.currencySvc.format(val);
  }

  money(value?: number | null): string {
    return this.currencySvc.format(value);
  }

  formatWeekdayShort(date: Date): string {
    return date.toLocaleDateString(this.currencySvc.locale(), { weekday: 'short' });
  }

  private buildCell(
    date: Date,
    key: string,
    inMonth: boolean,
    isToday: boolean,
    sessions: AgentDailySession[],
  ): CalendarCell {
    const anomalies = this.anomalyData().byId;
    let openCount = 0;
    let closedCount = 0;
    let scheduledCount = 0;
    let hasAlert = false;
    for (const s of sessions) {
      if (s.status === 'OPEN') openCount++;
      else if (s.status === 'CLOSED') closedCount++;
      else if (s.status === 'SCHEDULED') scheduledCount++;
      if (hasAlertAnomaly(s.id ? anomalies.get(s.id) : undefined)) hasAlert = true;
    }
    return { date, key, inMonth, isToday, sessions, hasAlert, openCount, closedCount, scheduledCount };
  }

  private startOfWeek(d: Date): Date {
    const out = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const offset = (out.getDay() + 6) % 7; // Monday start
    out.setDate(out.getDate() - offset);
    return out;
  }
}
