import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { PrivacyPolicyLanguage, PrivacyPolicyService } from '../../../core/services/privacy-policy.service';
import { TranslationService } from '../../../core/services/translation.service';
import { APP_VERSION } from '../../../core/config/version';
import { EntryControlsComponent } from '../../../shared/ui/entry-controls.component';
import { SmpButtonComponent } from '../../../shared/ui/smp-button.component';

@Component({
  selector: 'app-privacy-consent-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, RouterLink, TranslatePipe, EntryControlsComponent, SmpButtonComponent],
  template: `
    <div class="entry-shell">
      <header class="entry-topbar">
        <a class="brand-link" routerLink="/welcome">
          <img src="assets/icone_512.webp" alt="SMP Lite" class="brand-mark" />
          <span class="brand-name">SMP Lite</span>
        </a>
        <div class="topbar-end">
          <app-entry-controls (languageChange)="onLanguageChange($event)" />
        </div>
      </header>

      <main class="consent-main">
        <section class="consent-card" aria-labelledby="privacy-title">
          <div class="card-header">
            <p class="eyebrow">
              <span>{{ 'privacy.eyebrow' | translate }}</span>
              <span aria-hidden="true">·</span>
              <span>{{ 'privacy.revision' | translate }} {{ policy.revision() || '—' }}</span>
            </p>
            <h1 id="privacy-title">{{ 'privacy.title' | translate }}</h1>
            <p class="intro">{{ 'privacy.intro' | translate }}</p>
          </div>

          <div class="policy-content" [attr.dir]="language() === 'ar' ? 'rtl' : 'ltr'" tabindex="0" [attr.aria-label]="'privacy.policy_text_label' | translate">
            <pre *ngIf="policy.policyText(); else loading">{{ policy.policyText() }}</pre>
            <ng-template #loading>
              <p *ngIf="policy.loading(); else unavailable" role="status">{{ 'privacy.loading' | translate }}</p>
            </ng-template>
            <ng-template #unavailable>
              <p role="alert">{{ 'privacy.load_error' | translate }}</p>
            </ng-template>
          </div>

          <p class="error-message" *ngIf="errorMessage()" role="alert">{{ errorMessage() }}</p>

          <div class="consent-actions">
            <label class="acceptance">
              <input type="checkbox" [(ngModel)]="checked" [disabled]="policy.loading() || !policy.policyText()" />
              <span>{{ 'privacy.accept_checkbox' | translate }}</span>
            </label>

            <div class="buttons">
              <a smpButton variant="secondary" routerLink="/welcome">{{ 'entry.back_welcome' | translate }}</a>
              <button smpButton variant="primary" type="button" [disabled]="!canContinue()" (click)="continue()">
                {{ policy.accepted() ? ('privacy.continue' | translate) : ('privacy.accept_button' | translate) }}
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer class="entry-footer">
        <span>{{ 'entry.brand_full' | translate }} · v{{ version }}</span>
        <span>{{ 'entry.local_mode' | translate }}</span>
      </footer>
    </div>
  `,
  styles: [`
    :host { display: block; min-height: 100dvh; }
    .entry-shell {
      min-height: 100dvh;
      display: grid;
      grid-template-rows: auto 1fr auto;
      background: var(--smp-bg);
      color: var(--smp-text);
      font-family: var(--smp-font-family);
    }
    .entry-topbar {
      height: 64px;
      padding: 0 clamp(20px, 4vw, 48px);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 24px;
      border-bottom: 1px solid var(--smp-border);
      background: var(--smp-surface);
    }
    .brand-link {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      text-decoration: none;
      color: var(--smp-text);
      white-space: nowrap;
      flex-shrink: 0;
    }
    .brand-mark { width: 30px; height: 30px; object-fit: contain; }
    .brand-name { font-size: 1rem; font-weight: 700; letter-spacing: -0.02em; }
    .topbar-end { display: flex; align-items: center; gap: 12px; flex-shrink: 0; }

    .consent-main {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: clamp(24px, 4vw, 48px) clamp(20px, 4vw, 48px);
    }
    .consent-card {
      width: min(820px, 100%);
      display: flex;
      flex-direction: column;
      gap: 20px;
      padding: clamp(24px, 3.5vw, 36px);
      border: 1px solid var(--smp-border);
      border-radius: 14px;
      background: var(--smp-surface);
    }
    .card-header { display: flex; flex-direction: column; gap: 8px; }
    .eyebrow {
      margin: 0;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      font-size: 0.8rem;
      font-weight: 600;
      color: var(--smp-text-secondary);
      font-variant-numeric: tabular-nums;
    }
    h1 {
      margin: 0;
      font-size: clamp(1.35rem, 2.5vw, 1.85rem);
      font-weight: 700;
      letter-spacing: -0.025em;
      color: var(--smp-text);
    }
    .intro {
      margin: 0;
      font-size: 0.92rem;
      line-height: 1.55;
      color: var(--smp-text-secondary);
    }
    .policy-content {
      min-height: 190px;
      max-height: 44dvh;
      overflow: auto;
      border: 1px solid var(--smp-border);
      border-radius: 10px;
      padding: 18px 20px;
      background: var(--smp-surface-soft);
      color: var(--smp-text);
    }
    pre {
      margin: 0;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      font: inherit;
      font-size: 0.9rem;
      line-height: 1.65;
    }
    .consent-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 18px;
      flex-wrap: wrap;
      padding-top: 6px;
      border-top: 1px solid var(--smp-border-soft);
    }
    .acceptance {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 0.88rem;
      line-height: 1.45;
      cursor: pointer;
      color: var(--smp-text);
    }
    .acceptance input {
      width: 18px;
      height: 18px;
      accent-color: var(--smp-primary);
      flex-shrink: 0;
    }
    .buttons { display: flex; gap: 10px; flex-wrap: wrap; }
    .error-message {
      margin: 0;
      padding: 10px 12px;
      border: 1px solid var(--smp-danger-border);
      border-radius: 8px;
      background: var(--smp-danger-soft);
      color: var(--smp-danger);
      font-size: 0.84rem;
      font-weight: 600;
    }
    .entry-footer {
      height: 52px;
      padding: 0 clamp(20px, 4vw, 48px);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      border-top: 1px solid var(--smp-border);
      font-size: 0.78rem;
      color: var(--smp-text-tertiary);
      font-variant-numeric: tabular-nums;
    }
    @media (max-width: 640px) {
      .consent-actions, .buttons { width: 100%; }
      .buttons > * { flex: 1; }
      .entry-footer { flex-direction: column; height: auto; padding: 14px 20px; }
    }
  `],
})
export class PrivacyConsentPage {
  readonly version = APP_VERSION;
  readonly policy = inject(PrivacyPolicyService);
  readonly errorMessage = signal('');
  checked = false;

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly translations = inject(TranslationService);

  language = () => this.translations.getCurrentLanguage() as PrivacyPolicyLanguage;

  constructor() {
    void this.loadPolicy();
  }

  async loadPolicy(): Promise<void> {
    this.errorMessage.set('');
    try {
      await this.policy.load(this.language());
      this.checked = this.policy.accepted();
    } catch (error) {
      this.errorMessage.set(error instanceof Error ? error.message : String(error));
    }
  }

  onLanguageChange(language: string): void {
    if (language === 'fr' || language === 'en' || language === 'ar') {
      this.policy.setLanguage(language);
    }
  }

  canContinue(): boolean {
    return !this.policy.loading() && !!this.policy.policyText() && (this.policy.accepted() || this.checked);
  }

  async continue(): Promise<void> {
    if (!this.canContinue()) return;
    this.errorMessage.set('');
    try {
      if (!this.policy.accepted()) await this.policy.acceptCurrentRevision();
      await this.router.navigateByUrl(this.returnUrl());
    } catch (error) {
      this.errorMessage.set(error instanceof Error ? error.message : String(error));
    }
  }

  private returnUrl(): string {
    const value = this.route.snapshot.queryParamMap.get('returnUrl') ?? '/welcome';
    return value.startsWith('/') && !value.startsWith('//') ? value : '/welcome';
  }
}
