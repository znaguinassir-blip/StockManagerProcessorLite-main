import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  AttributeDefinition,
  CatalogBrand,
  EnterpriseConfigService,
  EnterpriseProfileKey,
  ProductReferenceEntry,
  UniversalProductExtension,
  UniversalProductRecord,
} from '../../../core/services/enterprise-config.service';
import { SmpDetailPanelComponent, SmpFilterBarComponent, SmpFilterOption } from '../../../design-system';
import { EmptyStateComponent } from '../../../shared/ui/empty-state.component';
import { PageHeaderComponent } from '../../../shared/ui/page-header.component';
import { SkeletonListComponent } from '../../../shared/ui/skeleton-list.component';
import { SmpButtonComponent } from '../../../shared/ui/smp-button.component';
import { ProductImageCarouselComponent } from '../components/product-image-carousel.component';

type DetailTab = 'overview' | 'references' | 'attributes' | 'compatibility';
type SpecFilter = 'ALL' | 'REFS' | 'ATTRS' | 'COMPAT';

const ALL_SECTORS: EnterpriseProfileKey[] = ['QUINCAILLERIE', 'AUTOMOTIVE', 'INDUSTRIAL', 'CONSTRUCTION'];

const EMPTY_EXTENSION: UniversalProductExtension = {
  brandId: null,
  brandName: null,
  brandCode: null,
  sectors: [],
  references: [],
  referenceCount: 0,
  primaryReference: null,
  technicalAttributes: [],
  attributeMap: {},
  attributeCount: 0,
  compatibilities: [],
  compatibilityCount: 0,
};

@Component({
  selector: 'app-product-universal-catalog-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    TranslatePipe,
    PageHeaderComponent,
    SmpFilterBarComponent,
    SmpDetailPanelComponent,
    SmpButtonComponent,
    EmptyStateComponent,
    SkeletonListComponent,
    ProductImageCarouselComponent,
  ],
  template: `
    <app-page-header
      [eyebrow]="'workspaces.universalCatalog.eyebrow' | translate"
      [title]="'workspaces.universalCatalog.title' | translate"
      [description]="'workspaces.universalCatalog.desc' | translate"
    >
      <a
        *ngIf="config.hasModule('BRANDS_AND_REFERENCES')"
        smpButton
        variant="secondary"
        size="sm"
        routerLink="/app/products/brands"
      >
        {{ 'workspaces.stock.nav.brands' | translate }}
      </a>
      <a smpButton variant="secondary" size="sm" routerLink="/app/products/composition">
        {{ 'workspaces.stock.nav.composition' | translate }}
      </a>
    </app-page-header>

    <!-- ROLE CLARIFICATION NOTICE -->
    <section class="concept-banner" role="note">
      <div class="concept-icon" aria-hidden="true">i</div>
      <div class="concept-copy">
        <strong>{{ 'workspaces.universalCatalog.concept_title' | translate }}</strong>
        <span>{{ 'workspaces.universalCatalog.concept_desc' | translate }}</span>
      </div>
      <a smpButton variant="secondary" size="sm" routerLink="/app/products">
        {{ 'workspaces.universalCatalog.concept_link' | translate }}
      </a>
    </section>

    <!-- UNIFIED HAIRLINE KPI STRIP -->
    <section class="kpi-strip">
      <article class="kpi-tile">
        <span class="kpi-label">{{ 'workspaces.universalCatalog.kpi_products' | translate }}</span>
        <strong class="kpi-value tabular">{{ filteredProducts().length }}</strong>
      </article>
      <article class="kpi-tile">
        <span class="kpi-label">{{ 'workspaces.universalCatalog.kpi_references' | translate }}</span>
        <strong class="kpi-value tabular">{{ totalReferences() }}</strong>
      </article>
      <article class="kpi-tile">
        <span class="kpi-label">{{ 'workspaces.universalCatalog.kpi_attributes' | translate }}</span>
        <strong class="kpi-value tabular">{{ totalAttributes() }}</strong>
      </article>
      <article class="kpi-tile tone-primary">
        <span class="kpi-label">{{ 'workspaces.universalCatalog.kpi_profiles' | translate }}</span>
        <strong class="kpi-value tabular">{{ config.activeProfiles().length }} / 4</strong>
      </article>
    </section>

    <!-- MULTICRITERIA FILTER BAR -->
    <app-smp-filter-bar
      [search]="search()"
      [placeholder]="'workspaces.universalCatalog.search_placeholder' | translate"
      [ariaLabel]="'workspaces.universalCatalog.title' | translate"
      [options]="sectorOptions()"
      [activeValue]="sectorFilter()"
      (searchChange)="onSearch($event)"
      (activeValueChange)="onSectorChange($event)"
    >
      <select
        filterBarActions
        class="toolbar-select"
        [ngModel]="brandFilter()"
        (ngModelChange)="onBrandFilter($event)"
        [attr.aria-label]="'workspaces.universalCatalog.col_brand' | translate"
      >
        <option value="ALL">{{ 'workspaces.universalCatalog.all_brands' | translate }}</option>
        <option *ngFor="let b of brands()" [value]="b.id">{{ b.name }}</option>
      </select>
      <select
        filterBarActions
        class="toolbar-select"
        [ngModel]="specFilter()"
        (ngModelChange)="specFilter.set($event)"
        [attr.aria-label]="'workspaces.universalCatalog.col_specs' | translate"
      >
        <option value="ALL">{{ 'workspaces.universalCatalog.filter_all_specs' | translate }}</option>
        <option value="REFS">{{ 'workspaces.universalCatalog.filter_with_refs' | translate }}</option>
        <option value="ATTRS">{{ 'workspaces.universalCatalog.filter_with_attrs' | translate }}</option>
        <option value="COMPAT">{{ 'workspaces.universalCatalog.filter_with_compat' | translate }}</option>
      </select>
    </app-smp-filter-bar>

    <app-skeleton-list *ngIf="loading()" [rows]="6" />

    <!-- TECHNICAL REFERENCE TABLE -->
    <section class="uc-table-wrap" *ngIf="!loading() && filteredProducts().length">
      <div class="uc-row head">
        <span>{{ 'workspaces.universalCatalog.col_product' | translate }}</span>
        <span>{{ 'workspaces.universalCatalog.col_barcode' | translate }}</span>
        <span>{{ 'workspaces.universalCatalog.col_brand' | translate }}</span>
        <span>{{ 'workspaces.universalCatalog.col_primary_ref' | translate }}</span>
        <span>{{ 'workspaces.universalCatalog.col_sectors' | translate }}</span>
        <span>{{ 'workspaces.universalCatalog.col_specs' | translate }}</span>
        <span></span>
      </div>

      <div
        class="uc-row"
        *ngFor="let p of filteredProducts(); trackBy: trackById"
        role="button"
        tabindex="0"
        [class.selected]="selectedProductId() === p.id"
        (click)="openProduct(p)"
        (keydown.enter)="openProduct(p)"
        (keydown.space)="$event.preventDefault(); openProduct(p)"
      >
        <div class="uc-prod">
          <app-product-image-carousel
            [staticOnly]="true"
            [thumbSize]="34"
            [productId]="p.id"
            [imageIds]="p.images"
            [alt]="p.nom"
          />
          <div class="uc-prod-copy">
            <strong>{{ p.nom }}</strong>
            <small class="mono">{{ p.sku || '—' }} · {{ p.categorie || '—' }}</small>
          </div>
        </div>

        <span class="uc-barcode mono">{{ p.codeBarres || '—' }}</span>

        <span class="uc-brand">{{ ext(p).brandName || '—' }}</span>

        <div class="uc-ref">
          <span class="mono ref-code">{{ ext(p).primaryReference || '—' }}</span>
          <small *ngIf="ext(p).referenceCount > 1">
            {{ 'workspaces.universalCatalog.ref_count_more' | translate:{ count: ext(p).referenceCount - 1 } }}
          </small>
        </div>

        <div class="uc-sectors">
          <span class="sector-text" *ngIf="ext(p).sectors.length; else commonSector">
            {{ formatSectors(ext(p).sectors) }}
          </span>
          <ng-template #commonSector>
            <span class="sector-text muted">{{ 'workspaces.universalCatalog.sector_common' | translate }}</span>
          </ng-template>
        </div>

        <div class="uc-specs">
          <span *ngIf="ext(p).referenceCount > 0">{{ ext(p).referenceCount }} réf.</span>
          <span *ngIf="ext(p).attributeCount > 0">{{ ext(p).attributeCount }} attr.</span>
          <span *ngIf="ext(p).compatibilityCount > 0 && config.hasModule('VEHICLE_COMPATIBILITY')">{{ ext(p).compatibilityCount }} compat.</span>
          <span class="muted" *ngIf="ext(p).referenceCount === 0 && ext(p).attributeCount === 0 && (ext(p).compatibilityCount === 0 || !config.hasModule('VEHICLE_COMPATIBILITY'))">—</span>
        </div>

        <span class="row-arrow" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="15" height="15">
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </span>
      </div>
    </section>

    <app-empty-state
      *ngIf="!loading() && !filteredProducts().length"
      icon="CAT"
      [title]="'workspaces.universalCatalog.empty_title' | translate"
      [description]="'workspaces.universalCatalog.empty_desc' | translate"
    />

    <!-- CONTEXTUAL UNIVERSAL PRODUCT DOSSIER -->
    <app-smp-detail-panel
      [open]="!!selectedProduct()"
      [eyebrow]="'workspaces.universalCatalog.panel_eyebrow' | translate"
      [title]="selectedProduct()?.nom ?? ''"
      [subtitle]="selectedProduct() ? (selectedProduct()!.sku || '—') + ' · ' + (ext(selectedProduct()!).brandName || selectedProduct()!.categorie || '—') : ''"
      [closeLabel]="'workspaces.shell.close_panel' | translate"
      width="620px"
      (close)="closePanel()"
    >
      <ng-container *ngIf="selectedProduct() as p">
        <a panelHeaderActions smpButton variant="secondary" size="sm" [routerLink]="['/app/products', p.id]">
          {{ 'workspaces.universalCatalog.open_product' | translate }}
        </a>

        <nav class="tab-strip" role="tablist">
          <button type="button" [class.active]="activeTab() === 'overview'" (click)="activeTab.set('overview')">
            {{ 'workspaces.universalCatalog.tab_overview' | translate }}
          </button>
          <button
            type="button"
            *ngIf="config.hasModule('BRANDS_AND_REFERENCES')"
            [class.active]="activeTab() === 'references'"
            (click)="activeTab.set('references')"
          >
            {{ 'workspaces.universalCatalog.tab_references' | translate }} ({{ ext(p).referenceCount }})
          </button>
          <button
            type="button"
            *ngIf="config.hasModule('TECHNICAL_ATTRIBUTES')"
            [class.active]="activeTab() === 'attributes'"
            (click)="activeTab.set('attributes')"
          >
            {{ 'workspaces.universalCatalog.tab_attributes' | translate }} ({{ ext(p).attributeCount }})
          </button>
          <button
            type="button"
            [class.active]="activeTab() === 'compatibility'"
            (click)="activeTab.set('compatibility')"
          >
            {{ 'workspaces.universalCatalog.tab_compatibility' | translate }} ({{ ext(p).compatibilityCount }})
          </button>
        </nav>

        <div class="panel-alert error" *ngIf="panelError() as err">{{ err }}</div>
        <div class="panel-alert success" *ngIf="panelMessage() as msg">{{ msg }}</div>

        <!-- Tab 1: Overview & Brand / Sectors -->
        <section class="panel-card" *ngIf="activeTab() === 'overview'">
          <div class="overview-head">
            <app-product-image-carousel
              [staticOnly]="true"
              [thumbSize]="56"
              [productId]="p.id"
              [imageIds]="p.images"
              [alt]="p.nom"
            />
            <p class="prod-desc">{{ p.description || '—' }}</p>
          </div>
          <dl class="meta-grid">
            <div><dt>SKU</dt><dd class="mono">{{ p.sku || '—' }}</dd></div>
            <div><dt>{{ 'workspaces.universalCatalog.col_barcode' | translate }}</dt><dd class="mono">{{ p.codeBarres || '—' }}</dd></div>
            <div><dt>{{ 'workspaces.universalCatalog.col_stock' | translate }}</dt><dd class="tabular">{{ p.stockTotal }}</dd></div>
            <div><dt>{{ 'workspaces.universalCatalog.col_price' | translate }}</dt><dd class="tabular">{{ p.prixVente | number:'1.2-3' }}</dd></div>
            <div *ngIf="p.conditioningSummary"><dt>{{ 'workspaces.stock.nav.composition' | translate }}</dt><dd>{{ p.conditioningSummary }}</dd></div>
          </dl>

          <div class="form-block">
            <label>
              <span>{{ 'workspaces.universalCatalog.col_brand' | translate }}</span>
              <select [(ngModel)]="editBrandId" [disabled]="!config.hasPermission('brands.manage')">
                <option value="">—</option>
                <option *ngFor="let b of brands()" [value]="b.id">{{ b.name }} ({{ b.code }})</option>
              </select>
            </label>

            <div class="sector-checks">
              <span class="field-label">{{ 'workspaces.universalCatalog.col_sectors' | translate }}</span>
              <div class="chip-grid">
                <button
                  *ngFor="let s of allSectors"
                  smpButton
                  [variant]="editSectors().includes(s) ? 'primary' : 'secondary'"
                  size="sm"
                  type="button"
                  [disabled]="!config.hasPermission('brands.manage')"
                  (click)="toggleEditSector(s)"
                >
                  {{ sectorLabel(s) }}
                </button>
              </div>
            </div>

            <div class="form-actions" *ngIf="config.hasPermission('brands.manage')">
              <button smpButton variant="primary" size="sm" type="button" [disabled]="saving()" (click)="saveOverview(p)">
                {{ 'common.save' | translate }}
              </button>
            </div>
          </div>
        </section>

        <!-- Tab 2: References (OEM / Aftermarket / EAN / Cross-Ref) -->
        <section class="panel-card" *ngIf="activeTab() === 'references'">
          <div class="ref-list" *ngIf="ext(p).references.length; else noRefs">
            <div class="ref-item" *ngFor="let r of ext(p).references">
              <div class="ref-main">
                <div class="ref-top">
                  <span class="ref-type" [attr.data-type]="r.type">{{ r.type }}</span>
                  <strong class="mono">{{ r.code }}</strong>
                  <span class="primary-mark" *ngIf="r.isPrimary">{{ 'workspaces.universalCatalog.primary' | translate }}</span>
                </div>
                <small>{{ r.brandOrSource || '—' }}<span *ngIf="r.notes"> · {{ r.notes }}</span></small>
              </div>
              <button
                *ngIf="config.hasPermission('references.manage')"
                smpButton
                variant="danger"
                size="sm"
                type="button"
                (click)="removeReference(p, r)"
                [attr.aria-label]="'common.delete' | translate"
              >
                ×
              </button>
            </div>
          </div>
          <ng-template #noRefs>
            <p class="muted-note">{{ 'workspaces.universalCatalog.no_references' | translate }}</p>
          </ng-template>

          <form class="inline-form" *ngIf="config.hasPermission('references.manage')" (ngSubmit)="submitReference(p)">
            <h4>{{ 'workspaces.universalCatalog.add_reference' | translate }}</h4>
            <div class="form-grid-2">
              <select [(ngModel)]="newRef.type" name="refType">
                <option value="OEM">OEM</option>
                <option value="AFTERMARKET">AFTERMARKET</option>
                <option value="CROSS_REF">CROSS_REF</option>
                <option value="SUPPLIER">SUPPLIER</option>
                <option value="EAN">EAN</option>
                <option value="INTERNAL">INTERNAL</option>
              </select>
              <input type="text" [(ngModel)]="newRef.code" name="refCode" placeholder="04E 115 561 H" required />
              <input type="text" [(ngModel)]="newRef.brandOrSource" name="refSource" [placeholder]="'workspaces.universalCatalog.ref_source' | translate" />
              <input type="text" [(ngModel)]="newRef.notes" name="refNotes" [placeholder]="'workspaces.universalCatalog.notes' | translate" />
            </div>
            <div class="inline-form-foot">
              <label class="chk">
                <input type="checkbox" [(ngModel)]="newRef.isPrimary" name="refPrimary" />
                <span>{{ 'workspaces.universalCatalog.primary' | translate }}</span>
              </label>
              <button smpButton variant="primary" size="sm" type="submit" [disabled]="saving() || !newRef.code.trim()">
                {{ 'common.add' | translate }}
              </button>
            </div>
          </form>
        </section>

        <!-- Tab 3: Typed Technical Attributes -->
        <section class="panel-card" *ngIf="activeTab() === 'attributes'">
          <div class="attr-form-grid" *ngIf="relevantAttributeDefs(p).length; else noAttrDefs">
            <label *ngFor="let def of relevantAttributeDefs(p)">
              <span>
                {{ def.label }}
                <small *ngIf="def.unit">({{ def.unit }})</small>
              </span>
              <input
                *ngIf="def.type === 'TEXT'"
                type="text"
                [ngModel]="editAttributes[def.code]"
                (ngModelChange)="editAttributes[def.code] = $event"
                [disabled]="!config.hasPermission('attributes.manage')"
              />
              <input
                *ngIf="def.type === 'NUMBER'"
                type="number"
                step="any"
                [ngModel]="editAttributes[def.code]"
                (ngModelChange)="editAttributes[def.code] = $event"
                [disabled]="!config.hasPermission('attributes.manage')"
              />
              <select
                *ngIf="def.type === 'SELECT'"
                [ngModel]="editAttributes[def.code]"
                (ngModelChange)="editAttributes[def.code] = $event"
                [disabled]="!config.hasPermission('attributes.manage')"
              >
                <option value="">—</option>
                <option *ngFor="let opt of def.options" [value]="opt">{{ opt }}</option>
              </select>
            </label>
          </div>
          <ng-template #noAttrDefs>
            <p class="muted-note">{{ 'workspaces.universalCatalog.specs_empty' | translate }}</p>
          </ng-template>
          <div class="form-actions" *ngIf="config.hasPermission('attributes.manage') && relevantAttributeDefs(p).length">
            <button smpButton variant="primary" size="sm" type="button" [disabled]="saving()" (click)="saveProductAttributes(p)">
              {{ 'common.save' | translate }}
            </button>
          </div>
        </section>

        <!-- Tab 4: Vehicle / Machine Compatibility -->
        <section class="panel-card" *ngIf="activeTab() === 'compatibility'">
          <div class="panel-alert info" *ngIf="!config.hasModule('VEHICLE_COMPATIBILITY')">
            {{ 'workspaces.universalCatalog.module_disabled_preserved' | translate }}
          </div>

          <div class="ref-list" *ngIf="ext(p).compatibilities.length; else noComp">
            <div class="ref-item" *ngFor="let c of ext(p).compatibilities">
              <div class="ref-main">
                <strong>{{ c.make }} {{ c.model }}</strong>
                <small>
                  {{ c.engine }}
                  <span *ngIf="c.yearFrom || c.yearTo"> · {{ c.yearFrom || '?' }}–{{ c.yearTo || '?' }}</span>
                  <span *ngIf="c.notes"> · {{ c.notes }}</span>
                </small>
              </div>
              <button
                *ngIf="config.hasPermission('compatibility.manage') && config.hasModule('VEHICLE_COMPATIBILITY')"
                smpButton
                variant="danger"
                size="sm"
                type="button"
                (click)="removeCompatibility(p, c.id)"
                [attr.aria-label]="'common.delete' | translate"
              >
                ×
              </button>
            </div>
          </div>
          <ng-template #noComp>
            <p class="muted-note">{{ 'workspaces.universalCatalog.no_compatibilities' | translate }}</p>
          </ng-template>

          <form
            class="inline-form"
            *ngIf="config.hasPermission('compatibility.manage') && config.hasModule('VEHICLE_COMPATIBILITY')"
            (ngSubmit)="submitCompatibility(p)"
          >
            <h4>{{ 'workspaces.universalCatalog.add_compatibility' | translate }}</h4>
            <div class="form-grid-2">
              <input type="text" [(ngModel)]="newComp.make" name="compMake" placeholder="Volkswagen" required />
              <input type="text" [(ngModel)]="newComp.model" name="compModel" placeholder="Golf VII" required />
              <input type="text" [(ngModel)]="newComp.engine" name="compEngine" placeholder="1.4 TSI" />
              <input type="number" [(ngModel)]="newComp.yearFrom" name="compFrom" placeholder="2015" />
            </div>
            <div class="inline-form-foot">
              <button smpButton variant="primary" size="sm" type="submit" [disabled]="saving() || !newComp.make.trim() || !newComp.model.trim()">
                {{ 'common.add' | translate }}
              </button>
            </div>
          </form>
        </section>

        <div panelFooter class="panel-foot">
          <a smpButton variant="secondary" size="sm" [routerLink]="['/app/products', p.id, 'units']">
            {{ 'workspaces.stock.nav.composition' | translate }}
          </a>
        </div>
      </ng-container>
    </app-smp-detail-panel>
  `,
  styles: [`
    :host { display: grid; gap: 14px; }

    .concept-banner {
      display: flex; align-items: center; gap: 12px; flex-wrap: wrap;
      padding: 10px 14px;
      border-radius: var(--smp-radius-md); border: 1px solid var(--smp-border);
      background: var(--smp-surface-soft);
    }
    .concept-icon {
      width: 24px; height: 24px; border-radius: 50%; flex-shrink: 0;
      display: grid; place-items: center;
      background: var(--smp-primary-soft); color: var(--smp-primary);
      font-weight: 700; font-size: 0.78rem;
    }
    .concept-copy { flex: 1; min-width: 220px; display: flex; flex-direction: column; gap: 1px; font-size: 0.78rem; }
    .concept-copy strong { color: var(--smp-text); font-weight: 600; }
    .concept-copy span { color: var(--smp-muted); }

    .kpi-strip {
      display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
      border: 1px solid var(--smp-border); border-radius: var(--smp-radius-md);
      background: var(--smp-surface); overflow: hidden;
    }
    .kpi-tile {
      display: grid; align-content: start; gap: 3px;
      padding: 12px 16px; min-width: 0;
      border-inline-end: 1px solid var(--smp-border-soft, var(--smp-border));
    }
    .kpi-tile:last-child { border-inline-end: none; }
    .kpi-tile.tone-primary .kpi-value { color: var(--smp-primary); }
    .kpi-label { font-size: 0.72rem; font-weight: 600; color: var(--smp-muted); line-height: 1.3; }
    .kpi-value { font-size: 1.35rem; font-weight: 700; color: var(--smp-text); line-height: 1.15; letter-spacing: -0.02em; }

    .toolbar-select {
      box-sizing: border-box;
      height: 36px; padding: 0 10px;
      border: 1px solid var(--smp-border); border-radius: var(--smp-radius-sm);
      background: var(--smp-surface); color: var(--smp-text);
      font: inherit; font-size: 0.8rem; font-weight: 500; outline: none;
    }
    .toolbar-select:focus { border-color: var(--smp-primary); box-shadow: 0 0 0 2px var(--smp-primary-soft); }

    .uc-table-wrap {
      border: 1px solid var(--smp-border); border-radius: var(--smp-radius-md);
      background: var(--smp-surface); overflow: hidden;
    }
    .uc-row {
      display: grid;
      grid-template-columns: minmax(210px, 1.7fr) minmax(120px, 0.95fr) minmax(110px, 0.85fr) minmax(145px, 1.05fr) minmax(120px, 0.9fr) minmax(115px, 0.9fr) 24px;
      gap: 10px; align-items: center; padding: 10px 14px;
      border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
      cursor: pointer; transition: background var(--smp-transition-fast);
    }
    .uc-row:last-child { border-bottom: none; }
    .uc-row:hover:not(.head) { background: var(--smp-surface-soft); }
    .uc-row.selected { background: var(--smp-primary-soft); }
    .uc-row.head {
      background: var(--smp-surface-soft); color: var(--smp-muted);
      font-size: 0.74rem; font-weight: 600;
      cursor: default; padding-block: 9px;
      border-bottom: 1px solid var(--smp-border);
    }
    .uc-prod { min-width: 0; display: flex; align-items: center; gap: 10px; }
    .uc-prod-copy { min-width: 0; display: grid; gap: 1px; }
    .uc-prod-copy strong { font-size: 0.84rem; font-weight: 600; color: var(--smp-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .uc-prod-copy small { font-size: 0.72rem; color: var(--smp-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .uc-barcode { font-size: 0.76rem; color: var(--smp-text-secondary); }
    .uc-brand { font-size: 0.8rem; font-weight: 500; color: var(--smp-text); }
    .uc-ref { display: grid; gap: 1px; min-width: 0; }
    .ref-code { font-size: 0.78rem; color: var(--smp-primary); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .uc-ref small { font-size: 0.7rem; color: var(--smp-muted); }
    .sector-text { font-size: 0.76rem; color: var(--smp-text-secondary); line-height: 1.3; }
    .uc-specs { display: flex; flex-wrap: wrap; gap: 6px; font-size: 0.74rem; color: var(--smp-text-secondary); font-weight: 500; }
    .muted { color: var(--smp-muted); }
    .row-arrow { color: var(--smp-muted); display: grid; place-items: center; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }
    .tabular { font-variant-numeric: tabular-nums; }

    /* Detail Panel */
    .tab-strip {
      display: flex; flex-wrap: wrap; gap: 2px; padding: 2px;
      border-radius: var(--smp-radius-sm); background: var(--smp-surface-soft);
      border: 1px solid var(--smp-border);
    }
    .tab-strip button {
      flex: 1 1 auto; height: 30px; padding: 0 10px; border: none; border-radius: 6px;
      background: transparent; color: var(--smp-muted); font: inherit; font-size: 0.76rem; font-weight: 600; cursor: pointer;
    }
    .tab-strip button:hover:not(.active) { color: var(--smp-text); }
    .tab-strip button.active { background: var(--smp-surface); color: var(--smp-primary); box-shadow: inset 0 0 0 1px var(--smp-border); }

    .panel-card { padding: 14px 16px; border-radius: var(--smp-radius-md); border: 1px solid var(--smp-border); background: var(--smp-surface); display: grid; gap: 12px; }
    .overview-head { display: flex; align-items: flex-start; gap: 12px; }
    .prod-desc { margin: 0; font-size: 0.82rem; color: var(--smp-text-secondary); line-height: 1.45; }
    .meta-grid {
      margin: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px;
      padding: 10px 12px; border: 1px solid var(--smp-border); border-radius: var(--smp-radius-sm);
      background: var(--smp-surface-soft);
    }
    .meta-grid dt { font-size: 0.7rem; font-weight: 500; color: var(--smp-muted); }
    .meta-grid dd { margin: 2px 0 0; font-size: 0.84rem; font-weight: 600; color: var(--smp-text); }

    .form-block, .inline-form { display: grid; gap: 10px; padding-top: 12px; border-top: 1px solid var(--smp-border-soft, var(--smp-border)); }
    .inline-form h4 { margin: 0; font-size: 0.8rem; font-weight: 600; color: var(--smp-text); }
    .form-block label, .attr-form-grid label { display: grid; gap: 4px; font-size: 0.74rem; font-weight: 600; color: var(--smp-muted); }
    .form-block select, .attr-form-grid input, .attr-form-grid select, .inline-form input, .inline-form select {
      box-sizing: border-box;
      height: 36px; padding: 0 10px; border: 1px solid var(--smp-border); border-radius: var(--smp-radius-sm);
      background: var(--smp-surface); color: var(--smp-text); font: inherit; font-size: 0.82rem; outline: none;
    }
    .form-block select:focus, .attr-form-grid input:focus, .attr-form-grid select:focus, .inline-form input:focus, .inline-form select:focus {
      border-color: var(--smp-primary); box-shadow: 0 0 0 2px var(--smp-primary-soft);
    }
    .field-label { font-size: 0.74rem; font-weight: 600; color: var(--smp-muted); display: block; margin-bottom: 6px; }
    .chip-grid { display: flex; flex-wrap: wrap; gap: 6px; }
    .form-grid-2, .attr-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
    .form-actions, .inline-form-foot { display: flex; align-items: center; justify-content: flex-end; gap: 8px; }
    .inline-form-foot { justify-content: space-between; }
    .chk { display: inline-flex; align-items: center; gap: 6px; font-size: 0.76rem; color: var(--smp-text-secondary); cursor: pointer; }
    .chk input { width: 16px; height: 16px; accent-color: var(--smp-primary); }

    .ref-list { display: grid; gap: 6px; }
    .ref-item {
      display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 10px; align-items: center;
      padding: 9px 12px; border-radius: var(--smp-radius-sm); background: var(--smp-surface-soft);
      border: 1px solid var(--smp-border);
    }
    .ref-main { display: grid; gap: 2px; min-width: 0; }
    .ref-top { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .ref-type {
      padding: 1px 6px; border-radius: 4px; font-size: 0.68rem; font-weight: 600;
      background: var(--smp-surface); border: 1px solid var(--smp-border); color: var(--smp-text-secondary);
    }
    .ref-type[data-type="OEM"] { background: var(--smp-primary-soft); border-color: transparent; color: var(--smp-primary); }
    .ref-type[data-type="AFTERMARKET"] { background: var(--smp-success-soft); border-color: transparent; color: var(--smp-success-deep, var(--smp-success)); }
    .primary-mark { font-size: 0.7rem; font-weight: 600; color: var(--smp-warning-deep, var(--smp-warning)); }
    .ref-main small { font-size: 0.72rem; color: var(--smp-muted); }

    .panel-foot { display: flex; justify-content: flex-end; gap: 8px; }
    .muted-note { margin: 0; font-size: 0.8rem; color: var(--smp-muted); }
    .panel-alert { padding: 9px 12px; border-radius: var(--smp-radius-sm); font-size: 0.78rem; font-weight: 500; border: 1px solid transparent; }
    .panel-alert.error { background: var(--smp-danger-soft); color: var(--smp-danger); border-color: var(--smp-danger-border); }
    .panel-alert.success { background: var(--smp-success-soft); color: var(--smp-success-deep, var(--smp-success)); border-color: var(--smp-success-border); }
    .panel-alert.info { background: var(--smp-primary-soft); color: var(--smp-primary); border-color: var(--smp-border); }

    :host-context(html[dir="rtl"]) .row-arrow svg { transform: scaleX(-1); }

    @media (max-width: 1180px) {
      .uc-row, .uc-row.head { grid-template-columns: minmax(180px, 1.6fr) minmax(110px, 0.9fr) minmax(95px, 0.8fr) minmax(125px, 1fr) 24px; }
      .uc-row > .uc-sectors, .uc-row > .uc-specs, .uc-row.head > span:nth-child(5), .uc-row.head > span:nth-child(6) { display: none; }
    }
    @media (max-width: 820px) {
      .kpi-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .kpi-tile:nth-child(2n) { border-inline-end: none; }
      .kpi-tile:nth-child(-n+2) { border-bottom: 1px solid var(--smp-border-soft, var(--smp-border)); }
      .uc-row.head { display: none; }
      .uc-row:not(.head) { grid-template-columns: 1fr; gap: 6px; }
      .row-arrow { display: none; }
      .form-grid-2, .attr-form-grid, .meta-grid { grid-template-columns: 1fr; }
    }
    @media (max-width: 560px) {
      .kpi-strip { grid-template-columns: 1fr; }
      .kpi-tile { border-inline-end: none; }
      .kpi-tile:not(:last-child) { border-bottom: 1px solid var(--smp-border-soft, var(--smp-border)); }
      .toolbar-select { flex: 1 1 140px; }
    }
  `],
})
export class ProductUniversalCatalogPage implements OnInit {
  private readonly translate = inject(TranslateService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  readonly config = inject(EnterpriseConfigService);

  readonly allSectors = ALL_SECTORS;
  readonly products = signal<UniversalProductRecord[]>([]);
  readonly brands = signal<CatalogBrand[]>([]);
  readonly attributeDefs = signal<AttributeDefinition[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);

  readonly search = signal('');
  readonly sectorFilter = signal('ALL');
  readonly brandFilter = signal('ALL');
  readonly specFilter = signal<SpecFilter>('ALL');
  readonly selectedProductId = signal<string | null>(null);
  readonly activeTab = signal<DetailTab>('overview');
  readonly panelMessage = signal<string | null>(null);
  readonly panelError = signal<string | null>(null);

  editBrandId = '';
  readonly editSectors = signal<string[]>([]);
  editAttributes: Record<string, string | number | boolean> = {};

  newRef: { type: ProductReferenceEntry['type']; code: string; brandOrSource: string; isPrimary: boolean; notes: string } = {
    type: 'OEM',
    code: '',
    brandOrSource: '',
    isPrimary: false,
    notes: '',
  };

  newComp = { make: '', model: '', engine: '', yearFrom: null as number | null };

  readonly filteredProducts = computed(() => {
    const sf = this.specFilter();
    const list = this.products();
    if (sf === 'ALL') return list;
    return list.filter((p) => {
      const e = this.ext(p);
      if (sf === 'REFS') return e.referenceCount > 0;
      if (sf === 'ATTRS') return e.attributeCount > 0;
      return e.compatibilityCount > 0;
    });
  });

  readonly selectedProduct = computed(() =>
    this.products().find((p) => p.id === this.selectedProductId()) ?? null,
  );

  readonly totalReferences = computed(() =>
    this.filteredProducts().reduce((sum, p) => sum + this.ext(p).referenceCount, 0),
  );
  readonly totalAttributes = computed(() =>
    this.filteredProducts().reduce((sum, p) => sum + this.ext(p).attributeCount, 0),
  );

  readonly sectorOptions = computed<SmpFilterOption[]>(() => [
    { value: 'ALL', label: this.translate.instant('workspaces.universalCatalog.all_sectors') },
    ...ALL_SECTORS.map((s) => ({ value: s, label: this.sectorLabel(s) })),
  ]);

  ngOnInit(): void {
    this.config.ensureLoaded();
    this.loadMeta();
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const brandId = params.get('brandId');
      const q = params.get('search') ?? params.get('q');
      const sector = params.get('sector');
      if (brandId) this.brandFilter.set(brandId);
      if (q !== null) this.search.set(q);
      if (sector) this.sectorFilter.set(sector);
      this.loadProducts();
    });
  }

  ext(p: UniversalProductRecord): UniversalProductExtension {
    return p.enterprise ?? EMPTY_EXTENSION;
  }

  loadMeta(): void {
    this.config.listBrands().subscribe({ next: (b) => this.brands.set(b), error: () => {} });
    this.config.listAttributes().subscribe({ next: (a) => this.attributeDefs.set(a), error: () => {} });
  }

  loadProducts(): void {
    this.loading.set(true);
    this.config.listUniversalProducts({
      search: this.search(),
      sector: this.sectorFilter(),
      brandId: this.brandFilter(),
    }).subscribe({
      next: (list) => {
        this.products.set(list);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  onSearch(val: string): void {
    this.search.set(val);
    this.loadProducts();
  }

  onSectorChange(val: string): void {
    this.sectorFilter.set(val);
    this.loadProducts();
  }

  onBrandFilter(val: string): void {
    this.brandFilter.set(val);
    this.loadProducts();
  }

  openProduct(p: UniversalProductRecord): void {
    this.selectedProductId.set(p.id);
    this.activeTab.set('overview');
    this.panelMessage.set(null);
    this.panelError.set(null);
    this.syncEditBuffers(p);
  }

  closePanel(): void {
    this.selectedProductId.set(null);
  }

  toggleEditSector(sector: string): void {
    this.editSectors.update((curr) =>
      curr.includes(sector) ? curr.filter((s) => s !== sector) : [...curr, sector],
    );
  }

  relevantAttributeDefs(p: UniversalProductRecord): AttributeDefinition[] {
    const sectors = new Set(this.ext(p).sectors);
    const all = this.attributeDefs();
    if (!sectors.size) return all;
    return [...all].sort((a, b) => {
      const aMatch = a.sector === 'COMMON' || sectors.has(a.sector) ? 0 : 1;
      const bMatch = b.sector === 'COMMON' || sectors.has(b.sector) ? 0 : 1;
      return aMatch - bMatch;
    });
  }

  formatSectors(sectors: string[]): string {
    return sectors.map((s) => this.sectorLabel(s)).join(', ');
  }

  saveOverview(p: UniversalProductRecord): void {
    this.saving.set(true);
    this.clearAlerts();
    this.config.updateProductBrandAndSectors(p.id, this.editBrandId, this.editSectors()).subscribe({
      next: (updated) => {
        this.patchProduct(updated);
        this.panelMessage.set(this.translate.instant('workspaces.universalCatalog.saved_ok'));
        this.saving.set(false);
      },
      error: (err) => this.handleError(err),
    });
  }

  submitReference(p: UniversalProductRecord): void {
    if (!this.newRef.code.trim()) return;
    this.saving.set(true);
    this.clearAlerts();
    this.config.addReference(p.id, { ...this.newRef, code: this.newRef.code.trim() }).subscribe({
      next: (updated) => {
        this.patchProduct(updated);
        this.newRef = { type: 'OEM', code: '', brandOrSource: '', isPrimary: false, notes: '' };
        this.panelMessage.set(this.translate.instant('workspaces.universalCatalog.saved_ok'));
        this.saving.set(false);
      },
      error: (err) => this.handleError(err),
    });
  }

  removeReference(p: UniversalProductRecord, ref: ProductReferenceEntry): void {
    this.saving.set(true);
    this.clearAlerts();
    this.config.deleteReference(p.id, ref.id).subscribe({
      next: (updated) => {
        this.patchProduct(updated);
        this.saving.set(false);
      },
      error: (err) => this.handleError(err),
    });
  }

  saveProductAttributes(p: UniversalProductRecord): void {
    this.saving.set(true);
    this.clearAlerts();
    this.config.saveAttributes(p.id, this.editAttributes).subscribe({
      next: (updated) => {
        this.patchProduct(updated);
        this.panelMessage.set(this.translate.instant('workspaces.universalCatalog.saved_ok'));
        this.saving.set(false);
      },
      error: (err) => this.handleError(err),
    });
  }

  submitCompatibility(p: UniversalProductRecord): void {
    if (!this.newComp.make.trim() || !this.newComp.model.trim()) return;
    this.saving.set(true);
    this.clearAlerts();
    this.config.addCompatibility(p.id, {
      make: this.newComp.make.trim(),
      model: this.newComp.model.trim(),
      engine: this.newComp.engine.trim(),
      yearFrom: this.newComp.yearFrom,
      yearTo: null,
      notes: '',
    }).subscribe({
      next: (updated) => {
        this.patchProduct(updated);
        this.newComp = { make: '', model: '', engine: '', yearFrom: null };
        this.panelMessage.set(this.translate.instant('workspaces.universalCatalog.saved_ok'));
        this.saving.set(false);
      },
      error: (err) => this.handleError(err),
    });
  }

  removeCompatibility(p: UniversalProductRecord, compId: string): void {
    this.saving.set(true);
    this.clearAlerts();
    this.config.deleteCompatibility(p.id, compId).subscribe({
      next: (updated) => {
        this.patchProduct(updated);
        this.saving.set(false);
      },
      error: (err) => this.handleError(err),
    });
  }

  sectorLabel(sector: string): string {
    return this.translate.instant(`workspaces.enterpriseConfig.profile_${sector.toLowerCase()}`);
  }

  readonly trackById = (_i: number, p: UniversalProductRecord) => p.id;

  private syncEditBuffers(p: UniversalProductRecord): void {
    const e = this.ext(p);
    this.editBrandId = e.brandId ?? '';
    this.editSectors.set([...e.sectors]);
    this.editAttributes = { ...(e.attributeMap ?? {}) };
  }

  private patchProduct(updated: UniversalProductRecord): void {
    this.products.update((list) => list.map((item) => (item.id === updated.id ? updated : item)));
    this.syncEditBuffers(updated);
  }

  private clearAlerts(): void {
    this.panelMessage.set(null);
    this.panelError.set(null);
  }

  private handleError(err: { error?: { error?: string } }): void {
    this.panelError.set(err?.error?.error ?? this.translate.instant('common.error'));
    this.saving.set(false);
  }
}
