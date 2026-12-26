import { CommonModule, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { PageHeaderComponent } from '../../../shared/ui/page-header.component';
import { SmpButtonComponent } from '../../../shared/ui/smp-button.component';
import { SmpIconComponent } from '../../../shared/ui/smp-icon.component';
import { StatusBadgeComponent, StatusTone } from '../../../shared/ui/status-badge.component';
import {
  BackupRecord,
  DataExchangeHistoryRecord,
  WorkspaceHubService,
} from '../../../core/services/workspace-hub.service';

export type BackupTypeFilter = 'ALL' | 'FULL_SNAPSHOT' | 'SAFETY_PRE_RESTORE';
export type HistoryTypeFilter = 'ALL' | 'BACKUP' | 'RESTORE' | 'IMPORT' | 'EXPORT';

interface FeedbackMessage {
  tone: 'success' | 'error' | 'warning';
  text: string;
}

@Component({
  selector: 'app-data-database-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    DatePipe,
    TranslatePipe,
    PageHeaderComponent,
    SmpButtonComponent,
    SmpIconComponent,
    StatusBadgeComponent,
  ],
  template: `
    <div class="bkp-page">
      <!-- 1. UNIFIED HEADER -->
      <app-page-header
        [eyebrow]="'workspaces.dataExchange.title' | translate"
        [title]="'workspaces.dataExchange.nav.backups' | translate"
        [description]="'workspaces.dataExchange.db_desc' | translate"
      >
        <button
          smpButton
          variant="secondary"
          size="sm"
          type="button"
          [disabled]="loading() || busy()"
          (click)="refresh()"
        >
          <smp-icon name="refresh-cw" size="xs" />
          <span>{{ 'workspaces.dataExchange.backupPage.refresh' | translate }}</span>
        </button>
        <a smpButton variant="secondary" size="sm" routerLink="/app/data-exchange/export">
          <smp-icon name="download" size="xs" />
          <span>{{ 'workspaces.dataExchange.nav.export' | translate }}</span>
        </a>
      </app-page-header>

      <!-- 2. EXPLICIT BACKEND AVAILABILITY BANNER (shown when 501 detected) -->
      <section class="backend-banner" role="alert" *ngIf="backendUnavailable501()">
        <div class="banner-icon" aria-hidden="true">
          <smp-icon name="alert-triangle" size="md" />
        </div>
        <div class="banner-copy">
          <div class="banner-head">
            <strong>{{ 'workspaces.dataExchange.backupPage.banner_501_title' | translate }}</strong>
            <app-status-badge
              [label]="'workspaces.dataExchange.backupPage.eyebrow_status_readonly' | translate"
              tone="warning"
            />
          </div>
          <p>{{ 'workspaces.dataExchange.backupPage.banner_501_body' | translate }}</p>
        </div>
      </section>

      <!-- 3. ACTION FEEDBACK BANNER -->
      <section
        class="feedback-banner"
        *ngIf="feedback() as fb"
        [class.tone-success]="fb.tone === 'success'"
        [class.tone-error]="fb.tone === 'error'"
        [class.tone-warning]="fb.tone === 'warning'"
        role="status"
        aria-live="polite"
      >
        <smp-icon
          [name]="fb.tone === 'success' ? 'check-circle-2' : (fb.tone === 'warning' ? 'alert-triangle' : 'x-circle')"
          size="sm"
        />
        <span>{{ fb.text }}</span>
        <button
          smpButton
          variant="icon"
          size="sm"
          type="button"
          class="feedback-close"
          [attr.aria-label]="'workspaces.dataExchange.backupPage.close' | translate"
          (click)="feedback.set(null)"
        >
          <smp-icon name="x" size="xs" />
        </button>
      </section>

      <!-- 4. PROTECTION OVERVIEW KPI STRIP -->
      <section class="kpi-grid" [attr.aria-label]="'workspaces.dataExchange.backupPage.kpi_protection_label' | translate">
        <article class="kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">{{ 'workspaces.dataExchange.backupPage.kpi_protection_label' | translate }}</span>
            <smp-icon name="shield-check" size="xs" class="kpi-icon" />
          </div>
          <div class="kpi-value-row">
            <app-status-badge [label]="protectionBadge().label" [tone]="protectionBadge().tone" />
          </div>
          <span class="kpi-sub">
            {{ backendUnavailable501()
              ? ('workspaces.dataExchange.backupPage.eyebrow_status_readonly' | translate)
              : ('workspaces.dataExchange.backupPage.kpi_count_sub' | translate) }}
          </span>
        </article>

        <article class="kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">{{ 'workspaces.dataExchange.backupPage.kpi_count_label' | translate }}</span>
            <smp-icon name="archive" size="xs" class="kpi-icon" />
          </div>
          <strong class="kpi-value tabular">{{ backupsLoadError() ? '—' : backups().length }}</strong>
          <span class="kpi-sub">{{ 'workspaces.dataExchange.backupPage.kpi_count_sub' | translate }}</span>
        </article>

        <article class="kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">{{ 'workspaces.dataExchange.backupPage.kpi_latest_label' | translate }}</span>
            <smp-icon name="clock" size="xs" class="kpi-icon" />
          </div>
          <strong class="kpi-value kpi-date tabular">
            {{ latestBackupDate() ? (latestBackupDate() | date:'short') : ('workspaces.dataExchange.backupPage.kpi_latest_none' | translate) }}
          </strong>
          <span class="kpi-sub">{{ 'workspaces.dataExchange.backupPage.kpi_latest_sub' | translate }}</span>
        </article>

        <article class="kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">{{ 'workspaces.dataExchange.backupPage.kpi_size_label' | translate }}</span>
            <smp-icon name="database" size="xs" class="kpi-icon" />
          </div>
          <strong class="kpi-value tabular">{{ backupsLoadError() ? '—' : formatBytes(totalSizeBytes()) }}</strong>
          <span class="kpi-sub">{{ 'workspaces.dataExchange.backupPage.kpi_size_sub' | translate }}</span>
        </article>
      </section>

      <!-- 5. MAIN 2-COLUMN WORKSPACE -->
      <div class="workspace-grid">
        <div class="main-col">
          <!-- CREATE BACKUP PANEL -->
          <section class="panel-card">
            <header class="panel-head">
              <div class="panel-title-wrap">
                <smp-icon name="archive" size="sm" />
                <div>
                  <h3>{{ 'workspaces.dataExchange.backupPage.create_section_title' | translate }}</h3>
                  <p>{{ 'workspaces.dataExchange.backupPage.create_section_desc' | translate }}</p>
                </div>
              </div>
              <app-status-badge
                *ngIf="busyAction() === 'create'"
                [label]="'workspaces.dataExchange.backupPage.status_in_progress' | translate"
                tone="primary"
              />
              <app-status-badge
                *ngIf="busyAction() !== 'create' && backendUnavailable501()"
                [label]="'workspaces.dataExchange.backupPage.eyebrow_status_readonly' | translate"
                tone="warning"
              />
            </header>

            <form class="create-form" (ngSubmit)="createBackup()">
              <div class="field-group">
                <label for="backupLabelInput">
                  {{ 'workspaces.dataExchange.backupPage.create_label_field' | translate }}
                </label>
                <input
                  id="backupLabelInput"
                  name="backupLabel"
                  type="text"
                  maxlength="120"
                  [(ngModel)]="backupLabel"
                  [disabled]="busy()"
                  [placeholder]="'workspaces.dataExchange.backup_label_ph' | translate"
                />
                <small class="field-hint">{{ 'workspaces.dataExchange.backupPage.create_label_hint' | translate }}</small>
              </div>
              <button
                smpButton
                variant="primary"
                size="md"
                type="submit"
                class="create-submit"
                [disabled]="busy()"
              >
                <smp-icon [name]="busyAction() === 'create' ? 'refresh-cw' : 'archive'" size="xs" />
                <span>
                  {{ busyAction() === 'create'
                    ? ('workspaces.dataExchange.backupPage.create_btn_busy' | translate)
                    : ('workspaces.dataExchange.create_backup_btn' | translate) }}
                </span>
              </button>
            </form>
          </section>

          <!-- BACKUPS LIST PANEL -->
          <section class="panel-card">
            <header class="panel-head">
              <div class="panel-title-wrap">
                <smp-icon name="history" size="sm" />
                <div>
                  <h3>{{ 'workspaces.dataExchange.backups_list_title' | translate }}</h3>
                  <p>{{ 'workspaces.dataExchange.backupPage.backups_section_desc' | translate }}</p>
                </div>
              </div>
              <span class="result-count tabular">
                {{ 'workspaces.dataExchange.backupPage.results_count' | translate: { count: filteredBackups().length } }}
              </span>
            </header>

            <div class="filter-bar">
              <div class="search-wrap">
                <smp-icon name="search" size="xs" class="search-ico" />
                <input
                  type="search"
                  [ngModel]="backupSearch()"
                  (ngModelChange)="backupSearch.set($event)"
                  [placeholder]="'workspaces.dataExchange.backupPage.search_backups_ph' | translate"
                  [attr.aria-label]="'workspaces.dataExchange.backupPage.search_backups_ph' | translate"
                />
              </div>

              <select
                [ngModel]="backupTypeFilter()"
                (ngModelChange)="backupTypeFilter.set($event)"
                [attr.aria-label]="'workspaces.dataExchange.col_type' | translate"
              >
                <option value="ALL">{{ 'workspaces.dataExchange.backupPage.filter_type_all' | translate }}</option>
                <option value="FULL_SNAPSHOT">{{ 'workspaces.dataExchange.backupPage.filter_type_full' | translate }}</option>
                <option value="SAFETY_PRE_RESTORE">{{ 'workspaces.dataExchange.backupPage.filter_type_safety' | translate }}</option>
              </select>

              <button
                *ngIf="backupSearch() || backupTypeFilter() !== 'ALL'"
                smpButton
                variant="ghost"
                size="sm"
                type="button"
                (click)="resetBackupFilters()"
              >
                {{ 'workspaces.dataExchange.backupPage.reset_filters' | translate }}
              </button>
            </div>

            <!-- Loading -->
            <div class="state-box" *ngIf="loading()" role="status" aria-live="polite">
              <smp-icon name="refresh-cw" size="md" />
              <span>{{ 'common.loading' | translate }}</span>
            </div>

            <!-- Load error -->
            <div class="state-box state-error" *ngIf="!loading() && backupsLoadError()" role="alert">
              <smp-icon name="x-circle" size="md" />
              <div>
                <strong>{{ 'workspaces.dataExchange.backupPage.load_err_backups' | translate }}</strong>
              </div>
              <button smpButton variant="secondary" size="sm" type="button" (click)="refresh()">
                {{ 'workspaces.dataExchange.backupPage.retry' | translate }}
              </button>
            </div>

            <!-- Empty state -->
            <div class="state-box" *ngIf="!loading() && !backupsLoadError() && filteredBackups().length === 0">
              <smp-icon name="archive" size="lg" />
              <div>
                <strong>
                  {{ (backups().length === 0
                    ? 'workspaces.dataExchange.backupPage.empty_backups_title'
                    : 'workspaces.dataExchange.backupPage.empty_filtered_title') | translate }}
                </strong>
                <p>
                  {{ (backups().length === 0
                    ? 'workspaces.dataExchange.backupPage.empty_backups_desc'
                    : 'workspaces.dataExchange.backupPage.empty_filtered_desc') | translate }}
                </p>
              </div>
              <button
                *ngIf="backups().length > 0"
                smpButton
                variant="secondary"
                size="sm"
                type="button"
                (click)="resetBackupFilters()"
              >
                {{ 'workspaces.dataExchange.backupPage.reset_filters' | translate }}
              </button>
            </div>

            <!-- Table -->
            <div class="table-wrap" *ngIf="!loading() && !backupsLoadError() && filteredBackups().length > 0">
              <table>
                <thead>
                  <tr>
                    <th>{{ 'workspaces.dataExchange.col_label' | translate }}</th>
                    <th>{{ 'workspaces.dataExchange.col_type' | translate }}</th>
                    <th>{{ 'workspaces.dataExchange.col_date' | translate }}</th>
                    <th class="num-col">{{ 'workspaces.dataExchange.col_size' | translate }}</th>
                    <th>{{ 'workspaces.dataExchange.backupPage.col_state' | translate }}</th>
                    <th class="actions-head">{{ 'workspaces.dataExchange.col_actions' | translate }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    *ngFor="let b of filteredBackups(); trackBy: trackById"
                    [class.is-selected]="selectedBackup()?.id === b.id"
                    (click)="selectBackup(b)"
                  >
                    <td>
                      <strong class="row-title">{{ b.label }}</strong>
                      <div class="row-meta tabular">
                        {{ 'workspaces.dataExchange.backupPage.col_counts' | translate: {
                          products: b.counts?.products ?? 0,
                          invoices: b.counts?.invoices ?? 0,
                          customers: b.counts?.customers ?? 0
                        } }}
                      </div>
                    </td>
                    <td>
                      <app-status-badge
                        [label]="backupTypeLabel(b.type)"
                        [tone]="b.type === 'SAFETY_PRE_RESTORE' ? 'warning' : 'secondary'"
                        [showIndicator]="false"
                      />
                    </td>
                    <td class="tabular nowrap">{{ b.createdAt | date:'short' }}</td>
                    <td class="num-col tabular nowrap">{{ formatBytes(b.sizeBytes) }}</td>
                    <td>
                      <div class="state-cell">
                        <app-status-badge
                          [label]="backupStateLabel(b)"
                          [tone]="backupStateTone(b)"
                        />
                        <app-status-badge
                          *ngIf="backendUnavailable501()"
                          [label]="'workspaces.dataExchange.backupPage.status_restore_unavailable' | translate"
                          tone="warning"
                          [showIndicator]="false"
                        />
                      </div>
                    </td>
                    <td class="actions-cell" (click)="$event.stopPropagation()">
                      <button
                        smpButton
                        variant="ghost"
                        size="sm"
                        type="button"
                        (click)="selectBackup(b)"
                        [title]="'workspaces.dataExchange.backupPage.btn_details' | translate"
                      >
                        <smp-icon name="eye" size="xs" />
                        <span>{{ 'workspaces.dataExchange.backupPage.btn_details' | translate }}</span>
                      </button>
                      <button
                        smpButton
                        variant="secondary"
                        size="sm"
                        type="button"
                        [disabled]="busy()"
                        (click)="attemptDownload(b)"
                        [title]="'workspaces.dataExchange.download' | translate"
                      >
                        <smp-icon name="download" size="xs" />
                        <span>{{ 'workspaces.dataExchange.download' | translate }}</span>
                      </button>
                      <button
                        smpButton
                        variant="danger"
                        size="sm"
                        type="button"
                        [disabled]="busy() || backendUnavailable501()"
                        (click)="openRestoreModal(b)"
                        [title]="backendUnavailable501()
                          ? ('workspaces.dataExchange.backupPage.status_restore_unavailable' | translate)
                          : ('workspaces.dataExchange.restore' | translate)"
                      >
                        <smp-icon name="rotate-ccw" size="xs" />
                        <span>{{ 'workspaces.dataExchange.restore' | translate }}</span>
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <!-- OPERATION HISTORY PANEL -->
          <section class="panel-card">
            <header class="panel-head">
              <div class="panel-title-wrap">
                <smp-icon name="clipboard-list" size="sm" />
                <div>
                  <h3>{{ 'workspaces.dataExchange.history_title' | translate }}</h3>
                  <p>{{ 'workspaces.dataExchange.backupPage.history_section_desc' | translate }}</p>
                </div>
              </div>
              <select
                class="head-select"
                [ngModel]="historyTypeFilter()"
                (ngModelChange)="historyTypeFilter.set($event)"
                [attr.aria-label]="'workspaces.dataExchange.col_type' | translate"
              >
                <option value="ALL">{{ 'workspaces.dataExchange.backupPage.history_filter_all' | translate }}</option>
                <option value="BACKUP">{{ 'workspaces.dataExchange.backupPage.history_filter_backup' | translate }}</option>
                <option value="RESTORE">{{ 'workspaces.dataExchange.backupPage.history_filter_restore' | translate }}</option>
                <option value="IMPORT">{{ 'workspaces.dataExchange.backupPage.history_filter_import' | translate }}</option>
                <option value="EXPORT">{{ 'workspaces.dataExchange.backupPage.history_filter_export' | translate }}</option>
              </select>
            </header>

            <div class="state-box" *ngIf="loading()" role="status" aria-live="polite">
              <smp-icon name="refresh-cw" size="md" />
              <span>{{ 'common.loading' | translate }}</span>
            </div>

            <div class="state-box state-error" *ngIf="!loading() && historyLoadError()" role="alert">
              <smp-icon name="x-circle" size="md" />
              <strong>{{ 'workspaces.dataExchange.backupPage.load_err_history' | translate }}</strong>
              <button smpButton variant="secondary" size="sm" type="button" (click)="refresh()">
                {{ 'workspaces.dataExchange.backupPage.retry' | translate }}
              </button>
            </div>

            <div class="state-box" *ngIf="!loading() && !historyLoadError() && filteredHistory().length === 0">
              <smp-icon name="history" size="lg" />
              <div>
                <strong>{{ 'workspaces.dataExchange.backupPage.empty_history_title' | translate }}</strong>
                <p>{{ 'workspaces.dataExchange.backupPage.empty_history_desc' | translate }}</p>
              </div>
            </div>

            <div class="table-wrap" *ngIf="!loading() && !historyLoadError() && filteredHistory().length > 0">
              <table>
                <thead>
                  <tr>
                    <th>{{ 'workspaces.dataExchange.col_date' | translate }}</th>
                    <th>{{ 'workspaces.dataExchange.col_type' | translate }}</th>
                    <th>{{ 'workspaces.dataExchange.col_summary' | translate }}</th>
                    <th>{{ 'workspaces.dataExchange.backupPage.col_operator' | translate }}</th>
                    <th>{{ 'workspaces.dataExchange.col_status' | translate }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr *ngFor="let h of filteredHistory(); trackBy: trackById">
                    <td class="tabular nowrap">{{ h.createdAt | date:'short' }}</td>
                    <td>
                      <app-status-badge [label]="h.type" tone="secondary" [showIndicator]="false" />
                    </td>
                    <td>{{ h.summary }}</td>
                    <td class="muted-cell">{{ h.performedBy || '—' }}</td>
                    <td>
                      <app-status-badge [label]="historyStatusLabel(h.status)" [tone]="historyStatusTone(h.status)" />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <!-- RIGHT RAIL: DETAIL / VERIFICATION + POLICY -->
        <aside class="side-col">
          <!-- DETAIL & VERIFICATION PANEL -->
          <section class="panel-card sticky-card">
            <header class="panel-head compact">
              <div class="panel-title-wrap">
                <smp-icon name="shield-check" size="sm" />
                <h3>{{ 'workspaces.dataExchange.backupPage.detail_title' | translate }}</h3>
              </div>
              <button
                *ngIf="selectedBackup()"
                smpButton
                variant="icon"
                size="sm"
                type="button"
                [attr.aria-label]="'workspaces.dataExchange.backupPage.close' | translate"
                (click)="selectedBackup.set(null)"
              >
                <smp-icon name="x" size="xs" />
              </button>
            </header>

            <div class="detail-empty" *ngIf="!selectedBackup()">
              <smp-icon name="eye" size="lg" />
              <strong>{{ 'workspaces.dataExchange.backupPage.detail_empty_title' | translate }}</strong>
              <p>{{ 'workspaces.dataExchange.backupPage.detail_empty_desc' | translate }}</p>
            </div>

            <div class="detail-body" *ngIf="selectedBackup() as b">
              <div class="detail-heading">
                <strong>{{ b.label }}</strong>
                <div class="detail-badges">
                  <app-status-badge [label]="backupTypeLabel(b.type)" tone="secondary" [showIndicator]="false" />
                  <app-status-badge
                    [label]="'workspaces.dataExchange.backupPage.status_unverified' | translate"
                    tone="warning"
                  />
                </div>
              </div>

              <dl class="detail-meta">
                <div>
                  <dt>{{ 'workspaces.dataExchange.backupPage.detail_id' | translate }}</dt>
                  <dd class="mono">{{ b.id }}</dd>
                </div>
                <div>
                  <dt>{{ 'workspaces.dataExchange.backupPage.detail_date' | translate }}</dt>
                  <dd class="tabular">{{ b.createdAt | date:'medium' }}</dd>
                </div>
                <div>
                  <dt>{{ 'workspaces.dataExchange.backupPage.detail_size' | translate }}</dt>
                  <dd class="tabular">{{ formatBytes(b.sizeBytes) }}</dd>
                </div>
              </dl>

              <div class="verification-box">
                <div class="verification-head">
                  <smp-icon name="info" size="xs" />
                  <strong>{{ 'workspaces.dataExchange.backupPage.detail_verification' | translate }}</strong>
                </div>
                <p>{{ 'workspaces.dataExchange.backupPage.detail_verification_note' | translate }}</p>
              </div>

              <div class="counts-block">
                <span class="block-label">{{ 'workspaces.dataExchange.backupPage.detail_contents' | translate }}</span>
                <div class="counts-grid">
                  <div>
                    <strong class="tabular">{{ b.counts?.products ?? 0 }}</strong>
                    <span>{{ 'workspaces.dataExchange.backupPage.cnt_products' | translate }}</span>
                  </div>
                  <div>
                    <strong class="tabular">{{ b.counts?.categories ?? 0 }}</strong>
                    <span>{{ 'workspaces.dataExchange.backupPage.cnt_categories' | translate }}</span>
                  </div>
                  <div>
                    <strong class="tabular">{{ b.counts?.customers ?? 0 }}</strong>
                    <span>{{ 'workspaces.dataExchange.backupPage.cnt_customers' | translate }}</span>
                  </div>
                  <div>
                    <strong class="tabular">{{ b.counts?.suppliers ?? 0 }}</strong>
                    <span>{{ 'workspaces.dataExchange.backupPage.cnt_suppliers' | translate }}</span>
                  </div>
                  <div>
                    <strong class="tabular">{{ b.counts?.invoices ?? 0 }}</strong>
                    <span>{{ 'workspaces.dataExchange.backupPage.cnt_invoices' | translate }}</span>
                  </div>
                </div>
              </div>

              <div class="detail-actions">
                <button
                  smpButton
                  variant="secondary"
                  size="sm"
                  type="button"
                  [disabled]="busy()"
                  (click)="attemptDownload(b)"
                >
                  <smp-icon name="download" size="xs" />
                  <span>{{ 'workspaces.dataExchange.download' | translate }}</span>
                </button>
                <button
                  smpButton
                  variant="danger"
                  size="sm"
                  type="button"
                  [disabled]="busy() || backendUnavailable501()"
                  (click)="openRestoreModal(b)"
                >
                  <smp-icon name="rotate-ccw" size="xs" />
                  <span>{{ 'workspaces.dataExchange.restore' | translate }}</span>
                </button>
              </div>
              <small class="detail-footnote" *ngIf="backendUnavailable501()">
                {{ 'workspaces.dataExchange.backupPage.detail_restore_blocked' | translate }}
              </small>
              <small class="detail-footnote" *ngIf="!backendUnavailable501()">
                {{ 'workspaces.dataExchange.backupPage.detail_download_note' | translate }}
              </small>
            </div>
          </section>

          <!-- POLICY & PARAMETERS PANEL (HONEST CAPABILITIES ONLY) -->
          <section class="panel-card">
            <header class="panel-head compact">
              <div class="panel-title-wrap">
                <smp-icon name="server" size="sm" />
                <h3>{{ 'workspaces.dataExchange.backupPage.policy_title' | translate }}</h3>
              </div>
            </header>

            <dl class="policy-list">
              <div>
                <dt>{{ 'workspaces.dataExchange.backupPage.policy_auto_label' | translate }}</dt>
                <dd>{{ 'workspaces.dataExchange.backupPage.policy_auto_value' | translate }}</dd>
              </div>
              <div>
                <dt>{{ 'workspaces.dataExchange.backupPage.policy_checksum_label' | translate }}</dt>
                <dd>{{ 'workspaces.dataExchange.backupPage.policy_checksum_value' | translate }}</dd>
              </div>
              <div>
                <dt>{{ 'workspaces.dataExchange.backupPage.policy_safety_label' | translate }}</dt>
                <dd>{{ 'workspaces.dataExchange.backupPage.policy_safety_value' | translate }}</dd>
              </div>
            </dl>

            <p class="policy-note">{{ 'workspaces.dataExchange.backupPage.policy_note' | translate }}</p>

            <div class="export-distinction">
              <strong>{{ 'workspaces.dataExchange.export_vs_backup_title' | translate }}</strong>
              <p>{{ 'workspaces.dataExchange.export_vs_backup_body' | translate }}</p>
              <a smpButton variant="secondary" size="sm" routerLink="/app/data-exchange/export">
                <smp-icon name="download" size="xs" />
                <span>{{ 'workspaces.dataExchange.backupPage.policy_export_cta' | translate }}</span>
              </a>
            </div>
          </section>
        </aside>
      </div>

      <!-- 6. SAFE RESTORE CONFIRMATION MODAL -->
      <div
        class="modal-backdrop"
        *ngIf="pendingRestore() as bkp"
        (click)="closeRestoreModal()"
      >
        <div
          class="modal-box"
          (click)="$event.stopPropagation()"
          role="dialog"
          aria-modal="true"
          [attr.aria-labelledby]="'restore-modal-title'"
        >
          <header class="modal-head">
            <div class="modal-title-wrap">
              <smp-icon name="alert-triangle" size="md" class="warn-ico" />
              <h3 id="restore-modal-title">{{ 'workspaces.dataExchange.confirm_restore_title' | translate }}</h3>
            </div>
            <button
              smpButton
              variant="icon"
              size="sm"
              type="button"
              [disabled]="busy()"
              [attr.aria-label]="'workspaces.dataExchange.backupPage.close' | translate"
              (click)="closeRestoreModal()"
            >
              <smp-icon name="x" size="xs" />
            </button>
          </header>

          <div class="modal-warning">
            <strong>{{ 'workspaces.dataExchange.backupPage.confirm_warning_title' | translate }}</strong>
            <p>{{ 'workspaces.dataExchange.confirm_restore_body' | translate: { label: bkp.label } }}</p>
          </div>

          <dl class="modal-summary">
            <div>
              <dt>{{ 'workspaces.dataExchange.col_label' | translate }}</dt>
              <dd>{{ bkp.label }}</dd>
            </div>
            <div>
              <dt>{{ 'workspaces.dataExchange.col_date' | translate }}</dt>
              <dd class="tabular">{{ bkp.createdAt | date:'medium' }}</dd>
            </div>
            <div>
              <dt>{{ 'workspaces.dataExchange.col_size' | translate }}</dt>
              <dd class="tabular">{{ formatBytes(bkp.sizeBytes) }}</dd>
            </div>
          </dl>

          <div class="consequences-box">
            <strong>{{ 'workspaces.dataExchange.backupPage.confirm_consequences_title' | translate }}</strong>
            <ul>
              <li>{{ 'workspaces.dataExchange.backupPage.confirm_cons_1' | translate }}</li>
              <li>{{ 'workspaces.dataExchange.backupPage.confirm_cons_2' | translate }}</li>
              <li>{{ 'workspaces.dataExchange.backupPage.confirm_cons_3' | translate }}</li>
            </ul>
          </div>

          <label class="ack-check">
            <input
              type="checkbox"
              [ngModel]="restoreAcknowledged()"
              (ngModelChange)="restoreAcknowledged.set($event)"
              [disabled]="busy() || backendUnavailable501()"
            />
            <span>{{ 'workspaces.dataExchange.backupPage.confirm_ack_label' | translate }}</span>
          </label>

          <p class="modal-unavail" *ngIf="backendUnavailable501()">
            {{ 'workspaces.dataExchange.backupPage.confirm_unavailable_note' | translate }}
          </p>

          <footer class="modal-actions">
            <button
              smpButton
              variant="secondary"
              size="sm"
              type="button"
              [disabled]="busy()"
              (click)="closeRestoreModal()"
            >
              {{ 'common.cancel' | translate }}
            </button>
            <button
              smpButton
              variant="danger"
              size="sm"
              type="button"
              [disabled]="!restoreAcknowledged() || busy() || backendUnavailable501()"
              (click)="confirmRestore(bkp)"
            >
              <smp-icon name="rotate-ccw" size="xs" />
              <span>{{ 'workspaces.dataExchange.confirm_restore_btn' | translate }}</span>
            </button>
          </footer>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .bkp-page {
      display: grid;
      gap: 14px;
      width: 100%;
      max-width: 1680px;
      margin: 0 auto;
    }

    /* Banners */
    .backend-banner {
      display: flex;
      gap: 12px;
      align-items: flex-start;
      padding: 12px 16px;
      border: 1px solid color-mix(in srgb, var(--smp-warning) 38%, var(--smp-border));
      border-radius: var(--smp-radius-md);
      background: color-mix(in srgb, var(--smp-warning) 9%, var(--smp-surface));
      color: var(--smp-text);
    }
    .banner-icon { color: var(--smp-warning-deep, #b45309); padding-top: 1px; }
    .banner-copy { display: grid; gap: 4px; min-width: 0; }
    .banner-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .banner-head strong { font-size: 0.88rem; font-weight: 700; color: var(--smp-text); }
    .banner-copy p { margin: 0; font-size: 0.82rem; color: var(--smp-text-secondary); line-height: 1.45; }

    .feedback-banner {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 14px;
      border-radius: var(--smp-radius-md);
      border: 1px solid var(--smp-border);
      background: var(--smp-surface);
      font-size: 0.84rem;
      font-weight: 600;
    }
    .feedback-banner.tone-success {
      border-color: color-mix(in srgb, var(--smp-success) 38%, var(--smp-border));
      background: color-mix(in srgb, var(--smp-success) 9%, var(--smp-surface));
      color: var(--smp-success-deep, #065f46);
    }
    .feedback-banner.tone-error {
      border-color: color-mix(in srgb, var(--smp-danger) 38%, var(--smp-border));
      background: color-mix(in srgb, var(--smp-danger) 9%, var(--smp-surface));
      color: var(--smp-danger-deep, #991b1b);
    }
    .feedback-banner.tone-warning {
      border-color: color-mix(in srgb, var(--smp-warning) 38%, var(--smp-border));
      background: color-mix(in srgb, var(--smp-warning) 9%, var(--smp-surface));
      color: var(--smp-warning-deep, #92400e);
    }
    .feedback-close { margin-inline-start: auto; }

    /* KPI Strip */
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
    }
    .kpi-card {
      padding: 14px 16px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      display: grid;
      gap: 6px;
      min-width: 0;
    }
    .kpi-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .kpi-label {
      font-size: 0.74rem;
      font-weight: 600;
      color: var(--smp-muted);
    }
    .kpi-icon { color: var(--smp-muted); }
    .kpi-value-row { display: flex; align-items: center; min-height: 28px; }
    .kpi-value {
      font-size: 1.24rem;
      font-weight: 700;
      color: var(--smp-text);
      line-height: 1.2;
      letter-spacing: -0.02em;
    }
    .kpi-date { font-size: 0.98rem; }
    .kpi-sub {
      font-size: 0.74rem;
      color: var(--smp-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Main 2-column layout */
    .workspace-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 340px;
      gap: 14px;
      align-items: start;
    }
    .main-col, .side-col { display: grid; gap: 14px; min-width: 0; }
    .sticky-card { position: sticky; top: 72px; }

    /* Cards */
    .panel-card {
      padding: 16px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      display: grid;
      gap: 14px;
      min-width: 0;
    }
    .panel-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
    }
    .panel-head.compact { align-items: center; padding-bottom: 10px; }
    .panel-title-wrap {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      min-width: 0;
      color: var(--smp-text-secondary);
    }
    .panel-head.compact .panel-title-wrap { align-items: center; }
    .panel-title-wrap h3 {
      margin: 0;
      font-size: 0.96rem;
      font-weight: 700;
      color: var(--smp-text);
      line-height: 1.3;
    }
    .panel-title-wrap p {
      margin: 2px 0 0;
      font-size: 0.8rem;
      color: var(--smp-muted);
      line-height: 1.4;
    }
    .result-count {
      font-size: 0.76rem;
      font-weight: 600;
      color: var(--smp-muted);
      white-space: nowrap;
      padding-top: 2px;
    }

    /* Create form */
    .create-form {
      display: flex;
      align-items: flex-end;
      gap: 12px;
      flex-wrap: wrap;
    }
    .field-group {
      flex: 1 1 280px;
      display: grid;
      gap: 5px;
      min-width: 0;
    }
    .field-group label {
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--smp-text-secondary);
    }
    .field-group input,
    .filter-bar input,
    .filter-bar select,
    .head-select {
      height: 36px;
      padding: 0 11px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-sm);
      background: var(--smp-surface-soft);
      color: var(--smp-text);
      font: inherit;
      font-size: 0.84rem;
      box-sizing: border-box;
      outline: none;
      transition: border-color var(--smp-transition-fast), background var(--smp-transition-fast);
    }
    .field-group input:focus,
    .filter-bar input:focus,
    .filter-bar select:focus,
    .head-select:focus {
      border-color: var(--smp-primary);
      background: var(--smp-surface);
    }
    .field-hint { font-size: 0.74rem; color: var(--smp-muted); }
    .create-submit { height: 36px; margin-bottom: 19px; flex-shrink: 0; }

    /* Filters */
    .filter-bar {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .search-wrap {
      position: relative;
      flex: 1 1 240px;
      min-width: 0;
    }
    .search-ico {
      position: absolute;
      inset-inline-start: 10px;
      top: 50%;
      transform: translateY(-50%);
      color: var(--smp-muted);
      pointer-events: none;
    }
    .search-wrap input {
      width: 100%;
      padding-inline-start: 32px;
    }
    .head-select { flex: 0 0 auto; }

    /* States */
    .state-box {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 28px 18px;
      text-align: center;
      border: 1px dashed var(--smp-border);
      border-radius: var(--smp-radius-sm);
      background: var(--smp-surface-soft);
      color: var(--smp-muted);
      font-size: 0.84rem;
    }
    .state-box strong { color: var(--smp-text); font-size: 0.9rem; display: block; }
    .state-box p { margin: 4px 0 0; font-size: 0.8rem; max-width: 52ch; line-height: 1.45; }
    .state-error {
      border-color: color-mix(in srgb, var(--smp-danger) 35%, var(--smp-border));
      color: var(--smp-danger-deep, #991b1b);
      background: color-mix(in srgb, var(--smp-danger) 5%, var(--smp-surface));
    }

    /* Table */
    .table-wrap { overflow-x: auto; }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.83rem;
    }
    th, td {
      text-align: start;
      padding: 10px 10px;
      border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
      vertical-align: middle;
    }
    th {
      font-size: 0.72rem;
      font-weight: 700;
      color: var(--smp-muted);
      white-space: nowrap;
      background: var(--smp-surface-soft);
    }
    tbody tr {
      cursor: pointer;
      transition: background var(--smp-transition-fast);
    }
    tbody tr:hover { background: var(--smp-surface-soft); }
    tbody tr.is-selected {
      background: color-mix(in srgb, var(--smp-primary) 7%, var(--smp-surface));
    }
    .row-title { display: block; color: var(--smp-text); font-weight: 600; }
    .row-meta { font-size: 0.74rem; color: var(--smp-muted); margin-top: 2px; }
    .num-col { text-align: end; }
    .nowrap { white-space: nowrap; }
    .muted-cell { color: var(--smp-muted); }
    .state-cell { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .actions-head { text-align: end; }
    .actions-cell {
      display: flex;
      justify-content: flex-end;
      align-items: center;
      gap: 6px;
      white-space: nowrap;
    }

    /* Detail rail */
    .detail-empty {
      display: grid;
      justify-items: center;
      text-align: center;
      gap: 8px;
      padding: 24px 12px;
      color: var(--smp-muted);
    }
    .detail-empty strong { color: var(--smp-text); font-size: 0.88rem; }
    .detail-empty p { margin: 0; font-size: 0.8rem; line-height: 1.45; }

    .detail-body { display: grid; gap: 14px; }
    .detail-heading { display: grid; gap: 8px; }
    .detail-heading strong { font-size: 0.96rem; color: var(--smp-text); }
    .detail-badges { display: flex; flex-wrap: wrap; gap: 6px; }

    .detail-meta, .policy-list, .modal-summary {
      margin: 0;
      display: grid;
      gap: 8px;
    }
    .detail-meta > div, .policy-list > div, .modal-summary > div {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 10px;
      font-size: 0.8rem;
      padding-bottom: 6px;
      border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
    }
    .detail-meta dt, .policy-list dt, .modal-summary dt {
      color: var(--smp-muted);
      font-weight: 500;
      flex-shrink: 0;
    }
    .detail-meta dd, .policy-list dd, .modal-summary dd {
      margin: 0;
      color: var(--smp-text);
      font-weight: 600;
      text-align: end;
      overflow-wrap: anywhere;
    }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.74rem; }

    .verification-box {
      padding: 10px 12px;
      border: 1px solid color-mix(in srgb, var(--smp-warning) 30%, var(--smp-border));
      border-radius: var(--smp-radius-sm);
      background: color-mix(in srgb, var(--smp-warning) 7%, var(--smp-surface));
      display: grid;
      gap: 4px;
    }
    .verification-head {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 0.78rem;
      color: var(--smp-warning-deep, #92400e);
    }
    .verification-box p { margin: 0; font-size: 0.76rem; color: var(--smp-text-secondary); line-height: 1.45; }

    .counts-block { display: grid; gap: 8px; }
    .block-label { font-size: 0.74rem; font-weight: 700; color: var(--smp-muted); }
    .counts-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .counts-grid > div {
      padding: 8px 10px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-sm);
      background: var(--smp-surface-soft);
      display: grid;
      gap: 1px;
    }
    .counts-grid strong { font-size: 0.96rem; color: var(--smp-text); }
    .counts-grid span { font-size: 0.72rem; color: var(--smp-muted); }

    .detail-actions { display: flex; gap: 8px; flex-wrap: wrap; }
    .detail-footnote { font-size: 0.74rem; color: var(--smp-muted); line-height: 1.4; }

    .policy-note {
      margin: 0;
      font-size: 0.78rem;
      color: var(--smp-muted);
      line-height: 1.45;
    }
    .export-distinction {
      padding-top: 12px;
      border-top: 1px solid var(--smp-border-soft, var(--smp-border));
      display: grid;
      gap: 8px;
    }
    .export-distinction strong { font-size: 0.82rem; color: var(--smp-text); }
    .export-distinction p { margin: 0; font-size: 0.78rem; color: var(--smp-text-secondary); line-height: 1.45; }
    .export-distinction a { justify-self: start; }

    /* Modal */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.52);
      display: grid;
      place-items: center;
      z-index: 1000;
      padding: 16px;
    }
    .modal-box {
      width: 100%;
      max-width: 520px;
      background: var(--smp-surface);
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      padding: 18px 20px;
      display: grid;
      gap: 14px;
      box-shadow: var(--smp-shadow-xl, 0 20px 45px rgba(15, 23, 42, 0.25));
    }
    .modal-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
    }
    .modal-title-wrap { display: flex; align-items: center; gap: 8px; }
    .modal-title-wrap h3 { margin: 0; font-size: 1rem; font-weight: 700; color: var(--smp-text); }
    .warn-ico { color: var(--smp-danger, #dc2626); }

    .modal-warning {
      padding: 10px 12px;
      border: 1px solid color-mix(in srgb, var(--smp-danger) 30%, var(--smp-border));
      border-radius: var(--smp-radius-sm);
      background: color-mix(in srgb, var(--smp-danger) 7%, var(--smp-surface));
      display: grid;
      gap: 4px;
    }
    .modal-warning strong { font-size: 0.82rem; color: var(--smp-danger-deep, #991b1b); }
    .modal-warning p { margin: 0; font-size: 0.82rem; color: var(--smp-text); line-height: 1.45; }

    .consequences-box { display: grid; gap: 6px; }
    .consequences-box strong { font-size: 0.8rem; color: var(--smp-text); }
    .consequences-box ul {
      margin: 0;
      padding-inline-start: 18px;
      display: grid;
      gap: 4px;
      font-size: 0.8rem;
      color: var(--smp-text-secondary);
      line-height: 1.4;
    }

    .ack-check {
      display: flex;
      align-items: flex-start;
      gap: 9px;
      font-size: 0.82rem;
      font-weight: 600;
      color: var(--smp-text);
      cursor: pointer;
    }
    .ack-check input { margin-top: 2px; }
    .modal-unavail {
      margin: 0;
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--smp-warning-deep, #92400e);
    }
    .modal-actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      padding-top: 10px;
      border-top: 1px solid var(--smp-border-soft, var(--smp-border));
    }

    .tabular { font-variant-numeric: tabular-nums; }

    @media (max-width: 1180px) {
      .workspace-grid { grid-template-columns: 1fr; }
      .sticky-card { position: static; }
    }
    @media (max-width: 900px) {
      .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .create-submit { margin-bottom: 0; width: 100%; justify-content: center; }
    }
    @media (max-width: 560px) {
      .kpi-grid { grid-template-columns: 1fr; }
    }
  `],
})
export class DataDatabasePage implements OnInit {
  readonly hub = inject(WorkspaceHubService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  readonly backups = signal<BackupRecord[]>([]);
  readonly history = signal<DataExchangeHistoryRecord[]>([]);
  readonly loading = signal(true);
  readonly backupsLoadError = signal(false);
  readonly historyLoadError = signal(false);
  readonly backendUnavailable501 = signal(false);
  readonly busyAction = signal<'create' | 'restore' | null>(null);
  readonly busy = computed(() => this.busyAction() !== null);
  readonly feedback = signal<FeedbackMessage | null>(null);

  readonly backupSearch = signal('');
  readonly backupTypeFilter = signal<BackupTypeFilter>('ALL');
  readonly historyTypeFilter = signal<HistoryTypeFilter>('ALL');

  readonly selectedBackup = signal<BackupRecord | null>(null);
  readonly pendingRestore = signal<BackupRecord | null>(null);
  readonly restoreAcknowledged = signal(false);

  backupLabel = '';

  readonly filteredBackups = computed(() => {
    const q = this.backupSearch().trim().toLowerCase();
    const type = this.backupTypeFilter();
    return this.backups().filter((b) => {
      if (type !== 'ALL' && b.type !== type) return false;
      if (q && !`${b.label} ${b.id}`.toLowerCase().includes(q)) return false;
      return true;
    });
  });

  readonly filteredHistory = computed(() => {
    const filter = this.historyTypeFilter();
    if (filter === 'ALL') return this.history();
    return this.history().filter((h) => {
      if (filter === 'IMPORT') return h.type === 'IMPORT_SAGE' || h.type === 'IMPORT_FILE' || h.type.startsWith('IMPORT');
      return h.type === filter;
    });
  });

  readonly totalSizeBytes = computed(() =>
    this.backups().reduce((sum, b) => sum + (Number(b.sizeBytes) || 0), 0),
  );

  readonly latestBackupDate = computed(() => {
    const list = this.backups();
    if (!list.length) return null;
    const sorted = [...list].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return sorted[0]?.createdAt ?? null;
  });

  readonly protectionBadge = computed<{ label: string; tone: StatusTone }>(() => {
    if (this.loading()) {
      return {
        label: this.translate.instant('workspaces.dataExchange.backupPage.kpi_protection_loading'),
        tone: 'secondary',
      };
    }
    if (this.backupsLoadError()) {
      return {
        label: this.translate.instant('workspaces.dataExchange.backupPage.kpi_protection_error'),
        tone: 'danger',
      };
    }
    if (this.backendUnavailable501()) {
      return {
        label: this.translate.instant('workspaces.dataExchange.backupPage.kpi_protection_unavailable'),
        tone: 'warning',
      };
    }
    if (this.backups().length > 0) {
      return {
        label: this.translate.instant('workspaces.dataExchange.backupPage.kpi_protection_protected'),
        tone: 'success',
      };
    }
    return {
      label: this.translate.instant('workspaces.dataExchange.backupPage.kpi_protection_none'),
      tone: 'warning',
    };
  });

  readonly trackById = (_i: number, item: { id: string }) => item.id;

  ngOnInit(): void {
    this.refresh();
  }

  @HostListener('document:keydown.escape')
  handleEscape(): void {
    if (this.pendingRestore() && !this.busy()) {
      this.closeRestoreModal();
    }
  }

  refresh(): void {
    this.loading.set(true);
    this.backupsLoadError.set(false);
    this.historyLoadError.set(false);

    forkJoin({
      backups: this.hub.listBackups().pipe(
        catchError(() => {
          this.backupsLoadError.set(true);
          return of<BackupRecord[]>([]);
        }),
      ),
      history: this.hub.listExchangeHistory().pipe(
        catchError(() => {
          this.historyLoadError.set(true);
          return of<DataExchangeHistoryRecord[]>([]);
        }),
      ),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ backups, history }) => {
        this.backups.set(Array.isArray(backups) ? backups : []);
        this.history.set(Array.isArray(history) ? history : []);
        this.loading.set(false);

        const sel = this.selectedBackup();
        if (sel) {
          const updated = (Array.isArray(backups) ? backups : []).find((b) => b.id === sel.id) ?? null;
          this.selectedBackup.set(updated);
        }
      });
  }

  createBackup(): void {
    if (this.busy()) return;
    this.busyAction.set('create');
    this.feedback.set(null);

    this.hub
      .createBackup(this.backupLabel.trim() || undefined)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.busyAction.set(null);
          this.backupLabel = '';
          this.feedback.set({
            tone: 'success',
            text: this.translate.instant('workspaces.dataExchange.backupPage.create_ok_msg', {
              label: res.label,
            }),
          });
          this.selectedBackup.set(res);
          this.refresh();
        },
        error: (err: unknown) => {
          this.busyAction.set(null);
          const is501 = err instanceof HttpErrorResponse && err.status === 501;
          if (is501) {
            this.backendUnavailable501.set(true);
            this.feedback.set({
              tone: 'warning',
              text: this.translate.instant('workspaces.dataExchange.backupPage.create_501_msg'),
            });
          } else {
            this.feedback.set({
              tone: 'error',
              text: this.translate.instant('workspaces.dataExchange.backupPage.create_err_msg'),
            });
          }
        },
      });
  }

  selectBackup(bkp: BackupRecord): void {
    this.selectedBackup.set(bkp);
  }

  resetBackupFilters(): void {
    this.backupSearch.set('');
    this.backupTypeFilter.set('ALL');
  }

  openRestoreModal(bkp: BackupRecord): void {
    if (this.busy() || this.backendUnavailable501()) return;
    this.restoreAcknowledged.set(false);
    this.pendingRestore.set(bkp);
  }

  closeRestoreModal(): void {
    if (this.busy()) return;
    this.pendingRestore.set(null);
    this.restoreAcknowledged.set(false);
  }

  confirmRestore(bkp: BackupRecord): void {
    if (this.busy() || !this.restoreAcknowledged() || this.backendUnavailable501()) return;
    this.busyAction.set('restore');
    this.feedback.set(null);
    this.pendingRestore.set(null);
    this.restoreAcknowledged.set(false);

    this.hub
      .restoreBackup(bkp.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.busyAction.set(null);
          this.feedback.set({
            tone: 'success',
            text: this.translate.instant('workspaces.dataExchange.backupPage.restore_ok_msg', {
              safetyLabel: res.safetyBackup?.label ?? '—',
            }),
          });
          this.refresh();
        },
        error: (err: unknown) => {
          this.busyAction.set(null);
          const is501 = err instanceof HttpErrorResponse && err.status === 501;
          if (is501) {
            this.backendUnavailable501.set(true);
            this.feedback.set({
              tone: 'warning',
              text: this.translate.instant('workspaces.dataExchange.backupPage.restore_501_msg'),
            });
          } else {
            this.feedback.set({
              tone: 'error',
              text: this.translate.instant('workspaces.dataExchange.backupPage.restore_err_msg'),
            });
          }
        },
      });
  }

  attemptDownload(bkp: BackupRecord): void {
    if (this.backendUnavailable501()) {
      this.feedback.set({
        tone: 'warning',
        text: this.translate.instant('workspaces.dataExchange.backupPage.download_blocked_msg'),
      });
      return;
    }
    // Probe endpoint honestly instead of downloading an empty JSON stub returned by fallback GET handler.
    const url = this.hub.backupDownloadUrl(bkp.id);
    fetch(url, { method: 'GET', credentials: 'include' })
      .then(async (resp) => {
        const contentType = (resp.headers.get('content-type') || '').toLowerCase();
        if (!resp.ok || resp.status === 501 || contentType.includes('application/json')) {
          this.backendUnavailable501.set(true);
          this.feedback.set({
            tone: 'warning',
            text: this.translate.instant('workspaces.dataExchange.backupPage.download_blocked_msg'),
          });
          return;
        }
        const blob = await resp.blob();
        const objectUrl = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = `${bkp.id}.backup`;
        anchor.click();
        URL.revokeObjectURL(objectUrl);
      })
      .catch(() => {
        this.feedback.set({
          tone: 'error',
          text: this.translate.instant('workspaces.dataExchange.backupPage.download_blocked_msg'),
        });
      });
  }

  backupTypeLabel(type: string): string {
    return this.translate.instant(
      type === 'SAFETY_PRE_RESTORE'
        ? 'workspaces.dataExchange.backupPage.filter_type_safety'
        : 'workspaces.dataExchange.backupPage.filter_type_full',
    );
  }

  backupStateLabel(bkp: BackupRecord): string {
    if (this.busyAction() === 'restore' && this.selectedBackup()?.id === bkp.id) {
      return this.translate.instant('workspaces.dataExchange.backupPage.status_in_progress');
    }
    return this.translate.instant('workspaces.dataExchange.backupPage.status_unverified');
  }

  backupStateTone(bkp: BackupRecord): StatusTone {
    if (this.busyAction() === 'restore' && this.selectedBackup()?.id === bkp.id) {
      return 'primary';
    }
    return 'warning';
  }

  historyStatusLabel(status: string): string {
    switch (status) {
      case 'SUCCESS':
        return this.translate.instant('workspaces.dataExchange.backupPage.status_succeeded');
      case 'PARTIAL':
        return this.translate.instant('workspaces.dataExchange.backupPage.status_partial');
      case 'FAILED':
        return this.translate.instant('workspaces.dataExchange.backupPage.status_failed');
      default:
        return status;
    }
  }

  historyStatusTone(status: string): StatusTone {
    switch (status) {
      case 'SUCCESS':
        return 'success';
      case 'PARTIAL':
        return 'warning';
      case 'FAILED':
        return 'danger';
      default:
        return 'secondary';
    }
  }

  formatBytes(bytes: number): string {
    const val = Number(bytes) || 0;
    if (val <= 0) return '0 o';
    if (val < 1024) return `${val} o`;
    if (val < 1024 * 1024) return `${(val / 1024).toFixed(1)} Ko`;
    return `${(val / (1024 * 1024)).toFixed(2)} Mo`;
  }
}
