import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, finalize, of } from 'rxjs';
import { ApiUrlService } from '../../../core/services/api-url.service';
import { AuthSessionService } from '../../../core/services/auth-session.service';
import { WorkspaceHubService } from '../../../core/services/workspace-hub.service';
import { PageHeaderComponent } from '../../../shared/ui/page-header.component';
import { SmpButtonComponent } from '../../../shared/ui/smp-button.component';
import { SmpDocumentActionBarComponent } from '../../../shared/ui/smp-document-action-bar.component';
import { SmpIconComponent } from '../../../shared/ui/smp-icon.component';
import { StatusBadgeComponent, StatusTone } from '../../../shared/ui/status-badge.component';
import {
  EXPORT_PROFILES,
  EXPORT_PROFILE_LIST,
  ExportDelimiter,
  ExportEncoding,
  ExportEntity,
  ExportFormat,
  ExportTemplatePreset,
  ExportValidationResult,
  UNSUPPORTED_EXPORT_SCOPE,
  deleteExportTemplate,
  loadExportTemplates,
  moveColumn,
  saveExportTemplate,
  validateExportResponse,
} from '../utils/export-engine';

interface ExportDiagnosticBanner {
  tone: 'success' | 'warning' | 'danger';
  titleKey: string;
  body: string;
  meta?: string;
}

@Component({
  selector: 'app-data-export-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    TranslatePipe,
    PageHeaderComponent,
    SmpButtonComponent,
    SmpDocumentActionBarComponent,
    SmpIconComponent,
    StatusBadgeComponent,
  ],
  template: `
    <div class="export-page">
      <!-- 1. UNIFIED HEADER -->
      <app-page-header
        [eyebrow]="'workspaces.dataExchange.title' | translate"
        [title]="'workspaces.dataExchange.nav.export' | translate"
        [description]="'workspaces.dataExchange.export_desc' | translate"
      >
        <a smpButton variant="secondary" size="sm" routerLink="/app/data-exchange/history">
          <smp-icon name="history" size="xs" />
          <span>{{ 'workspaces.dataExchange.nav.history' | translate }}</span>
        </a>
        <a smpButton variant="secondary" size="sm" routerLink="/app/data-exchange/backups">
          <smp-icon name="archive" size="xs" />
          <span>{{ 'workspaces.dataExchange.nav.backups' | translate }}</span>
        </a>
        <button smpButton variant="ghost" size="sm" type="button" (click)="resetConfig()">
          <smp-icon name="refresh-cw" size="xs" />
          <span>{{ 'workspaces.dataExchange.exportHub.reset' | translate }}</span>
        </button>
      </app-page-header>

      <!-- 2. STRICT SEPARATION: BUSINESS EXPORT vs PDF REPORTS vs FULL BACKUP -->
      <section class="separation-banner" role="note">
        <div class="sep-copy">
          <div class="sep-head">
            <smp-icon name="info" size="sm" />
            <strong>{{ 'workspaces.dataExchange.export_vs_backup_title' | translate }}</strong>
          </div>
          <p>{{ 'workspaces.dataExchange.exportHub.separation_full' | translate }}</p>
        </div>
        <a smpButton variant="secondary" size="sm" routerLink="/app/data-exchange/backups">
          <smp-icon name="archive" size="xs" />
          <span>{{ 'workspaces.dataExchange.go_to_backups' | translate }}</span>
        </a>
      </section>

      <!-- 3. DOCUMENT ACTION BAR -->
      <app-smp-document-action-bar
        [label]="'workspaces.dataExchange.nav.export' | translate"
        [reference]="selectedProfile().labelKey | translate"
        [statusLabel]="barStatusLabel()"
        [statusTone]="barStatusTone()"
        [hint]="barHint()"
      >
        <button
          smpButton
          variant="secondary"
          size="sm"
          type="button"
          [loading]="previewLoading()"
          (click)="loadPreview()"
        >
          <smp-icon name="refresh-cw" size="xs" />
          <span>{{ 'workspaces.dataExchange.exportHub.refresh_preview' | translate }}</span>
        </button>
        <button
          smpButton
          variant="primary"
          size="sm"
          type="button"
          [loading]="exporting()"
          [disabled]="!canGenerate()"
          (click)="generateServerExport()"
        >
          <smp-icon name="download" size="xs" />
          <span>{{ 'workspaces.dataExchange.exportHub.generate_btn' | translate }}</span>
        </button>
      </app-smp-document-action-bar>

      <!-- DIAGNOSTIC RESULT BANNER -->
      <section
        class="inline-alert"
        *ngIf="diagnostic() as diag"
        [class]="'inline-alert tone-' + diag.tone"
        role="alert"
      >
        <smp-icon
          [name]="diag.tone === 'success' ? 'check-circle-2' : diag.tone === 'warning' ? 'alert-triangle' : 'x-circle'"
          size="md"
        />
        <div>
          <strong>{{ diag.titleKey | translate }}</strong>
          <p>{{ diag.body }}</p>
          <small class="mono" *ngIf="diag.meta">{{ diag.meta }}</small>
        </div>
      </section>

      <!-- A. DATA SELECTION -->
      <section class="panel-card">
        <header class="panel-head">
          <div class="panel-title-wrap">
            <smp-icon name="layers" size="sm" />
            <div>
              <h3>{{ 'workspaces.dataExchange.exportHub.sec_a_title' | translate }}</h3>
              <p>{{ 'workspaces.dataExchange.exportHub.sec_a_desc' | translate }}</p>
            </div>
          </div>
          <app-status-badge
            [label]="isAdmin()
              ? ('workspaces.dataExchange.sageWizard.role_ok' | translate)
              : ('workspaces.dataExchange.sageWizard.role_denied' | translate)"
            [tone]="isAdmin() ? 'success' : 'danger'"
          />
        </header>

        <div class="profile-grid">
          <button
            *ngFor="let prof of profiles"
            type="button"
            class="profile-card"
            [class.active]="entity() === prof.entity"
            (click)="selectEntity(prof.entity)"
          >
            <div class="profile-top">
              <smp-icon [name]="prof.icon" size="sm" />
              <app-status-badge
                [label]="'workspaces.dataExchange.exportHub.badge_contract' | translate"
                tone="primary"
              />
            </div>
            <strong>{{ prof.labelKey | translate }}</strong>
            <span class="profile-desc">{{ prof.descKey | translate }}</span>
            <small class="tabular">{{ 'workspaces.dataExchange.exportHub.col_count' | translate: { count: prof.columns.length } }}</small>
          </button>

          <div
            *ngFor="let item of unsupportedScope"
            class="profile-card is-disabled"
            [attr.aria-disabled]="true"
          >
            <div class="profile-top">
              <smp-icon [name]="item.icon" size="sm" />
              <app-status-badge
                [label]="'workspaces.dataExchange.importHub.badge_out_of_scope' | translate"
                tone="secondary"
              />
            </div>
            <strong>{{ item.labelKey | translate }}</strong>
            <span class="profile-desc">{{ item.descKey | translate }}</span>
            <small>{{ item.reasonKey | translate }}</small>
          </div>
        </div>
      </section>

      <!-- B. EXPORT CONFIGURATION -->
      <section class="panel-card">
        <header class="panel-head">
          <div class="panel-title-wrap">
            <smp-icon name="sliders-horizontal" size="sm" />
            <div>
              <h3>{{ 'workspaces.dataExchange.exportHub.sec_b_title' | translate }}</h3>
              <p>{{ 'workspaces.dataExchange.exportHub.sec_b_desc' | translate }}</p>
            </div>
          </div>
        </header>

        <div class="form-grid">
          <label class="field">
            <span>{{ 'workspaces.dataExchange.exportHub.format_label' | translate }}</span>
            <select [ngModel]="format()" (ngModelChange)="format.set($event); diagnostic.set(null)">
              <option value="csv">CSV (RFC-4180)</option>
              <option value="json">JSON</option>
            </select>
          </label>

          <label class="field" *ngIf="format() === 'csv'">
            <span>{{ 'workspaces.dataExchange.exportHub.encoding_label' | translate }}</span>
            <select [ngModel]="encoding()" (ngModelChange)="encoding.set($event)">
              <option value="utf-8-bom">UTF-8 BOM (Excel)</option>
              <option value="utf-8">UTF-8</option>
            </select>
          </label>

          <label class="field" *ngIf="format() === 'csv'">
            <span>{{ 'workspaces.dataExchange.exportHub.delimiter_label' | translate }}</span>
            <select [ngModel]="delimiter()" (ngModelChange)="delimiter.set($event)">
              <option value=";">; ({{ 'workspaces.dataExchange.exportHub.delim_semi' | translate }})</option>
              <option value=",">, ({{ 'workspaces.dataExchange.exportHub.delim_comma' | translate }})</option>
              <option value="	">Tab (\t)</option>
            </select>
          </label>

          <label class="field">
            <span>{{ 'workspaces.dataExchange.exportHub.search_filter' | translate }}</span>
            <input
              type="text"
              [ngModel]="previewSearch()"
              (ngModelChange)="previewSearch.set($event)"
              [placeholder]="'workspaces.dataExchange.exportHub.search_ph' | translate"
            />
          </label>

          <label class="field" *ngIf="selectedProfile().supportsDateFilter">
            <span>{{ 'workspaces.dataExchange.exportHub.date_from' | translate }}</span>
            <input type="date" [ngModel]="dateFrom()" (ngModelChange)="dateFrom.set($event)" />
          </label>

          <label class="field" *ngIf="selectedProfile().supportsDateFilter">
            <span>{{ 'workspaces.dataExchange.exportHub.date_to' | translate }}</span>
            <input type="date" [ngModel]="dateTo()" (ngModelChange)="dateTo.set($event)" />
          </label>
        </div>

        <div class="inline-alert tone-info">
          <smp-icon name="info" size="sm" />
          <span>{{ 'workspaces.dataExchange.exportHub.pdf_note' | translate }}</span>
        </div>

        <!-- Reusable export templates -->
        <div class="preset-bar">
          <div class="preset-save">
            <input
              type="text"
              class="preset-input"
              [ngModel]="templateName()"
              (ngModelChange)="templateName.set($event)"
              [placeholder]="'workspaces.dataExchange.exportHub.tpl_ph' | translate"
            />
            <button
              smpButton
              variant="secondary"
              size="sm"
              type="button"
              [disabled]="!templateName().trim() || selectedColumns().length === 0"
              (click)="saveCurrentTemplate()"
            >
              <smp-icon name="plus" size="xs" />
              <span>{{ 'workspaces.dataExchange.exportHub.tpl_save' | translate }}</span>
            </button>
          </div>
          <div class="preset-list" *ngIf="relevantTemplates().length > 0">
            <span class="preset-lbl">{{ 'workspaces.dataExchange.exportHub.tpl_saved' | translate }}</span>
            <div class="preset-chip" *ngFor="let tpl of relevantTemplates()">
              <button type="button" class="preset-apply" (click)="applyTemplate(tpl)">
                <smp-icon name="clipboard-check" size="xs" />
                <span>{{ tpl.name }} ({{ tpl.format.toUpperCase() }})</span>
              </button>
              <button
                type="button"
                class="preset-del"
                [attr.aria-label]="'workspaces.dataExchange.exportHub.tpl_delete' | translate"
                (click)="removeTemplate(tpl.id)"
              >
                <smp-icon name="trash-2" size="xs" />
              </button>
            </div>
          </div>
        </div>

        <!-- Column selection & ordering -->
        <div class="col-builder">
          <div class="col-head">
            <h4>{{ 'workspaces.dataExchange.exportHub.columns_title' | translate }}</h4>
            <div class="col-actions">
              <button smpButton variant="ghost" size="sm" type="button" (click)="selectAllColumns()">
                <span>{{ 'workspaces.dataExchange.exportHub.select_all' | translate }}</span>
              </button>
              <button smpButton variant="ghost" size="sm" type="button" (click)="selectDefaultColumns()">
                <span>{{ 'workspaces.dataExchange.exportHub.select_default' | translate }}</span>
              </button>
            </div>
          </div>

          <div class="col-checks">
            <label class="check-chip" *ngFor="let col of selectedProfile().columns">
              <input
                type="checkbox"
                [checked]="isColumnSelected(col.key)"
                (change)="toggleColumn(col.key)"
              />
              <span>{{ col.labelKey | translate }}</span>
            </label>
          </div>

          <div class="order-strip" *ngIf="selectedColumns().length > 0">
            <span class="sub-lbl">{{ 'workspaces.dataExchange.exportHub.order_title' | translate }}</span>
            <div class="order-list">
              <div class="order-chip" *ngFor="let key of selectedColumns(); let i = index; let last = last">
                <small class="tabular">{{ i + 1 }}</small>
                <span>{{ columnLabel(key) }}</span>
                <button
                  type="button"
                  class="ord-btn"
                  [disabled]="i === 0"
                  [attr.aria-label]="'workspaces.dataExchange.exportHub.move_left' | translate"
                  (click)="reorderColumn(i, -1)"
                >
                  <smp-icon name="arrow-left" size="xs" [rtlFlip]="true" />
                </button>
                <button
                  type="button"
                  class="ord-btn"
                  [disabled]="last"
                  [attr.aria-label]="'workspaces.dataExchange.exportHub.move_right' | translate"
                  (click)="reorderColumn(i, 1)"
                >
                  <smp-icon name="arrow-right" size="xs" [rtlFlip]="true" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- C. READ-ONLY LIVE PREVIEW -->
      <section class="panel-card">
        <header class="panel-head">
          <div class="panel-title-wrap">
            <smp-icon name="eye" size="sm" />
            <div>
              <h3>{{ 'workspaces.dataExchange.exportHub.sec_c_title' | translate }}</h3>
              <p>{{ 'workspaces.dataExchange.exportHub.sec_c_desc' | translate }}</p>
            </div>
          </div>
          <app-status-badge
            [label]="'workspaces.dataExchange.exportHub.badge_readonly' | translate"
            tone="secondary"
          />
        </header>

        <div class="kpi-strip">
          <div class="kpi-tile">
            <span>{{ 'workspaces.dataExchange.exportHub.kpi_rows' | translate }}</span>
            <strong class="tabular">{{ filteredPreviewRows().length }}</strong>
          </div>
          <div class="kpi-tile">
            <span>{{ 'workspaces.dataExchange.exportHub.kpi_cols_selected' | translate }}</span>
            <strong class="tabular">{{ selectedColumns().length }}</strong>
          </div>
          <div class="kpi-tile" [class.tone-warn]="ignoredColumnsCount() > 0">
            <span>{{ 'workspaces.dataExchange.exportHub.kpi_cols_ignored' | translate }}</span>
            <strong class="tabular">{{ ignoredColumnsCount() }}</strong>
          </div>
          <div class="kpi-tile">
            <span>{{ 'workspaces.dataExchange.exportHub.kpi_format' | translate }}</span>
            <strong>{{ format().toUpperCase() }}</strong>
          </div>
        </div>

        <div class="inline-alert tone-warning" *ngIf="ignoredColumnsCount() > 0">
          <smp-icon name="alert-triangle" size="sm" />
          <span>{{ 'workspaces.dataExchange.exportHub.warn_ignored_cols' | translate: { count: ignoredColumnsCount() } }}</span>
        </div>

        <div class="inline-alert tone-danger" *ngIf="previewError()" role="alert">
          <smp-icon name="x-circle" size="sm" />
          <span>{{ 'workspaces.dataExchange.exportHub.preview_err' | translate }}</span>
        </div>

        <div class="table-wrap" *ngIf="!previewLoading() && !previewError() && selectedColumns().length > 0 && filteredPreviewRows().length > 0">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th *ngFor="let key of selectedColumns()">{{ columnLabel(key) }}</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let row of filteredPreviewRows().slice(0, 6); let idx = index">
                <td class="mono">{{ idx + 1 }}</td>
                <td *ngFor="let key of selectedColumns()">{{ formatCell(row[key]) }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <p class="empty-msg" *ngIf="previewLoading()">
          {{ 'workspaces.dataExchange.exportHub.loading_preview' | translate }}
        </p>
        <p class="empty-msg" *ngIf="!previewLoading() && !previewError() && selectedColumns().length === 0">
          {{ 'workspaces.dataExchange.exportHub.no_cols_selected' | translate }}
        </p>
        <p class="empty-msg" *ngIf="!previewLoading() && !previewError() && selectedColumns().length > 0 && filteredPreviewRows().length === 0">
          {{ 'workspaces.dataExchange.exportHub.no_preview_rows' | translate }}
        </p>
      </section>

      <!-- D. SAFE SERVER GENERATION -->
      <section class="panel-card">
        <header class="panel-head">
          <div class="panel-title-wrap">
            <smp-icon name="shield-check" size="sm" />
            <div>
              <h3>{{ 'workspaces.dataExchange.exportHub.sec_d_title' | translate }}</h3>
              <p>{{ 'workspaces.dataExchange.exportHub.sec_d_desc' | translate }}</p>
            </div>
          </div>
        </header>

        <div class="inline-alert tone-warning">
          <smp-icon name="alert-triangle" size="sm" />
          <span>{{ 'workspaces.dataExchange.exportHub.mime_guard_note' | translate }}</span>
        </div>

        <label class="ack-check">
          <input
            type="checkbox"
            [ngModel]="confirmAcknowledged()"
            (ngModelChange)="confirmAcknowledged.set($event)"
            [disabled]="exporting() || !isAdmin()"
          />
          <span>{{ 'workspaces.dataExchange.exportHub.confirm_ack' | translate }}</span>
        </label>

        <div class="gen-actions">
          <button
            smpButton
            variant="primary"
            size="sm"
            type="button"
            [loading]="exporting()"
            [disabled]="!canGenerate()"
            (click)="generateServerExport()"
          >
            <smp-icon name="download" size="xs" />
            <span>{{ 'workspaces.dataExchange.exportHub.generate_btn' | translate }}</span>
          </button>
          <span class="gen-url mono">GET {{ hub.exportUrl(entity(), format()) }}</span>
        </div>
      </section>
    </div>
  `,
  styles: [`
    .export-page { display: grid; gap: 14px; max-width: 1680px; width: 100%; margin-inline: auto; }

    .separation-banner {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 14px;
      flex-wrap: wrap;
      padding: 12px 16px;
      border-radius: var(--smp-radius-md);
      background: color-mix(in srgb, var(--smp-primary) 7%, var(--smp-surface));
      border: 1px solid color-mix(in srgb, var(--smp-primary) 28%, var(--smp-border));
    }
    .sep-copy { display: grid; gap: 4px; max-width: 78ch; }
    .sep-head { display: flex; align-items: center; gap: 8px; color: var(--smp-text); font-size: 0.88rem; }
    .sep-copy p { margin: 0; font-size: 0.82rem; color: var(--smp-text-secondary); line-height: 1.45; }

    .inline-alert {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 10px 14px;
      border-radius: var(--smp-radius-sm);
      border: 1px solid var(--smp-border);
      font-size: 0.82rem;
      line-height: 1.45;
    }
    .inline-alert strong { display: block; font-weight: 700; }
    .inline-alert p { margin: 2px 0 0; }
    .inline-alert small { display: block; margin-top: 4px; opacity: 0.85; }
    .inline-alert.tone-info { background: color-mix(in srgb, var(--smp-primary) 7%, var(--smp-surface)); border-color: color-mix(in srgb, var(--smp-primary) 28%, var(--smp-border)); color: var(--smp-text); }
    .inline-alert.tone-warning { background: color-mix(in srgb, var(--smp-warning) 9%, var(--smp-surface)); border-color: color-mix(in srgb, var(--smp-warning) 36%, var(--smp-border)); color: var(--smp-warning-deep, #92400e); }
    .inline-alert.tone-danger { background: color-mix(in srgb, var(--smp-danger) 9%, var(--smp-surface)); border-color: color-mix(in srgb, var(--smp-danger) 36%, var(--smp-border)); color: var(--smp-danger-deep, #991b1b); }
    .inline-alert.tone-success { background: color-mix(in srgb, var(--smp-success) 9%, var(--smp-surface)); border-color: color-mix(in srgb, var(--smp-success) 36%, var(--smp-border)); color: var(--smp-success-deep, #065f46); }

    .panel-card {
      padding: 16px;
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      border: 1px solid var(--smp-border);
      display: grid;
      gap: 14px;
      min-width: 0;
    }
    .panel-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      flex-wrap: wrap;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
    }
    .panel-title-wrap { display: flex; align-items: flex-start; gap: 10px; min-width: 0; color: var(--smp-text-secondary); }
    .panel-title-wrap h3 { margin: 0; font-size: 0.96rem; font-weight: 700; color: var(--smp-text); }
    .panel-title-wrap p { margin: 2px 0 0; font-size: 0.8rem; color: var(--smp-muted); }

    .profile-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
    .profile-card {
      text-align: start;
      padding: 12px 14px;
      border-radius: var(--smp-radius-sm);
      border: 1px solid var(--smp-border);
      background: var(--smp-surface-soft);
      display: grid;
      gap: 6px;
      font: inherit;
      color: var(--smp-text);
      cursor: pointer;
    }
    .profile-card:hover:not(.is-disabled) { border-color: var(--smp-primary); }
    .profile-card.active { border-color: var(--smp-primary); background: color-mix(in srgb, var(--smp-primary) 7%, var(--smp-surface)); }
    .profile-card.is-disabled { opacity: 0.68; cursor: not-allowed; background: var(--smp-surface); }
    .profile-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; color: var(--smp-primary); }
    .profile-card.is-disabled .profile-top { color: var(--smp-muted); }
    .profile-card strong { font-size: 0.86rem; font-weight: 700; }
    .profile-desc { font-size: 0.76rem; color: var(--smp-muted); line-height: 1.35; }
    .profile-card small { font-size: 0.72rem; color: var(--smp-text-secondary); font-weight: 600; }

    .form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; }
    .field { display: grid; gap: 5px; font-size: 0.78rem; font-weight: 600; color: var(--smp-text-secondary); }
    .field select, .field input {
      height: 36px;
      padding: 0 10px;
      border-radius: var(--smp-radius-sm);
      border: 1px solid var(--smp-border);
      background: var(--smp-surface-soft);
      color: var(--smp-text);
      font: inherit;
      font-size: 0.83rem;
      box-sizing: border-box;
    }

    .preset-bar {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      padding: 10px 12px;
      border-radius: var(--smp-radius-sm);
      border: 1px solid var(--smp-border);
      background: var(--smp-surface-soft);
    }
    .preset-save { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .preset-input {
      height: 32px;
      min-width: 210px;
      padding: 0 10px;
      border-radius: var(--smp-radius-sm);
      border: 1px solid var(--smp-border);
      background: var(--smp-surface);
      color: var(--smp-text);
      font: inherit;
      font-size: 0.8rem;
    }
    .preset-list { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    .preset-lbl { font-size: 0.74rem; color: var(--smp-muted); font-weight: 600; }
    .preset-chip {
      display: inline-flex;
      align-items: center;
      border: 1px solid var(--smp-border);
      border-radius: 6px;
      background: var(--smp-surface);
      overflow: hidden;
    }
    .preset-apply, .preset-del {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 28px;
      padding: 0 8px;
      border: none;
      background: transparent;
      font: inherit;
      font-size: 0.76rem;
      font-weight: 600;
      color: var(--smp-text);
      cursor: pointer;
    }
    .preset-apply:hover { background: var(--smp-primary-soft); color: var(--smp-primary); }
    .preset-del { border-inline-start: 1px solid var(--smp-border); color: var(--smp-muted); padding: 0 6px; }
    .preset-del:hover { color: var(--smp-danger); }

    .col-builder { display: grid; gap: 10px; }
    .col-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; }
    .col-head h4, .sub-lbl { margin: 0; font-size: 0.76rem; font-weight: 700; color: var(--smp-muted); }
    .col-actions { display: flex; gap: 6px; }
    .col-checks { display: flex; flex-wrap: wrap; gap: 8px; }
    .check-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 10px;
      border-radius: 6px;
      border: 1px solid var(--smp-border);
      background: var(--smp-surface-soft);
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--smp-text);
      cursor: pointer;
    }
    .order-strip { display: grid; gap: 6px; }
    .order-list { display: flex; flex-wrap: wrap; gap: 6px; }
    .order-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding-block: 4px;
      padding-inline: 8px 6px;
      border-radius: 6px;
      border: 1px solid var(--smp-border);
      background: var(--smp-surface);
      font-size: 0.76rem;
      color: var(--smp-text);
    }
    .order-chip small { font-size: 0.68rem; color: var(--smp-muted); font-weight: 700; }
    .ord-btn {
      width: 22px;
      height: 22px;
      border: 1px solid var(--smp-border);
      border-radius: 4px;
      background: var(--smp-surface-soft);
      color: var(--smp-text-secondary);
      display: inline-grid;
      place-items: center;
      cursor: pointer;
      padding: 0;
    }
    .ord-btn:disabled { opacity: 0.35; cursor: not-allowed; }

    .kpi-strip { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
    .kpi-tile {
      padding: 12px 14px;
      border-radius: var(--smp-radius-sm);
      border: 1px solid var(--smp-border);
      background: var(--smp-surface-soft);
      display: grid;
      gap: 3px;
    }
    .kpi-tile span { font-size: 0.72rem; font-weight: 600; color: var(--smp-muted); }
    .kpi-tile strong { font-size: 1.06rem; font-weight: 700; color: var(--smp-text); }
    .kpi-tile.tone-warn strong { color: var(--smp-warning-deep, #92400e); }

    .table-wrap { overflow-x: auto; border: 1px solid var(--smp-border); border-radius: var(--smp-radius-sm); }
    table { width: 100%; border-collapse: collapse; font-size: 0.82rem; }
    th, td { text-align: start; padding: 9px 10px; border-bottom: 1px solid var(--smp-border-soft, var(--smp-border)); vertical-align: middle; }
    th { font-size: 0.72rem; font-weight: 700; color: var(--smp-muted); background: var(--smp-surface-soft); white-space: nowrap; }
    tbody tr:last-child td { border-bottom: none; }
    tbody tr:hover { background: var(--smp-surface-soft); }
    .empty-msg { margin: 0; font-size: 0.84rem; color: var(--smp-muted); }

    .ack-check { display: inline-flex; align-items: flex-start; gap: 8px; font-size: 0.82rem; font-weight: 600; color: var(--smp-text); cursor: pointer; }
    .ack-check input { margin-top: 2px; }
    .gen-actions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
    .gen-url { color: var(--smp-muted); font-size: 0.76rem; overflow-wrap: anywhere; }

    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.78rem; }
    .tabular { font-variant-numeric: tabular-nums; }

    @media (max-width: 1180px) {
      .profile-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .kpi-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 640px) {
      .profile-grid, .kpi-strip { grid-template-columns: 1fr; }
    }
  `],
})
export class DataExportPage implements OnInit {
  readonly hub = inject(WorkspaceHubService);
  private readonly http = inject(HttpClient);
  private readonly api = inject(ApiUrlService);
  private readonly session = inject(AuthSessionService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  readonly profiles = EXPORT_PROFILE_LIST;
  readonly unsupportedScope = UNSUPPORTED_EXPORT_SCOPE;

  readonly entity = signal<ExportEntity>('products');
  readonly format = signal<ExportFormat>('csv');
  readonly encoding = signal<ExportEncoding>('utf-8-bom');
  readonly delimiter = signal<ExportDelimiter>(';');
  readonly selectedColumns = signal<string[]>(
    EXPORT_PROFILES.products.columns.filter((c) => c.defaultSelected).map((c) => c.key),
  );
  readonly previewSearch = signal('');
  readonly dateFrom = signal('');
  readonly dateTo = signal('');
  readonly confirmAcknowledged = signal(false);

  readonly templates = signal<ExportTemplatePreset[]>(loadExportTemplates());
  readonly templateName = signal('');

  readonly previewRows = signal<Record<string, unknown>[]>([]);
  readonly previewLoading = signal(false);
  readonly previewError = signal(false);

  readonly exporting = signal(false);
  readonly diagnostic = signal<ExportDiagnosticBanner | null>(null);

  readonly isAdmin = computed(() => this.session.role() === 'ADMIN');
  readonly selectedProfile = computed(() => EXPORT_PROFILES[this.entity()]);
  readonly ignoredColumnsCount = computed(() =>
    Math.max(0, this.selectedProfile().columns.length - this.selectedColumns().length),
  );
  readonly relevantTemplates = computed(() =>
    this.templates().filter((t) => t.entity === this.entity()),
  );

  readonly filteredPreviewRows = computed(() => {
    const q = this.previewSearch().trim().toLowerCase();
    const from = this.dateFrom();
    const to = this.dateTo();
    const cols = this.selectedColumns();
    return this.previewRows().filter((row) => {
      if (this.selectedProfile().supportsDateFilter && (from || to)) {
        const rawDate = String(row['date'] || row['createdAt'] || '').slice(0, 10);
        if (from && rawDate && rawDate < from) return false;
        if (to && rawDate && rawDate > to) return false;
      }
      if (!q) return true;
      return cols.some((k) => String(row[k] ?? '').toLowerCase().includes(q));
    });
  });

  readonly canGenerate = computed(
    () => this.isAdmin() && !this.exporting() && this.confirmAcknowledged() && this.selectedColumns().length > 0,
  );

  readonly barStatusLabel = computed(() => {
    const d = this.diagnostic();
    if (d?.tone === 'success') return this.translate.instant('workspaces.dataExchange.exportHub.st_ok');
    if (d?.tone === 'warning') return this.translate.instant('workspaces.dataExchange.exportHub.st_blocked');
    if (d?.tone === 'danger') return this.translate.instant('workspaces.dataExchange.exportHub.st_err');
    return this.translate.instant('workspaces.dataExchange.exportHub.st_ready');
  });

  readonly barStatusTone = computed<StatusTone>(() => {
    const d = this.diagnostic();
    if (d?.tone === 'success') return 'success';
    if (d?.tone === 'warning') return 'warning';
    if (d?.tone === 'danger') return 'danger';
    return 'primary';
  });

  readonly barHint = computed(() =>
    this.translate.instant('workspaces.dataExchange.exportHub.bar_hint', {
      rows: this.filteredPreviewRows().length,
      cols: this.selectedColumns().length,
      format: this.format().toUpperCase(),
    }),
  );

  ngOnInit(): void {
    this.loadPreview();
  }

  selectEntity(next: ExportEntity): void {
    this.entity.set(next);
    this.selectedColumns.set(
      EXPORT_PROFILES[next].columns.filter((c) => c.defaultSelected).map((c) => c.key),
    );
    this.previewSearch.set('');
    this.dateFrom.set('');
    this.dateTo.set('');
    this.confirmAcknowledged.set(false);
    this.diagnostic.set(null);
    this.loadPreview();
  }

  isColumnSelected(key: string): boolean {
    return this.selectedColumns().includes(key);
  }

  toggleColumn(key: string): void {
    this.selectedColumns.update((curr) =>
      curr.includes(key) ? curr.filter((k) => k !== key) : [...curr, key],
    );
  }

  selectAllColumns(): void {
    this.selectedColumns.set(this.selectedProfile().columns.map((c) => c.key));
  }

  selectDefaultColumns(): void {
    this.selectedColumns.set(
      this.selectedProfile().columns.filter((c) => c.defaultSelected).map((c) => c.key),
    );
  }

  reorderColumn(index: number, direction: -1 | 1): void {
    this.selectedColumns.update((keys) => moveColumn(keys, index, direction));
  }

  columnLabel(key: string): string {
    const col = this.selectedProfile().columns.find((c) => c.key === key);
    return col ? this.translate.instant(col.labelKey) : key;
  }

  formatCell(value: unknown): string {
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  }

  saveCurrentTemplate(): void {
    const name = this.templateName().trim();
    if (!name) return;
    this.templates.set(
      saveExportTemplate({
        name,
        entity: this.entity(),
        format: this.format(),
        delimiter: this.delimiter(),
        encoding: this.encoding(),
        columnKeys: this.selectedColumns(),
      }),
    );
    this.templateName.set('');
  }

  applyTemplate(tpl: ExportTemplatePreset): void {
    const allowed = new Set(this.selectedProfile().columns.map((c) => c.key));
    this.format.set(tpl.format);
    this.delimiter.set(tpl.delimiter);
    this.encoding.set(tpl.encoding);
    this.selectedColumns.set(tpl.columnKeys.filter((k) => allowed.has(k)));
    this.diagnostic.set(null);
  }

  removeTemplate(id: string): void {
    this.templates.set(deleteExportTemplate(id));
  }

  loadPreview(): void {
    this.previewLoading.set(true);
    this.previewError.set(false);
    const endpoint = this.api.url(`${this.selectedProfile().previewEndpoint}?page=0&pageSize=50`);

    this.http
      .get<unknown>(endpoint)
      .pipe(
        catchError(() => {
          this.previewError.set(true);
          return of(null);
        }),
        finalize(() => this.previewLoading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((res) => {
        if (!res) {
          this.previewRows.set([]);
          return;
        }
        if (Array.isArray(res)) {
          this.previewRows.set(res as Record<string, unknown>[]);
        } else if (typeof res === 'object' && Array.isArray((res as { content?: unknown[] }).content)) {
          this.previewRows.set((res as { content: Record<string, unknown>[] }).content);
        } else {
          this.previewRows.set([]);
        }
      });
  }

  generateServerExport(): void {
    if (!this.canGenerate()) return;
    this.exporting.set(true);
    this.diagnostic.set(null);

    const ent = this.entity();
    const fmt = this.format();
    const url = this.hub.exportUrl(ent, fmt);

    this.http
      .get(url, { responseType: 'text', observe: 'response' })
      .pipe(
        catchError((err: HttpErrorResponse) => {
          const ct = err.headers?.get('content-type') ?? 'unknown';
          if (err.status === 501) {
            this.diagnostic.set({
              tone: 'warning',
              titleKey: 'workspaces.dataExchange.exportHub.diag_501_title',
              body: this.translate.instant('workspaces.dataExchange.exportHub.diag_501_body'),
              meta: `HTTP 501 · Content-Type: ${ct}`,
            });
          } else {
            this.diagnostic.set({
              tone: 'danger',
              titleKey: 'workspaces.dataExchange.exportHub.diag_err_title',
              body: this.translate.instant('workspaces.dataExchange.exportHub.diag_err_body', {
                status: err.status || 0,
              }),
              meta: `HTTP ${err.status || 0} · Content-Type: ${ct}`,
            });
          }
          return of(null);
        }),
        finalize(() => this.exporting.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((resp) => {
        if (!resp) return;
        const ct = resp.headers.get('content-type') ?? '';
        const body = resp.body ?? '';
        const check: ExportValidationResult = validateExportResponse(resp.status, ct, body, fmt);

        if (!check.valid) {
          this.diagnostic.set({
            tone: 'warning',
            titleKey: 'workspaces.dataExchange.exportHub.diag_blocked_title',
            body: this.translate.instant(`workspaces.dataExchange.exportHub.reason_${check.reasonCode}`),
            meta: `HTTP ${resp.status} · Content-Type: ${check.detectedMime}`,
          });
          return;
        }

        const mime = fmt === 'csv' ? 'text/csv;charset=utf-8;' : 'application/json;charset=utf-8;';
        const blob = new Blob([body], { type: mime });
        const objectUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = objectUrl;
        a.download = `smp-export-${ent}.${fmt}`;
        a.click();
        URL.revokeObjectURL(objectUrl);

        this.diagnostic.set({
          tone: 'success',
          titleKey: 'workspaces.dataExchange.exportHub.diag_ok_title',
          body: this.translate.instant('workspaces.dataExchange.exportHub.diag_ok_body', {
            file: `smp-export-${ent}.${fmt}`,
          }),
          meta: `HTTP ${resp.status} · Content-Type: ${check.detectedMime}`,
        });
      });
  }

  resetConfig(): void {
    this.selectEntity('products');
    this.format.set('csv');
    this.encoding.set('utf-8-bom');
    this.delimiter.set(';');
    this.diagnostic.set(null);
  }
}
