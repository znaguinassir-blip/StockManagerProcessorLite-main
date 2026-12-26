import { CommonModule, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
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
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, finalize, of } from 'rxjs';
import { AuthSessionService } from '../../../core/services/auth-session.service';
import {
  DataExchangeHistoryRecord,
  DataExchangeImportResult,
  WorkspaceHubService,
} from '../../../core/services/workspace-hub.service';
import { PageHeaderComponent } from '../../../shared/ui/page-header.component';
import { SmpButtonComponent } from '../../../shared/ui/smp-button.component';
import { SmpDocumentActionBarComponent } from '../../../shared/ui/smp-document-action-bar.component';
import { SmpIconComponent } from '../../../shared/ui/smp-icon.component';
import { StatusBadgeComponent, StatusTone } from '../../../shared/ui/status-badge.component';
import {
  ActualDelimiter,
  DelimiterOption,
  ImportEntity,
  LARGE_FILE_ROW_THRESHOLD,
  MAX_FILE_SIZE_BYTES,
  formatFileSize,
  parseDelimitedContent,
} from '../utils/sage-csv-parser';
import {
  AnalyzedRow,
  DETECTED_UNSUPPORTED_EXTENSIONS,
  ENTITY_PROFILES,
  ENTITY_PROFILE_LIST,
  FORMAT_CAPABILITIES,
  ImportMode,
  MappingPreset,
  RowDisposition,
  SUPPORTED_EXTENSIONS,
  UNSUPPORTED_SCOPE_ITEMS,
  ValidationFilter,
  analyzeImportRows,
  analyzeMapping,
  applyMappingPreset,
  autoMapForMode,
  buildTemplateCsv,
  deleteMappingPreset,
  loadMappingPresets,
  saveMappingPreset,
} from '../utils/import-engine';

interface StepDef {
  index: number;
  labelKey: string;
}

const WIZARD_STEPS: StepDef[] = [
  { index: 1, labelKey: 'workspaces.dataExchange.sageWizard.step_1' },
  { index: 2, labelKey: 'workspaces.dataExchange.sageWizard.step_2' },
  { index: 3, labelKey: 'workspaces.dataExchange.sageWizard.step_3' },
  { index: 4, labelKey: 'workspaces.dataExchange.sageWizard.step_4' },
  { index: 5, labelKey: 'workspaces.dataExchange.sageWizard.step_5' },
  { index: 6, labelKey: 'workspaces.dataExchange.sageWizard.step_6' },
  { index: 7, labelKey: 'workspaces.dataExchange.sageWizard.step_7' },
];

@Component({
  selector: 'app-data-import-page',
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
    SmpDocumentActionBarComponent,
    SmpIconComponent,
    StatusBadgeComponent,
  ],
  template: `
    <div class="sage-page">
      <!-- 1. UNIFIED HEADER -->
      <app-page-header
        [eyebrow]="'workspaces.dataExchange.title' | translate"
        [title]="(isSage() ? 'workspaces.dataExchange.nav.sage' : 'workspaces.dataExchange.nav.importFiles') | translate"
        [description]="(isSage() ? 'workspaces.dataExchange.sage_desc' : 'workspaces.dataExchange.import_desc') | translate"
      >
        <a smpButton variant="secondary" size="sm" routerLink="/app/data-exchange/export">
          <smp-icon name="download" size="xs" />
          <span>{{ 'workspaces.dataExchange.nav.export' | translate }}</span>
        </a>
        <a smpButton variant="secondary" size="sm" routerLink="/app/data-exchange/backups">
          <smp-icon name="archive" size="xs" />
          <span>{{ 'workspaces.dataExchange.nav.backups' | translate }}</span>
        </a>
        <button smpButton variant="ghost" size="sm" type="button" (click)="resetAll()">
          <smp-icon name="refresh-cw" size="xs" />
          <span>{{ 'workspaces.dataExchange.sageWizard.reset' | translate }}</span>
        </button>
      </app-page-header>

      <!-- 2. HONESTY & COMPATIBILITY BANNER -->
      <section class="notice-banner" role="note">
        <div class="notice-icon" aria-hidden="true">
          <smp-icon name="info" size="sm" />
        </div>
        <div class="notice-copy">
          <div class="notice-head">
            <strong>{{ 'workspaces.dataExchange.sageWizard.compat_title' | translate }}</strong>
            <app-status-badge
              [label]="'workspaces.dataExchange.sageWizard.compat_badge' | translate"
              tone="warning"
            />
          </div>
          <p>
            {{ (isSage()
              ? 'workspaces.dataExchange.sageWizard.compat_body_sage'
              : 'workspaces.dataExchange.sageWizard.compat_body_file') | translate }}
          </p>
        </div>
      </section>

      <!-- 3. 7-STEP PROGRESS STEPPER -->
      <nav
        class="stepper"
        [attr.aria-label]="'workspaces.dataExchange.sageWizard.stepper_aria' | translate"
      >
        <button
          *ngFor="let st of steps"
          type="button"
          class="step-btn"
          [class.active]="currentStep() === st.index"
          [class.done]="currentStep() > st.index && canEnterStep(st.index)"
          [disabled]="!canEnterStep(st.index)"
          (click)="goToStep(st.index)"
        >
          <span class="step-num tabular">
            <smp-icon *ngIf="currentStep() > st.index && canEnterStep(st.index)" name="check" size="xs" />
            <ng-container *ngIf="!(currentStep() > st.index && canEnterStep(st.index))">{{ st.index }}</ng-container>
          </span>
          <span class="step-lbl">{{ st.labelKey | translate }}</span>
        </button>
      </nav>

      <!-- 4. DOCUMENT ACTION BAR -->
      <app-smp-document-action-bar
        [label]="(isSage() ? 'workspaces.dataExchange.nav.sage' : 'workspaces.dataExchange.nav.importFiles') | translate"
        [reference]="fileName() || ('workspaces.dataExchange.sageWizard.no_file' | translate)"
        [statusLabel]="barStatusLabel()"
        [statusTone]="barStatusTone()"
        [hint]="barHint()"
      >
        <button
          smpButton
          variant="secondary"
          size="sm"
          type="button"
          [disabled]="currentStep() <= 1 || importing()"
          (click)="prevStep()"
        >
          <smp-icon name="arrow-left" size="xs" [rtlFlip]="true" />
          <span>{{ 'workspaces.dataExchange.sageWizard.prev' | translate }}</span>
        </button>
        <button
          *ngIf="currentStep() < 6"
          smpButton
          variant="primary"
          size="sm"
          type="button"
          [disabled]="!canAdvanceFromCurrent()"
          (click)="nextStep()"
        >
          <span>{{ 'workspaces.dataExchange.sageWizard.next' | translate }}</span>
          <smp-icon name="arrow-right" size="xs" [rtlFlip]="true" />
        </button>
        <button
          *ngIf="currentStep() === 6"
          smpButton
          variant="primary"
          size="sm"
          type="button"
          [loading]="importing()"
          [disabled]="!canExecuteImport()"
          (click)="commitImport()"
        >
          <smp-icon name="play" size="xs" />
          <span>{{ 'workspaces.dataExchange.sageWizard.execute_btn' | translate: { count: counts().accepted } }}</span>
        </button>
      </app-smp-document-action-bar>

      <!-- ═══ STEP 1: SOURCE SELECTION ═══ -->
      <section class="panel-card" *ngIf="currentStep() === 1">
        <header class="panel-head">
          <div class="panel-title-wrap">
            <smp-icon name="upload" size="sm" />
            <div>
              <h3>{{ 'workspaces.dataExchange.sageWizard.s1_title' | translate }}</h3>
              <p>{{ 'workspaces.dataExchange.sageWizard.s1_desc' | translate }}</p>
            </div>
          </div>
          <div class="head-controls">
            <button smpButton variant="secondary" size="sm" type="button" (click)="downloadTemplate()">
              <smp-icon name="download" size="xs" />
              <span>{{ 'workspaces.dataExchange.importHub.download_template' | translate }}</span>
            </button>
            <button smpButton variant="secondary" size="sm" type="button" (click)="loadSample()">
              <smp-icon name="file-spreadsheet" size="xs" />
              <span>{{ 'workspaces.dataExchange.load_sample' | translate }}</span>
            </button>
          </div>
        </header>

        <!-- Entity profiles (generic import hub mode) -->
        <div class="profile-grid" *ngIf="!isSage()">
          <button
            *ngFor="let prof of entityProfiles"
            type="button"
            class="profile-card"
            [class.active]="entity() === prof.entity"
            (click)="setEntity(prof.entity)"
          >
            <div class="profile-top">
              <smp-icon [name]="prof.icon" size="sm" />
              <app-status-badge
                [label]="'workspaces.dataExchange.importHub.badge_supported' | translate"
                tone="success"
              />
            </div>
            <strong>{{ prof.labelKey | translate }}</strong>
            <span class="profile-desc">{{ prof.descKey | translate }}</span>
            <small class="tabular">{{ 'workspaces.dataExchange.importHub.fields_count' | translate: { count: prof.fields.length } }}</small>
          </button>

          <div
            *ngFor="let item of unsupportedScopeItems"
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

        <div class="form-grid">
          <label class="field" *ngIf="isSage()">
            <span>{{ 'workspaces.dataExchange.entity_label' | translate }}</span>
            <select [ngModel]="entity()" (ngModelChange)="setEntity($event)">
              <option value="products">{{ 'workspaces.dataExchange.entity_products' | translate }}</option>
              <option value="customers">{{ 'workspaces.dataExchange.entity_customers' | translate }}</option>
              <option value="suppliers">{{ 'workspaces.dataExchange.entity_suppliers' | translate }}</option>
            </select>
          </label>

          <label class="field" *ngIf="isSage()">
            <span>{{ 'workspaces.dataExchange.sage_version_label' | translate }}</span>
            <select [(ngModel)]="sageVersion">
              <option value="sage-100-csv">{{ 'workspaces.dataExchange.sageWizard.sage_100' | translate }}</option>
              <option value="sage-50-csv">{{ 'workspaces.dataExchange.sageWizard.sage_50' | translate }}</option>
              <option value="other-csv">{{ 'workspaces.dataExchange.sageWizard.sage_other' | translate }}</option>
            </select>
          </label>

          <label class="field">
            <span>{{ 'workspaces.dataExchange.sageWizard.encoding_label' | translate }}</span>
            <select [ngModel]="encoding()" (ngModelChange)="onEncodingChange($event)">
              <option value="utf-8">UTF-8</option>
              <option value="iso-8859-1">ISO-8859-1 / Windows-1252</option>
            </select>
          </label>

          <label class="field" *ngIf="!isSage()">
            <span>{{ 'workspaces.dataExchange.sageWizard.delimiter_label' | translate }}</span>
            <select [ngModel]="delimiterOption()" (ngModelChange)="onDelimiterOptionChange($event)">
              <option value="auto">{{ 'workspaces.dataExchange.sageWizard.delim_auto' | translate }}</option>
              <option value=";">;</option>
              <option value=",">,</option>
              <option value="	">Tab</option>
            </select>
          </label>
        </div>

        <div
          class="drop-zone"
          [class.drag-active]="isDragOver()"
          (dragover)="onDragOver($event)"
          (dragleave)="isDragOver.set(false)"
          (drop)="onFileDropped($event)"
        >
          <smp-icon name="upload" size="lg" class="drop-ico" />
          <div class="drop-copy">
            <strong>{{ 'workspaces.dataExchange.sageWizard.drop_title' | translate }}</strong>
            <span>{{ 'workspaces.dataExchange.sageWizard.drop_hint' | translate }}</span>
          </div>
          <label class="file-btn-wrap">
            <input type="file" accept=".csv,.tsv,.txt" (change)="onFileSelected($event)" />
            <span class="file-trigger">{{ 'workspaces.dataExchange.sageWizard.choose_file' | translate }}</span>
          </label>
        </div>

        <!-- Supported vs detected-only format matrix -->
        <div class="format-strip">
          <div
            *ngFor="let fmt of formatCapabilities"
            class="format-item"
            [class.is-unsupported]="!fmt.supported"
            [attr.title]="fmt.noteKey | translate"
          >
            <smp-icon [name]="fmt.supported ? 'check-circle-2' : 'x-circle'" size="xs" />
            <strong>{{ fmt.label }}</strong>
            <span>{{ (fmt.supported ? 'workspaces.dataExchange.importHub.fmt_ok' : 'workspaces.dataExchange.importHub.fmt_no') | translate }}</span>
          </div>
        </div>

        <div class="scope-box">
          <smp-icon name="shield-check" size="xs" />
          <span>{{ (isSage() ? 'workspaces.dataExchange.sageWizard.scope_note' : 'workspaces.dataExchange.importHub.scope_note_generic') | translate }}</span>
        </div>

        <div class="selected-meta" *ngIf="fileName()">
          <app-status-badge [label]="'workspaces.dataExchange.sageWizard.file_ready' | translate" tone="success" />
          <strong class="mono">{{ fileName() }}</strong>
          <span class="tabular">
            {{ formatSize(fileSizeBytes()) }} · {{ parsedRows().length }} {{ 'workspaces.dataExchange.rows_unit' | translate }} · {{ sourceHeaders().length }} {{ 'workspaces.dataExchange.sageWizard.cols_unit' | translate }}
          </span>
        </div>

        <div class="inline-alert tone-danger" *ngIf="fileError()" role="alert">
          <smp-icon name="x-circle" size="sm" />
          <span>{{ fileError() }}</span>
        </div>
      </section>

      <!-- ═══ STEP 2: FILE ANALYSIS ═══ -->
      <section class="panel-card" *ngIf="currentStep() === 2">
        <header class="panel-head">
          <div class="panel-title-wrap">
            <smp-icon name="file-text" size="sm" />
            <div>
              <h3>{{ 'workspaces.dataExchange.sageWizard.s2_title' | translate }}</h3>
              <p>{{ 'workspaces.dataExchange.sageWizard.s2_desc' | translate }}</p>
            </div>
          </div>
          <div class="head-controls">
            <label class="inline-field">
              <span>{{ 'workspaces.dataExchange.sageWizard.delimiter_label' | translate }}</span>
              <select [ngModel]="delimiterOption()" (ngModelChange)="onDelimiterOptionChange($event)">
                <option value="auto">{{ 'workspaces.dataExchange.sageWizard.delim_auto' | translate }}</option>
                <option value=";">;</option>
                <option value=",">,</option>
                <option value="	">Tab</option>
              </select>
            </label>
            <label class="inline-field">
              <span>{{ 'workspaces.dataExchange.sageWizard.encoding_label' | translate }}</span>
              <select [ngModel]="encoding()" (ngModelChange)="onEncodingChange($event)">
                <option value="utf-8">UTF-8</option>
                <option value="iso-8859-1">ISO-8859-1</option>
              </select>
            </label>
          </div>
        </header>

        <div class="kpi-strip">
          <div class="kpi-tile">
            <span>{{ 'workspaces.dataExchange.sageWizard.stat_size' | translate }}</span>
            <strong class="tabular">{{ formatSize(fileSizeBytes()) }}</strong>
          </div>
          <div class="kpi-tile">
            <span>{{ 'workspaces.dataExchange.sageWizard.stat_delimiter' | translate }}</span>
            <strong>{{ delimiterLabel() }}</strong>
          </div>
          <div class="kpi-tile">
            <span>{{ 'workspaces.dataExchange.sageWizard.stat_encoding' | translate }}</span>
            <strong>{{ encoding().toUpperCase() }}</strong>
          </div>
          <div class="kpi-tile">
            <span>{{ 'workspaces.dataExchange.sageWizard.stat_cols' | translate }}</span>
            <strong class="tabular">{{ sourceHeaders().length }}</strong>
          </div>
          <div class="kpi-tile">
            <span>{{ 'workspaces.dataExchange.sageWizard.stat_rows' | translate }}</span>
            <strong class="tabular">{{ parsedRows().length }}</strong>
          </div>
        </div>

        <div class="inline-alert tone-warning" *ngIf="isLargeFile()">
          <smp-icon name="alert-triangle" size="sm" />
          <span>{{ 'workspaces.dataExchange.sageWizard.large_file_warn' | translate: { count: parsedRows().length, threshold: largeFileThreshold } }}</span>
        </div>

        <div class="inline-alert tone-warning" *ngIf="raggedRowLines().length > 0">
          <smp-icon name="alert-triangle" size="sm" />
          <span>{{ 'workspaces.dataExchange.sageWizard.ragged_warn' | translate: { count: raggedRowLines().length, sample: raggedRowLines().slice(0, 5).join(', ') } }}</span>
        </div>

        <div class="inline-alert tone-warning" *ngIf="duplicateHeadersRenamed().length > 0">
          <smp-icon name="info" size="sm" />
          <span>{{ 'workspaces.dataExchange.sageWizard.dup_headers_warn' | translate: { list: duplicateHeadersRenamed().join(', ') } }}</span>
        </div>

        <div class="sub-block">
          <h4>{{ 'workspaces.dataExchange.sageWizard.detected_headers' | translate }}</h4>
          <div class="header-list">
            <span class="header-chip" *ngFor="let h of sourceHeaders(); let i = index">
              <small class="tabular">C{{ i + 1 }}</small> {{ h }}
            </span>
          </div>
        </div>

        <div class="sub-block" *ngIf="parsedRows().length > 0">
          <h4>{{ 'workspaces.dataExchange.sageWizard.raw_preview' | translate }}</h4>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th *ngFor="let h of sourceHeaders()">{{ h }}</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let row of parsedRows().slice(0, 6); let idx = index">
                  <td class="mono">{{ idx + 2 }}</td>
                  <td *ngFor="let h of sourceHeaders()">{{ row[h] || '—' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <!-- ═══ STEP 3: COLUMN MAPPING ═══ -->
      <section class="panel-card" *ngIf="currentStep() === 3">
        <header class="panel-head">
          <div class="panel-title-wrap">
            <smp-icon name="columns" size="sm" />
            <div>
              <h3>{{ 'workspaces.dataExchange.sageWizard.s3_title' | translate }}</h3>
              <p>{{ 'workspaces.dataExchange.sageWizard.s3_desc' | translate }}</p>
            </div>
          </div>
          <button smpButton variant="secondary" size="sm" type="button" (click)="rerunAutoMap()">
            <smp-icon name="refresh-cw" size="xs" />
            <span>{{ 'workspaces.dataExchange.sageWizard.auto_map' | translate }}</span>
          </button>
        </header>

        <!-- Reusable mapping presets bar -->
        <div class="preset-bar">
          <div class="preset-save">
            <input
              type="text"
              class="preset-input"
              [ngModel]="presetNameInput()"
              (ngModelChange)="presetNameInput.set($event)"
              [placeholder]="'workspaces.dataExchange.importHub.preset_placeholder' | translate"
            />
            <button
              smpButton
              variant="secondary"
              size="sm"
              type="button"
              [disabled]="!presetNameInput().trim() || mappingDiagnostics().mappedCount === 0"
              (click)="saveCurrentPreset()"
            >
              <smp-icon name="plus" size="xs" />
              <span>{{ 'workspaces.dataExchange.importHub.preset_save' | translate }}</span>
            </button>
          </div>

          <div class="preset-list" *ngIf="relevantPresets().length > 0">
            <span class="preset-lbl">{{ 'workspaces.dataExchange.importHub.preset_saved' | translate }}</span>
            <div class="preset-chip" *ngFor="let p of relevantPresets()">
              <button type="button" class="preset-apply" (click)="applyPreset(p)">
                <smp-icon name="clipboard-check" size="xs" />
                <span>{{ p.name }}</span>
              </button>
              <button
                type="button"
                class="preset-del"
                [attr.aria-label]="'workspaces.dataExchange.importHub.preset_delete' | translate"
                (click)="removePreset(p.id)"
              >
                <smp-icon name="trash-2" size="xs" />
              </button>
            </div>
          </div>
        </div>

        <div class="inline-alert tone-info" *ngIf="presetFeedback() as fb">
          <smp-icon name="info" size="sm" />
          <span>{{ fb }}</span>
        </div>

        <!-- Mapping diagnostics strip -->
        <div class="diag-strip">
          <div class="diag-tile" [class.tone-err]="mappingDiagnostics().missingRequired.length > 0" [class.tone-ok]="mappingDiagnostics().missingRequired.length === 0">
            <span>{{ 'workspaces.dataExchange.importHub.diag_required_missing' | translate }}</span>
            <strong class="tabular">{{ mappingDiagnostics().missingRequired.length }}</strong>
          </div>
          <div class="diag-tile" [class.tone-warn]="mappingDiagnostics().duplicateAssignments.length > 0">
            <span>{{ 'workspaces.dataExchange.importHub.diag_duplicate_cols' | translate }}</span>
            <strong class="tabular">{{ mappingDiagnostics().duplicateAssignments.length }}</strong>
          </div>
          <div class="diag-tile">
            <span>{{ 'workspaces.dataExchange.importHub.diag_unmapped_cols' | translate }}</span>
            <strong class="tabular">{{ mappingDiagnostics().unmappedSourceColumns.length }}</strong>
          </div>
          <div class="diag-tile">
            <span>{{ 'workspaces.dataExchange.importHub.diag_mapped_fields' | translate }}</span>
            <strong class="tabular">{{ mappingDiagnostics().mappedCount }} / {{ mappingDiagnostics().totalTargetFields }}</strong>
          </div>
        </div>

        <div class="inline-alert tone-warning" *ngIf="mappingDiagnostics().duplicateAssignments.length > 0">
          <smp-icon name="alert-triangle" size="sm" />
          <span>{{ 'workspaces.dataExchange.importHub.dup_assign_warn' | translate: { list: duplicateAssignmentsText() } }}</span>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{{ 'workspaces.dataExchange.sageWizard.map_col_target' | translate }}</th>
                <th>{{ 'workspaces.dataExchange.sageWizard.map_col_type' | translate }}</th>
                <th>{{ 'workspaces.dataExchange.sageWizard.map_col_source' | translate }}</th>
                <th>{{ 'workspaces.dataExchange.sageWizard.map_col_sample' | translate }}</th>
              </tr>
            </thead>
            <tbody>
              <tr
                *ngFor="let f of targetFields()"
                [class.row-error]="f.required && !mapping()[f.key]"
                [class.row-dup]="isSourceDuplicated(mapping()[f.key])"
              >
                <td>
                  <strong class="row-title">
                    {{ f.labelKey | translate }}
                    <span class="req-mark" *ngIf="f.required">*</span>
                  </strong>
                  <div class="meta-row">
                    <small class="row-meta" *ngIf="f.required">
                      {{ 'workspaces.dataExchange.sageWizard.required_badge' | translate }}
                    </small>
                    <small class="row-meta preserve-tag" *ngIf="f.preserveNote">
                      {{ 'workspaces.dataExchange.importHub.preserved_tag' | translate }}
                    </small>
                  </div>
                </td>
                <td class="muted-cell">{{ fieldTypeLabel(f.type) }}</td>
                <td>
                  <select
                    class="map-select"
                    [ngModel]="mapping()[f.key] || ''"
                    (ngModelChange)="setMapping(f.key, $event)"
                  >
                    <option value="">{{ 'workspaces.dataExchange.ignore_col' | translate }}</option>
                    <option *ngFor="let h of sourceHeaders()" [value]="h">{{ h }}</option>
                  </select>
                </td>
                <td class="mono muted-cell">{{ sampleValueFor(f.key) }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="unmapped-block" *ngIf="mappingDiagnostics().unmappedSourceColumns.length > 0">
          <span class="sub-lbl">{{ 'workspaces.dataExchange.importHub.unmapped_title' | translate }}</span>
          <div class="header-list">
            <span class="header-chip is-muted" *ngFor="let u of mappingDiagnostics().unmappedSourceColumns">{{ u }}</span>
          </div>
        </div>

        <div class="scope-box">
          <smp-icon name="lock" size="xs" />
          <span>{{ 'workspaces.dataExchange.importHub.preserve_note_full' | translate }}</span>
        </div>
      </section>

      <!-- ═══ STEP 4: VALIDATION WITH FILTERS & ROW DETAIL ═══ -->
      <section class="panel-card" *ngIf="currentStep() === 4">
        <header class="panel-head">
          <div class="panel-title-wrap">
            <smp-icon name="shield-check" size="sm" />
            <div>
              <h3>{{ 'workspaces.dataExchange.sageWizard.s4_title' | translate }}</h3>
              <p>{{ 'workspaces.dataExchange.sageWizard.s4_desc' | translate }}</p>
            </div>
          </div>
          <label class="inline-field">
            <span>{{ 'workspaces.dataExchange.sageWizard.show_label' | translate }}</span>
            <select [ngModel]="previewLimit()" (ngModelChange)="previewLimit.set(+$event)">
              <option [ngValue]="25">25</option>
              <option [ngValue]="50">50</option>
              <option [ngValue]="100">100</option>
              <option [ngValue]="250">250</option>
            </select>
          </label>
        </header>

        <div class="kpi-strip">
          <div class="kpi-tile">
            <span>{{ 'workspaces.dataExchange.sageWizard.kpi_total' | translate }}</span>
            <strong class="tabular">{{ analyzedRows().length }}</strong>
          </div>
          <div class="kpi-tile tone-ok">
            <span>{{ 'workspaces.dataExchange.sageWizard.kpi_valid' | translate }}</span>
            <strong class="tabular">{{ counts().accepted }}</strong>
          </div>
          <div class="kpi-tile tone-warn">
            <span>{{ 'workspaces.dataExchange.sageWizard.kpi_duplicates' | translate }}</span>
            <strong class="tabular">{{ counts().duplicates }}</strong>
          </div>
          <div class="kpi-tile tone-warn">
            <span>{{ 'workspaces.dataExchange.sageWizard.kpi_warnings' | translate }}</span>
            <strong class="tabular">{{ counts().warnings }}</strong>
          </div>
          <div class="kpi-tile tone-err">
            <span>{{ 'workspaces.dataExchange.sageWizard.kpi_rejected' | translate }}</span>
            <strong class="tabular">{{ counts().rejected }}</strong>
          </div>
        </div>

        <div class="filter-bar">
          <button
            *ngFor="let f of validationFilterOptions"
            type="button"
            class="filter-tab"
            [class.active]="validationFilter() === f.value"
            (click)="validationFilter.set(f.value)"
          >
            {{ f.labelKey | translate }}
          </button>
        </div>

        <div class="validation-split">
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>{{ 'workspaces.dataExchange.sageWizard.col_key' | translate }}</th>
                  <th>{{ 'workspaces.dataExchange.col_status' | translate }}</th>
                  <th>{{ 'workspaces.dataExchange.sageWizard.col_reason' | translate }}</th>
                  <th class="actions-head">{{ 'workspaces.dataExchange.col_actions' | translate }}</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  *ngFor="let row of filteredValidationRows().slice(0, previewLimit()); trackBy: trackByLine"
                  [class.row-error]="row.disposition === 'REJECTED'"
                  [class.row-dup]="row.disposition === 'IGNORED' || row.hasWarning"
                  [class.is-selected]="selectedRow()?.line === row.line"
                  (click)="selectedRow.set(row)"
                >
                  <td class="mono">{{ row.line }}</td>
                  <td><strong>{{ rowDisplayKey(row) }}</strong></td>
                  <td>
                    <app-status-badge
                      [label]="dispositionLabel(row.disposition)"
                      [tone]="dispositionTone(row.disposition)"
                    />
                  </td>
                  <td>{{ row.reason }}</td>
                  <td class="actions-cell">
                    <button
                      smpButton
                      variant="ghost"
                      size="sm"
                      type="button"
                      (click)="$event.stopPropagation(); selectedRow.set(row)"
                    >
                      <smp-icon name="eye" size="xs" />
                    </button>
                  </td>
                </tr>
                <tr *ngIf="filteredValidationRows().length === 0">
                  <td colspan="5" class="empty-cell">
                    {{ 'workspaces.dataExchange.sageWizard.no_matching_rows' | translate }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <aside class="row-detail" *ngIf="selectedRow() as sr">
            <header class="detail-head">
              <strong>{{ 'workspaces.dataExchange.sageWizard.detail_line' | translate: { line: sr.line } }}</strong>
              <button
                smpButton
                variant="icon"
                size="sm"
                type="button"
                [attr.aria-label]="'workspaces.dataExchange.sageWizard.close' | translate"
                (click)="selectedRow.set(null)"
              >
                <smp-icon name="x" size="xs" />
              </button>
            </header>

            <app-status-badge [label]="dispositionLabel(sr.disposition)" [tone]="dispositionTone(sr.disposition)" />

            <div class="detail-issues" *ngIf="sr.issues.length > 0">
              <span class="sub-lbl">{{ 'workspaces.dataExchange.sageWizard.detail_issues' | translate }}</span>
              <div class="issue-item" *ngFor="let iss of sr.issues" [class]="'sev-' + iss.severity.toLowerCase()">
                <strong>{{ iss.column }}</strong>
                <span>{{ iss.reason }}</span>
              </div>
            </div>

            <div class="detail-fields">
              <span class="sub-lbl">{{ 'workspaces.dataExchange.sageWizard.detail_mapped' | translate }}</span>
              <dl>
                <div *ngFor="let f of targetFields()">
                  <dt>{{ f.labelKey | translate }}</dt>
                  <dd class="mono">{{ sr.mapped[f.key] || '—' }}</dd>
                </div>
              </dl>
            </div>
          </aside>
        </div>
      </section>

      <!-- ═══ STEP 5: ZERO-WRITE SIMULATION ═══ -->
      <section class="panel-card" *ngIf="currentStep() === 5">
        <header class="panel-head">
          <div class="panel-title-wrap">
            <smp-icon name="layers" size="sm" />
            <div>
              <h3>{{ 'workspaces.dataExchange.sageWizard.s5_title' | translate }}</h3>
              <p>{{ 'workspaces.dataExchange.sageWizard.s5_desc' | translate }}</p>
            </div>
          </div>
        </header>

        <!-- Transparent duplicate policy selector -->
        <div class="dup-policy-grid">
          <button
            type="button"
            class="dup-opt"
            [class.active]="skipDuplicates()"
            (click)="skipDuplicates.set(true)"
          >
            <strong>{{ 'workspaces.dataExchange.sageWizard.dup_policy_ignore' | translate }}</strong>
            <span>{{ 'workspaces.dataExchange.importHub.dup_ignore_desc' | translate }}</span>
          </button>
          <button
            type="button"
            class="dup-opt"
            [class.active]="!skipDuplicates()"
            (click)="skipDuplicates.set(false)"
          >
            <strong>{{ 'workspaces.dataExchange.sageWizard.dup_policy_reject' | translate }}</strong>
            <span>{{ 'workspaces.dataExchange.importHub.dup_conflict_desc' | translate }}</span>
          </button>
          <div class="dup-opt is-disabled" [attr.aria-disabled]="true">
            <div class="dup-opt-head">
              <strong>{{ 'workspaces.dataExchange.importHub.dup_update_title' | translate }}</strong>
              <app-status-badge
                [label]="'workspaces.dataExchange.importHub.badge_out_of_scope' | translate"
                tone="secondary"
              />
            </div>
            <span>{{ 'workspaces.dataExchange.importHub.dup_update_desc' | translate }}</span>
          </div>
        </div>

        <div class="inline-alert tone-info">
          <smp-icon name="info" size="sm" />
          <span>{{ 'workspaces.dataExchange.sageWizard.sim_zero_write' | translate }}</span>
        </div>

        <div class="kpi-strip four">
          <div class="kpi-tile tone-ok">
            <span>{{ 'workspaces.dataExchange.sageWizard.sim_create' | translate }}</span>
            <strong class="tabular">{{ counts().accepted }}</strong>
          </div>
          <div class="kpi-tile tone-warn">
            <span>{{ 'workspaces.dataExchange.sageWizard.sim_ignored' | translate }}</span>
            <strong class="tabular">{{ counts().ignored }}</strong>
          </div>
          <div class="kpi-tile tone-warn">
            <span>{{ 'workspaces.dataExchange.sageWizard.kpi_warnings' | translate }}</span>
            <strong class="tabular">{{ counts().warnings }}</strong>
          </div>
          <div class="kpi-tile tone-err">
            <span>{{ 'workspaces.dataExchange.sageWizard.sim_rejected' | translate }}</span>
            <strong class="tabular">{{ counts().rejected }}</strong>
          </div>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th *ngFor="let f of targetFields()">{{ f.labelKey | translate }}</th>
                <th>{{ 'workspaces.dataExchange.sageWizard.sim_action_col' | translate }}</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let row of analyzedRows().slice(0, previewLimit()); trackBy: trackByLine">
                <td class="mono">{{ row.line }}</td>
                <td *ngFor="let f of targetFields()">{{ row.mapped[f.key] || '—' }}</td>
                <td>
                  <app-status-badge
                    [label]="dispositionLabel(row.disposition)"
                    [tone]="dispositionTone(row.disposition)"
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- ═══ STEP 6: CONFIRMATION & EXECUTION ═══ -->
      <section class="panel-card" *ngIf="currentStep() === 6">
        <header class="panel-head">
          <div class="panel-title-wrap">
            <smp-icon name="shield-check" size="sm" />
            <div>
              <h3>{{ 'workspaces.dataExchange.sageWizard.s6_title' | translate }}</h3>
              <p>{{ 'workspaces.dataExchange.sageWizard.s6_desc' | translate }}</p>
            </div>
          </div>
          <app-status-badge
            [label]="isAdmin()
              ? ('workspaces.dataExchange.sageWizard.role_ok' | translate)
              : ('workspaces.dataExchange.sageWizard.role_denied' | translate)"
            [tone]="isAdmin() ? 'success' : 'danger'"
          />
        </header>

        <dl class="confirm-dl">
          <div>
            <dt>{{ 'workspaces.dataExchange.sageWizard.confirm_source' | translate }}</dt>
            <dd>{{ isSage() ? sageVersion : ('workspaces.dataExchange.nav.importFiles' | translate) }}</dd>
          </div>
          <div>
            <dt>{{ 'workspaces.dataExchange.entity_label' | translate }}</dt>
            <dd>{{ entityLabel() }}</dd>
          </div>
          <div>
            <dt>{{ 'workspaces.dataExchange.sageWizard.confirm_file' | translate }}</dt>
            <dd class="mono">{{ fileName() }} ({{ formatSize(fileSizeBytes()) }})</dd>
          </div>
          <div>
            <dt>{{ 'workspaces.dataExchange.sageWizard.confirm_dup_policy' | translate }}</dt>
            <dd>
              {{ (skipDuplicates()
                ? 'workspaces.dataExchange.sageWizard.dup_policy_ignore'
                : 'workspaces.dataExchange.sageWizard.dup_policy_reject') | translate }}
            </dd>
          </div>
        </dl>

        <div class="kpi-strip four">
          <div class="kpi-tile tone-ok">
            <span>{{ 'workspaces.dataExchange.sageWizard.sim_create' | translate }}</span>
            <strong class="tabular">{{ counts().accepted }}</strong>
          </div>
          <div class="kpi-tile tone-warn">
            <span>{{ 'workspaces.dataExchange.sageWizard.sim_ignored' | translate }}</span>
            <strong class="tabular">{{ counts().ignored }}</strong>
          </div>
          <div class="kpi-tile tone-err">
            <span>{{ 'workspaces.dataExchange.sageWizard.sim_rejected' | translate }}</span>
            <strong class="tabular">{{ counts().rejected }}</strong>
          </div>
          <div class="kpi-tile">
            <span>{{ 'workspaces.dataExchange.sageWizard.kpi_warnings' | translate }}</span>
            <strong class="tabular">{{ counts().warnings }}</strong>
          </div>
        </div>

        <div class="consequences-box">
          <strong>{{ 'workspaces.dataExchange.sageWizard.cons_title' | translate }}</strong>
          <ul>
            <li>{{ 'workspaces.dataExchange.sageWizard.cons_1' | translate }}</li>
            <li>{{ 'workspaces.dataExchange.sageWizard.cons_2' | translate }}</li>
            <li>{{ 'workspaces.dataExchange.sageWizard.cons_3' | translate }}</li>
          </ul>
        </div>

        <div class="inline-alert tone-warning">
          <smp-icon name="alert-triangle" size="sm" />
          <span>{{ 'workspaces.dataExchange.sageWizard.confirm_501_note' | translate }}</span>
        </div>

        <label class="ack-check">
          <input
            type="checkbox"
            [ngModel]="confirmAcknowledged()"
            (ngModelChange)="confirmAcknowledged.set($event)"
            [disabled]="importing() || !isAdmin()"
          />
          <span>{{ 'workspaces.dataExchange.sageWizard.confirm_ack' | translate }}</span>
        </label>
      </section>

      <!-- ═══ STEP 7: FINAL REPORT ═══ -->
      <section class="panel-card" *ngIf="currentStep() === 7">
        <header class="panel-head">
          <div class="panel-title-wrap">
            <smp-icon name="clipboard-list" size="sm" />
            <div>
              <h3>{{ 'workspaces.dataExchange.sageWizard.s7_title' | translate }}</h3>
              <p>{{ 'workspaces.dataExchange.sageWizard.s7_desc' | translate }}</p>
            </div>
          </div>
        </header>

        <div class="inline-alert tone-warning" *ngIf="previewUnsupported() as msg" role="alert">
          <smp-icon name="alert-triangle" size="md" />
          <div>
            <strong>{{ 'workspaces.dataExchange.sageWizard.report_501_title' | translate }}</strong>
            <p>{{ msg }}</p>
            <small>{{ 'workspaces.dataExchange.sageWizard.report_501_sub' | translate: { count: counts().accepted } }}</small>
          </div>
        </div>

        <div class="inline-alert tone-danger" *ngIf="commitError() as err" role="alert">
          <smp-icon name="x-circle" size="md" />
          <div>
            <strong>{{ 'workspaces.dataExchange.sageWizard.report_err_title' | translate }}</strong>
            <p>{{ err }}</p>
          </div>
        </div>

        <div class="inline-alert tone-success" *ngIf="importReport()" role="status">
          <smp-icon name="check-circle-2" size="md" />
          <strong>{{ 'workspaces.dataExchange.sageWizard.report_ok_title' | translate }}</strong>
        </div>

        <div class="kpi-strip three" *ngIf="importReport() as rep">
          <div class="kpi-tile tone-ok">
            <span>{{ 'workspaces.dataExchange.rep_imported' | translate }}</span>
            <strong class="tabular">{{ rep.importedCount }}</strong>
          </div>
          <div class="kpi-tile tone-warn">
            <span>{{ 'workspaces.dataExchange.rep_skipped' | translate }}</span>
            <strong class="tabular">{{ rep.skippedCount }}</strong>
          </div>
          <div class="kpi-tile tone-err">
            <span>{{ 'workspaces.dataExchange.rep_errors' | translate }}</span>
            <strong class="tabular">{{ rep.errorCount }}</strong>
          </div>
        </div>

        <div class="kpi-strip three" *ngIf="!importReport()">
          <div class="kpi-tile">
            <span>{{ 'workspaces.dataExchange.sageWizard.report_local_only' | translate }}</span>
            <strong class="tabular">{{ counts().accepted }}</strong>
          </div>
          <div class="kpi-tile tone-warn">
            <span>{{ 'workspaces.dataExchange.rep_skipped' | translate }}</span>
            <strong class="tabular">{{ counts().ignored }}</strong>
          </div>
          <div class="kpi-tile tone-err">
            <span>{{ 'workspaces.dataExchange.rep_errors' | translate }}</span>
            <strong class="tabular">{{ counts().rejected }}</strong>
          </div>
        </div>

        <div class="err-block" *ngIf="importReport()?.errors?.length">
          <h4>{{ 'workspaces.dataExchange.sageWizard.server_errors' | translate }}</h4>
          <ul>
            <li *ngFor="let e of importReport()?.errors">#{{ e.line }} : {{ e.reason }}</li>
          </ul>
        </div>
      </section>

      <!-- REAL SERVER HISTORY -->
      <section class="panel-card">
        <header class="panel-head">
          <div class="panel-title-wrap">
            <smp-icon name="history" size="sm" />
            <div>
              <h3>{{ 'workspaces.dataExchange.history_title' | translate }}</h3>
              <p>{{ 'workspaces.dataExchange.sageWizard.history_desc' | translate }}</p>
            </div>
          </div>
          <button
            smpButton
            variant="secondary"
            size="sm"
            type="button"
            [loading]="historyLoading()"
            (click)="loadHistory()"
          >
            <smp-icon name="refresh-cw" size="xs" />
            <span>{{ 'workspaces.dataExchange.sageWizard.refresh' | translate }}</span>
          </button>
        </header>

        <div class="inline-alert tone-danger" *ngIf="historyLoadError()" role="alert">
          <smp-icon name="x-circle" size="sm" />
          <span>{{ 'workspaces.dataExchange.sageWizard.history_err' | translate }}</span>
        </div>

        <div class="table-wrap" *ngIf="!historyLoadError() && history().length > 0">
          <table>
            <thead>
              <tr>
                <th>{{ 'workspaces.dataExchange.col_date' | translate }}</th>
                <th>{{ 'workspaces.dataExchange.col_type' | translate }}</th>
                <th>{{ 'workspaces.dataExchange.entity_label' | translate }}</th>
                <th>{{ 'workspaces.dataExchange.col_status' | translate }}</th>
                <th class="num-col">{{ 'workspaces.dataExchange.rep_imported' | translate }}</th>
                <th class="num-col">{{ 'workspaces.dataExchange.rep_skipped' | translate }}</th>
                <th class="num-col">{{ 'workspaces.dataExchange.rep_errors' | translate }}</th>
                <th>{{ 'workspaces.dataExchange.col_summary' | translate }}</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let h of history()">
                <td class="mono nowrap">{{ h.createdAt | date:'dd/MM/yy HH:mm' }}</td>
                <td>{{ h.type }}</td>
                <td>{{ h.entity }}</td>
                <td>
                  <app-status-badge
                    [label]="h.status"
                    [tone]="h.status === 'SUCCESS' ? 'success' : h.status === 'PARTIAL' ? 'warning' : 'danger'"
                  />
                </td>
                <td class="num-col mono">{{ h.importedCount }}</td>
                <td class="num-col mono">{{ h.skippedCount }}</td>
                <td class="num-col mono">{{ h.errorCount }}</td>
                <td>{{ h.summary }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <p class="empty-msg" *ngIf="!historyLoadError() && !historyLoading() && history().length === 0">
          {{ 'workspaces.dataExchange.no_history' | translate }}
        </p>
      </section>
    </div>
  `,
  styles: [`
    .sage-page { display: grid; gap: 14px; max-width: 1680px; width: 100%; margin-inline: auto; }

    /* Banners */
    .notice-banner {
      display: flex;
      gap: 10px;
      align-items: flex-start;
      padding: 12px 16px;
      border-radius: var(--smp-radius-md);
      background: color-mix(in srgb, var(--smp-warning) 8%, var(--smp-surface));
      border: 1px solid color-mix(in srgb, var(--smp-warning) 35%, var(--smp-border));
    }
    .notice-icon { color: var(--smp-warning-deep, #b45309); padding-top: 2px; }
    .notice-copy { display: grid; gap: 4px; min-width: 0; }
    .notice-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; color: var(--smp-text); font-size: 0.88rem; }
    .notice-copy p { margin: 0; font-size: 0.82rem; color: var(--smp-text-secondary); line-height: 1.45; }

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
    .inline-alert small { display: block; margin-top: 4px; opacity: 0.9; }
    .inline-alert.tone-info { background: color-mix(in srgb, var(--smp-primary) 7%, var(--smp-surface)); border-color: color-mix(in srgb, var(--smp-primary) 28%, var(--smp-border)); color: var(--smp-text); }
    .inline-alert.tone-warning { background: color-mix(in srgb, var(--smp-warning) 9%, var(--smp-surface)); border-color: color-mix(in srgb, var(--smp-warning) 36%, var(--smp-border)); color: var(--smp-warning-deep, #92400e); }
    .inline-alert.tone-danger { background: color-mix(in srgb, var(--smp-danger) 9%, var(--smp-surface)); border-color: color-mix(in srgb, var(--smp-danger) 36%, var(--smp-border)); color: var(--smp-danger-deep, #991b1b); }
    .inline-alert.tone-success { background: color-mix(in srgb, var(--smp-success) 9%, var(--smp-surface)); border-color: color-mix(in srgb, var(--smp-success) 36%, var(--smp-border)); color: var(--smp-success-deep, #065f46); }

    /* Stepper */
    .stepper {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 6px;
    }
    .step-btn {
      display: flex;
      align-items: center;
      gap: 7px;
      min-height: 38px;
      padding: 6px 10px;
      border-radius: var(--smp-radius-sm);
      border: 1px solid var(--smp-border);
      background: var(--smp-surface);
      color: var(--smp-muted);
      font: inherit;
      font-size: 0.78rem;
      font-weight: 600;
      cursor: pointer;
      min-width: 0;
      transition: border-color var(--smp-transition-fast), background var(--smp-transition-fast), color var(--smp-transition-fast);
    }
    .step-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .step-btn.active { border-color: var(--smp-primary); background: var(--smp-primary-soft); color: var(--smp-primary); font-weight: 700; }
    .step-btn.done { border-color: color-mix(in srgb, var(--smp-success) 35%, var(--smp-border)); color: var(--smp-text); }
    .step-num {
      width: 22px;
      height: 22px;
      border-radius: 6px;
      display: inline-grid;
      place-items: center;
      background: var(--smp-surface-soft);
      border: 1px solid var(--smp-border);
      font-size: 0.72rem;
      font-weight: 700;
      flex: 0 0 22px;
    }
    .step-btn.active .step-num { background: var(--smp-primary); border-color: var(--smp-primary); color: #fff; }
    .step-btn.done .step-num { background: var(--smp-success-soft); border-color: var(--smp-success); color: var(--smp-success-deep, #065f46); }
    .step-lbl { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

    /* Cards */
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
    .panel-title-wrap h3 { margin: 0; font-size: 0.96rem; font-weight: 700; color: var(--smp-text); line-height: 1.3; }
    .panel-title-wrap p { margin: 2px 0 0; font-size: 0.8rem; color: var(--smp-muted); line-height: 1.4; }
    .head-controls { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }

    /* Form controls */
    .form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
    .field { display: grid; gap: 5px; font-size: 0.78rem; font-weight: 600; color: var(--smp-text-secondary); }
    .field select, .inline-field select, .map-select {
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
    .inline-field { display: inline-flex; align-items: center; gap: 7px; font-size: 0.78rem; font-weight: 600; color: var(--smp-muted); }
    .map-select { width: 100%; min-width: 170px; background: var(--smp-surface); }

    /* Drop zone */
    .drop-zone {
      display: flex;
      align-items: center;
      gap: 14px;
      flex-wrap: wrap;
      padding: 20px;
      border: 1px dashed var(--smp-border-strong, var(--smp-border));
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface-soft);
      transition: border-color var(--smp-transition-fast), background var(--smp-transition-fast);
    }
    .drop-zone.drag-active {
      border-color: var(--smp-primary);
      background: color-mix(in srgb, var(--smp-primary) 7%, var(--smp-surface));
    }
    .drop-ico { color: var(--smp-primary); }
    .drop-copy { display: grid; gap: 2px; flex: 1 1 240px; min-width: 0; }
    .drop-copy strong { font-size: 0.88rem; color: var(--smp-text); }
    .drop-copy span { font-size: 0.78rem; color: var(--smp-muted); }
    .file-btn-wrap { position: relative; cursor: pointer; }
    .file-btn-wrap input[type="file"] { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
    .file-trigger {
      display: inline-flex;
      align-items: center;
      height: 36px;
      padding: 0 14px;
      border-radius: var(--smp-radius-sm);
      border: 1px solid var(--smp-primary);
      background: var(--smp-surface);
      color: var(--smp-primary);
      font-size: 0.82rem;
      font-weight: 600;
    }

    .scope-box {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 9px 12px;
      border-radius: var(--smp-radius-sm);
      border: 1px solid var(--smp-border);
      background: var(--smp-surface-soft);
      font-size: 0.78rem;
      color: var(--smp-text-secondary);
    }
    .selected-meta {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      padding: 10px 12px;
      border-radius: var(--smp-radius-sm);
      border: 1px solid color-mix(in srgb, var(--smp-success) 30%, var(--smp-border));
      background: color-mix(in srgb, var(--smp-success) 6%, var(--smp-surface));
      font-size: 0.82rem;
    }

    /* KPI tiles (flat hairline) */
    .kpi-strip { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; }
    .kpi-strip.four { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    .kpi-strip.three { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .kpi-tile {
      padding: 12px 14px;
      border-radius: var(--smp-radius-sm);
      border: 1px solid var(--smp-border);
      background: var(--smp-surface-soft);
      display: grid;
      gap: 3px;
    }
    .kpi-tile span { font-size: 0.72rem; font-weight: 600; color: var(--smp-muted); }
    .kpi-tile strong { font-size: 1.08rem; font-weight: 700; color: var(--smp-text); }
    .kpi-tile.tone-ok strong { color: var(--smp-success-deep, #065f46); }
    .kpi-tile.tone-warn strong { color: var(--smp-warning-deep, #92400e); }
    .kpi-tile.tone-err strong { color: var(--smp-danger-deep, #991b1b); }

    .sub-block { display: grid; gap: 8px; }
    .sub-block h4, .sub-lbl { margin: 0; font-size: 0.74rem; font-weight: 700; color: var(--smp-muted); }
    .header-list { display: flex; flex-wrap: wrap; gap: 6px; }
    .header-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 9px;
      border-radius: 6px;
      background: var(--smp-surface-soft);
      border: 1px solid var(--smp-border);
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--smp-text);
    }
    .header-chip small { font-size: 0.68rem; color: var(--smp-muted); }

    /* Filters */
    .filter-bar { display: flex; flex-wrap: wrap; gap: 6px; }
    .filter-tab {
      height: 32px;
      padding: 0 12px;
      border-radius: var(--smp-radius-sm);
      border: 1px solid var(--smp-border);
      background: var(--smp-surface-soft);
      color: var(--smp-text-secondary);
      font: inherit;
      font-size: 0.78rem;
      font-weight: 600;
      cursor: pointer;
    }
    .filter-tab.active {
      border-color: var(--smp-primary);
      background: var(--smp-primary-soft);
      color: var(--smp-primary);
    }

    /* Validation split & detail */
    .validation-split { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; align-items: start; }
    .validation-split:has(.row-detail) { grid-template-columns: minmax(0, 1fr) 320px; }
    .row-detail {
      padding: 14px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-sm);
      background: var(--smp-surface-soft);
      display: grid;
      gap: 12px;
    }
    .detail-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .detail-head strong { font-size: 0.88rem; color: var(--smp-text); }
    .detail-issues { display: grid; gap: 6px; }
    .issue-item {
      padding: 8px 10px;
      border-radius: 6px;
      border: 1px solid var(--smp-border);
      background: var(--smp-surface);
      display: grid;
      gap: 2px;
      font-size: 0.78rem;
    }
    .issue-item.sev-error { border-color: color-mix(in srgb, var(--smp-danger) 35%, var(--smp-border)); color: var(--smp-danger-deep, #991b1b); }
    .issue-item.sev-duplicate, .issue-item.sev-warning { border-color: color-mix(in srgb, var(--smp-warning) 35%, var(--smp-border)); color: var(--smp-warning-deep, #92400e); }
    .detail-fields dl { margin: 6px 0 0; display: grid; gap: 6px; }
    .detail-fields dl > div { display: flex; justify-content: space-between; gap: 10px; font-size: 0.78rem; padding-bottom: 4px; border-bottom: 1px solid var(--smp-border-soft, var(--smp-border)); }
    .detail-fields dt { color: var(--smp-muted); }
    .detail-fields dd { margin: 0; color: var(--smp-text); font-weight: 600; text-align: end; overflow-wrap: anywhere; }

    /* Tables */
    .table-wrap { overflow-x: auto; border: 1px solid var(--smp-border); border-radius: var(--smp-radius-sm); }
    table { width: 100%; border-collapse: collapse; font-size: 0.82rem; }
    th, td { text-align: start; padding: 9px 10px; border-bottom: 1px solid var(--smp-border-soft, var(--smp-border)); vertical-align: middle; }
    th { font-size: 0.72rem; font-weight: 700; color: var(--smp-muted); background: var(--smp-surface-soft); white-space: nowrap; }
    tbody tr:last-child td { border-bottom: none; }
    tbody tr:hover { background: var(--smp-surface-soft); }
    tr.row-error { background: color-mix(in srgb, var(--smp-danger-soft) 40%, transparent); }
    tr.row-dup { background: color-mix(in srgb, var(--smp-warning-soft) 35%, transparent); }
    tr.is-selected { background: color-mix(in srgb, var(--smp-primary) 7%, var(--smp-surface)); }
    .row-title { display: block; color: var(--smp-text); font-weight: 600; }
    .row-meta { font-size: 0.72rem; color: var(--smp-muted); }
    .req-mark { color: var(--smp-danger); margin-inline-start: 2px; }
    .muted-cell { color: var(--smp-muted); }
    .num-col { text-align: end; }
    .actions-head { text-align: end; }
    .actions-cell { text-align: end; white-space: nowrap; }
    .nowrap { white-space: nowrap; }
    .empty-cell { text-align: center; color: var(--smp-muted); padding: 20px; }
    .empty-msg { margin: 0; font-size: 0.84rem; color: var(--smp-muted); }

    /* Confirmation */
    .confirm-dl { margin: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; padding: 12px 14px; border: 1px solid var(--smp-border); border-radius: var(--smp-radius-sm); background: var(--smp-surface-soft); }
    .confirm-dl dt { font-size: 0.72rem; color: var(--smp-muted); font-weight: 600; }
    .confirm-dl dd { margin: 2px 0 0; font-size: 0.85rem; font-weight: 700; color: var(--smp-text); overflow-wrap: anywhere; }
    .consequences-box { display: grid; gap: 6px; }
    .consequences-box strong { font-size: 0.82rem; color: var(--smp-text); }
    .consequences-box ul { margin: 0; padding-inline-start: 18px; display: grid; gap: 4px; font-size: 0.8rem; color: var(--smp-text-secondary); line-height: 1.45; }
    .checkbox-row, .ack-check { display: inline-flex; align-items: flex-start; gap: 8px; font-size: 0.82rem; font-weight: 600; color: var(--smp-text); cursor: pointer; }
    .ack-check input, .checkbox-row input { margin-top: 2px; }

    .err-block ul { margin: 6px 0 0; padding-inline-start: 18px; font-size: 0.82rem; color: var(--smp-danger-deep, #991b1b); }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.78rem; }
    .tabular { font-variant-numeric: tabular-nums; }

    /* LOT 6.4 Generic Profiles, Format Matrix, Presets, Diagnostics, Duplicate Policy */
    .profile-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; }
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
      transition: border-color var(--smp-transition-fast), background var(--smp-transition-fast);
    }
    .profile-card:hover:not(.is-disabled) { border-color: var(--smp-primary); }
    .profile-card.active {
      border-color: var(--smp-primary);
      background: color-mix(in srgb, var(--smp-primary) 7%, var(--smp-surface));
    }
    .profile-card.is-disabled { opacity: 0.68; cursor: not-allowed; background: var(--smp-surface); }
    .profile-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; color: var(--smp-primary); }
    .profile-card.is-disabled .profile-top { color: var(--smp-muted); }
    .profile-card strong { font-size: 0.86rem; font-weight: 700; }
    .profile-desc { font-size: 0.76rem; color: var(--smp-muted); line-height: 1.35; }
    .profile-card small { font-size: 0.72rem; color: var(--smp-text-secondary); font-weight: 600; }

    .format-strip { display: flex; flex-wrap: wrap; gap: 8px; }
    .format-item {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 10px;
      border-radius: 6px;
      border: 1px solid color-mix(in srgb, var(--smp-success) 32%, var(--smp-border));
      background: color-mix(in srgb, var(--smp-success) 6%, var(--smp-surface));
      color: var(--smp-success-deep, #065f46);
      font-size: 0.75rem;
    }
    .format-item.is-unsupported {
      border-color: var(--smp-border);
      background: var(--smp-surface-soft);
      color: var(--smp-muted);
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
    .preset-del:hover { color: var(--smp-danger); background: color-mix(in srgb, var(--smp-danger) 8%, transparent); }

    .diag-strip { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
    .diag-tile {
      padding: 9px 12px;
      border-radius: var(--smp-radius-sm);
      border: 1px solid var(--smp-border);
      background: var(--smp-surface-soft);
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      font-size: 0.76rem;
      color: var(--smp-text-secondary);
    }
    .diag-tile strong { font-size: 0.94rem; color: var(--smp-text); }
    .diag-tile.tone-ok strong { color: var(--smp-success-deep, #065f46); }
    .diag-tile.tone-warn { border-color: color-mix(in srgb, var(--smp-warning) 40%, var(--smp-border)); }
    .diag-tile.tone-warn strong { color: var(--smp-warning-deep, #92400e); }
    .diag-tile.tone-err { border-color: color-mix(in srgb, var(--smp-danger) 40%, var(--smp-border)); }
    .diag-tile.tone-err strong { color: var(--smp-danger-deep, #991b1b); }

    .meta-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
    .preserve-tag { color: var(--smp-primary); font-weight: 600; }
    .unmapped-block { display: grid; gap: 6px; }
    .header-chip.is-muted { color: var(--smp-muted); font-weight: 500; }

    .dup-policy-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
    .dup-opt {
      text-align: start;
      padding: 11px 13px;
      border-radius: var(--smp-radius-sm);
      border: 1px solid var(--smp-border);
      background: var(--smp-surface-soft);
      display: grid;
      gap: 4px;
      font: inherit;
      color: var(--smp-text);
      cursor: pointer;
    }
    .dup-opt.active {
      border-color: var(--smp-primary);
      background: color-mix(in srgb, var(--smp-primary) 7%, var(--smp-surface));
    }
    .dup-opt.is-disabled { opacity: 0.68; cursor: not-allowed; background: var(--smp-surface); }
    .dup-opt strong { font-size: 0.82rem; font-weight: 700; }
    .dup-opt span { font-size: 0.75rem; color: var(--smp-muted); line-height: 1.35; }
    .dup-opt-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; flex-wrap: wrap; }

    @media (max-width: 1260px) {
      .stepper { grid-template-columns: repeat(4, minmax(0, 1fr)); }
      .kpi-strip { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .diag-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .validation-split:has(.row-detail) { grid-template-columns: 1fr; }
    }
    @media (max-width: 820px) {
      .kpi-strip, .kpi-strip.four, .kpi-strip.three, .confirm-dl, .dup-policy-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 560px) {
      .stepper, .kpi-strip, .kpi-strip.four, .kpi-strip.three, .confirm-dl, .diag-strip, .dup-policy-grid { grid-template-columns: 1fr; }
    }
  `],
})
export class DataImportPage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly hub = inject(WorkspaceHubService);
  private readonly session = inject(AuthSessionService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  readonly steps = WIZARD_STEPS;
  readonly entityProfiles = ENTITY_PROFILE_LIST;
  readonly unsupportedScopeItems = UNSUPPORTED_SCOPE_ITEMS;
  readonly formatCapabilities = FORMAT_CAPABILITIES;
  readonly largeFileThreshold = LARGE_FILE_ROW_THRESHOLD;
  readonly validationFilterOptions: Array<{ value: ValidationFilter; labelKey: string }> = [
    { value: 'ALL', labelKey: 'workspaces.dataExchange.sageWizard.flt_all' },
    { value: 'ERROR', labelKey: 'workspaces.dataExchange.sageWizard.flt_errors' },
    { value: 'DUPLICATE', labelKey: 'workspaces.dataExchange.sageWizard.flt_duplicates' },
    { value: 'WARNING', labelKey: 'workspaces.dataExchange.sageWizard.flt_warnings' },
    { value: 'ACCEPTED', labelKey: 'workspaces.dataExchange.sageWizard.flt_valid' },
  ];

  readonly isSage = signal(true);
  readonly importMode = computed<ImportMode>(() => (this.isSage() ? 'sage' : 'file'));
  readonly currentStep = signal(1);
  readonly entity = signal<ImportEntity>('products');
  readonly encoding = signal<'utf-8' | 'iso-8859-1'>('utf-8');
  readonly delimiterOption = signal<DelimiterOption>('auto');
  readonly delimiter = signal<ActualDelimiter>(';');
  readonly previewLimit = signal(50);
  readonly skipDuplicates = signal(true);
  readonly confirmAcknowledged = signal(false);
  readonly isDragOver = signal(false);

  sageVersion = 'sage-100-csv';
  private selectedFile: File | null = null;
  private rawContentText: string | null = null;

  readonly fileName = signal('');
  readonly fileSizeBytes = signal(0);
  readonly fileError = signal<string | null>(null);
  readonly sourceHeaders = signal<string[]>([]);
  readonly parsedRows = signal<Record<string, string>[]>([]);
  readonly raggedRowLines = signal<number[]>([]);
  readonly duplicateHeadersRenamed = signal<string[]>([]);
  readonly mapping = signal<Record<string, string>>({});

  readonly presets = signal<MappingPreset[]>(loadMappingPresets());
  readonly presetNameInput = signal('');
  readonly presetFeedback = signal<string | null>(null);

  readonly validationFilter = signal<ValidationFilter>('ALL');
  readonly selectedRow = signal<AnalyzedRow | null>(null);

  readonly importing = signal(false);
  readonly importReport = signal<DataExchangeImportResult | null>(null);
  readonly previewUnsupported = signal<string | null>(null);
  readonly commitError = signal<string | null>(null);

  readonly history = signal<DataExchangeHistoryRecord[]>([]);
  readonly historyLoading = signal(false);
  readonly historyLoadError = signal(false);

  readonly isAdmin = computed(() => this.session.role() === 'ADMIN');
  readonly targetFields = computed(() => ENTITY_PROFILES[this.entity()].fields);
  readonly isLargeFile = computed(() => this.parsedRows().length > LARGE_FILE_ROW_THRESHOLD);

  readonly relevantPresets = computed(() =>
    this.presets().filter((p) => p.entity === this.entity() && p.mode === this.importMode()),
  );

  readonly mappingDiagnostics = computed(() =>
    analyzeMapping(this.sourceHeaders(), this.mapping(), this.entity()),
  );

  readonly duplicateAssignmentsText = computed(() =>
    this.mappingDiagnostics()
      .duplicateAssignments.map((d) => `${d.sourceColumn} (${d.targetKeys.join(', ')})`)
      .join(' · '),
  );

  readonly analyzedRows = computed<AnalyzedRow[]>(() =>
    analyzeImportRows(
      this.parsedRows(),
      this.mapping(),
      this.entity(),
      this.skipDuplicates(),
      (key, params) => this.translate.instant(key, params),
    ),
  );


  readonly filteredValidationRows = computed(() => {
    const flt = this.validationFilter();
    const rows = this.analyzedRows();
    switch (flt) {
      case 'ERROR':
        return rows.filter((r) => r.issues.some((i) => i.severity === 'ERROR'));
      case 'DUPLICATE':
        return rows.filter((r) => r.issues.some((i) => i.severity === 'DUPLICATE'));
      case 'WARNING':
        return rows.filter((r) => r.hasWarning);
      case 'ACCEPTED':
        return rows.filter((r) => r.disposition === 'ACCEPTED');
      default:
        return rows;
    }
  });

  readonly counts = computed(() => {
    const rows = this.analyzedRows();
    return {
      accepted: rows.filter((r) => r.disposition === 'ACCEPTED').length,
      ignored: rows.filter((r) => r.disposition === 'IGNORED').length,
      rejected: rows.filter((r) => r.disposition === 'REJECTED').length,
      duplicates: rows.filter((r) => r.issues.some((i) => i.severity === 'DUPLICATE')).length,
      warnings: rows.filter((r) => r.hasWarning).length,
    };
  });

  readonly barStatusLabel = computed(() => {
    if (this.previewUnsupported()) return this.translate.instant('workspaces.dataExchange.sageWizard.st_501');
    if (this.commitError()) return this.translate.instant('workspaces.dataExchange.sageWizard.st_error');
    if (this.importReport()) return this.translate.instant('workspaces.dataExchange.sageWizard.st_done');
    if (!this.fileName()) return this.translate.instant('workspaces.dataExchange.sageWizard.st_waiting');
    if (this.counts().rejected > 0) return this.translate.instant('workspaces.dataExchange.sageWizard.st_issues');
    return this.translate.instant('workspaces.dataExchange.sageWizard.st_step', { step: this.currentStep() });
  });

  readonly barStatusTone = computed<StatusTone>(() => {
    if (this.previewUnsupported()) return 'warning';
    if (this.commitError()) return 'danger';
    if (this.importReport()) return 'success';
    if (!this.fileName()) return 'secondary';
    if (this.counts().rejected > 0) return 'warning';
    return 'primary';
  });

  readonly barHint = computed(() => {
    if (!this.fileName()) return this.translate.instant('workspaces.dataExchange.sageWizard.hint_empty');
    const c = this.counts();
    return this.translate.instant('workspaces.dataExchange.sageWizard.hint_summary', {
      total: this.parsedRows().length,
      accepted: c.accepted,
      ignored: c.ignored,
      rejected: c.rejected,
    });
  });

  readonly canExecuteImport = computed(
    () => this.isAdmin() && !this.importing() && this.confirmAcknowledged() && this.counts().accepted > 0,
  );

  readonly trackByLine = (_i: number, row: AnalyzedRow) => row.line;

  ngOnInit(): void {
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data) => {
      this.isSage.set(data['mode'] === 'sage');
    });
    this.loadHistory();
  }

  canEnterStep(step: number): boolean {
    if (step === 1) return true;
    if (step >= 2 && step <= 6) return this.sourceHeaders().length > 0 && this.parsedRows().length > 0;
    if (step === 7) return !!this.importReport() || !!this.previewUnsupported() || !!this.commitError();
    return false;
  }

  canAdvanceFromCurrent(): boolean {
    const step = this.currentStep();
    if (step === 1) return this.sourceHeaders().length > 0 && this.parsedRows().length > 0;
    if (step === 3) return this.targetFields().filter((f) => f.required).every((f) => !!this.mapping()[f.key]);
    return step < 6;
  }

  goToStep(step: number): void {
    if (this.canEnterStep(step)) this.currentStep.set(step);
  }

  prevStep(): void {
    if (this.currentStep() > 1) this.currentStep.update((s) => s - 1);
  }

  nextStep(): void {
    if (this.canAdvanceFromCurrent() && this.currentStep() < 7) {
      this.currentStep.update((s) => s + 1);
    }
  }

  setEntity(next: ImportEntity): void {
    this.entity.set(next);
    this.selectedRow.set(null);
    this.confirmAcknowledged.set(false);
    this.presetFeedback.set(null);
    this.clearOutcome();
    if (this.sourceHeaders().length) {
      this.mapping.set(autoMapForMode(this.sourceHeaders(), next, this.importMode()));
    }
  }

  setMapping(targetKey: string, sourceCol: string): void {
    this.mapping.update((m) => ({ ...m, [targetKey]: sourceCol }));
    this.selectedRow.set(null);
    this.presetFeedback.set(null);
  }

  rerunAutoMap(): void {
    if (this.sourceHeaders().length) {
      this.mapping.set(autoMapForMode(this.sourceHeaders(), this.entity(), this.importMode()));
      this.presetFeedback.set(null);
    }
  }

  isSourceDuplicated(sourceCol: string | undefined): boolean {
    if (!sourceCol) return false;
    return this.mappingDiagnostics().duplicateAssignments.some((d) => d.sourceColumn === sourceCol);
  }

  fieldTypeLabel(type: string): string {
    return this.translate.instant(`workspaces.dataExchange.importHub.type_${type}`);
  }

  saveCurrentPreset(): void {
    const name = this.presetNameInput().trim();
    if (!name) return;
    const updated = saveMappingPreset(name, this.entity(), this.importMode(), this.mapping());
    this.presets.set(updated);
    this.presetNameInput.set('');
    this.presetFeedback.set(
      this.translate.instant('workspaces.dataExchange.importHub.preset_saved_msg', { name }),
    );
  }

  applyPreset(preset: MappingPreset): void {
    const result = applyMappingPreset(preset, this.sourceHeaders(), this.entity());
    this.mapping.set(result.mapping);
    this.selectedRow.set(null);
    this.presetFeedback.set(
      this.translate.instant('workspaces.dataExchange.importHub.preset_applied_msg', {
        name: preset.name,
        matched: result.matchedCount,
        missing: result.missingCount,
      }),
    );
  }

  removePreset(id: string): void {
    this.presets.set(deleteMappingPreset(id));
    this.presetFeedback.set(null);
  }

  downloadTemplate(): void {
    const csv = buildTemplateCsv(this.entity(), this.importMode());
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `modele-${this.importMode()}-${this.entity()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  sampleValueFor(targetKey: string): string {
    const src = this.mapping()[targetKey];
    if (!src) return '—';
    const first = this.parsedRows()[0];
    return first?.[src] || '—';
  }

  delimiterLabel(): string {
    const d = this.delimiter();
    if (d === '\t') return 'Tab (\\t)';
    if (d === ';') return ';';
    return ',';
  }

  entityLabel(): string {
    if (this.entity() === 'customers') return this.translate.instant('workspaces.dataExchange.entity_customers');
    if (this.entity() === 'suppliers') return this.translate.instant('workspaces.dataExchange.entity_suppliers');
    return this.translate.instant('workspaces.dataExchange.entity_products');
  }

  rowDisplayKey(row: AnalyzedRow): string {
    if (this.entity() === 'products') return row.mapped['sku'] || row.mapped['nom'] || '—';
    return row.mapped['name'] || '—';
  }

  dispositionLabel(d: RowDisposition): string {
    if (d === 'ACCEPTED') return this.translate.instant('workspaces.dataExchange.sageWizard.disp_accepted');
    if (d === 'IGNORED') return this.translate.instant('workspaces.dataExchange.sageWizard.disp_ignored');
    return this.translate.instant('workspaces.dataExchange.sageWizard.disp_rejected');
  }

  dispositionTone(d: RowDisposition): StatusTone {
    if (d === 'ACCEPTED') return 'success';
    if (d === 'IGNORED') return 'warning';
    return 'danger';
  }

  formatSize(bytes: number): string {
    return formatFileSize(bytes);
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.isDragOver.set(true);
  }

  onFileDropped(event: DragEvent): void {
    event.preventDefault();
    this.isDragOver.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) this.handleFile(file);
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) this.handleFile(file);
    input.value = '';
  }

  onEncodingChange(next: 'utf-8' | 'iso-8859-1'): void {
    this.encoding.set(next);
    if (this.selectedFile) {
      this.readFile(this.selectedFile, false);
    }
  }

  onDelimiterOptionChange(next: DelimiterOption): void {
    this.delimiterOption.set(next);
    if (this.rawContentText !== null) {
      this.applyParsedText(this.rawContentText);
    }
  }

  private handleFile(file: File): void {
    this.fileError.set(null);
    this.clearOutcome();
    this.confirmAcknowledged.set(false);
    this.selectedRow.set(null);

    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if ((DETECTED_UNSUPPORTED_EXTENSIONS as readonly string[]).includes(ext)) {
      this.fileError.set(
        this.translate.instant('workspaces.dataExchange.importHub.err_ext_detected', { ext: ext.toUpperCase() }),
      );
      this.clearFileState();
      return;
    }
    if (!(SUPPORTED_EXTENSIONS as readonly string[]).includes(ext)) {
      this.fileError.set(this.translate.instant('workspaces.dataExchange.sageWizard.err_ext', { ext: ext || '?' }));
      this.clearFileState();
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      this.fileError.set(this.translate.instant('workspaces.dataExchange.sageWizard.err_size'));
      this.clearFileState();
      return;
    }

    this.selectedFile = file;
    this.fileName.set(file.name);
    this.fileSizeBytes.set(file.size);
    this.readFile(file, true);
  }

  private readFile(file: File, advanceOnSuccess: boolean): void {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      this.rawContentText = text;
      const ok = this.applyParsedText(text);
      if (ok && advanceOnSuccess) {
        this.currentStep.set(2);
      }
    };
    reader.onerror = () => {
      this.fileError.set(this.translate.instant('workspaces.dataExchange.sageWizard.err_read'));
    };
    reader.readAsText(file, this.encoding());
  }

  private applyParsedText(text: string): boolean {
    const result = parseDelimitedContent(text, this.delimiterOption());
    this.delimiter.set(result.delimiter);
    this.raggedRowLines.set(result.raggedRowLines);
    this.duplicateHeadersRenamed.set(result.duplicateHeadersRenamed);

    if (result.errorCode === 'EMPTY_FILE') {
      this.sourceHeaders.set([]);
      this.parsedRows.set([]);
      this.fileError.set(this.translate.instant('workspaces.dataExchange.sageWizard.err_empty'));
      return false;
    }
    if (result.errorCode === 'HEADER_ONLY') {
      this.sourceHeaders.set(result.headers);
      this.parsedRows.set([]);
      this.fileError.set(this.translate.instant('workspaces.dataExchange.sageWizard.err_header_only'));
      return false;
    }

    this.fileError.set(null);
    this.sourceHeaders.set(result.headers);
    this.parsedRows.set(result.rows);
    this.mapping.set(autoMapForMode(result.headers, this.entity(), this.importMode()));
    return true;
  }

  loadSample(): void {
    this.fileError.set(null);
    this.clearOutcome();
    this.confirmAcknowledged.set(false);
    this.selectedRow.set(null);
    this.selectedFile = null;

    let sample = '';
    if (this.entity() === 'products') {
      if (this.isSage()) {
        this.fileName.set('exemple-export-sage-articles.csv');
        sample = [
          'AR_Ref;AR_Design;FA_CodeFamille;AR_CodeBarre;AR_UniteVen;AR_Cond;EC_Quantite;AR_PrixAch;AR_PrixVen;AR_TVA;Qte_Stock',
          'CAF-001;"Café moulu; torréfié 250g";Boissons;6191000001001;pcs;Carton;12;5.200;7.800;19;60',
          'THE-002;Thé vert menthe 200g;Boissons;6191000001002;pcs;Lot;6;2.100;3.500;19;45',
          'SUCRE-003;;Alimentation;6191000001003;kg;Sac;1;1.400;1.900;7;30',
          'HUILE-004;Huile olive 1L;Alimentation;6191000001004;L;Carton;6;-2.000;16.500;19;12',
          'MARGE-005;Produit marge négative;Divers;6191000001005;pcs;;0;15.000;12.000;19;5',
          'CAF-001;"Café moulu; torréfié 250g";Boissons;6191000001001;pcs;Carton;12;5.200;7.800;19;10',
        ].join('\n');
      } else {
        this.fileName.set('exemple-produits-generique.csv');
        sample = [
          'sku;nom;categorie;code_barres;unite;conditionnement;facteur_conversion;prix_achat;prix_vente;taux_tva;stock;colonne_inconnue',
          'PRD-101;"Eau minérale; pack 1.5L";Boissons;6192000001001;bouteille;Pack;6;0.450;0.750;19;120;memo-a',
          'PRD-102;Pâtes complètes 500g;Alimentation;6192000001002;paquet;Carton;20;0.900;1.350;7;80;memo-b',
          'PRD-103;;Alimentation;6192000001003;pcs;Carton;10;1.100;1.600;7;40;',
          'PRD-104;Huile tournesol 1L;Alimentation;6192000001004;L;Carton;-4;3.200;4.100;19;15;',
          'PRD-101;"Eau minérale; pack 1.5L";Boissons;6192000001001;bouteille;Pack;6;0.450;0.750;19;12;doublon',
        ].join('\n');
      }
    } else if (this.entity() === 'customers') {
      this.fileName.set('exemple-clients-sage.csv');
      sample = [
        'CT_Intitule;CT_Telephone;CT_EMail;CT_Adresse',
        'Boutique Carthage;+216 20 123 456;carthage@example.tn;La Marsa',
        'Supérette Jasmine;+216 21 987 654;email-invalide;Sousse',
        'Boutique Carthage;+216 20 123 456;carthage@example.tn;La Marsa',
      ].join('\n');
    } else {
      this.fileName.set('exemple-fournisseurs-sage.csv');
      sample = [
        'CT_Intitule;CT_Telephone;CT_EMail',
        'Global Food TN;+216 71 555 111;ventes@globalfood.tn',
        ';+216 71 000 000;contact@inconnu.tn',
      ].join('\n');
    }

    this.rawContentText = sample;
    this.fileSizeBytes.set(new Blob([sample]).size);
    if (this.applyParsedText(sample)) {
      this.currentStep.set(2);
    }
  }

  commitImport(): void {
    if (!this.canExecuteImport()) return;
    const acceptedRows = this.analyzedRows()
      .filter((r) => r.disposition === 'ACCEPTED')
      .map((r) => r.mapped);

    this.importing.set(true);
    this.clearOutcome();

    this.hub
      .commitImport({
        entity: this.entity(),
        source: this.isSage() ? 'SAGE' : 'FILE',
        fileName: this.fileName() || 'import.csv',
        rows: acceptedRows,
        skipDuplicates: this.skipDuplicates(),
      })
      .pipe(
        catchError((err: HttpErrorResponse) => {
          if (err.status === 501) {
            this.previewUnsupported.set(
              this.translate.instant('workspaces.dataExchange.sageWizard.report_501_body'),
            );
          } else {
            this.commitError.set(
              this.translate.instant('workspaces.dataExchange.sageWizard.report_err_body', {
                status: err.status || 0,
              }),
            );
          }
          return of(null);
        }),
        finalize(() => {
          this.importing.set(false);
          this.currentStep.set(7);
          this.loadHistory();
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((res) => {
        if (res) this.importReport.set(res);
      });
  }

  loadHistory(): void {
    this.historyLoading.set(true);
    this.historyLoadError.set(false);
    this.hub
      .listExchangeHistory()
      .pipe(
        catchError(() => {
          this.historyLoadError.set(true);
          return of([] as DataExchangeHistoryRecord[]);
        }),
        finalize(() => this.historyLoading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((list) => this.history.set(Array.isArray(list) ? list : []));
  }

  resetAll(): void {
    this.currentStep.set(1);
    this.selectedFile = null;
    this.rawContentText = null;
    this.confirmAcknowledged.set(false);
    this.selectedRow.set(null);
    this.presetFeedback.set(null);
    this.validationFilter.set('ALL');
    this.clearFileState();
    this.fileError.set(null);
    this.clearOutcome();
  }

  private clearFileState(): void {
    this.fileName.set('');
    this.fileSizeBytes.set(0);
    this.sourceHeaders.set([]);
    this.parsedRows.set([]);
    this.raggedRowLines.set([]);
    this.duplicateHeadersRenamed.set([]);
    this.mapping.set({});
  }

  private clearOutcome(): void {
    this.importReport.set(null);
    this.previewUnsupported.set(null);
    this.commitError.set(null);
  }
}
