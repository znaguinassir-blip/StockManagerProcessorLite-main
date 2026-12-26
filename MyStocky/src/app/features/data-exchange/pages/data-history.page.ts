import { CommonModule, DatePipe } from '@angular/common';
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
import {
  DataExchangeHistoryRecord,
  WorkspaceHubService,
} from '../../../core/services/workspace-hub.service';
import { PageHeaderComponent } from '../../../shared/ui/page-header.component';
import { SmpButtonComponent } from '../../../shared/ui/smp-button.component';
import { SmpIconComponent } from '../../../shared/ui/smp-icon.component';
import { StatusBadgeComponent, StatusTone } from '../../../shared/ui/status-badge.component';
import { filterHistoryRecords, paginateItems } from '../utils/export-engine';

@Component({
  selector: 'app-data-history-page',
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
    <div class="history-page">
      <!-- 1. UNIFIED HEADER -->
      <app-page-header
        [eyebrow]="'workspaces.dataExchange.title' | translate"
        [title]="'workspaces.dataExchange.nav.history' | translate"
        [description]="'workspaces.dataExchange.historyHub.desc' | translate"
      >
        <a smpButton variant="secondary" size="sm" routerLink="/app/data-exchange/sage">
          <smp-icon name="upload" size="xs" />
          <span>{{ 'workspaces.dataExchange.nav.sage' | translate }}</span>
        </a>
        <a smpButton variant="secondary" size="sm" routerLink="/app/data-exchange/export">
          <smp-icon name="download" size="xs" />
          <span>{{ 'workspaces.dataExchange.nav.export' | translate }}</span>
        </a>
        <a smpButton variant="secondary" size="sm" routerLink="/app/data-exchange/backups">
          <smp-icon name="archive" size="xs" />
          <span>{{ 'workspaces.dataExchange.nav.backups' | translate }}</span>
        </a>
        <button
          smpButton
          variant="primary"
          size="sm"
          type="button"
          [loading]="loading()"
          (click)="loadHistory()"
        >
          <smp-icon name="refresh-cw" size="xs" />
          <span>{{ 'workspaces.dataExchange.historyHub.refresh' | translate }}</span>
        </button>
      </app-page-header>

      <!-- 2. HONESTY BANNER -->
      <section class="inline-alert tone-info" role="note">
        <smp-icon name="info" size="sm" />
        <span>{{ 'workspaces.dataExchange.historyHub.source_note' | translate }}</span>
      </section>

      <!-- 3. REAL API KPI SUMMARY -->
      <section class="kpi-strip">
        <div class="kpi-tile">
          <span>{{ 'workspaces.dataExchange.historyHub.kpi_total' | translate }}</span>
          <strong class="tabular">{{ records().length }}</strong>
        </div>
        <div class="kpi-tile tone-ok">
          <span>{{ 'workspaces.dataExchange.historyHub.kpi_success' | translate }}</span>
          <strong class="tabular">{{ kpis().success }}</strong>
        </div>
        <div class="kpi-tile tone-warn">
          <span>{{ 'workspaces.dataExchange.historyHub.kpi_partial' | translate }}</span>
          <strong class="tabular">{{ kpis().partial }}</strong>
        </div>
        <div class="kpi-tile tone-err">
          <span>{{ 'workspaces.dataExchange.historyHub.kpi_failed' | translate }}</span>
          <strong class="tabular">{{ kpis().failed }}</strong>
        </div>
      </section>

      <!-- 4. FILTER BAR & TABLE -->
      <section class="panel-card">
        <div class="filter-toolbar">
          <div class="search-box">
            <smp-icon name="search" size="xs" />
            <input
              type="text"
              [ngModel]="search()"
              (ngModelChange)="onFilterChange('search', $event)"
              [placeholder]="'workspaces.dataExchange.historyHub.search_ph' | translate"
            />
          </div>

          <select [ngModel]="typeFilter()" (ngModelChange)="onFilterChange('type', $event)">
            <option value="ALL">{{ 'workspaces.dataExchange.historyHub.type_all' | translate }}</option>
            <option value="IMPORT_SAGE">IMPORT_SAGE</option>
            <option value="IMPORT_FILE">IMPORT_FILE</option>
            <option value="EXPORT">EXPORT</option>
            <option value="BACKUP">BACKUP</option>
            <option value="RESTORE">RESTORE</option>
          </select>

          <select [ngModel]="statusFilter()" (ngModelChange)="onFilterChange('status', $event)">
            <option value="ALL">{{ 'workspaces.dataExchange.historyHub.status_all' | translate }}</option>
            <option value="SUCCESS">SUCCESS</option>
            <option value="PARTIAL">PARTIAL</option>
            <option value="FAILED">FAILED</option>
          </select>

          <select [ngModel]="entityFilter()" (ngModelChange)="onFilterChange('entity', $event)">
            <option value="ALL">{{ 'workspaces.dataExchange.historyHub.entity_all' | translate }}</option>
            <option *ngFor="let ent of availableEntities()" [value]="ent">{{ ent }}</option>
          </select>

          <button
            *ngIf="hasActiveFilters()"
            smpButton
            variant="ghost"
            size="sm"
            type="button"
            (click)="resetFilters()"
          >
            <smp-icon name="x" size="xs" />
            <span>{{ 'workspaces.dataExchange.historyHub.reset_filters' | translate }}</span>
          </button>
        </div>

        <div class="inline-alert tone-danger" *ngIf="loadError()" role="alert">
          <smp-icon name="x-circle" size="sm" />
          <div>
            <strong>{{ 'workspaces.dataExchange.historyHub.err_title' | translate }}</strong>
            <p>{{ 'workspaces.dataExchange.historyHub.err_body' | translate }}</p>
          </div>
        </div>

        <div class="split-view" *ngIf="!loadError()">
          <div class="table-wrap" *ngIf="!loading() && paged().slice.length > 0">
            <table>
              <thead>
                <tr>
                  <th>{{ 'workspaces.dataExchange.col_date' | translate }}</th>
                  <th>{{ 'workspaces.dataExchange.col_type' | translate }}</th>
                  <th>{{ 'workspaces.dataExchange.entity_label' | translate }}</th>
                  <th>{{ 'workspaces.dataExchange.historyHub.col_user' | translate }}</th>
                  <th>{{ 'workspaces.dataExchange.col_status' | translate }}</th>
                  <th class="num-col">{{ 'workspaces.dataExchange.rep_imported' | translate }}</th>
                  <th class="num-col">{{ 'workspaces.dataExchange.rep_skipped' | translate }}</th>
                  <th class="num-col">{{ 'workspaces.dataExchange.rep_errors' | translate }}</th>
                  <th class="actions-head">{{ 'workspaces.dataExchange.col_actions' | translate }}</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  *ngFor="let h of paged().slice"
                  [class.is-selected]="selectedRecord()?.id === h.id"
                  (click)="selectedRecord.set(h)"
                >
                  <td class="mono nowrap">{{ h.createdAt | date:'dd/MM/yy HH:mm' }}</td>
                  <td><span class="mono">{{ h.type }}</span></td>
                  <td>{{ h.entity || '—' }}</td>
                  <td>{{ h.performedBy || '—' }}</td>
                  <td>
                    <app-status-badge [label]="h.status" [tone]="statusTone(h.status)" />
                  </td>
                  <td class="num-col mono">{{ h.importedCount }}</td>
                  <td class="num-col mono">{{ h.skippedCount }}</td>
                  <td class="num-col mono">{{ h.errorCount }}</td>
                  <td class="actions-cell">
                    <button
                      smpButton
                      variant="ghost"
                      size="sm"
                      type="button"
                      (click)="$event.stopPropagation(); selectedRecord.set(h)"
                    >
                      <smp-icon name="eye" size="xs" />
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <aside class="detail-panel" *ngIf="selectedRecord() as rec">
            <header class="detail-head">
              <strong>{{ 'workspaces.dataExchange.historyHub.detail_title' | translate }}</strong>
              <button
                smpButton
                variant="icon"
                size="sm"
                type="button"
                [attr.aria-label]="'workspaces.dataExchange.sageWizard.close' | translate"
                (click)="selectedRecord.set(null)"
              >
                <smp-icon name="x" size="xs" />
              </button>
            </header>

            <app-status-badge [label]="rec.status" [tone]="statusTone(rec.status)" />

            <dl class="detail-dl">
              <div><dt>ID</dt><dd class="mono">{{ rec.id }}</dd></div>
              <div><dt>{{ 'workspaces.dataExchange.col_type' | translate }}</dt><dd class="mono">{{ rec.type }}</dd></div>
              <div><dt>{{ 'workspaces.dataExchange.historyHub.col_source' | translate }}</dt><dd>{{ rec.source || '—' }}</dd></div>
              <div><dt>{{ 'workspaces.dataExchange.entity_label' | translate }}</dt><dd>{{ rec.entity || '—' }}</dd></div>
              <div><dt>{{ 'workspaces.dataExchange.historyHub.col_user' | translate }}</dt><dd>{{ rec.performedBy || '—' }}</dd></div>
              <div><dt>{{ 'workspaces.dataExchange.col_date' | translate }}</dt><dd class="mono">{{ rec.createdAt | date:'dd/MM/yyyy HH:mm:ss' }}</dd></div>
              <div><dt>{{ 'workspaces.dataExchange.col_summary' | translate }}</dt><dd>{{ rec.summary || '—' }}</dd></div>
            </dl>

            <div class="inline-alert tone-info">
              <smp-icon name="info" size="xs" />
              <span>{{ 'workspaces.dataExchange.historyHub.detail_no_lines' | translate }}</span>
            </div>
          </aside>
        </div>

        <!-- Loading / empty / no filtered result states -->
        <div class="state-box" *ngIf="loading()">
          <smp-icon name="clock" size="lg" />
          <strong>{{ 'workspaces.dataExchange.historyHub.loading' | translate }}</strong>
        </div>

        <div class="state-box" *ngIf="!loading() && !loadError() && records().length === 0">
          <smp-icon name="history" size="lg" />
          <strong>{{ 'workspaces.dataExchange.historyHub.empty_title' | translate }}</strong>
          <p>{{ 'workspaces.dataExchange.historyHub.empty_body' | translate }}</p>
        </div>

        <div class="state-box" *ngIf="!loading() && !loadError() && records().length > 0 && filteredRecords().length === 0">
          <smp-icon name="search" size="lg" />
          <strong>{{ 'workspaces.dataExchange.historyHub.no_match_title' | translate }}</strong>
          <p>{{ 'workspaces.dataExchange.historyHub.no_match_body' | translate }}</p>
          <button smpButton variant="secondary" size="sm" type="button" (click)="resetFilters()">
            <span>{{ 'workspaces.dataExchange.historyHub.reset_filters' | translate }}</span>
          </button>
        </div>

        <!-- Pagination -->
        <footer class="pager" *ngIf="!loading() && !loadError() && paged().totalPages > 1">
          <span class="tabular muted">{{ 'workspaces.dataExchange.historyHub.page_info' | translate: { page: paged().page, totalPages: paged().totalPages, total: paged().total } }}</span>
          <div class="pager-btns">
            <button
              smpButton
              variant="secondary"
              size="sm"
              type="button"
              [disabled]="paged().page <= 1"
              (click)="page.set(paged().page - 1)"
            >
              <smp-icon name="arrow-left" size="xs" [rtlFlip]="true" />
            </button>
            <button
              smpButton
              variant="secondary"
              size="sm"
              type="button"
              [disabled]="paged().page >= paged().totalPages"
              (click)="page.set(paged().page + 1)"
            >
              <smp-icon name="arrow-right" size="xs" [rtlFlip]="true" />
            </button>
          </div>
        </footer>
      </section>
    </div>
  `,
  styles: [`
    .history-page { display: grid; gap: 14px; max-width: 1680px; width: 100%; margin-inline: auto; }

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
    .inline-alert.tone-info { background: color-mix(in srgb, var(--smp-primary) 7%, var(--smp-surface)); border-color: color-mix(in srgb, var(--smp-primary) 28%, var(--smp-border)); color: var(--smp-text); }
    .inline-alert.tone-danger { background: color-mix(in srgb, var(--smp-danger) 9%, var(--smp-surface)); border-color: color-mix(in srgb, var(--smp-danger) 36%, var(--smp-border)); color: var(--smp-danger-deep, #991b1b); }

    .kpi-strip { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
    .kpi-tile {
      padding: 12px 14px;
      border-radius: var(--smp-radius-sm);
      border: 1px solid var(--smp-border);
      background: var(--smp-surface);
      display: grid;
      gap: 3px;
    }
    .kpi-tile span { font-size: 0.72rem; font-weight: 600; color: var(--smp-muted); }
    .kpi-tile strong { font-size: 1.15rem; font-weight: 700; color: var(--smp-text); }
    .kpi-tile.tone-ok strong { color: var(--smp-success-deep, #065f46); }
    .kpi-tile.tone-warn strong { color: var(--smp-warning-deep, #92400e); }
    .kpi-tile.tone-err strong { color: var(--smp-danger-deep, #991b1b); }

    .panel-card {
      padding: 16px;
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      border: 1px solid var(--smp-border);
      display: grid;
      gap: 14px;
      min-width: 0;
    }

    .filter-toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .search-box {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      height: 36px;
      padding: 0 10px;
      border-radius: var(--smp-radius-sm);
      border: 1px solid var(--smp-border);
      background: var(--smp-surface-soft);
      color: var(--smp-muted);
      flex: 1 1 220px;
      max-width: 340px;
    }
    .search-box input { border: none; background: transparent; outline: none; width: 100%; font: inherit; font-size: 0.82rem; color: var(--smp-text); }
    .filter-toolbar select {
      height: 36px;
      padding: 0 10px;
      border-radius: var(--smp-radius-sm);
      border: 1px solid var(--smp-border);
      background: var(--smp-surface-soft);
      color: var(--smp-text);
      font: inherit;
      font-size: 0.82rem;
    }

    .split-view { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; align-items: start; }
    .split-view:has(.detail-panel) { grid-template-columns: minmax(0, 1fr) 330px; }

    .table-wrap { overflow-x: auto; border: 1px solid var(--smp-border); border-radius: var(--smp-radius-sm); }
    table { width: 100%; border-collapse: collapse; font-size: 0.82rem; }
    th, td { text-align: start; padding: 9px 10px; border-bottom: 1px solid var(--smp-border-soft, var(--smp-border)); vertical-align: middle; }
    th { font-size: 0.72rem; font-weight: 700; color: var(--smp-muted); background: var(--smp-surface-soft); white-space: nowrap; }
    tbody tr:last-child td { border-bottom: none; }
    tbody tr:hover { background: var(--smp-surface-soft); }
    tr.is-selected { background: color-mix(in srgb, var(--smp-primary) 7%, var(--smp-surface)); }
    .num-col, .actions-head, .actions-cell { text-align: end; }
    .nowrap { white-space: nowrap; }

    .detail-panel {
      padding: 14px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-sm);
      background: var(--smp-surface-soft);
      display: grid;
      gap: 12px;
    }
    .detail-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .detail-head strong { font-size: 0.88rem; color: var(--smp-text); }
    .detail-dl { margin: 0; display: grid; gap: 6px; }
    .detail-dl > div { display: flex; justify-content: space-between; gap: 10px; font-size: 0.78rem; padding-bottom: 5px; border-bottom: 1px solid var(--smp-border-soft, var(--smp-border)); }
    .detail-dl dt { color: var(--smp-muted); }
    .detail-dl dd { margin: 0; font-weight: 600; color: var(--smp-text); text-align: end; overflow-wrap: anywhere; }

    .state-box {
      padding: 36px 18px;
      text-align: center;
      display: grid;
      justify-items: center;
      gap: 8px;
      color: var(--smp-muted);
      border: 1px dashed var(--smp-border);
      border-radius: var(--smp-radius-sm);
    }
    .state-box strong { color: var(--smp-text); font-size: 0.92rem; }
    .state-box p { margin: 0; font-size: 0.82rem; max-width: 56ch; line-height: 1.45; }

    .pager { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
    .pager-btns { display: flex; gap: 6px; }
    .muted { color: var(--smp-muted); font-size: 0.8rem; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.78rem; }
    .tabular { font-variant-numeric: tabular-nums; }

    @media (max-width: 1180px) {
      .split-view:has(.detail-panel) { grid-template-columns: 1fr; }
    }
    @media (max-width: 820px) {
      .kpi-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 520px) {
      .kpi-strip { grid-template-columns: 1fr; }
    }
  `],
})
export class DataHistoryPage implements OnInit {
  private readonly hub = inject(WorkspaceHubService);
  private readonly destroyRef = inject(DestroyRef);

  readonly records = signal<DataExchangeHistoryRecord[]>([]);
  readonly loading = signal(false);
  readonly loadError = signal(false);
  readonly selectedRecord = signal<DataExchangeHistoryRecord | null>(null);

  readonly search = signal('');
  readonly typeFilter = signal('ALL');
  readonly statusFilter = signal('ALL');
  readonly entityFilter = signal('ALL');
  readonly page = signal(1);
  readonly pageSize = 20;

  readonly kpis = computed(() => {
    const all = this.records();
    return {
      success: all.filter((r) => (r.status || '').toUpperCase() === 'SUCCESS').length,
      partial: all.filter((r) => (r.status || '').toUpperCase() === 'PARTIAL').length,
      failed: all.filter((r) => (r.status || '').toUpperCase() === 'FAILED').length,
    };
  });

  readonly availableEntities = computed(() =>
    Array.from(new Set(this.records().map((r) => r.entity).filter(Boolean))).sort(),
  );

  readonly filteredRecords = computed(() =>
    filterHistoryRecords(this.records(), {
      search: this.search(),
      type: this.typeFilter(),
      status: this.statusFilter(),
      entity: this.entityFilter(),
    }),
  );

  readonly paged = computed(() =>
    paginateItems(this.filteredRecords(), this.page(), this.pageSize),
  );

  readonly hasActiveFilters = computed(
    () =>
      !!this.search().trim() ||
      this.typeFilter() !== 'ALL' ||
      this.statusFilter() !== 'ALL' ||
      this.entityFilter() !== 'ALL',
  );

  ngOnInit(): void {
    this.loadHistory();
  }

  loadHistory(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.hub
      .listExchangeHistory()
      .pipe(
        catchError(() => {
          this.loadError.set(true);
          return of([] as DataExchangeHistoryRecord[]);
        }),
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((list) => this.records.set(Array.isArray(list) ? list : []));
  }

  onFilterChange(field: 'search' | 'type' | 'status' | 'entity', value: string): void {
    if (field === 'search') this.search.set(value);
    else if (field === 'type') this.typeFilter.set(value);
    else if (field === 'status') this.statusFilter.set(value);
    else this.entityFilter.set(value);
    this.page.set(1);
    this.selectedRecord.set(null);
  }

  resetFilters(): void {
    this.search.set('');
    this.typeFilter.set('ALL');
    this.statusFilter.set('ALL');
    this.entityFilter.set('ALL');
    this.page.set(1);
    this.selectedRecord.set(null);
  }

  statusTone(status: string): StatusTone {
    const up = (status || '').toUpperCase();
    if (up === 'SUCCESS') return 'success';
    if (up === 'PARTIAL') return 'warning';
    return 'danger';
  }
}
