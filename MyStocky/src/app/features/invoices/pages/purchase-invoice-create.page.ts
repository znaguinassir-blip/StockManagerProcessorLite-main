import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { AbstractControl, FormArray, FormBuilder, FormGroup, ReactiveFormsModule, ValidatorFn, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Subject, catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { InvoiceRepository } from '../data/invoice.repository';
import { InvoiceCreateRequest, InvoiceLineRequest, InvoiceSummary } from '../models/invoice.model';
import { SupplierSummary } from '../models/supplier-summary.model';
import { InvoiceSupplierSelectorComponent } from '../components/invoice-supplier-selector/invoice-supplier-selector.component';
import { PageHeaderComponent } from '../../../shared/ui/page-header.component';
import { SmpFieldComponent } from '../../../shared/ui/smp-field.component';
import { AppValidationSummaryComponent } from '../../../shared/ui/app-validation-summary.component';
import { ErrorStateComponent } from '../../../shared/ui/error-state.component';
import { SmpIconComponent } from '../../../shared/ui/smp-icon.component';
import { ProductSelectorComponent } from '../../../shared/business-selectors/product-selector/product-selector.component';
import { UnitSelectorComponent } from '../../../shared/business-selectors/unit-selector/unit-selector.component';
import { ToastService } from '../../../core/services/toast.service';
import { focusFirstError } from '../../../shared/forms/focus-first-error';
import { mapBackendError, CanonicalFormError } from '../../../shared/forms/form-error.mapper';
import { ProductSummary, ProductUnitHierarchy, toUiUnit } from '../../products/models/product.model';
import { ProductRepository } from '../../products/data/product.repository';
import { SmpButtonComponent } from '../../../shared/ui/smp-button.component';
import { SmpMoneyPipe } from '../../../shared/pipes/smp-money.pipe';
import { MoneyDecimal } from '../../../core/utils/money-decimal';

export type PurchaseSaveMode = 'draft' | 'validate';
export type DuplicateCheckState = 'idle' | 'checking' | 'ok' | 'duplicate' | 'error';

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const ALLOWED_ATTACHMENT_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);
const ALLOWED_ATTACHMENT_EXTS = ['.pdf', '.jpg', '.jpeg', '.png'];
const HUNDRED = MoneyDecimal.fromString('100');

function dueDateAfterIssueValidator(group: AbstractControl): { dueDateBeforeIssue: true } | null {
  const issue = String(group.get('dateEmission')?.value ?? '').trim();
  const due = String(group.get('dateEcheance')?.value ?? '').trim();
  if (!issue || !due) return null;
  return due < issue ? { dueDateBeforeIssue: true } : null;
}

@Component({
  selector: 'app-purchase-invoice-create-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'smp-page-host' },
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    SmpMoneyPipe,
    PageHeaderComponent,
    SmpFieldComponent,
    AppValidationSummaryComponent,
    ErrorStateComponent,
    SmpIconComponent,
    InvoiceSupplierSelectorComponent,
    ProductSelectorComponent,
    UnitSelectorComponent,
    SmpButtonComponent,
  ],
  template: `
    <div class="pi-page">
      <app-page-header
        [eyebrow]="'invoices.purchase.eyebrow' | translate"
        [title]="'invoices.purchase.title' | translate"
        [description]="'invoices.purchase.desc' | translate">
        <span class="pi-status-pill" data-testid="draft-status-pill">
          <span class="pi-status-dot" aria-hidden="true"></span>
          {{ 'invoices.purchase.status_draft' | translate }}
        </span>
        <a smpButton variant="secondary" size="sm" routerLink="/app/stock/receiving">
          <smp-icon name="package" size="xs" />
          {{ 'invoices.purchase.nav_receiving' | translate }}
        </a>
        <a smpButton variant="outline" size="sm" routerLink="/app/invoices/documents" [queryParams]="{ tab: 'purchases' }">
          <smp-icon name="file-text" size="xs" />
          {{ 'invoices.purchase.nav_purchases' | translate }}
        </a>
      </app-page-header>

      <app-error-state
        *ngIf="backendError() as be"
        [title]="'common.error' | translate"
        [description]="be.messageKey | translate" />

      <app-validation-summary [errors]="globalErrors()" />

      <form class="pi-layout" [formGroup]="form" (ngSubmit)="save('draft')" novalidate>
        <!-- LEFT MAIN COLUMN -->
        <div class="pi-main">
          <!-- 1. GENERAL INFORMATION -->
          <section class="pi-card" aria-labelledby="pi-sec-general">
            <header class="pi-card-head">
              <span class="pi-sec-badge" aria-hidden="true">1</span>
              <div class="pi-card-titles">
                <h2 id="pi-sec-general">{{ 'invoices.purchase.section_general' | translate }}</h2>
                <p>{{ 'invoices.purchase.section_general_desc' | translate }}</p>
              </div>
            </header>

            <div class="pi-general-grid">
              <div class="pi-col-span-full pi-supplier-wrap">
                <app-invoice-supplier-selector
                  formControlName="fournisseurId"
                  [required]="true"
                  [error]="fieldError('fournisseurId')"
                  (supplierChanged)="onSupplierChanged($event)">
                </app-invoice-supplier-selector>
              </div>

              <app-smp-field
                [label]="'invoices.purchase.invoice_number' | translate"
                [required]="true"
                [error]="fieldError('numeroFacture') || (duplicateState() === 'duplicate' ? ('invoices.purchase.duplicate_number' | translate: { ref: duplicateInvoiceRef() }) : null)"
                [errorId]="invoiceNumberErrorId"
                [hint]="duplicateState() === 'idle' ? ('invoices.purchase.invoice_number_hint' | translate) : null">
                <div class="pi-input-status-wrap">
                  <input
                    type="text"
                    formControlName="numeroFacture"
                    autocomplete="off"
                    [placeholder]="'invoices.purchase.invoice_number_placeholder' | translate"
                    [attr.aria-invalid]="(fieldError('numeroFacture') || duplicateState() === 'duplicate') ? 'true' : null"
                    [attr.aria-describedby]="(fieldError('numeroFacture') || duplicateState() === 'duplicate') ? invoiceNumberErrorId : null" />
                  <span class="pi-inline-status checking" *ngIf="duplicateState() === 'checking'" role="status">
                    <smp-icon name="refresh-cw" size="xs" />
                  </span>
                  <span class="pi-inline-status ok" *ngIf="duplicateState() === 'ok'" [attr.title]="'invoices.purchase.number_available' | translate">
                    <smp-icon name="check-circle-2" size="xs" />
                  </span>
                  <span class="pi-inline-status error" *ngIf="duplicateState() === 'duplicate'">
                    <smp-icon name="alert-triangle" size="xs" />
                  </span>
                </div>
                <small class="pi-check-feedback ok" *ngIf="duplicateState() === 'ok'" role="status">
                  {{ 'invoices.purchase.number_available' | translate }}
                </small>
                <small class="pi-check-feedback checking" *ngIf="duplicateState() === 'checking'" role="status">
                  {{ 'invoices.purchase.checking_duplicate' | translate }}
                </small>
              </app-smp-field>

              <app-smp-field
                [label]="'invoices.purchase.date' | translate"
                [required]="true"
                [error]="fieldError('dateEmission')"
                [errorId]="dateErrorId">
                <input
                  type="date"
                  formControlName="dateEmission"
                  [attr.aria-invalid]="fieldError('dateEmission') ? 'true' : null"
                  [attr.aria-describedby]="fieldError('dateEmission') ? dateErrorId : null" />
              </app-smp-field>

              <app-smp-field
                [label]="'invoices.purchase.due_date' | translate"
                [error]="dueDateError()"
                [errorId]="dueDateErrorId"
                [hint]="'invoices.purchase.due_date_hint' | translate">
                <input
                  type="date"
                  formControlName="dateEcheance"
                  [attr.aria-invalid]="dueDateError() ? 'true' : null"
                  [attr.aria-describedby]="dueDateError() ? dueDateErrorId : null" />
              </app-smp-field>
            </div>

            <div class="pi-info-strip" role="note">
              <smp-icon name="info" size="sm" />
              <div>
                <strong>{{ 'invoices.purchase.stock_notice_title' | translate }}</strong>
                <span>
                  {{ 'invoices.purchase.stock_notice_desc' | translate }}
                  <a routerLink="/app/stock/receiving">{{ 'invoices.purchase.nav_receiving' | translate }}</a>
                </span>
              </div>
            </div>
          </section>

          <!-- 2. ITEMS & SERVICES -->
          <section class="pi-card" aria-labelledby="pi-sec-lines">
            <header class="pi-card-head pi-card-head-split">
              <div class="pi-head-left">
                <span class="pi-sec-badge" aria-hidden="true">2</span>
                <div class="pi-card-titles">
                  <h2 id="pi-sec-lines">{{ 'invoices.purchase.lines_title' | translate }}</h2>
                  <p>{{ 'invoices.purchase.lines_desc' | translate }}</p>
                </div>
              </div>
              <div class="pi-line-actions">
                <button smpButton variant="secondary" size="sm" type="button" (click)="addLine()">
                  <smp-icon name="plus" size="xs" />
                  {{ 'invoices.purchase.add_line' | translate }}
                </button>
                <button smpButton variant="outline" size="sm" type="button" (click)="addFreeLine()">
                  <smp-icon name="plus" size="xs" />
                  {{ 'invoices.purchase.add_free_line' | translate }}
                </button>
              </div>
            </header>

            <div class="pi-lines-table-wrap">
              <div class="pi-line-head" aria-hidden="true">
                <span>{{ 'invoices.purchase.col_product' | translate }}</span>
                <span>{{ 'invoices.purchase.col_qty' | translate }}</span>
                <span>{{ 'invoices.purchase.col_unit' | translate }}</span>
                <span>{{ 'invoices.purchase.col_price' | translate }}</span>
                <span>{{ 'invoices.purchase.col_discount' | translate }}</span>
                <span>{{ 'invoices.purchase.col_vat' | translate }}</span>
                <span class="pi-align-end">{{ 'invoices.purchase.col_total' | translate }}</span>
                <span></span>
              </div>

              <div formArrayName="lignes" class="pi-lines-body">
                <div
                  *ngFor="let line of getLignesArray().controls; let i = index; trackBy: trackByIndex"
                  [formGroupName]="i"
                  class="pi-line-row"
                  [class.pi-line-free]="line.get('isFreeLine')?.value">

                  <!-- PRODUCT / FREE DESIGNATION -->
                  <div class="pi-cell pi-cell-product">
                    <div class="pi-line-meta">
                      <span class="pi-line-num">#{{ i + 1 }}</span>
                      <span class="pi-line-kind" [class.free]="line.get('isFreeLine')?.value">
                        {{ (line.get('isFreeLine')?.value ? 'invoices.purchase.line_free_badge' : 'invoices.purchase.line_catalog_badge') | translate }}
                      </span>
                      <span class="pi-sku-tag" *ngIf="!line.get('isFreeLine')?.value && line.get('product')?.value?.sku as sku">
                        {{ sku }}
                      </span>
                    </div>

                    <ng-container *ngIf="!line.get('isFreeLine')?.value; else freeLineInput">
                      <app-product-selector (productSelected)="onProductSelected(i, $event)" />
                      <small class="pi-line-notice" *ngIf="line.get('productChanged')?.value" role="status">
                        {{ 'invoices.purchase.product_changed_reset' | translate }}
                      </small>
                    </ng-container>

                    <ng-template #freeLineInput>
                      <input
                        type="text"
                        formControlName="nomProduit"
                        [placeholder]="'invoices.purchase.free_designation_placeholder' | translate"
                        [attr.aria-label]="'invoices.purchase.col_product' | translate"
                        [attr.aria-invalid]="freeLineDesignationError(i) ? 'true' : null" />
                      <small class="pi-line-error" *ngIf="freeLineDesignationError(i) as error" role="alert">
                        {{ error }}
                      </small>
                    </ng-template>
                  </div>

                  <!-- QUANTITY -->
                  <div class="pi-cell pi-cell-qty" [class.has-error]="lineFieldError(i, 'quantite')">
                    <label class="pi-mobile-label">{{ 'invoices.purchase.col_qty' | translate }}</label>
                    <input
                      type="number"
                      formControlName="quantite"
                      min="1"
                      step="1"
                      class="tabular"
                      placeholder="1"
                      [attr.aria-label]="'invoices.purchase.col_qty' | translate"
                      [attr.aria-invalid]="lineFieldError(i, 'quantite') ? 'true' : null"
                      [attr.aria-describedby]="lineFieldError(i, 'quantite') ? lineFieldErrorId(i, 'quantite') : null" />
                    <small class="pi-line-error" *ngIf="lineFieldError(i, 'quantite') as error" role="alert"
                      [id]="lineFieldErrorId(i, 'quantite')">{{ error }}</small>
                  </div>

                  <!-- UNIT + CONVERSION FACTOR -->
                  <div class="pi-cell pi-cell-unit">
                    <label class="pi-mobile-label">{{ 'invoices.purchase.col_unit' | translate }}</label>
                    <ng-container *ngIf="!line.get('isFreeLine')?.value; else freeUnitInput">
                      <app-unit-selector
                        [product]="line.get('product')?.value"
                        [allowedUnits]="line.get('allowedUnits')?.value"
                        [selectedUnit]="line.get('unit')?.value"
                        [error]="line.get('unitLoadError')?.value ? ('invoices.purchase.units_unavailable' | translate) : null"
                        [errorId]="lineUnitErrorId(i)"
                        [disabled]="!!line.get('hierarchyLoading')?.value || !line.get('allowedUnits')?.value?.length"
                        [placeholder]="'invoices.purchase.unit_placeholder' | translate"
                        (selectedUnitChange)="onUnitSelected(i, $event)">
                      </app-unit-selector>
                      <small class="pi-conversion-hint" *ngIf="conversionHint(i) as conv">
                        {{ conv }}
                      </small>
                    </ng-container>
                    <ng-template #freeUnitInput>
                      <select formControlName="unit" [attr.aria-label]="'invoices.purchase.col_unit' | translate">
                        <option *ngFor="let u of freeLineUnits" [value]="u">{{ u }}</option>
                      </select>
                    </ng-template>
                  </div>

                  <!-- UNIT PRICE HT -->
                  <div class="pi-cell pi-cell-price" [class.has-error]="lineFieldError(i, 'prixUnitaire')">
                    <label class="pi-mobile-label">{{ 'invoices.purchase.col_price' | translate }}</label>
                    <input
                      type="number"
                      formControlName="prixUnitaire"
                      min="0"
                      step="0.001"
                      class="tabular"
                      [placeholder]="'invoices.purchase.amount_unavailable' | translate"
                      (input)="onPriceInput(i, $event)"
                      [attr.aria-label]="'invoices.purchase.col_price' | translate"
                      [attr.aria-invalid]="lineFieldError(i, 'prixUnitaire') ? 'true' : null"
                      [attr.aria-describedby]="lineFieldError(i, 'prixUnitaire') ? lineFieldErrorId(i, 'prixUnitaire') : null" />
                    <small class="pi-line-error" *ngIf="lineFieldError(i, 'prixUnitaire') as error" role="alert"
                      [id]="lineFieldErrorId(i, 'prixUnitaire')">{{ error }}</small>
                  </div>

                  <!-- DISCOUNT % -->
                  <div class="pi-cell pi-cell-discount">
                    <label class="pi-mobile-label">{{ 'invoices.purchase.col_discount' | translate }}</label>
                    <div class="pi-suffix-input">
                      <input
                        type="number"
                        formControlName="remisePct"
                        min="0"
                        max="100"
                        step="0.5"
                        class="tabular"
                        [attr.aria-label]="'invoices.purchase.col_discount' | translate" />
                      <span>%</span>
                    </div>
                  </div>

                  <!-- VAT % -->
                  <div class="pi-cell pi-cell-vat">
                    <label class="pi-mobile-label">{{ 'invoices.purchase.col_vat' | translate }}</label>
                    <select formControlName="tauxTva" class="tabular" [attr.aria-label]="'invoices.purchase.col_vat' | translate">
                      <option *ngFor="let rate of vatRates" [ngValue]="rate">{{ rate }}%</option>
                    </select>
                  </div>

                  <!-- LINE TOTAL HT -->
                  <div class="pi-cell pi-cell-total tabular">
                    <label class="pi-mobile-label">{{ 'invoices.purchase.col_total' | translate }}</label>
                    <ng-container *ngIf="lineTotal(i) as amount; else unavailableLineTotal">
                      {{ amount | smpMoney }}
                    </ng-container>
                    <ng-template #unavailableLineTotal>
                      <span class="pi-muted-dash">—</span>
                    </ng-template>
                  </div>

                  <!-- REMOVE -->
                  <div class="pi-cell pi-cell-action">
                    <button
                      type="button"
                      class="pi-remove-btn"
                      [disabled]="getLignesArray().length <= 1"
                      (click)="removeLine(i)"
                      [attr.aria-label]="'invoices.purchase.remove_line' | translate"
                      [title]="'invoices.purchase.remove_line' | translate">
                      <smp-icon name="trash-2" size="xs" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <!-- 4. DOCUMENTS & OBSERVATIONS -->
          <section class="pi-card" aria-labelledby="pi-sec-docs">
            <header class="pi-card-head">
              <span class="pi-sec-badge" aria-hidden="true">4</span>
              <div class="pi-card-titles">
                <h2 id="pi-sec-docs">{{ 'invoices.purchase.section_docs' | translate }}</h2>
                <p>{{ 'invoices.purchase.section_docs_desc' | translate }}</p>
              </div>
            </header>

            <div class="pi-docs-grid">
              <div class="pi-upload-zone">
                <label class="pi-upload-drop" [class.has-file]="attachmentFile()" [class.has-error]="attachmentError()">
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                    (change)="onFileSelected($event)" />
                  <smp-icon name="upload" size="md" />
                  <span class="pi-upload-title">{{ 'invoices.purchase.upload_label' | translate }}</span>
                  <span class="pi-upload-hint">{{ 'invoices.purchase.upload_hint' | translate }}</span>
                </label>

                <div class="pi-file-chip" *ngIf="attachmentFile() as file">
                  <smp-icon name="file-text" size="sm" />
                  <div class="pi-file-meta">
                    <span class="pi-file-name">{{ file.name }}</span>
                    <span class="pi-file-size tabular">{{ formatFileSize(file.size) }}</span>
                  </div>
                  <button
                    type="button"
                    class="pi-file-remove"
                    (click)="removeAttachment()"
                    [attr.aria-label]="'invoices.purchase.upload_remove' | translate">
                    <smp-icon name="x" size="xs" />
                  </button>
                </div>

                <small class="pi-line-error" *ngIf="attachmentError() as err" role="alert">
                  {{ err }}
                </small>
              </div>

              <app-smp-field
                [label]="'invoices.purchase.notes_label' | translate"
                [hint]="'invoices.purchase.notes_hint' | translate">
                <textarea
                  formControlName="notes"
                  rows="4"
                  [placeholder]="'invoices.purchase.notes_placeholder' | translate"></textarea>
              </app-smp-field>
            </div>
          </section>
        </div>

        <!-- RIGHT STICKY SUMMARY COLUMN -->
        <aside class="pi-aside" aria-labelledby="pi-sec-summary">
          <section class="pi-card pi-summary-card">
            <header class="pi-summary-head">
              <div class="pi-head-left">
                <span class="pi-sec-badge" aria-hidden="true">3</span>
                <h2 id="pi-sec-summary">{{ 'invoices.purchase.section_summary' | translate }}</h2>
              </div>
              <span class="pi-status-pill compact">
                <span class="pi-status-dot" aria-hidden="true"></span>
                {{ 'invoices.purchase.status_draft' | translate }}
              </span>
            </header>

            <dl class="pi-summary-rows">
              <div class="pi-sum-row pi-sum-meta">
                <dt>{{ 'invoices.purchase.summary_lines' | translate }}</dt>
                <dd class="tabular">{{ getLignesArray().length }}</dd>
              </div>
              <div class="pi-sum-row">
                <dt>{{ 'invoices.purchase.total_ht_gross' | translate }}</dt>
                <dd class="tabular">
                  <ng-container *ngIf="totalGrossHT() as gross; else unavailableAmount">{{ gross | smpMoney }}</ng-container>
                </dd>
              </div>
              <div class="pi-sum-row" [class.pi-discount-active]="hasPositiveDiscount()">
                <dt>{{ 'invoices.purchase.total_discount' | translate }}</dt>
                <dd class="tabular">
                  <ng-container *ngIf="totalDiscount() as disc; else unavailableAmount">
                    <span *ngIf="disc.isPositive()">-</span>{{ disc | smpMoney }}
                  </ng-container>
                </dd>
              </div>
              <div class="pi-sum-row">
                <dt>{{ 'invoices.purchase.subtotal_ht' | translate }}</dt>
                <dd class="tabular">
                  <ng-container *ngIf="totalHT() as ht; else unavailableAmount">{{ ht | smpMoney }}</ng-container>
                </dd>
              </div>
              <div class="pi-sum-row">
                <dt>{{ 'invoices.purchase.total_vat' | translate }}</dt>
                <dd class="tabular">
                  <ng-container *ngIf="totalVAT() as vat; else unavailableAmount">{{ vat | smpMoney }}</ng-container>
                </dd>
              </div>
            </dl>

            <ng-template #unavailableAmount>
              <span class="pi-muted-dash">{{ 'invoices.purchase.amount_unavailable' | translate }}</span>
            </ng-template>

            <div class="pi-net-box">
              <span>{{ 'invoices.purchase.net_to_pay' | translate }}</span>
              <strong class="tabular">
                <ng-container *ngIf="netToPay() as net; else unavailableAmount">{{ net | smpMoney }}</ng-container>
              </strong>
            </div>

            <div class="pi-lifecycle-note">
              <smp-icon name="info" size="xs" />
              <span>{{ 'invoices.purchase.lifecycle_note' | translate }}</span>
            </div>

            <div class="pi-summary-actions">
              <button
                smpButton
                variant="primary"
                type="button"
                class="pi-btn-full"
                [disabled]="!canSubmit()"
                [loading]="saving() && saveMode() === 'validate'"
                (click)="save('validate')">
                <smp-icon name="check" size="xs" />
                {{ 'invoices.purchase.validate_invoice' | translate }}
              </button>

              <button
                smpButton
                variant="secondary"
                type="submit"
                class="pi-btn-full"
                [disabled]="!canSubmit()"
                [loading]="saving() && saveMode() === 'draft'">
                {{ 'invoices.purchase.save_draft' | translate }}
              </button>

              <button
                smpButton
                variant="ghost"
                type="button"
                class="pi-btn-full"
                [disabled]="saving()"
                (click)="onCancel()">
                {{ 'common.cancel' | translate }}
              </button>
            </div>

            <div class="pi-after-save-note">
              <smp-icon name="printer" size="xs" />
              <span>{{ 'invoices.purchase.preview_after_save' | translate }}</span>
            </div>
          </section>
        </aside>
      </form>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .pi-page { display: grid; gap: var(--smp-space-4); padding-block-end: var(--smp-space-6); }

    .pi-status-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 11px;
      border-radius: 6px;
      font-size: 0.78rem;
      font-weight: 700;
      letter-spacing: 0.01em;
      background: var(--smp-warning-soft, rgba(245, 158, 11, 0.14));
      color: var(--smp-warning-ink, #b45309);
      border: 1px solid rgba(245, 158, 11, 0.28);
      white-space: nowrap;
    }
    .pi-status-pill.compact { padding: 3px 8px; font-size: 0.72rem; }
    .pi-status-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }

    .pi-layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 336px;
      gap: var(--smp-space-4);
      align-items: start;
    }
    .pi-main { display: grid; gap: var(--smp-space-4); min-width: 0; }
    .pi-aside { position: sticky; top: 76px; }

    .pi-card {
      background: var(--smp-surface);
      border: 1px solid var(--smp-border);
      border-radius: 10px;
      padding: var(--smp-space-4);
      display: grid;
      gap: var(--smp-space-4);
      min-width: 0;
    }
    .pi-card-head { display: flex; align-items: flex-start; gap: 12px; }
    .pi-card-head-split { justify-content: space-between; flex-wrap: wrap; align-items: center; }
    .pi-head-left { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .pi-sec-badge {
      width: 26px;
      height: 26px;
      flex: 0 0 26px;
      display: grid;
      place-items: center;
      border-radius: 7px;
      background: var(--smp-primary-soft);
      color: var(--smp-primary);
      font-size: 0.78rem;
      font-weight: 800;
    }
    .pi-card-titles h2 { margin: 0; font-size: 0.98rem; font-weight: 700; color: var(--smp-text); }
    .pi-card-titles p { margin: 2px 0 0; font-size: 0.82rem; color: var(--smp-muted); line-height: 1.4; }

    /* Section 1: General Info */
    .pi-general-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: var(--smp-space-3);
      align-items: start;
    }
    .pi-col-span-full { grid-column: 1 / -1; }
    .pi-supplier-wrap { min-width: 0; }
    .pi-input-status-wrap { position: relative; display: flex; align-items: center; }
    .pi-input-status-wrap input { padding-inline-end: 34px; width: 100%; }
    .pi-inline-status {
      position: absolute;
      inset-inline-end: 10px;
      display: inline-flex;
      pointer-events: none;
    }
    .pi-inline-status.checking { color: var(--smp-muted); animation: pi-spin 1s linear infinite; }
    .pi-inline-status.ok { color: var(--smp-success, #16a34a); }
    .pi-inline-status.error { color: var(--smp-danger); }
    @keyframes pi-spin { to { transform: rotate(360deg); } }

    .pi-check-feedback { display: block; margin-top: 4px; font-size: 0.74rem; font-weight: 600; }
    .pi-check-feedback.ok { color: var(--smp-success, #16a34a); }
    .pi-check-feedback.checking { color: var(--smp-muted); }

    .pi-info-strip {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 8px;
      background: var(--smp-surface-soft);
      border: 1px solid var(--smp-border);
      color: var(--smp-muted);
      font-size: 0.8rem;
      line-height: 1.45;
    }
    .pi-info-strip smp-icon { flex: 0 0 auto; color: var(--smp-primary); margin-top: 1px; }
    .pi-info-strip strong { color: var(--smp-text); margin-inline-end: 6px; }
    .pi-info-strip a { color: var(--smp-primary); font-weight: 600; text-decoration: none; margin-inline-start: 4px; }
    .pi-info-strip a:hover { text-decoration: underline; }

    /* Section 2: Lines */
    .pi-line-actions { display: flex; flex-wrap: wrap; gap: 8px; }
    .pi-lines-table-wrap { display: grid; gap: 8px; min-width: 0; }
    .pi-line-head,
    .pi-line-row {
      display: grid;
      grid-template-columns: minmax(190px, 2.2fr) 74px minmax(116px, 1fr) minmax(104px, 0.9fr) 76px 76px minmax(98px, 0.9fr) 36px;
      gap: 8px;
      align-items: start;
    }
    .pi-line-head {
      padding: 0 8px 8px;
      border-bottom: 1px solid var(--smp-border);
      font-size: 0.72rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      color: var(--smp-muted);
    }
    .pi-align-end { text-align: end; }
    .pi-lines-body { display: grid; gap: 10px; }
    .pi-line-row {
      padding: 10px 8px;
      border: 1px solid var(--smp-border);
      border-radius: 8px;
      background: var(--smp-surface-soft);
      transition: border-color 0.15s ease;
    }
    .pi-line-row:focus-within { border-color: var(--smp-primary); }
    .pi-line-row.pi-line-free { background: var(--smp-surface); border-style: dashed; }

    .pi-cell { min-width: 0; display: grid; gap: 4px; }
    .pi-line-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-bottom: 2px; }
    .pi-line-num { font-size: 0.72rem; font-weight: 700; color: var(--smp-muted); }
    .pi-line-kind {
      font-size: 0.68rem;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 4px;
      background: var(--smp-primary-soft);
      color: var(--smp-primary);
    }
    .pi-line-kind.free { background: var(--smp-surface-soft); color: var(--smp-muted); border: 1px solid var(--smp-border); }
    .pi-sku-tag {
      font-size: 0.7rem;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      color: var(--smp-muted);
    }

    .pi-cell input,
    .pi-cell select {
      width: 100%;
      min-width: 0;
      height: 38px;
      padding: 0 9px;
      border: 1px solid var(--smp-border);
      border-radius: 7px;
      background: var(--smp-surface);
      color: var(--smp-text);
      font-size: 0.85rem;
      font-weight: 600;
      box-sizing: border-box;
    }
    .pi-cell input:focus,
    .pi-cell select:focus {
      outline: none;
      border-color: var(--smp-primary);
      box-shadow: 0 0 0 3px var(--smp-primary-soft);
    }
    .pi-cell.has-error input {
      border-color: var(--smp-danger);
      box-shadow: 0 0 0 3px var(--smp-danger-soft);
    }
    .pi-suffix-input { position: relative; }
    .pi-suffix-input input { padding-inline-end: 22px; }
    .pi-suffix-input span {
      position: absolute;
      inset-inline-end: 8px;
      top: 50%;
      transform: translateY(-50%);
      font-size: 0.76rem;
      color: var(--smp-muted);
      pointer-events: none;
    }

    .pi-conversion-hint {
      font-size: 0.7rem;
      font-weight: 600;
      color: var(--smp-primary);
      line-height: 1.3;
    }
    .pi-line-notice { font-size: 0.72rem; color: var(--smp-muted); line-height: 1.35; }
    .pi-line-error { font-size: 0.72rem; color: var(--smp-danger); font-weight: 600; line-height: 1.3; }
    .pi-mobile-label { display: none; font-size: 0.7rem; font-weight: 700; color: var(--smp-muted); }

    .pi-cell-total {
      min-height: 38px;
      display: flex;
      align-items: center;
      justify-content: flex-end;
      font-size: 0.86rem;
      font-weight: 800;
      color: var(--smp-text);
      padding-inline: 2px;
    }
    .pi-muted-dash { color: var(--smp-muted); font-weight: 600; }

    .pi-cell-action { display: flex; align-items: center; justify-content: center; min-height: 38px; }
    .pi-remove-btn {
      width: 32px;
      height: 32px;
      display: grid;
      place-items: center;
      border-radius: 7px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--smp-muted);
      cursor: pointer;
    }
    .pi-remove-btn:hover:not(:disabled) {
      color: var(--smp-danger);
      background: var(--smp-danger-soft);
      border-color: rgba(239, 68, 68, 0.25);
    }
    .pi-remove-btn:disabled { opacity: 0.35; cursor: not-allowed; }

    /* Section 4: Docs & Notes */
    .pi-docs-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: var(--smp-space-4);
      align-items: start;
    }
    .pi-upload-zone { display: grid; gap: 8px; }
    .pi-upload-drop {
      position: relative;
      display: grid;
      justify-items: center;
      text-align: center;
      gap: 4px;
      padding: 18px 14px;
      border: 1.5px dashed var(--smp-border);
      border-radius: 8px;
      background: var(--smp-surface-soft);
      color: var(--smp-muted);
      cursor: pointer;
      transition: border-color 0.15s ease, background 0.15s ease;
    }
    .pi-upload-drop:hover { border-color: var(--smp-primary); color: var(--smp-text); }
    .pi-upload-drop.has-error { border-color: var(--smp-danger); }
    .pi-upload-drop input[type='file'] {
      position: absolute;
      inset: 0;
      opacity: 0;
      cursor: pointer;
    }
    .pi-upload-title { font-size: 0.85rem; font-weight: 700; color: var(--smp-text); }
    .pi-upload-hint { font-size: 0.74rem; color: var(--smp-muted); }

    .pi-file-chip {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 10px;
      border: 1px solid var(--smp-border);
      border-radius: 7px;
      background: var(--smp-surface);
      color: var(--smp-primary);
    }
    .pi-file-meta { flex: 1; min-width: 0; display: grid; }
    .pi-file-name {
      font-size: 0.82rem;
      font-weight: 600;
      color: var(--smp-text);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .pi-file-size { font-size: 0.72rem; color: var(--smp-muted); }
    .pi-file-remove {
      border: none;
      background: transparent;
      color: var(--smp-muted);
      cursor: pointer;
      padding: 4px;
      border-radius: 5px;
      display: grid;
      place-items: center;
    }
    .pi-file-remove:hover { background: var(--smp-danger-soft); color: var(--smp-danger); }

    textarea {
      width: 100%;
      padding: 10px 12px;
      border: 1px solid var(--smp-border);
      border-radius: 8px;
      background: var(--smp-surface-soft);
      color: var(--smp-text);
      font-family: inherit;
      font-size: 0.86rem;
      resize: vertical;
      box-sizing: border-box;
    }
    textarea:focus {
      outline: none;
      border-color: var(--smp-primary);
      box-shadow: 0 0 0 3px var(--smp-primary-soft);
    }

    /* Section 3: Summary Aside */
    .pi-summary-card { padding: var(--smp-space-4); gap: var(--smp-space-3); }
    .pi-summary-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--smp-border);
    }
    .pi-summary-head h2 { margin: 0; font-size: 0.96rem; font-weight: 700; color: var(--smp-text); }
    .pi-summary-rows { margin: 0; display: grid; gap: 10px; }
    .pi-sum-row { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; font-size: 0.86rem; }
    .pi-sum-row dt { color: var(--smp-muted); }
    .pi-sum-row dd { margin: 0; font-weight: 700; color: var(--smp-text); }
    .pi-sum-meta { font-size: 0.8rem; }
    .pi-discount-active dd { color: var(--smp-success, #16a34a); }

    .pi-net-box {
      padding: 14px;
      border-radius: 8px;
      background: var(--smp-primary-soft);
      border: 1px solid rgba(37, 99, 235, 0.22);
      display: grid;
      gap: 4px;
    }
    .pi-net-box span { font-size: 0.78rem; font-weight: 700; color: var(--smp-primary); text-transform: uppercase; letter-spacing: 0.03em; }
    .pi-net-box strong { font-size: 1.55rem; font-weight: 800; color: var(--smp-text); line-height: 1.15; }

    .pi-lifecycle-note,
    .pi-after-save-note {
      display: flex;
      align-items: flex-start;
      gap: 7px;
      font-size: 0.74rem;
      line-height: 1.4;
      color: var(--smp-muted);
    }
    .pi-lifecycle-note smp-icon,
    .pi-after-save-note smp-icon { flex: 0 0 auto; margin-top: 1px; }

    .pi-summary-actions { display: grid; gap: 8px; }
    .pi-btn-full { width: 100%; justify-content: center; }
    .tabular { font-variant-numeric: tabular-nums; }

    /* Responsive Breakpoints */
    @media (max-width: 1280px) {
      .pi-layout { grid-template-columns: minmax(0, 1fr) 310px; }
      .pi-line-head,
      .pi-line-row {
        grid-template-columns: minmax(160px, 2fr) 68px minmax(105px, 1fr) minmax(94px, 0.9fr) 70px 70px minmax(88px, 0.9fr) 34px;
      }
    }
    @media (max-width: 1160px) {
      .pi-layout { grid-template-columns: minmax(0, 1fr); }
      .pi-aside { position: static; }
    }
    @media (max-width: 900px) {
      .pi-general-grid { grid-template-columns: 1fr 1fr; }
      .pi-docs-grid { grid-template-columns: 1fr; }
      .pi-line-head { display: none; }
      .pi-line-row {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
        padding: 12px;
      }
      .pi-cell-product { grid-column: 1 / -1; }
      .pi-cell-total {
        grid-column: 1 / -1;
        justify-content: space-between;
        padding-top: 8px;
        border-top: 1px solid var(--smp-border);
      }
      .pi-cell-action { grid-column: 1 / -1; justify-content: flex-end; min-height: 0; }
      .pi-mobile-label { display: block; }
    }
    @media (max-width: 560px) {
      .pi-general-grid { grid-template-columns: 1fr; }
      .pi-card { padding: var(--smp-space-3); }
    }
  `],
})
export class PurchaseInvoiceCreatePage implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly invoiceRepo = inject(InvoiceRepository);
  private readonly productRepository = inject(ProductRepository);
  private readonly translate = inject(TranslateService);
  private readonly toast = inject(ToastService);

  readonly form: FormGroup;
  readonly saving = signal(false);
  readonly saveMode = signal<PurchaseSaveMode>('draft');
  readonly backendError = signal<CanonicalFormError | null>(null);
  readonly selectedSupplier = signal<SupplierSummary | null>(null);
  readonly duplicateState = signal<DuplicateCheckState>('idle');
  readonly duplicateInvoiceRef = signal('');
  readonly attachmentFile = signal<File | null>(null);
  readonly attachmentError = signal<string | null>(null);

  readonly vatRates = [0, 7, 13, 19];
  readonly freeLineUnits = ['PIECE', 'SERVICE', 'HEURE', 'FORFAIT', 'CARTON', 'PAQUET', 'KILOGRAMME', 'LITRE'];

  readonly invoiceNumberErrorId = 'purchase-invoice-number-error';
  readonly dateErrorId = 'purchase-invoice-date-error';
  readonly dueDateErrorId = 'purchase-invoice-due-date-error';

  private selectionSequence = 0;
  private readonly duplicateCheck$ = new Subject<{ supplierId: string; invoiceNumber: string }>();

  readonly globalErrors = computed(() => {
    const errors: string[] = [];
    const be = this.backendError();
    if (be && !be.field) {
      errors.push(this.translate.instant(be.messageKey));
    }
    if (this.duplicateState() === 'duplicate') {
      errors.push(this.translate.instant('invoices.purchase.duplicate_number', { ref: this.duplicateInvoiceRef() }));
    }
    return errors;
  });

  readonly lignesArray = computed<FormArray>(() => this.form.get('lignes') as FormArray);

  constructor() {
    this.form = this.fb.group(
      {
        fournisseurId: [null as string | null, Validators.required],
        numeroFacture: ['', [Validators.required, Validators.maxLength(80)]],
        dateEmission: [this.todayIso(), Validators.required],
        dateEcheance: [''],
        notes: ['', Validators.maxLength(1000)],
        lignes: this.fb.array([]),
      },
      { validators: [dueDateAfterIssueValidator] },
    );
    this.addLine();
  }

  ngOnInit(): void {
    this.duplicateCheck$
      .pipe(
        debounceTime(350),
        distinctUntilChanged((a, b) => a.supplierId === b.supplierId && a.invoiceNumber === b.invoiceNumber),
        switchMap(({ supplierId, invoiceNumber }) => {
          const normalized = invoiceNumber.trim();
          if (!supplierId || !normalized) {
            this.duplicateState.set('idle');
            this.duplicateInvoiceRef.set('');
            return of(null);
          }
          this.duplicateState.set('checking');
          if (typeof this.invoiceRepo.listByQuery !== 'function') {
            return of(null);
          }
          return this.invoiceRepo.listByQuery({ page: 0, pageSize: 20, type: 'ACHAT', supplierId, search: normalized }).pipe(
            catchError(() => {
              this.duplicateState.set('error');
              return of(null);
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((page) => {
        if (!page) {
          if (this.duplicateState() === 'checking') {
            this.duplicateState.set('idle');
          }
          return;
        }
        const target = String(this.form.get('numeroFacture')?.value ?? '').trim().toLowerCase();
        const match = (page.content ?? []).find(
          (inv: InvoiceSummary) => String(inv.numeroFacture ?? '').trim().toLowerCase() === target,
        );
        if (match) {
          this.duplicateState.set('duplicate');
          this.duplicateInvoiceRef.set(match.numeroFacture ?? target);
        } else {
          this.duplicateState.set('ok');
          this.duplicateInvoiceRef.set('');
        }
      });

    this.form.get('numeroFacture')?.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.triggerDuplicateCheck());

    this.form.get('fournisseurId')?.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.triggerDuplicateCheck());
  }

  private triggerDuplicateCheck(): void {
    const supplierId = String(this.form.get('fournisseurId')?.value ?? '').trim();
    const invoiceNumber = String(this.form.get('numeroFacture')?.value ?? '').trim();
    if (!supplierId || !invoiceNumber) {
      this.duplicateState.set('idle');
      this.duplicateInvoiceRef.set('');
      return;
    }
    this.duplicateCheck$.next({ supplierId, invoiceNumber });
  }

  getLignesArray(): FormArray {
    return this.form.get('lignes') as FormArray;
  }

  fieldError(field: string): string | null {
    const be = this.backendError();
    if (be?.field === field) {
      return this.translate.instant(be.messageKey);
    }
    const ctrl = this.form.get(field);
    if (ctrl && ctrl.invalid && (ctrl.dirty || ctrl.touched)) {
      if (ctrl.hasError('required')) return this.translate.instant('form.error.required');
      if (ctrl.hasError('maxlength')) return this.translate.instant('form.error.invalid');
    }
    return null;
  }

  dueDateError(): string | null {
    const ctrl = this.form.get('dateEcheance');
    if ((ctrl?.dirty || ctrl?.touched) && this.form.hasError('dueDateBeforeIssue')) {
      return this.translate.instant('invoices.purchase.due_date_invalid');
    }
    return null;
  }

  freeLineDesignationError(index: number): string | null {
    const ctrl = this.getLignesArray().at(index)?.get('nomProduit');
    if (!ctrl || !ctrl.invalid || (!ctrl.dirty && !ctrl.touched)) return null;
    if (ctrl.hasError('required')) return this.translate.instant('form.error.required');
    return null;
  }

  lineFieldError(index: number, field: 'quantite' | 'prixUnitaire'): string | null {
    const control = this.getLignesArray().at(index)?.get(field);
    if (!control || !control.invalid || (!control.dirty && !control.touched)) return null;
    if (control.hasError('required')) {
      if (field === 'prixUnitaire' && this.getLignesArray().at(index).get('unit')?.value && !this.getLignesArray().at(index).get('isFreeLine')?.value) {
        return this.translate.instant('invoices.purchase.unit_price_missing');
      }
      return this.translate.instant('form.error.required');
    }
    if (control.hasError('min')) {
      return this.translate.instant(field === 'quantite' ? 'form.error.positive_required' : 'form.error.non_negative');
    }
    if (control.hasError('pattern')) return this.translate.instant('form.error.integer_required');
    return this.translate.instant('form.error.invalid');
  }

  lineFieldErrorId(index: number, field: 'quantite' | 'prixUnitaire'): string {
    return `purchase-line-${index}-${field}-error`;
  }

  lineUnitErrorId(index: number): string {
    return `purchase-line-${index}-unit-error`;
  }

  conversionHint(index: number): string | null {
    const line = this.getLignesArray().at(index);
    const hierarchy = line?.get('hierarchy')?.value as ProductUnitHierarchy | null;
    const selectedUnit = toUiUnit(line?.get('unit')?.value);
    if (!hierarchy || !selectedUnit) return null;
    const baseUnit = toUiUnit(hierarchy.baseUnit);
    if (!baseUnit || selectedUnit === baseUnit) return null;

    const directRule = (hierarchy.rules ?? []).find(
      (r) => toUiUnit(r.fromUnit) === selectedUnit && toUiUnit(r.toUnit) === baseUnit && Number(r.factor) > 0,
    );
    if (directRule) {
      return `1 ${selectedUnit} = ${directRule.factor} ${baseUnit}`;
    }
    return null;
  }

  // Exact MoneyDecimal line & invoice computations
  private calculateLineGross(line: AbstractControl): MoneyDecimal | null {
    const quantityControl = line.get('quantite');
    const priceControl = line.get('prixUnitaire');
    if (!quantityControl?.valid || !priceControl?.valid) return null;

    const quantity = this.toExactDecimal(quantityControl.value);
    const exactPrice = line.get('prixUnitaireExact')?.value;
    const price = this.toExactDecimal(exactPrice ?? priceControl.value);
    if (!quantity || !price || !quantity.isPositive() || price.isNegative()) return null;

    return quantity.multiply(price);
  }

  private calculateLineDiscount(line: AbstractControl, gross: MoneyDecimal): MoneyDecimal {
    const rawPct = this.toExactDecimal(line.get('remisePct')?.value ?? 0);
    if (!rawPct || rawPct.isNegative() || rawPct.isZero()) return MoneyDecimal.ZERO;
    const clampedPct = rawPct.gt(HUNDRED) ? HUNDRED : rawPct;
    return gross.multiply(clampedPct).divide(HUNDRED, 3, 'HALF_UP');
  }

  private calculateLineTotal(line: AbstractControl): MoneyDecimal | null {
    const gross = this.calculateLineGross(line);
    if (gross == null) return null;
    const discount = this.calculateLineDiscount(line, gross);
    if (discount.isZero()) return gross;
    return gross.subtract(discount);
  }

  private calculateLineVat(line: AbstractControl, netHt: MoneyDecimal): MoneyDecimal {
    const rate = this.toExactDecimal(line.get('tauxTva')?.value ?? 0);
    if (!rate || rate.isNegative() || rate.isZero()) return MoneyDecimal.ZERO;
    return netHt.multiply(rate).divide(HUNDRED, 3, 'HALF_UP');
  }

  lineTotal(index: number): MoneyDecimal | null {
    const line = this.getLignesArray().at(index);
    return line ? this.calculateLineTotal(line) : null;
  }

  totalGrossHT(): MoneyDecimal | null {
    const lignes = this.getLignesArray();
    if (!lignes.length) return null;
    let total = MoneyDecimal.ZERO;
    for (const line of lignes.controls) {
      const gross = this.calculateLineGross(line);
      if (gross == null) return null;
      total = total.add(gross);
    }
    return total;
  }

  totalDiscount(): MoneyDecimal | null {
    const lignes = this.getLignesArray();
    if (!lignes.length) return null;
    let total = MoneyDecimal.ZERO;
    for (const line of lignes.controls) {
      const gross = this.calculateLineGross(line);
      if (gross == null) return null;
      total = total.add(this.calculateLineDiscount(line, gross));
    }
    return total;
  }

  hasPositiveDiscount(): boolean {
    const disc = this.totalDiscount();
    return disc != null && disc.isPositive();
  }

  totalHT(): MoneyDecimal | null {
    const lignes = this.getLignesArray();
    if (!lignes.length) return null;

    let total = MoneyDecimal.ZERO;
    for (const line of lignes.controls) {
      const lineTotal = this.calculateLineTotal(line);
      if (lineTotal == null) return null;
      total = total.add(lineTotal);
    }
    return total;
  }

  totalVAT(): MoneyDecimal | null {
    const lignes = this.getLignesArray();
    if (!lignes.length) return null;
    let total = MoneyDecimal.ZERO;
    for (const line of lignes.controls) {
      const net = this.calculateLineTotal(line);
      if (net == null) return null;
      total = total.add(this.calculateLineVat(line, net));
    }
    return total;
  }

  netToPay(): MoneyDecimal | null {
    const ht = this.totalHT();
    const vat = this.totalVAT();
    if (ht == null || vat == null) return null;
    return ht.add(vat);
  }

  onPriceInput(index: number, event: Event): void {
    const line = this.getLignesArray().at(index);
    const rawValue = (event.target as HTMLInputElement | null)?.value;
    const exactControl = line?.get('prixUnitaireExact');
    if (!exactControl) return;
    if (rawValue == null || rawValue.trim() === '') {
      exactControl.setValue(null, { emitEvent: false });
      return;
    }
    try {
      exactControl.setValue(MoneyDecimal.fromString(rawValue).toString(), { emitEvent: false });
    } catch {
      exactControl.setValue(null, { emitEvent: false });
    }
  }

  private toExactDecimal(value: unknown): MoneyDecimal | null {
    if (value == null || value === '') return null;
    try {
      if (typeof value === 'number') return MoneyDecimal.fromNumber(value);
      if (typeof value === 'string') return MoneyDecimal.fromString(value);
    } catch {
      return null;
    }
    return null;
  }

  addLine(): void {
    this.getLignesArray().push(this.createLineGroup(false));
  }

  addFreeLine(): void {
    this.getLignesArray().push(this.createLineGroup(true));
  }

  private createLineGroup(isFreeLine: boolean): FormGroup {
    const discountValidators: ValidatorFn[] = [Validators.min(0), Validators.max(100)];
    return this.fb.group({
      isFreeLine: [isFreeLine],
      productId: ['', isFreeLine ? [] : Validators.required],
      nomProduit: ['', isFreeLine ? [Validators.required, Validators.maxLength(160)] : []],
      unit: [isFreeLine ? 'PIECE' : '', Validators.required],
      quantite: [isFreeLine ? 1 : null, [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)]],
      prixUnitaire: [null, [Validators.required, Validators.min(0)]],
      prixUnitaireExact: [null as string | null],
      remisePct: [0, discountValidators],
      tauxTva: [19],
      localisation: [''],
      product: [null as ProductSummary | null],
      hierarchy: [null as ProductUnitHierarchy | null],
      allowedUnits: [[] as string[]],
      hierarchyLoading: [false],
      unitLoadError: [false],
      productChanged: [false],
      productSelectionToken: [''],
    });
  }

  private purchasePriceForUnit(
    hierarchy: ProductUnitHierarchy | null,
    unit: string,
  ): { amount: number | null; exact: string | null } {
    if (!hierarchy || !unit) return { amount: null, exact: null };
    const prices = hierarchy.purchasePrices ?? {};
    const exactPrices = hierarchy.purchasePricesExact ?? {};
    const key = [...new Set([...Object.keys(prices), ...Object.keys(exactPrices)])]
      .find((candidate) => toUiUnit(candidate) === toUiUnit(unit));
    if (!key) return { amount: null, exact: null };

    const exactValue = exactPrices[key];
    if (exactValue != null) {
      try {
        const exact = MoneyDecimal.fromString(exactValue);
        if (exact.isNegative()) return { amount: null, exact: null };
        const amount = Number(exact.toString());
        return Number.isFinite(amount) ? { amount, exact: exact.toString() } : { amount: null, exact: null };
      } catch {
        return { amount: null, exact: null };
      }
    }

    const amount = prices[key];
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) {
      return { amount: null, exact: null };
    }
    try {
      return { amount, exact: MoneyDecimal.fromNumber(amount).toString() };
    } catch {
      return { amount: null, exact: null };
    }
  }

  removeLine(index: number): void {
    if (this.getLignesArray().length > 1) {
      this.getLignesArray().removeAt(index);
    }
  }

  onProductSelected(index: number, product: ProductSummary): void {
    const ctrl = this.getLignesArray().at(index);
    const previousId = ctrl.get('productId')?.value as string;
    const selectionToken = String(++this.selectionSequence);
    ctrl.patchValue({
      isFreeLine: false,
      productId: product.id,
      nomProduit: product.designation ?? product.sku ?? '',
      unit: '',
      prixUnitaire: null,
      prixUnitaireExact: null,
      quantite: null,
      product,
      hierarchy: null,
      allowedUnits: [],
      hierarchyLoading: true,
      unitLoadError: false,
      productChanged: !!previousId && previousId !== product.id,
      productSelectionToken: selectionToken,
    });
    ctrl.get('unit')?.updateValueAndValidity();
    ctrl.get('prixUnitaire')?.updateValueAndValidity();
    const cached = product.unitHierarchy?.availableUnits?.length ? product.unitHierarchy : null;
    const requestedId = product.id;
    (cached ? of(cached) : this.productRepository.getUnitHierarchy(requestedId))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (hierarchy) => this.applyProductHierarchy(index, requestedId, selectionToken, hierarchy),
        error: () => this.applyProductHierarchy(index, requestedId, selectionToken, null),
      });
  }

  onUnitSelected(index: number, unit: string): void {
    const line = this.getLignesArray().at(index);
    const allowed = (line.get('allowedUnits')?.value ?? []) as string[];
    const normalized = toUiUnit(unit);
    if (!allowed.includes(normalized)) return;
    const hierarchy = line.get('hierarchy')?.value as ProductUnitHierarchy | null;
    const purchasePrice = this.purchasePriceForUnit(hierarchy, normalized);
    line.patchValue({
      unit: normalized,
      prixUnitaire: purchasePrice.amount,
      prixUnitaireExact: purchasePrice.exact,
    });
    line.get('prixUnitaire')?.updateValueAndValidity();
  }

  private applyProductHierarchy(index: number, requestedId: string, selectionToken: string, hierarchy: ProductUnitHierarchy | null): void {
    const line = this.getLignesArray().at(index);
    if (!line || line.get('productId')?.value !== requestedId
      || line.get('productSelectionToken')?.value !== selectionToken) return;
    const allowedUnits = [...new Set((hierarchy?.availableUnits ?? []).filter(Boolean).map(toUiUnit))];
    const baseUnit = toUiUnit(hierarchy?.baseUnit ?? '');
    const unit = allowedUnits.includes(baseUnit) ? baseUnit : allowedUnits[0] ?? '';
    const purchasePrice = this.purchasePriceForUnit(hierarchy, unit);
    line.patchValue({
      hierarchy,
      allowedUnits,
      unit,
      prixUnitaire: purchasePrice.amount,
      prixUnitaireExact: purchasePrice.exact,
      hierarchyLoading: false,
      unitLoadError: !hierarchy || allowedUnits.length === 0,
    });
    line.get('unit')?.updateValueAndValidity();
    line.get('prixUnitaire')?.updateValueAndValidity();
  }

  onSupplierChanged(supplier: SupplierSummary | null): void {
    this.selectedSupplier.set(supplier);
    this.triggerDuplicateCheck();
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    this.attachmentError.set(null);
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    const hasValidExt = ALLOWED_ATTACHMENT_EXTS.some((ext) => lowerName.endsWith(ext));
    if (!ALLOWED_ATTACHMENT_TYPES.has(file.type) && !hasValidExt) {
      this.attachmentFile.set(null);
      this.attachmentError.set(this.translate.instant('invoices.purchase.upload_invalid_type'));
      if (input) input.value = '';
      return;
    }

    if (file.size > MAX_ATTACHMENT_BYTES) {
      this.attachmentFile.set(null);
      this.attachmentError.set(this.translate.instant('invoices.purchase.upload_too_large'));
      if (input) input.value = '';
      return;
    }

    this.attachmentFile.set(file);
  }

  removeAttachment(): void {
    this.attachmentFile.set(null);
    this.attachmentError.set(null);
  }

  formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  isValid(): boolean {
    const lines = this.getLignesArray().controls;
    const linesMatchAllowList = lines.length > 0 && lines.every((line) => {
      if (line.get('isFreeLine')?.value) {
        return Boolean(String(line.get('nomProduit')?.value ?? '').trim())
          && Boolean(String(line.get('unit')?.value ?? '').trim());
      }
      const allowedUnits = (line.get('allowedUnits')?.value ?? []) as string[];
      const selectedUnit = toUiUnit(line.get('unit')?.value);
      return !line.get('hierarchyLoading')?.value
        && !line.get('unitLoadError')?.value
        && allowedUnits.includes(selectedUnit)
        && line.get('hierarchy')?.value != null;
    });
    return this.form.valid
      && linesMatchAllowList
      && this.duplicateState() !== 'duplicate'
      && !this.saving();
  }

  canSubmit(): boolean {
    return this.isValid() && this.duplicateState() !== 'checking';
  }

  onCancel(): void {
    void this.router.navigate(['/app/invoices/documents'], { queryParams: { tab: 'purchases' } });
  }

  submit(): void {
    this.save('draft');
  }

  save(mode: PurchaseSaveMode): void {
    if (!this.canSubmit()) {
      this.form.markAllAsTouched();
      focusFirstError();
      return;
    }

    this.saving.set(true);
    this.saveMode.set(mode);
    this.backendError.set(null);

    const formValue = this.form.value;
    const supplier = this.selectedSupplier();
    const lines = this.getLignesArray().controls.map((lineCtrl): InvoiceLineRequest => {
      const raw = lineCtrl.value;
      const isFreeLine = Boolean(raw.isFreeLine);
      const lineNet = this.calculateLineTotal(lineCtrl);
      const exactUnitPrice = raw.prixUnitaireExact ?? raw.prixUnitaire;
      return {
        produitId: isFreeLine ? undefined : raw.productId,
        nomProduit: String(raw.nomProduit || '').trim(),
        horsStock: isFreeLine ? true : undefined,
        quantite: Number(raw.quantite),
        unite: String(raw.unit || 'PIECE'),
        localisation: raw.localisation || undefined,
        prixUnitaire: exactUnitPrice != null ? Number(exactUnitPrice) : Number(raw.prixUnitaire),
        sousTotal: lineNet != null ? Number(lineNet.toFixed(3)) : undefined,
      };
    });

    const totalHt = this.totalHT();
    const totalVat = this.totalVAT();
    const netTtc = this.netToPay();

    const request: InvoiceCreateRequest = {
      typeFacture: 'ACHAT',
      numeroFacture: String(formValue.numeroFacture || '').trim(),
      dateEmission: formValue.dateEmission,
      fournisseurId: formValue.fournisseurId,
      fournisseur: supplier?.name ?? null,
      lignes: lines,
      montantHT: totalHt != null ? Number(totalHt.toFixed(3)) : undefined,
      tva: totalVat != null ? Number(totalVat.toFixed(3)) : undefined,
      montantTTC: netTtc != null ? Number(netTtc.toFixed(3)) : undefined,
      creationEnAttente: true,
    };

    const fileToUpload = this.attachmentFile();

    this.invoiceRepo.create(request).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (created) => {
        const afterUpload = () => {
          if (mode === 'validate') {
            this.invoiceRepo.validate(created.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
              next: () => {
                this.saving.set(false);
                this.toast.success(this.translate.instant('invoices.purchase.validate_success'));
                void this.router.navigate(['/app/invoices/documents', created.id]);
              },
              error: () => {
                this.saving.set(false);
                this.toast.warning(this.translate.instant('invoices.purchase.validate_after_create_failed'));
                void this.router.navigate(['/app/invoices/documents', created.id]);
              },
            });
            return;
          }
          this.saving.set(false);
          this.toast.success(this.translate.instant('invoices.purchase.create_success'));
          void this.router.navigate(['/app/invoices/documents', created.id]);
        };

        if (fileToUpload && typeof this.invoiceRepo.uploadDocument === 'function') {
          this.invoiceRepo.uploadDocument(created.id, fileToUpload).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: () => afterUpload(),
            error: () => {
              this.toast.warning(this.translate.instant('invoices.purchase.upload_failed_kept_invoice'));
              afterUpload();
            },
          });
        } else {
          afterUpload();
        }
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.backendError.set(mapBackendError(err, 'invoices.purchase.create_error'));
        const msg = this.backendError()
          ? this.translate.instant(this.backendError()!.messageKey)
          : this.translate.instant('invoices.purchase.create_error');
        this.toast.error(msg);
        focusFirstError();
      },
    });
  }

  readonly trackByIndex = (i: number) => i;

  private todayIso(): string {
    return new Date().toISOString().slice(0, 10);
  }
}
