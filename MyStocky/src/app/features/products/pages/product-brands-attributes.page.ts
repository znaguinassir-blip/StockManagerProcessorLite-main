import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  AttributeDefinition,
  CatalogBrand,
  EnterpriseConfigService,
} from '../../../core/services/enterprise-config.service';
import { PageHeaderComponent } from '../../../shared/ui/page-header.component';
import { SmpButtonComponent } from '../../../shared/ui/smp-button.component';

const SECTORS = ['COMMON', 'QUINCAILLERIE', 'AUTOMOTIVE', 'INDUSTRIAL', 'CONSTRUCTION'] as const;
const ATTR_TYPES = ['TEXT', 'NUMBER', 'SELECT', 'BOOLEAN'] as const;

@Component({
  selector: 'app-product-brands-attributes-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    TranslatePipe,
    PageHeaderComponent,
    SmpButtonComponent,
  ],
  template: `
    <app-page-header
      [eyebrow]="'workspaces.brands.eyebrow' | translate"
      [title]="'workspaces.brands.title' | translate"
      [description]="'workspaces.brands.desc' | translate"
    >
      <a smpButton variant="secondary" size="sm" routerLink="/app/products/composition">
        {{ 'workspaces.stock.nav.composition' | translate }}
      </a>
      <a smpButton variant="primary" size="sm" routerLink="/app/products/universal">
        {{ 'workspaces.stock.nav.universalCatalog' | translate }}
      </a>
    </app-page-header>

    <div class="ba-alert error" *ngIf="error() as err" role="alert">{{ err }}</div>
    <div class="ba-alert success" *ngIf="feedback() as msg" role="status">{{ msg }}</div>

    <!-- UNIFIED HAIRLINE KPI STRIP -->
    <section class="kpi-strip">
      <article class="kpi-tile">
        <span class="kpi-label">{{ 'workspaces.brands.kpi_brands' | translate }}</span>
        <strong class="kpi-value tabular">{{ brands().length }}</strong>
      </article>
      <article class="kpi-tile">
        <span class="kpi-label">{{ 'workspaces.brands.kpi_brands_active' | translate }}</span>
        <strong class="kpi-value tabular">{{ activeBrandsCount() }}</strong>
      </article>
      <article class="kpi-tile tone-primary">
        <span class="kpi-label">{{ 'workspaces.brands.kpi_attributes' | translate }}</span>
        <strong class="kpi-value tabular">{{ attributes().length }}</strong>
      </article>
      <article class="kpi-tile">
        <span class="kpi-label">{{ 'workspaces.brands.kpi_sectors' | translate }}</span>
        <strong class="kpi-value tabular">{{ coveredSectorsCount() }}</strong>
      </article>
    </section>

    <div class="ba-grid">
      <!-- BRANDS DIRECTORY -->
      <section class="ba-card">
        <header class="ba-head">
          <div class="ba-head-title">
            <h2>{{ 'workspaces.brands.brands_title' | translate }}</h2>
            <span class="ba-total tabular">{{ filteredBrands().length }}</span>
          </div>
          <button
            *ngIf="config.hasPermission('brands.manage')"
            smpButton
            [variant]="showBrandForm() ? 'secondary' : 'secondary'"
            size="sm"
            type="button"
            (click)="showBrandForm.set(!showBrandForm())"
          >
            {{ (showBrandForm() ? 'common.cancel' : 'workspaces.brands.toggle_new_brand') | translate }}
          </button>
        </header>

        <div class="ba-filters">
          <input
            type="search"
            class="ba-control"
            [ngModel]="brandSearch()"
            (ngModelChange)="brandSearch.set($event)"
            [placeholder]="'workspaces.brands.search_brands' | translate"
            [attr.aria-label]="'workspaces.brands.search_brands' | translate"
          />
          <select
            class="ba-control ba-select"
            [ngModel]="brandSector()"
            (ngModelChange)="brandSector.set($event)"
            [attr.aria-label]="'workspaces.brands.sector_label' | translate"
          >
            <option value="ALL">{{ 'workspaces.brands.all_sectors' | translate }}</option>
            <option *ngFor="let s of sectors" [value]="s">{{ sectorLabel(s) }}</option>
          </select>
        </div>

        <form class="ba-form" *ngIf="showBrandForm() && config.hasPermission('brands.manage')" (ngSubmit)="addBrand()">
          <h3>{{ 'workspaces.brands.add_brand' | translate }}</h3>
          <div class="ba-form-grid">
            <label>
              <span>{{ 'workspaces.brands.name' | translate }}</span>
              <input class="ba-control" type="text" [(ngModel)]="newBrand.name" name="bName" [placeholder]="'workspaces.brands.name' | translate" required />
            </label>
            <label>
              <span>CODE</span>
              <input class="ba-control mono" type="text" [(ngModel)]="newBrand.code" name="bCode" placeholder="BOSCH" required />
            </label>
            <label>
              <span>{{ 'workspaces.brands.country_label' | translate }}</span>
              <input class="ba-control mono" type="text" [(ngModel)]="newBrand.country" name="bCountry" placeholder="TN / DE" maxlength="4" />
            </label>
            <label>
              <span>{{ 'workspaces.brands.sector_label' | translate }}</span>
              <select class="ba-control" [(ngModel)]="newBrand.sector" name="bSector">
                <option *ngFor="let s of sectors" [value]="s">{{ sectorLabel(s) }}</option>
              </select>
            </label>
          </div>
          <div class="ba-form-actions">
            <button smpButton variant="secondary" size="sm" type="button" (click)="showBrandForm.set(false)">
              {{ 'common.cancel' | translate }}
            </button>
            <button smpButton variant="primary" size="sm" type="submit" [disabled]="!newBrand.name.trim() || !newBrand.code.trim()">
              {{ 'common.add' | translate }}
            </button>
          </div>
        </form>

        <div class="ba-list" role="listbox" [attr.aria-label]="'workspaces.brands.brands_title' | translate">
          <div
            class="ba-item"
            *ngFor="let b of filteredBrands(); trackBy: trackById"
            role="option"
            tabindex="0"
            [attr.aria-selected]="selectedBrand()?.id === b.id"
            [class.active]="selectedBrand()?.id === b.id"
            (click)="selectedBrandId.set(b.id)"
            (keydown.enter)="selectedBrandId.set(b.id)"
            (keydown.space)="$event.preventDefault(); selectedBrandId.set(b.id)"
          >
            <div class="ba-item-copy">
              <strong>{{ b.name }}</strong>
              <small>
                <span class="mono">{{ b.code }}</span>
                <span *ngIf="b.country"> · {{ b.country }}</span>
                <span> · {{ sectorLabel(b.sector) }}</span>
              </small>
            </div>
            <span class="ba-meta tabular">{{ b.productCount ?? 0 }} prod.</span>
          </div>
          <p class="ba-empty" *ngIf="!filteredBrands().length">{{ 'workspaces.brands.no_brands' | translate }}</p>
        </div>

        <!-- BRAND DETAIL PANEL -->
        <aside class="ba-detail" *ngIf="selectedBrand() as b; else brandHint">
          <div class="ba-detail-head">
            <div>
              <span class="ba-detail-eyebrow">{{ 'workspaces.brands.detail_brand_title' | translate }}</span>
              <h3>{{ b.name }}</h3>
            </div>
            <span class="ba-state" [class.inactive]="b.active === false">
              {{ (b.active === false ? 'workspaces.brands.status_inactive' : 'workspaces.brands.status_active') | translate }}
            </span>
          </div>
          <dl class="ba-kv">
            <div><dt>Code</dt><dd class="mono">{{ b.code }}</dd></div>
            <div><dt>{{ 'workspaces.brands.country_label' | translate }}</dt><dd>{{ b.country || '—' }}</dd></div>
            <div><dt>{{ 'workspaces.brands.sector_label' | translate }}</dt><dd>{{ sectorLabel(b.sector) }}</dd></div>
            <div><dt>{{ 'workspaces.brands.products_linked' | translate }}</dt><dd class="tabular">{{ b.productCount ?? 0 }}</dd></div>
          </dl>
          <div class="ba-detail-actions">
            <a smpButton variant="secondary" size="sm" routerLink="/app/products/universal" [queryParams]="{ brandId: b.id }">
              {{ 'workspaces.brands.view_products' | translate }}
            </a>
          </div>
        </aside>
        <ng-template #brandHint>
          <p class="ba-hint">{{ 'workspaces.brands.select_hint_brand' | translate }}</p>
        </ng-template>
      </section>

      <!-- TECHNICAL ATTRIBUTES DICTIONARY -->
      <section class="ba-card">
        <header class="ba-head">
          <div class="ba-head-title">
            <h2>{{ 'workspaces.brands.attributes_title' | translate }}</h2>
            <span class="ba-total tabular">{{ filteredAttributes().length }}</span>
          </div>
          <button
            *ngIf="config.hasPermission('attributes.manage')"
            smpButton
            variant="secondary"
            size="sm"
            type="button"
            (click)="showAttrForm.set(!showAttrForm())"
          >
            {{ (showAttrForm() ? 'common.cancel' : 'workspaces.brands.toggle_new_attr') | translate }}
          </button>
        </header>

        <div class="ba-filters attr-filters">
          <input
            type="search"
            class="ba-control"
            [ngModel]="attrSearch()"
            (ngModelChange)="attrSearch.set($event)"
            [placeholder]="'workspaces.brands.search_attrs' | translate"
            [attr.aria-label]="'workspaces.brands.search_attrs' | translate"
          />
          <select
            class="ba-control ba-select"
            [ngModel]="attrType()"
            (ngModelChange)="attrType.set($event)"
            [attr.aria-label]="'workspaces.brands.type_label' | translate"
          >
            <option value="ALL">{{ 'workspaces.brands.all_types' | translate }}</option>
            <option *ngFor="let t of attrTypes" [value]="t">{{ t }}</option>
          </select>
          <select
            class="ba-control ba-select"
            [ngModel]="attrSector()"
            (ngModelChange)="attrSector.set($event)"
            [attr.aria-label]="'workspaces.brands.sector_label' | translate"
          >
            <option value="ALL">{{ 'workspaces.brands.all_sectors' | translate }}</option>
            <option *ngFor="let s of sectors" [value]="s">{{ sectorLabel(s) }}</option>
          </select>
        </div>

        <form class="ba-form" *ngIf="showAttrForm() && config.hasPermission('attributes.manage')" (ngSubmit)="addAttribute()">
          <h3>{{ 'workspaces.brands.add_attribute' | translate }}</h3>
          <div class="ba-form-grid">
            <label>
              <span>{{ 'workspaces.brands.attr_label' | translate }}</span>
              <input class="ba-control" type="text" [(ngModel)]="newAttr.label" name="aLabel" [placeholder]="'workspaces.brands.attr_label' | translate" required />
            </label>
            <label>
              <span>CODE</span>
              <input class="ba-control mono" type="text" [(ngModel)]="newAttr.code" name="aCode" placeholder="THREAD_PITCH" required />
            </label>
            <label>
              <span>{{ 'workspaces.brands.type_label' | translate }}</span>
              <select class="ba-control" [(ngModel)]="newAttr.type" name="aType">
                <option *ngFor="let t of attrTypes" [value]="t">{{ t }}</option>
              </select>
            </label>
            <label>
              <span>{{ 'workspaces.brands.unit_label' | translate }}</span>
              <input class="ba-control" type="text" [(ngModel)]="newAttr.unit" name="aUnit" placeholder="mm, W, bar, kg..." />
            </label>
            <label>
              <span>{{ 'workspaces.brands.sector_label' | translate }}</span>
              <select class="ba-control" [(ngModel)]="newAttr.sector" name="aSector">
                <option *ngFor="let s of sectors" [value]="s">{{ sectorLabel(s) }}</option>
              </select>
            </label>
            <label *ngIf="newAttr.type === 'SELECT'">
              <span>{{ 'workspaces.brands.options_label' | translate }}</span>
              <input class="ba-control" type="text" [(ngModel)]="newAttrOptions" name="aOpts" [placeholder]="'workspaces.brands.options_placeholder' | translate" />
            </label>
          </div>
          <div class="ba-form-actions">
            <button smpButton variant="secondary" size="sm" type="button" (click)="showAttrForm.set(false)">
              {{ 'common.cancel' | translate }}
            </button>
            <button smpButton variant="primary" size="sm" type="submit" [disabled]="!newAttr.label.trim() || !newAttr.code.trim()">
              {{ 'common.add' | translate }}
            </button>
          </div>
        </form>

        <div class="ba-list" role="listbox" [attr.aria-label]="'workspaces.brands.attributes_title' | translate">
          <div
            class="ba-item"
            *ngFor="let a of filteredAttributes(); trackBy: trackById"
            role="option"
            tabindex="0"
            [attr.aria-selected]="selectedAttr()?.id === a.id"
            [class.active]="selectedAttr()?.id === a.id"
            (click)="selectedAttrId.set(a.id)"
            (keydown.enter)="selectedAttrId.set(a.id)"
            (keydown.space)="$event.preventDefault(); selectedAttrId.set(a.id)"
          >
            <div class="ba-item-copy">
              <strong>{{ a.label }}</strong>
              <small>
                <span class="mono">{{ a.code }}</span>
                <span *ngIf="a.unit"> · {{ a.unit }}</span>
                <span> · {{ sectorLabel(a.sector) }}</span>
              </small>
            </div>
            <span class="ba-type mono">{{ a.type }}</span>
          </div>
          <p class="ba-empty" *ngIf="!filteredAttributes().length">{{ 'workspaces.brands.no_attrs' | translate }}</p>
        </div>

        <!-- ATTRIBUTE DETAIL PANEL -->
        <aside class="ba-detail" *ngIf="selectedAttr() as a; else attrHint">
          <div class="ba-detail-head">
            <div>
              <span class="ba-detail-eyebrow">{{ 'workspaces.brands.detail_attr_title' | translate }}</span>
              <h3>{{ a.label }}</h3>
            </div>
            <span class="ba-type mono">{{ a.type }}</span>
          </div>
          <dl class="ba-kv">
            <div><dt>Code</dt><dd class="mono">{{ a.code }}</dd></div>
            <div><dt>{{ 'workspaces.brands.type_label' | translate }}</dt><dd>{{ a.type }}</dd></div>
            <div><dt>{{ 'workspaces.brands.unit_label' | translate }}</dt><dd>{{ a.unit || '—' }}</dd></div>
            <div><dt>{{ 'workspaces.brands.sector_label' | translate }}</dt><dd>{{ sectorLabel(a.sector) }}</dd></div>
          </dl>
          <div class="ba-options" *ngIf="a.options?.length">
            <span class="ba-detail-eyebrow">{{ 'workspaces.brands.options_label' | translate }}</span>
            <p class="ba-options-list">{{ a.options.join(' · ') }}</p>
          </div>
          <div class="ba-detail-actions">
            <a
              smpButton
              variant="secondary"
              size="sm"
              routerLink="/app/products/universal"
              [queryParams]="a.sector !== 'COMMON' ? { sector: a.sector } : null"
            >
              {{ 'workspaces.brands.view_products' | translate }}
            </a>
          </div>
        </aside>
        <ng-template #attrHint>
          <p class="ba-hint">{{ 'workspaces.brands.select_hint_attr' | translate }}</p>
        </ng-template>
      </section>
    </div>
  `,
  styles: [`
    :host { display: grid; gap: 14px; }

    .ba-alert { padding: 9px 14px; border-radius: var(--smp-radius-sm); font-size: 0.8rem; font-weight: 500; border: 1px solid transparent; }
    .ba-alert.error { background: var(--smp-danger-soft); color: var(--smp-danger); border-color: var(--smp-danger-border); }
    .ba-alert.success { background: var(--smp-success-soft); color: var(--smp-success-deep, var(--smp-success)); border-color: var(--smp-success-border); }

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

    .ba-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; align-items: start; }
    .ba-card {
      padding: 0; border: 1px solid var(--smp-border); border-radius: var(--smp-radius-md);
      background: var(--smp-surface); overflow: hidden; display: grid;
    }
    .ba-head {
      display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      padding: 12px 16px; border-bottom: 1px solid var(--smp-border);
      background: var(--smp-surface);
    }
    .ba-head-title { display: inline-flex; align-items: center; gap: 8px; }
    .ba-head h2 { margin: 0; font-size: 0.96rem; font-weight: 700; color: var(--smp-text); }
    .ba-total { font-size: 0.78rem; font-weight: 600; color: var(--smp-muted); }

    .ba-filters {
      display: grid; grid-template-columns: minmax(0, 1fr) 150px; gap: 8px;
      padding: 10px 16px; border-bottom: 1px solid var(--smp-border);
      background: var(--smp-surface-soft);
    }
    .ba-filters.attr-filters { grid-template-columns: minmax(0, 1fr) 110px 136px; }

    .ba-control {
      box-sizing: border-box; width: 100%; height: 36px; padding: 0 10px;
      border: 1px solid var(--smp-border); border-radius: var(--smp-radius-sm);
      background: var(--smp-surface); color: var(--smp-text);
      font: inherit; font-size: 0.8rem; font-weight: 500; outline: none;
    }
    .ba-control:focus { border-color: var(--smp-primary); box-shadow: 0 0 0 2px var(--smp-primary-soft); }

    .ba-form {
      display: grid; gap: 10px; padding: 14px 16px;
      border-bottom: 1px solid var(--smp-border);
      background: var(--smp-surface-soft);
    }
    .ba-form h3 { margin: 0; font-size: 0.82rem; font-weight: 600; color: var(--smp-text); }
    .ba-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
    .ba-form label { display: grid; gap: 4px; font-size: 0.74rem; font-weight: 600; color: var(--smp-muted); }
    .ba-form-actions { display: flex; justify-content: flex-end; gap: 8px; }

    .ba-list { display: grid; max-height: 360px; overflow-y: auto; }
    .ba-item {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 10px 16px; border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
      cursor: pointer; transition: background var(--smp-transition-fast);
    }
    .ba-item:last-child { border-bottom: none; }
    .ba-item:hover { background: var(--smp-surface-soft); }
    .ba-item.active { background: var(--smp-primary-soft); }
    .ba-item.active strong { color: var(--smp-primary); }
    .ba-item-copy { min-width: 0; display: grid; gap: 1px; }
    .ba-item-copy strong { font-size: 0.84rem; font-weight: 600; color: var(--smp-text); }
    .ba-item-copy small { font-size: 0.72rem; color: var(--smp-muted); }
    .ba-meta { font-size: 0.74rem; font-weight: 600; color: var(--smp-muted); white-space: nowrap; }
    .ba-type {
      padding: 2px 7px; border-radius: 4px;
      background: var(--smp-surface-soft); border: 1px solid var(--smp-border);
      color: var(--smp-text-secondary); font-size: 0.68rem; font-weight: 600; white-space: nowrap;
    }
    .ba-empty { margin: 0; padding: 20px 16px; text-align: center; font-size: 0.8rem; color: var(--smp-muted); }

    .ba-detail {
      display: grid; gap: 12px; padding: 14px 16px;
      border-top: 1px solid var(--smp-border);
      background: var(--smp-surface-soft);
    }
    .ba-detail-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
    .ba-detail-eyebrow { display: block; font-size: 0.7rem; font-weight: 600; color: var(--smp-muted); margin-bottom: 2px; }
    .ba-detail-head h3 { margin: 0; font-size: 0.96rem; font-weight: 700; color: var(--smp-text); }
    .ba-state { font-size: 0.74rem; font-weight: 600; color: var(--smp-success-deep, var(--smp-success)); }
    .ba-state.inactive { color: var(--smp-muted); }
    .ba-kv {
      margin: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px;
      padding: 10px 12px; border: 1px solid var(--smp-border); border-radius: var(--smp-radius-sm);
      background: var(--smp-surface);
    }
    .ba-kv dt { font-size: 0.7rem; font-weight: 500; color: var(--smp-muted); }
    .ba-kv dd { margin: 2px 0 0; font-size: 0.82rem; font-weight: 600; color: var(--smp-text); }
    .ba-options { display: grid; gap: 2px; }
    .ba-options-list { margin: 0; font-size: 0.8rem; color: var(--smp-text-secondary); }
    .ba-detail-actions { display: flex; justify-content: flex-end; gap: 8px; }
    .ba-hint {
      margin: 0; padding: 12px 16px; border-top: 1px solid var(--smp-border);
      background: var(--smp-surface-soft); font-size: 0.78rem; color: var(--smp-muted);
    }

    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .tabular { font-variant-numeric: tabular-nums; }

    @media (max-width: 1080px) {
      .ba-grid { grid-template-columns: 1fr; }
    }
    @media (max-width: 820px) {
      .kpi-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .kpi-tile:nth-child(2n) { border-inline-end: none; }
      .kpi-tile:nth-child(-n+2) { border-bottom: 1px solid var(--smp-border-soft, var(--smp-border)); }
      .ba-filters, .ba-filters.attr-filters { grid-template-columns: 1fr; }
    }
    @media (max-width: 560px) {
      .kpi-strip { grid-template-columns: 1fr; }
      .kpi-tile { border-inline-end: none; }
      .kpi-tile:not(:last-child) { border-bottom: 1px solid var(--smp-border-soft, var(--smp-border)); }
      .ba-form-grid, .ba-kv { grid-template-columns: 1fr; }
    }
  `],
})
export class ProductBrandsAttributesPage implements OnInit {
  private readonly translate = inject(TranslateService);
  readonly config = inject(EnterpriseConfigService);

  readonly sectors = SECTORS;
  readonly attrTypes = ATTR_TYPES;

  readonly brands = signal<CatalogBrand[]>([]);
  readonly attributes = signal<AttributeDefinition[]>([]);
  readonly error = signal<string | null>(null);
  readonly feedback = signal<string | null>(null);

  readonly brandSearch = signal('');
  readonly brandSector = signal('ALL');
  readonly selectedBrandId = signal<string | null>(null);
  readonly showBrandForm = signal(false);

  readonly attrSearch = signal('');
  readonly attrType = signal('ALL');
  readonly attrSector = signal('ALL');
  readonly selectedAttrId = signal<string | null>(null);
  readonly showAttrForm = signal(false);

  newBrand = { name: '', code: '', country: 'TN', sector: 'COMMON' };
  newAttr: { label: string; code: string; type: 'TEXT' | 'NUMBER' | 'SELECT' | 'BOOLEAN'; unit: string; sector: string } = {
    label: '',
    code: '',
    type: 'TEXT',
    unit: '',
    sector: 'COMMON',
  };
  newAttrOptions = '';

  readonly activeBrandsCount = computed(() => this.brands().filter((b) => b.active !== false).length);
  readonly coveredSectorsCount = computed(() => {
    const set = new Set<string>();
    for (const b of this.brands()) if (b.sector) set.add(b.sector);
    for (const a of this.attributes()) if (a.sector) set.add(a.sector);
    return set.size;
  });

  readonly filteredBrands = computed(() => {
    const q = this.brandSearch().trim().toLowerCase();
    const sec = this.brandSector();
    return this.brands().filter((b) => {
      if (sec !== 'ALL' && b.sector !== sec) return false;
      if (!q) return true;
      return `${b.name} ${b.code} ${b.country ?? ''} ${b.sector ?? ''}`.toLowerCase().includes(q);
    });
  });

  readonly filteredAttributes = computed(() => {
    const q = this.attrSearch().trim().toLowerCase();
    const type = this.attrType();
    const sec = this.attrSector();
    return this.attributes().filter((a) => {
      if (type !== 'ALL' && a.type !== type) return false;
      if (sec !== 'ALL' && a.sector !== sec) return false;
      if (!q) return true;
      return `${a.label} ${a.code} ${a.unit ?? ''} ${a.type} ${a.sector ?? ''}`.toLowerCase().includes(q);
    });
  });

  readonly selectedBrand = computed(() =>
    this.brands().find((b) => b.id === this.selectedBrandId()) ?? null,
  );
  readonly selectedAttr = computed(() =>
    this.attributes().find((a) => a.id === this.selectedAttrId()) ?? null,
  );

  readonly trackById = (_i: number, item: { id: string }) => item.id;

  ngOnInit(): void {
    this.config.ensureLoaded();
    this.load();
  }

  load(): void {
    this.config.listBrands().subscribe({
      next: (b) => {
        this.brands.set(b ?? []);
        if (!this.selectedBrandId() && b?.length) this.selectedBrandId.set(b[0].id);
      },
      error: () => {},
    });
    this.config.listAttributes().subscribe({
      next: (a) => {
        this.attributes.set(a ?? []);
        if (!this.selectedAttrId() && a?.length) this.selectedAttrId.set(a[0].id);
      },
      error: () => {},
    });
  }

  sectorLabel(sector: string): string {
    if (!sector || sector === 'COMMON') {
      return this.translate.instant('workspaces.universalCatalog.sector_common');
    }
    return this.translate.instant(`workspaces.enterpriseConfig.profile_${sector.toLowerCase()}`);
  }

  addBrand(): void {
    this.clear();
    this.config.createBrand(this.newBrand).subscribe({
      next: (created) => {
        this.brands.update((l) => [...l, created]);
        this.selectedBrandId.set(created.id);
        this.newBrand = { name: '', code: '', country: 'TN', sector: 'COMMON' };
        this.showBrandForm.set(false);
        this.feedback.set(this.translate.instant('workspaces.universalCatalog.saved_ok'));
      },
      error: (err) => this.error.set(err?.error?.error ?? this.translate.instant('common.error')),
    });
  }

  addAttribute(): void {
    this.clear();
    const options = this.newAttr.type === 'SELECT'
      ? this.newAttrOptions.split(',').map((s) => s.trim()).filter(Boolean)
      : [];
    this.config.createAttribute({ ...this.newAttr, options }).subscribe({
      next: (created) => {
        this.attributes.update((l) => [...l, created]);
        this.selectedAttrId.set(created.id);
        this.newAttr = { label: '', code: '', type: 'TEXT', unit: '', sector: 'COMMON' };
        this.newAttrOptions = '';
        this.showAttrForm.set(false);
        this.feedback.set(this.translate.instant('workspaces.universalCatalog.saved_ok'));
      },
      error: (err) => this.error.set(err?.error?.error ?? this.translate.instant('common.error')),
    });
  }

  private clear(): void {
    this.error.set(null);
    this.feedback.set(null);
  }
}
