import { CommonModule, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { AuthSessionService } from '../../../core/services/auth-session.service';
import { WorkspaceHubService, WorkspaceHubSummary } from '../../../core/services/workspace-hub.service';
import { SetupRepository } from '../../../core/repositories/setup.repository';
import { WorkspaceDefinition, workspaceHomeRouteForRole, workspacesForRole } from '../../../core/navigation/workspaces.config';
import { DashboardRepository } from '../../dashboard/data/dashboard.repository';
import { DashboardActivity } from '../../dashboard/models/dashboard.model';
import { InboxReadService } from '../../inbox/data/inbox-read.service';
import { InboxEntry } from '../../inbox/inbox.model';

interface QuickShortcut {
  id: string;
  labelKey: string;
  hintKey: string;
  route: string;
  icon: 'sale' | 'quick' | 'purchase' | 'customers' | 'suppliers' | 'products' | 'session' | 'invoices' | 'inventory';
}

interface UsefulAlert {
  id: string;
  label: string;
  detail: string;
  route: string;
  tone: 'warning' | 'danger' | 'primary' | 'success';
  count?: number;
}

interface EssentialIndicator {
  id: string;
  labelKey: string;
  value: string;
  route: string;
  tone: 'primary' | 'success' | 'warning' | 'danger';
}

interface SpaceEntry {
  id: string;
  labelKey: string;
  descKey: string;
  route: string;
  links: Array<{ labelKey: string; route: string }>;
}

@Component({
  selector: 'app-workspace-hub-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, RouterLink, TranslatePipe, DatePipe],
  template: `
    <div class="hub-page">
      <!-- 1. COMPACT ORIENTATION HEADER (no decorative stripes or pill stacks) -->
      <header class="hub-header">
        <div class="header-copy">
          <div class="header-meta">
            <span>{{ isAdmin() ? ('workspaces.hub.role_admin' | translate) : ('workspaces.hub.role_agent' | translate) }}</span>
            <span *ngIf="companyName()" aria-hidden="true">·</span>
            <span *ngIf="companyName()" class="company-name">{{ companyName() }}</span>
            <span aria-hidden="true">·</span>
            <span class="date-label">{{ today | date:'EEEE d MMMM y' }}</span>
          </div>
          <h1>{{ 'workspaces.hub.welcome_title' | translate }}</h1>
          <p>{{ isAdmin() ? ('workspaces.hub.welcome_subtitle_admin' | translate) : ('workspaces.hub.welcome_subtitle_agent' | translate) }}</p>
        </div>

        <div class="header-user" *ngIf="session.user() as user">
          <div class="user-meta">
            <span>{{ 'workspaces.hub.connected_as' | translate }}</span>
            <strong>{{ user.fullName }}</strong>
          </div>
        </div>
      </header>

      <!-- 2. UNIFIED HAIRLINE INDICATORS STRIP (only real loaded counts) -->
      <section class="indicators-strip" *ngIf="essentialIndicators().length > 0" [attr.aria-label]="'workspaces.hub.indicators_aria' | translate">
        <a
          *ngFor="let ind of essentialIndicators(); trackBy: trackByKey"
          class="indicator-cell"
          [ngClass]="'tone-' + ind.tone"
          [routerLink]="ind.route"
        >
          <span class="ind-label">{{ ind.labelKey | translate }}</span>
          <strong class="ind-value">{{ ind.value }}</strong>
        </a>
      </section>

      <!-- 3. PRIMARY BUSINESS SPACES (Stock, Ventes, Achats, Statistiques, Sessions) -->
      <div class="hub-layout">
        <div class="hub-primary">
          <section class="hub-section" [attr.aria-label]="'workspaces.hub.spaces_title' | translate">
            <div class="section-head">
              <h2>{{ 'workspaces.hub.spaces_title' | translate }}</h2>
              <span class="section-hint">{{ 'workspaces.hub.spaces_hint' | translate }}</span>
            </div>

            <div class="spaces-grid">
              <article
                *ngFor="let space of businessSpaces(); trackBy: trackByKey"
                class="space-card"
              >
                <a class="space-main" [routerLink]="space.route">
                  <div class="space-title-row">
                    <h3>{{ space.labelKey | translate }}</h3>
                    <span class="space-open" aria-hidden="true">›</span>
                  </div>
                  <p>{{ space.descKey | translate }}</p>
                </a>
                <nav class="space-links" [attr.aria-label]="space.labelKey | translate">
                  <a
                    *ngFor="let lnk of space.links"
                    [routerLink]="lnk.route"
                    class="space-link"
                  >
                    {{ lnk.labelKey | translate }}
                  </a>
                </nav>
              </article>
            </div>
          </section>

          <!-- 4. FREQUENT OPERATIONS (concise hairline list) -->
          <section class="hub-section" [attr.aria-label]="'workspaces.hub.shortcuts_title' | translate">
            <div class="section-head">
              <h2>{{ 'workspaces.hub.shortcuts_title' | translate }}</h2>
              <span class="section-hint">
                {{ isAdmin() ? ('workspaces.hub.shortcuts_hint_admin' | translate) : ('workspaces.hub.shortcuts_hint_agent' | translate) }}
              </span>
            </div>

            <div class="shortcuts-grid">
              <a
                *ngFor="let sc of frequentShortcuts(); trackBy: trackByKey"
                class="shortcut-row"
                [routerLink]="sc.route"
              >
                <span class="sc-icon" [ngSwitch]="sc.icon" aria-hidden="true">
                  <svg *ngSwitchCase="'sale'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="16" height="16">
                    <circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/>
                    <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>
                  </svg>
                  <svg *ngSwitchCase="'quick'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="16" height="16">
                    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
                  </svg>
                  <svg *ngSwitchCase="'purchase'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="16" height="16">
                    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
                    <polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>
                  </svg>
                  <svg *ngSwitchCase="'customers'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="16" height="16">
                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
                    <path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
                  </svg>
                  <svg *ngSwitchCase="'suppliers'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="16" height="16">
                    <rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/>
                    <circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>
                  </svg>
                  <svg *ngSwitchCase="'products'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="16" height="16">
                    <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/>
                    <line x1="7" y1="7" x2="7.01" y2="7"/>
                  </svg>
                  <svg *ngSwitchCase="'session'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="16" height="16">
                    <rect x="2" y="4" width="20" height="16" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/>
                  </svg>
                  <svg *ngSwitchCase="'invoices'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="16" height="16">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                    <polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>
                  </svg>
                  <svg *ngSwitchDefault viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="16" height="16">
                    <polyline points="9 11 12 14 22 4"/>
                    <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>
                  </svg>
                </span>
                <span class="sc-body">
                  <strong>{{ sc.labelKey | translate }}</strong>
                  <small>{{ sc.hintKey | translate }}</small>
                </span>
                <span class="sc-arrow" aria-hidden="true">›</span>
              </a>
            </div>
          </section>
        </div>

        <!-- RIGHT RAIL: ALERTS & RECENT ACTIVITY -->
        <aside class="hub-rail">
          <section class="rail-panel" [attr.aria-label]="'workspaces.hub.alerts_title' | translate">
            <header class="rail-head">
              <h2>{{ 'workspaces.hub.alerts_title' | translate }}</h2>
              <a *ngIf="isAdmin()" class="rail-link" routerLink="/app/inbox">{{ 'workspaces.hub.view_inbox' | translate }}</a>
            </header>

            <div class="rail-list" *ngIf="usefulAlerts().length > 0; else noAlerts">
              <a
                *ngFor="let alert of usefulAlerts(); trackBy: trackByKey"
                class="alert-row"
                [ngClass]="'tone-' + alert.tone"
                [routerLink]="alert.route"
              >
                <span class="alert-copy">
                  <strong>{{ alert.label }}</strong>
                  <small>{{ alert.detail }}</small>
                </span>
                <span class="alert-count" *ngIf="alert.count !== undefined">{{ alert.count }}</span>
              </a>
            </div>
            <ng-template #noAlerts>
              <p class="rail-empty">{{ 'workspaces.hub.alerts_empty' | translate }}</p>
            </ng-template>

            <div class="inbox-preview" *ngIf="isAdmin() && inboxItems().length > 0">
              <span class="sub-label">{{ 'workspaces.hub.inbox_recent' | translate }}</span>
              <a
                *ngFor="let item of inboxItems()"
                class="inbox-item"
                routerLink="/app/inbox"
              >
                <strong>{{ item.kind || item.intentId }}</strong>
                <small>{{ (item.emittedAt || item.completedAt) ? ((item.emittedAt || item.completedAt) | date:'dd/MM HH:mm') : '' }}</small>
              </a>
            </div>
          </section>

          <section class="rail-panel" [attr.aria-label]="'workspaces.hub.activity_title' | translate">
            <header class="rail-head">
              <h2>{{ 'workspaces.hub.activity_title' | translate }}</h2>
              <a class="rail-link" routerLink="/app/activity">{{ 'workspaces.hub.view_activity' | translate }}</a>
            </header>

            <div class="rail-list" *ngIf="recentActivities().length > 0; else noActivity">
              <a
                *ngFor="let act of recentActivities(); trackBy: trackByActivity"
                class="activity-row"
                [routerLink]="act.route || '/app/activity'"
              >
                <strong>{{ act.description || act.type }}</strong>
                <small>
                  <ng-container *ngIf="act.user">{{ act.user }} · </ng-container>
                  {{ act.timestamp ? (act.timestamp | date:'dd/MM HH:mm') : '—' }}
                </small>
              </a>
            </div>
            <ng-template #noActivity>
              <p class="rail-empty">{{ 'workspaces.hub.activity_empty' | translate }}</p>
            </ng-template>
          </section>
        </aside>
      </div>
    </div>
  `,
  styles: [`
    .hub-page {
      max-width: 1480px;
      margin: 0 auto;
      padding: 4px 2px 28px;
      display: grid;
      gap: 20px;
    }

    /* Compact Orientation Header */
    .hub-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
      padding-bottom: 14px;
      border-bottom: 1px solid var(--smp-border);
    }
    .header-copy {
      display: grid;
      gap: 4px;
      min-width: 0;
    }
    .header-meta {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      font-size: 0.78rem;
      color: var(--smp-muted);
    }
    .company-name {
      color: var(--smp-text-secondary);
      font-weight: 600;
    }
    .date-label {
      text-transform: capitalize;
    }
    .hub-header h1 {
      margin: 0;
      font-size: clamp(1.35rem, 2vw, 1.7rem);
      font-weight: 800;
      letter-spacing: -0.025em;
      color: var(--smp-text);
      text-wrap: balance;
    }
    .hub-header p {
      margin: 0;
      font-size: 0.87rem;
      color: var(--smp-text-secondary);
      line-height: 1.45;
    }
    .header-user {
      flex: 0 0 auto;
      text-align: end;
    }
    .user-meta {
      display: grid;
      gap: 2px;
    }
    .user-meta span {
      font-size: 0.72rem;
      color: var(--smp-muted);
    }
    .user-meta strong {
      font-size: 0.88rem;
      font-weight: 700;
      color: var(--smp-text);
      white-space: nowrap;
    }

    /* Unified Hairline Indicators Strip */
    .indicators-strip {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      overflow: hidden;
    }
    .indicator-cell {
      display: grid;
      gap: 4px;
      padding: 13px 16px;
      text-decoration: none;
      color: inherit;
      border-inline-end: 1px solid var(--smp-border-soft, var(--smp-border));
      transition: background 0.14s ease;
      min-width: 0;
    }
    .indicator-cell:last-child {
      border-inline-end: none;
    }
    .indicator-cell:hover {
      background: var(--smp-surface-soft);
    }
    .indicator-cell:focus-visible {
      outline: 2px solid var(--smp-focus-ring, var(--smp-primary));
      outline-offset: -2px;
    }
    .ind-label {
      font-size: 0.76rem;
      font-weight: 600;
      color: var(--smp-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .ind-value {
      font-size: 1.35rem;
      font-weight: 800;
      color: var(--smp-text);
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.02em;
    }
    .indicator-cell.tone-danger .ind-value { color: var(--smp-danger); }
    .indicator-cell.tone-warning .ind-value { color: var(--smp-warning-deep, var(--smp-warning)); }
    .indicator-cell.tone-success .ind-value { color: var(--smp-success-deep, var(--smp-success)); }

    /* Main 2-column layout */
    .hub-layout {
      display: grid;
      grid-template-columns: minmax(0, 1.85fr) minmax(280px, 0.9fr);
      gap: 20px;
      align-items: start;
    }
    .hub-primary {
      display: grid;
      gap: 20px;
      min-width: 0;
    }
    .hub-section {
      display: grid;
      gap: 10px;
      min-width: 0;
    }
    .section-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .section-head h2 {
      margin: 0;
      font-size: 0.96rem;
      font-weight: 700;
      color: var(--smp-text);
      letter-spacing: -0.01em;
    }
    .section-hint {
      font-size: 0.76rem;
      color: var(--smp-muted);
    }

    /* Business Spaces Grid (single elevation, zero nested metric boxes) */
    .spaces-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    .space-card {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 15px 16px;
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      border: 1px solid var(--smp-border);
      transition: border-color 0.14s ease, background 0.14s ease;
      min-width: 0;
    }
    .space-card:hover {
      border-color: var(--smp-border-strong);
    }
    .space-main {
      display: grid;
      gap: 4px;
      text-decoration: none;
      color: inherit;
    }
    .space-title-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .space-card h3 {
      margin: 0;
      font-size: 1rem;
      font-weight: 700;
      color: var(--smp-text);
    }
    .space-open {
      color: var(--smp-muted);
      font-size: 1.2rem;
      line-height: 1;
      transition: color 0.14s ease, transform 0.14s ease;
    }
    .space-main:hover .space-open {
      color: var(--smp-primary);
      transform: translateX(2px);
    }
    .space-main p {
      margin: 0;
      font-size: 0.81rem;
      color: var(--smp-text-secondary);
      line-height: 1.4;
    }
    .space-links {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 12px;
      padding-top: 8px;
      border-top: 1px solid var(--smp-border-soft, var(--smp-border));
      margin-top: auto;
    }
    .space-link {
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--smp-primary);
      text-decoration: none;
      white-space: nowrap;
    }
    .space-link:hover {
      text-decoration: underline;
    }

    /* Frequent Operations (compact hairline surface) */
    .shortcuts-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      overflow: hidden;
    }
    .shortcut-row {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 12px 14px;
      text-decoration: none;
      color: inherit;
      border-inline-end: 1px solid var(--smp-border-soft, var(--smp-border));
      border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
      min-width: 0;
      transition: background 0.14s ease;
    }
    .shortcut-row:nth-child(3n) {
      border-inline-end: none;
    }
    .shortcut-row:nth-last-child(-n + 3) {
      border-bottom: none;
    }
    .shortcut-row:hover {
      background: var(--smp-surface-soft);
    }
    .sc-icon {
      color: var(--smp-muted);
      display: grid;
      place-items: center;
      flex: 0 0 18px;
    }
    .shortcut-row:hover .sc-icon {
      color: var(--smp-primary);
    }
    .sc-body {
      display: grid;
      gap: 1px;
      min-width: 0;
      flex: 1;
    }
    .sc-body strong {
      font-size: 0.83rem;
      font-weight: 600;
      color: var(--smp-text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .sc-body small {
      font-size: 0.72rem;
      color: var(--smp-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .sc-arrow {
      color: var(--smp-muted);
      font-size: 1.05rem;
      line-height: 1;
      flex: 0 0 auto;
    }
    :host-context(html[dir='rtl']) .sc-arrow,
    :host-context(html[dir='rtl']) .space-open {
      transform: scaleX(-1);
    }

    /* Right Rail */
    .hub-rail {
      display: grid;
      gap: 14px;
      min-width: 0;
    }
    .rail-panel {
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      overflow: hidden;
    }
    .rail-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 12px 15px;
      border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
    }
    .rail-head h2 {
      margin: 0;
      font-size: 0.86rem;
      font-weight: 700;
      color: var(--smp-text);
    }
    .rail-link {
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--smp-primary);
      text-decoration: none;
      white-space: nowrap;
    }
    .rail-link:hover {
      text-decoration: underline;
    }
    .rail-empty {
      margin: 0;
      padding: 14px 15px;
      font-size: 0.8rem;
      color: var(--smp-muted);
    }
    .rail-list {
      display: grid;
    }
    .alert-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 11px 15px;
      border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
      text-decoration: none;
      color: inherit;
      transition: background 0.14s ease;
    }
    .alert-row:last-child {
      border-bottom: none;
    }
    .alert-row:hover {
      background: var(--smp-surface-soft);
    }
    .alert-copy {
      display: grid;
      gap: 1px;
      min-width: 0;
    }
    .alert-copy strong {
      font-size: 0.81rem;
      font-weight: 600;
      color: var(--smp-text);
    }
    .alert-copy small {
      font-size: 0.72rem;
      color: var(--smp-muted);
    }
    .alert-count {
      font-size: 0.96rem;
      font-weight: 800;
      font-variant-numeric: tabular-nums;
      color: var(--smp-text);
      flex: 0 0 auto;
    }
    .alert-row.tone-danger .alert-count { color: var(--smp-danger); }
    .alert-row.tone-warning .alert-count { color: var(--smp-warning-deep, var(--smp-warning)); }
    .alert-row.tone-success .alert-count { color: var(--smp-success-deep, var(--smp-success)); }

    .inbox-preview {
      display: grid;
      padding: 10px 15px 12px;
      border-top: 1px solid var(--smp-border-soft, var(--smp-border));
      gap: 6px;
    }
    .sub-label {
      font-size: 0.72rem;
      font-weight: 600;
      color: var(--smp-muted);
    }
    .inbox-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      text-decoration: none;
      color: inherit;
      font-size: 0.77rem;
      padding: 3px 0;
    }
    .inbox-item strong {
      color: var(--smp-text);
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .inbox-item small {
      color: var(--smp-muted);
      font-variant-numeric: tabular-nums;
      flex: 0 0 auto;
    }

    .activity-row {
      display: grid;
      gap: 2px;
      padding: 10px 15px;
      border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
      text-decoration: none;
      color: inherit;
      transition: background 0.14s ease;
    }
    .activity-row:last-child {
      border-bottom: none;
    }
    .activity-row:hover {
      background: var(--smp-surface-soft);
    }
    .activity-row strong {
      font-size: 0.8rem;
      font-weight: 600;
      color: var(--smp-text);
      line-height: 1.35;
    }
    .activity-row small {
      font-size: 0.72rem;
      color: var(--smp-muted);
      font-variant-numeric: tabular-nums;
    }

    @media (max-width: 1180px) {
      .hub-layout {
        grid-template-columns: 1fr;
      }
    }
    @media (max-width: 900px) {
      .shortcuts-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .shortcut-row:nth-child(3n) {
        border-inline-end: 1px solid var(--smp-border-soft, var(--smp-border));
      }
      .shortcut-row:nth-child(2n) {
        border-inline-end: none;
      }
      .shortcut-row:nth-last-child(-n + 3) {
        border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
      }
      .shortcut-row:nth-last-child(-n + 2) {
        border-bottom: none;
      }
      .indicators-strip {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .indicator-cell:nth-child(2n) {
        border-inline-end: none;
      }
      .indicator-cell:nth-child(-n + 2) {
        border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
      }
    }
    @media (max-width: 640px) {
      .hub-header {
        flex-direction: column;
        align-items: flex-start;
      }
      .header-user {
        text-align: start;
      }
      .spaces-grid {
        grid-template-columns: 1fr;
      }
      .shortcuts-grid {
        grid-template-columns: 1fr;
      }
      .shortcut-row {
        border-inline-end: none !important;
        border-bottom: 1px solid var(--smp-border-soft, var(--smp-border)) !important;
      }
      .shortcut-row:last-child {
        border-bottom: none !important;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .indicator-cell, .space-card, .space-open, .shortcut-row, .alert-row, .activity-row {
        transition: none;
      }
    }
  `],
})
export class WorkspaceHubPage implements OnInit {
  readonly session = inject(AuthSessionService);
  private readonly hubService = inject(WorkspaceHubService);
  private readonly setupRepo = inject(SetupRepository);
  private readonly dashboardRepo = inject(DashboardRepository);
  private readonly inboxService = inject(InboxReadService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  readonly today = new Date();
  readonly summary = signal<WorkspaceHubSummary | null>(null);
  readonly companyName = signal<string>('');
  readonly recentActivities = signal<DashboardActivity[]>([]);
  readonly inboxItems = signal<InboxEntry[]>([]);

  readonly isAdmin = computed(() => this.session.role() === 'ADMIN');
  readonly visibleWorkspaces = computed(() => workspacesForRole(this.session.role()));

  /** Distinct business home spaces per user architecture (Stock, Ventes, Achats, Statistiques, Sessions) */
  readonly businessSpaces = computed<SpaceEntry[]>(() => {
    const admin = this.isAdmin();
    const list: SpaceEntry[] = [
      {
        id: 'space-stock',
        labelKey: 'workspaces.stock.title',
        descKey: 'workspaces.stock.desc',
        route: '/app/stock/dashboard',
        links: admin
          ? [
              { labelKey: 'workspaces.stock.nav.catalog', route: '/app/products' },
              { labelKey: 'workspaces.stock.nav.locations', route: '/app/stock/locations' },
              { labelKey: 'workspaces.stock.nav.inventory', route: '/app/stock/inventory' },
            ]
          : [
              { labelKey: 'workspaces.stock.nav.catalog', route: '/app/products' },
              { labelKey: 'workspaces.stock.nav.exits', route: '/app/stock/exit' },
              { labelKey: 'workspaces.stock.nav.inventory', route: '/app/stock/inventory' },
            ],
      },
      {
        id: 'space-sales',
        labelKey: 'workspaces.entreprise.nav.sales',
        descKey: 'workspaces.entreprise.cards.sales',
        route: '/app/invoices/sale',
        links: [
          { labelKey: 'workspaces.entreprise.nav.invoices', route: '/app/invoices/history' },
          { labelKey: 'workspaces.entreprise.nav.documents', route: '/app/invoices/documents' },
          { labelKey: 'nav.invoiceReturns', route: '/app/invoices/returns' },
        ],
      },
    ];

    if (admin) {
      list.push({
        id: 'space-purchases',
        labelKey: 'workspaces.entreprise.nav.purchases',
        descKey: 'workspaces.entreprise.cards.purchases',
        route: '/app/stock/receiving',
        links: [
          { labelKey: 'workspaces.entreprise.nav.suppliers', route: '/app/admin/suppliers' },
          { labelKey: 'commercial.purchases.new_invoice_btn', route: '/app/invoices/purchase/create' },
          { labelKey: 'workspaces.entreprise.nav.customers', route: '/app/admin/customers' },
        ],
      });
    }

    list.push({
      id: 'space-stats',
      labelKey: 'workspaces.statistiques.title',
      descKey: 'workspaces.statistiques.desc',
      route: '/app/dashboard',
      links: admin
        ? [
            { labelKey: 'workspaces.statistiques.nav.today', route: '/app/activity' },
            { labelKey: 'workspaces.statistiques.nav.reports', route: '/app/reports' },
            { labelKey: 'workspaces.statistiques.nav.audit', route: '/app/audit' },
          ]
        : [
            { labelKey: 'workspaces.statistiques.nav.today', route: '/app/activity' },
            { labelKey: 'workspaces.statistiques.nav.reports', route: '/app/reports' },
          ],
    });

    const sessWs = this.visibleWorkspaces().find((w) => w.id === 'sessions');
    if (sessWs) {
      list.push({
        id: 'space-sessions',
        labelKey: sessWs.labelKey,
        descKey: sessWs.descriptionKey,
        route: workspaceHomeRouteForRole(sessWs, this.session.role()),
        links: admin
          ? [
              { labelKey: 'workspaces.sessions.nav.calendar', route: '/app/sessions/calendar' },
              { labelKey: 'workspaces.sessions.nav.history', route: '/app/agent-sessions' },
            ]
          : [
              { labelKey: 'workspaces.sessions.nav.calendar', route: '/app/sessions/calendar' },
            ],
      });
    }

    if (admin) {
      list.push({
        id: 'space-admin',
        labelKey: 'workspaces.entreprise.title',
        descKey: 'workspaces.entreprise.desc',
        route: '/app/entreprise',
        links: [
          { labelKey: 'workspaces.entreprise.nav.company', route: '/app/settings/company' },
          { labelKey: 'nav.users', route: '/app/users' },
          { labelKey: 'workspaces.dataExchange.title', route: '/app/data-exchange/backups' },
        ],
      });
    }

    return list;
  });

  readonly frequentShortcuts = computed<QuickShortcut[]>(() => {
    if (this.isAdmin()) {
      return [
        { id: 'sc-sale', labelKey: 'workspaces.hub.sc_new_sale', hintKey: 'workspaces.hub.sc_new_sale_hint', route: '/app/invoices/sale', icon: 'sale' },
        { id: 'sc-purchase', labelKey: 'workspaces.hub.sc_new_purchase', hintKey: 'workspaces.hub.sc_new_purchase_hint', route: '/app/stock/receiving/new', icon: 'purchase' },
        { id: 'sc-customers', labelKey: 'workspaces.hub.sc_customers', hintKey: 'workspaces.hub.sc_customers_hint', route: '/app/admin/customers', icon: 'customers' },
        { id: 'sc-suppliers', labelKey: 'workspaces.hub.sc_suppliers', hintKey: 'workspaces.hub.sc_suppliers_hint', route: '/app/admin/suppliers', icon: 'suppliers' },
        { id: 'sc-products', labelKey: 'workspaces.hub.sc_products', hintKey: 'workspaces.hub.sc_products_hint', route: '/app/products', icon: 'products' },
        { id: 'sc-sessions', labelKey: 'workspaces.hub.sc_sessions', hintKey: 'workspaces.hub.sc_sessions_hint', route: '/app/sessions', icon: 'session' },
      ];
    }
    return [
      { id: 'sc-my-session', labelKey: 'workspaces.hub.sc_my_session', hintKey: 'workspaces.hub.sc_my_session_hint', route: '/app/pos-management/daily-session', icon: 'session' },
      { id: 'sc-sale', labelKey: 'workspaces.hub.sc_new_sale', hintKey: 'workspaces.hub.sc_new_sale_hint', route: '/app/invoices/sale', icon: 'sale' },
      { id: 'sc-quick', labelKey: 'workspaces.hub.sc_quick_sale', hintKey: 'workspaces.hub.sc_quick_sale_hint', route: '/app/invoices/quick-sale', icon: 'quick' },
      { id: 'sc-invoices', labelKey: 'workspaces.hub.sc_invoices', hintKey: 'workspaces.hub.sc_invoices_hint', route: '/app/invoices/history', icon: 'invoices' },
      { id: 'sc-catalog', labelKey: 'workspaces.hub.sc_catalog', hintKey: 'workspaces.hub.sc_catalog_hint', route: '/app/products', icon: 'products' },
      { id: 'sc-inventory', labelKey: 'workspaces.hub.sc_inventory', hintKey: 'workspaces.hub.sc_inventory_hint', route: '/app/stock/inventory', icon: 'inventory' },
    ];
  });

  readonly essentialIndicators = computed<EssentialIndicator[]>(() => {
    const s = this.summary();
    if (!s) return [];
    if (this.isAdmin()) {
      return [
        {
          id: 'ind-pending',
          labelKey: 'workspaces.hub.ind_pending_invoices',
          value: String(s.enterprise.pendingInvoices),
          route: '/app/invoices/history',
          tone: s.enterprise.pendingInvoices > 0 ? 'warning' : 'success',
        },
        {
          id: 'ind-alerts',
          labelKey: 'workspaces.hub.ind_stock_alerts',
          value: String(s.stock.alertsCount),
          route: '/app/stock/dashboard',
          tone: s.stock.alertsCount > 0 ? 'danger' : 'success',
        },
        {
          id: 'ind-sessions',
          labelKey: 'workspaces.hub.ind_open_sessions',
          value: String(s.sessions.openSessions),
          route: '/app/sessions',
          tone: 'primary',
        },
        {
          id: 'ind-partners',
          labelKey: 'workspaces.hub.ind_partners',
          value: `${s.enterprise.customersCount} / ${s.enterprise.suppliersCount}`,
          route: '/app/admin/customers',
          tone: 'primary',
        },
      ];
    }
    return [
      {
        id: 'ind-my-sessions',
        labelKey: 'workspaces.hub.ind_open_sessions',
        value: String(s.sessions.openSessions),
        route: '/app/pos-management/daily-session',
        tone: s.sessions.openSessions > 0 ? 'success' : 'warning',
      },
      {
        id: 'ind-catalog',
        labelKey: 'workspaces.hub.ind_products',
        value: String(s.stock.productsCount),
        route: '/app/products',
        tone: 'primary',
      },
      {
        id: 'ind-alerts',
        labelKey: 'workspaces.hub.ind_stock_alerts',
        value: String(s.stock.alertsCount),
        route: '/app/stock/dashboard',
        tone: s.stock.alertsCount > 0 ? 'danger' : 'success',
      },
      {
        id: 'ind-pending',
        labelKey: 'workspaces.hub.ind_pending_invoices',
        value: String(s.enterprise.pendingInvoices),
        route: '/app/invoices/history',
        tone: s.enterprise.pendingInvoices > 0 ? 'warning' : 'success',
      },
    ];
  });

  readonly usefulAlerts = computed<UsefulAlert[]>(() => {
    const s = this.summary();
    if (!s) return [];
    const alerts: UsefulAlert[] = [];
    if (s.stock.alertsCount > 0) {
      alerts.push({
        id: 'al-stock',
        label: this.translate.instant('workspaces.hub.alert_stock_label'),
        detail: this.translate.instant('workspaces.hub.alert_stock_detail'),
        route: '/app/stock/dashboard',
        tone: 'danger',
        count: s.stock.alertsCount,
      });
    }
    if (s.enterprise.pendingInvoices > 0) {
      alerts.push({
        id: 'al-pending',
        label: this.translate.instant('workspaces.hub.alert_pending_label'),
        detail: this.translate.instant('workspaces.hub.alert_pending_detail'),
        route: '/app/invoices/history',
        tone: 'warning',
        count: s.enterprise.pendingInvoices,
      });
    }
    if (s.sessions.openSessions > 0) {
      alerts.push({
        id: 'al-sessions',
        label: this.translate.instant('workspaces.hub.alert_sessions_label'),
        detail: this.translate.instant('workspaces.hub.alert_sessions_detail'),
        route: this.isAdmin() ? '/app/sessions' : '/app/pos-management/daily-session',
        tone: 'success',
        count: s.sessions.openSessions,
      });
    }
    return alerts;
  });

  readonly trackByKey = (_i: number, item: { id: string }) => item.id;
  readonly trackByActivity = (i: number, act: DashboardActivity) => act.id ?? `${i}`;

  ngOnInit(): void {
    this.hubService
      .getSummary()
      .pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef))
      .subscribe((data) => {
        if (data) this.summary.set(data);
      });

    this.setupRepo
      .getCompany()
      .pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef))
      .subscribe((company) => {
        if (company?.companyName) this.companyName.set(company.companyName);
      });

    this.dashboardRepo
      .getActivities(5)
      .pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef))
      .subscribe((res) => {
        if (res?.recentActivities) {
          this.recentActivities.set(res.recentActivities.slice(0, 5));
        }
      });

    if (this.isAdmin()) {
      this.inboxService
        .getInbox(0, 3)
        .pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef))
        .subscribe((res) => {
          const list = res?.entries ?? [];
          if (Array.isArray(list)) this.inboxItems.set(list.slice(0, 3));
        });
    }
  }
}
