import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { PageHeaderComponent } from '@shared/ui/page-header.component';
import { ToastService } from '@core/services/toast.service';
import { InventorySessionStore } from '../../stores/inventory-session.store';
import { InventoryScope } from '../../models/inventory-scope.enum';
import { LocationSelectorComponent } from '@shared/business-selectors/location-selector/location-selector.component';
import { SmpButtonComponent } from '@shared/ui/smp-button.component';
import { SmpIconComponent } from '@shared/ui/smp-icon.component';
import { InventoryNavComponent } from '../../components/inventory-nav/inventory-nav.component';

@Component({
  selector: 'app-inventory-session-create',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule, FormsModule, RouterLink, TranslatePipe,
    PageHeaderComponent, LocationSelectorComponent,
    SmpButtonComponent, SmpIconComponent, InventoryNavComponent,
  ],
  template: `
    <app-page-header
      [title]="'inventory.session.create.title' | translate"
      [description]="'inventory.session.create.desc' | translate"
    >
      <a smpButton variant="secondary" routerLink="/app/stock/inventory">
        <smp-icon name="arrow-left" size="sm" [rtlFlip]="true" />
        {{ 'inventory.session.backToList' | translate }}
      </a>
    </app-page-header>

    <app-inventory-nav />

    <div class="create-layout">
      <div class="create-wizard">
        <nav class="wizard-progress" [attr.aria-label]="'common.progress' | translate">
          <p>{{ 'common.step_of' | translate: { current: currentStep() + 1, total: wizardSteps.length } }}</p>
          <ol class="wizard-steps">
            @for (step of wizardSteps; track step; let i = $index) {
              <li
                [class.active]="currentStep() === i"
                [class.completed]="currentStep() > i"
                [attr.aria-current]="currentStep() === i ? 'step' : null"
              >
                <span class="wizard-marker">{{ i + 1 }}</span>
                <span>{{ step | translate }}</span>
              </li>
            }
          </ol>
          <div
            class="wizard-meter"
            role="progressbar"
            [attr.aria-label]="'common.progress' | translate"
            [attr.aria-valuemin]="1"
            [attr.aria-valuemax]="wizardSteps.length"
            [attr.aria-valuenow]="currentStep() + 1"
            [attr.aria-valuetext]="'common.step_of' | translate: { current: currentStep() + 1, total: wizardSteps.length }"
          >
            <span [style.width.%]="((currentStep() + 1) / wizardSteps.length) * 100"></span>
          </div>
        </nav>

        @if (currentStep() === 0) {
          <section class="wizard-step">
            <div class="step-header">
              <h3>{{ 'inventory.session.create.scope_label' | translate }}</h3>
              <p>{{ 'inventory.session.create.scope_desc' | translate }}</p>
            </div>

            <div class="scope-cards" role="group" [attr.aria-label]="'inventory.session.create.scope_label' | translate">
              <button
                type="button"
                class="scope-card"
                [class.selected]="selectedScope === InventoryScope.FULL"
                [attr.aria-pressed]="selectedScope === InventoryScope.FULL"
                (click)="selectedScope = InventoryScope.FULL"
              >
                <span class="scope-icon">
                  <smp-icon name="warehouse" size="lg" />
                </span>
                <div class="scope-info">
                  <span class="scope-name">{{ 'inventory.session.create.scope_full' | translate }}</span>
                  <span class="scope-desc">{{ 'inventory.session.create.scope_full_desc' | translate }}</span>
                </div>
                <span class="scope-check" aria-hidden="true">
                  @if (selectedScope === InventoryScope.FULL) {
                    <smp-icon name="check-circle-2" size="md" />
                  }
                </span>
              </button>

              <button
                type="button"
                class="scope-card"
                [class.selected]="selectedScope === InventoryScope.LOCATION"
                [attr.aria-pressed]="selectedScope === InventoryScope.LOCATION"
                (click)="selectedScope = InventoryScope.LOCATION"
              >
                <span class="scope-icon">
                  <smp-icon name="map-pin" size="lg" />
                </span>
                <div class="scope-info">
                  <span class="scope-name">{{ 'inventory.session.create.scope_location' | translate }}</span>
                  <span class="scope-desc">{{ 'inventory.session.create.scope_location_desc' | translate }}</span>
                </div>
                <span class="scope-check" aria-hidden="true">
                  @if (selectedScope === InventoryScope.LOCATION) {
                    <smp-icon name="check-circle-2" size="md" />
                  }
                </span>
              </button>
            </div>
          </section>
        }

        @if (currentStep() === 1 && selectedScope === InventoryScope.LOCATION) {
          <section class="wizard-step">
            <div class="step-header">
              <h3>{{ 'inventory.session.create.location_label' | translate }}</h3>
              <p>{{ 'inventory.session.create.location_desc' | translate }}</p>
            </div>

            <div class="location-picker">
              <app-location-selector
                [selectedCode]="locationCode()"
                [selectedLabel]="locationLabel()"
                [placeholder]="'inventory.session.create.location_ph' | translate"
                (locationSelected)="onLocationSelected($event)"
              />
            </div>
          </section>
        }

        @if (currentStep() === summaryStep()) {
          <section class="wizard-step">
            <div class="step-header">
              <h3>{{ 'inventory.session.create.summary_scope' | translate }}</h3>
              <p>{{ 'inventory.session.rule_draft_hint' | translate }}</p>
            </div>

            <div class="summary-rows">
              <div class="summary-row">
                <span class="summary-label">{{ 'inventory.session.col_scope' | translate }}</span>
                <span class="summary-value">
                  {{ selectedScope === InventoryScope.FULL
                    ? ('inventory.session.create.scope_full' | translate)
                    : ('inventory.session.create.scope_location' | translate) }}
                </span>
              </div>
              @if (selectedScope === InventoryScope.LOCATION) {
                <div class="summary-row">
                  <span class="summary-label">{{ 'inventory.session.col_location' | translate }}</span>
                  <span class="summary-value">{{ locationLabel() || locationCode() }}</span>
                </div>
              }
            </div>

            <label class="notes-field">
              <span>{{ 'inventory.session.notes' | translate }}</span>
              <textarea
                rows="3"
                name="sessionNotes"
                class="notes-input"
                [(ngModel)]="notes"
                [placeholder]="'inventory.session.notes_ph' | translate"
              ></textarea>
            </label>
          </section>
        }

        <div class="form-actions">
          @if (currentStep() === 0) {
            <a smpButton variant="secondary" routerLink="/app/stock/inventory">
              {{ 'common.cancel' | translate }}
            </a>
          } @else {
            <button smpButton variant="secondary" type="button" (click)="previousStep()">
              <smp-icon name="arrow-left" size="xs" [rtlFlip]="true" />
              {{ 'common.back' | translate }}
            </button>
          }

          <span class="actions-spacer"></span>

          @if (currentStep() < summaryStep()) {
            <button smpButton variant="primary" type="button" [disabled]="!canAdvance()" (click)="nextStep()">
              {{ 'common.next' | translate }}
              <smp-icon name="arrow-right" size="xs" [rtlFlip]="true" />
            </button>
          } @else {
            <button
              smpButton
              variant="primary"
              type="button"
              [loading]="saving()"
              [disabled]="saving() || !canSubmit()"
              (click)="onSubmit()"
            >
              <smp-icon name="check" size="sm" />
              {{ saving() ? ('inventory.session.create.saving' | translate) : ('inventory.session.create.submit_btn' | translate) }}
            </button>
          }
        </div>
      </div>

      <aside class="aside-card">
        <div class="aside-head">
          <smp-icon name="info" size="sm" />
          <h3>{{ 'inventory.session.dashboard.lifecycle_title' | translate }}</h3>
        </div>
        <p class="aside-note">{{ 'inventory.session.rule_draft_hint' | translate }}</p>
        <p class="aside-note">{{ 'inventory.session.rule_no_direct_stock' | translate }}</p>
      </aside>
    </div>
  `,
  styles: [`
    :host { display: block; }

    .create-layout {
      display: grid;
      grid-template-columns: minmax(0, 680px) minmax(240px, 320px);
      gap: 16px;
      align-items: start;
    }

    .create-wizard {
      display: grid;
      gap: 14px;
    }

    .wizard-progress {
      display: grid;
      gap: 10px;
      padding: 14px 16px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
    }

    .wizard-progress > p {
      margin: 0;
      color: var(--smp-muted);
      font-size: 0.8rem;
      font-weight: 600;
    }

    .wizard-steps {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
      gap: 10px;
      list-style: none;
      margin: 0;
      padding: 0;
    }

    .wizard-steps li {
      display: flex;
      align-items: center;
      gap: 8px;
      padding-top: 8px;
      border-top: 2px solid var(--smp-border);
      color: var(--smp-muted);
      font-size: 0.8rem;
      line-height: 1.3;
    }

    .wizard-steps li.active,
    .wizard-steps li.completed {
      border-top-color: var(--smp-primary);
      color: var(--smp-text);
      font-weight: 600;
    }

    .wizard-marker {
      width: 22px;
      height: 22px;
      flex: 0 0 22px;
      display: grid;
      place-items: center;
      border: 1px solid currentColor;
      border-radius: 4px;
      font-size: 0.72rem;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }

    .wizard-steps li.active .wizard-marker {
      background: var(--smp-primary);
      border-color: var(--smp-primary);
      color: #fff;
    }

    .wizard-meter {
      height: 3px;
      overflow: hidden;
      border-radius: 2px;
      background: var(--smp-surface-soft);
    }

    .wizard-meter span {
      display: block;
      height: 100%;
      background: var(--smp-primary);
      transition: width 0.16s ease;
    }

    .wizard-step {
      padding: 18px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      display: grid;
      gap: 16px;
    }

    .step-header h3 {
      margin: 0;
      font-size: 1rem;
      font-weight: 600;
      color: var(--smp-text);
    }

    .step-header p {
      margin: 4px 0 0;
      font-size: 0.84rem;
      color: var(--smp-muted);
      line-height: 1.45;
    }

    .scope-cards {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }

    .scope-card {
      position: relative;
      display: flex;
      align-items: flex-start;
      gap: 12px;
      padding: 16px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      color: var(--smp-text);
      text-align: start;
      cursor: pointer;
      font: inherit;
      transition: border-color 0.14s ease, background 0.14s ease;
    }

    .scope-card:hover {
      border-color: var(--smp-primary);
      background: var(--smp-surface-soft);
    }

    .scope-card.selected {
      border-color: var(--smp-primary);
      background: var(--smp-primary-soft);
    }

    .scope-card:focus-visible {
      outline: 2px solid var(--smp-focus-ring, var(--smp-primary));
      outline-offset: 2px;
    }

    .scope-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 38px;
      height: 38px;
      border-radius: 6px;
      background: var(--smp-surface-soft);
      color: var(--smp-text-secondary);
      flex-shrink: 0;
    }

    .scope-card.selected .scope-icon {
      background: var(--smp-surface);
      color: var(--smp-primary);
    }

    .scope-info {
      flex: 1;
      min-width: 0;
      display: grid;
      gap: 4px;
    }

    .scope-name {
      font-weight: 600;
      font-size: 0.9rem;
      color: var(--smp-text);
    }

    .scope-desc {
      font-size: 0.8rem;
      color: var(--smp-muted);
      line-height: 1.4;
    }

    .scope-check {
      color: var(--smp-primary);
      flex-shrink: 0;
    }

    .summary-rows {
      border: 1px solid var(--smp-border);
      border-radius: 6px;
      overflow: hidden;
    }

    .summary-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding: 10px 14px;
      border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
      font-size: 0.86rem;
    }

    .summary-row:last-child { border-bottom: none; }
    .summary-label { color: var(--smp-muted); }
    .summary-value { font-weight: 600; color: var(--smp-text); }

    .notes-field {
      display: grid;
      gap: 6px;
      font-size: 0.82rem;
      font-weight: 500;
      color: var(--smp-text-secondary);
    }

    .notes-input {
      box-sizing: border-box;
      width: 100%;
      padding: 10px 12px;
      border: 1px solid var(--smp-border);
      border-radius: 6px;
      background: var(--smp-surface);
      color: var(--smp-text);
      font-family: inherit;
      font-size: 0.86rem;
      resize: vertical;
    }

    .notes-input:focus {
      outline: none;
      border-color: var(--smp-primary);
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--smp-primary) 20%, transparent);
    }

    .form-actions {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .actions-spacer { flex: 1; }

    .aside-card {
      padding: 16px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface-soft);
      display: grid;
      gap: 10px;
    }

    .aside-head {
      display: flex;
      align-items: center;
      gap: 8px;
      color: var(--smp-text);
    }

    .aside-head h3 {
      margin: 0;
      font-size: 0.88rem;
      font-weight: 600;
    }

    .aside-note {
      margin: 0;
      font-size: 0.82rem;
      line-height: 1.5;
      color: var(--smp-muted);
    }

    @media (max-width: 960px) {
      .create-layout { grid-template-columns: 1fr; }
    }

    @media (max-width: 600px) {
      .scope-cards { grid-template-columns: 1fr; }
    }
  `],
})
export class InventorySessionCreatePage {
  private readonly store = inject(InventorySessionStore);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly InventoryScope = InventoryScope;
  readonly saving = signal(false);
  readonly currentStep = signal(0);

  selectedScope: InventoryScope = InventoryScope.FULL;
  readonly locationCode = signal('');
  readonly locationLabel = signal('');
  notes = '';

  get wizardSteps(): string[] {
    return this.selectedScope === InventoryScope.LOCATION
      ? ['inventory.session.create.scope_label', 'inventory.session.create.location_label', 'inventory.session.create.summary_scope']
      : ['inventory.session.create.scope_label', 'inventory.session.create.summary_scope'];
  }

  summaryStep(): number {
    return this.selectedScope === InventoryScope.LOCATION ? 2 : 1;
  }

  canAdvance(): boolean {
    return !(this.currentStep() === 1 && this.selectedScope === InventoryScope.LOCATION && !this.locationCode().trim());
  }

  nextStep(): void {
    if (!this.canAdvance()) return;
    this.currentStep.set(this.currentStep() === 0 && this.selectedScope === InventoryScope.FULL ? 1 : this.currentStep() + 1);
  }

  previousStep(): void {
    if (this.currentStep() === this.summaryStep() && this.selectedScope === InventoryScope.LOCATION) {
      this.currentStep.set(1);
      return;
    }
    this.currentStep.set(0);
  }

  onLocationSelected(event: { code: string; label: string }): void {
    this.locationCode.set(event.code);
    this.locationLabel.set(event.label);
  }

  canSubmit(): boolean {
    if (this.selectedScope === InventoryScope.LOCATION && !this.locationCode().trim()) return false;
    return true;
  }

  onSubmit(): void {
    if (this.saving() || !this.canSubmit()) return;
    this.saving.set(true);
    const trimmedNotes = this.notes.trim();
    const payload = {
      scope: this.selectedScope,
      scopeLocationCode: this.selectedScope === InventoryScope.LOCATION ? this.locationCode().trim() : undefined,
      ...(trimmedNotes ? { notes: trimmedNotes } : {}),
    };
    this.store.create(payload).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (session) => {
        this.saving.set(false);
        this.toast.success(this.translate.instant('inventory.session.toast.created', { num: session.sessionNumber }));
        this.router.navigate(['/app/stock/inventory', session.id]);
      },
      error: () => {
        this.saving.set(false);
        this.toast.error(this.store.actionError() ?? this.translate.instant('inventory.session.toast.create_error'));
      },
    });
  }
}
