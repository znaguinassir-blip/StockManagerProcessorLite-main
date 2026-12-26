import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { BackendHealthService } from '../../../core/services/backend-health.service';
import { LocalConfigService } from '../../../core/services/local-config.service';
import { APP_VERSION } from '../../../core/config/version';
import { EntryControlsComponent } from '../../../shared/ui/entry-controls.component';
import { SmpButtonComponent } from '../../../shared/ui/smp-button.component';

const WELCOME_INTENT_KEY = 'smp.welcome.intent.v1';

@Component({
  selector: 'app-welcome',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, RouterLink, TranslatePipe, EntryControlsComponent, SmpButtonComponent],
  template: `
    <div class="entry-shell">
      <header class="entry-topbar">
        <a class="brand-link" routerLink="/welcome">
          <img src="assets/icone_512.webp" alt="SMP Lite" class="brand-mark" />
          <span class="brand-name">SMP Lite</span>
        </a>
        <div class="topbar-end">
          <app-entry-controls />
        </div>
      </header>

      <main class="welcome-main">
        <section class="welcome-hero">
          <div class="hero-copy">
            <p class="hero-kicker">
              <span>{{ 'welcome.tagline' | translate }}</span>
              <ng-container *ngIf="companyName()">
                <span aria-hidden="true">·</span>
                <span>{{ companyName() }}</span>
              </ng-container>
              <ng-container *ngIf="isPreviewMode()">
                <span aria-hidden="true">·</span>
                <span>{{ 'entry.preview_badge' | translate }}</span>
              </ng-container>
            </p>

            <h1>{{ 'welcome.intro_title' | translate }}</h1>
            <p class="hero-desc">{{ 'welcome.intro_desc' | translate }}</p>

            <div class="cta-row">
              <button
                *ngIf="needsSetup(); else configuredAction"
                smpButton
                variant="primary"
                size="lg"
                type="button"
                (click)="startNewInstall()"
              >
                <span>{{ 'welcome.btn_new_install' | translate }}</span>
                <svg class="arrow-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16" aria-hidden="true">
                  <path d="M4 10h12M11 5l5 5-5 5" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </button>

              <ng-template #configuredAction>
                <button
                  smpButton
                  variant="primary"
                  size="lg"
                  type="button"
                  (click)="continueToLogin()"
                >
                  <span>{{ 'welcome.btn_continue' | translate }}</span>
                  <svg class="arrow-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16" aria-hidden="true">
                    <path d="M4 10h12M11 5l5 5-5 5" stroke-linecap="round" stroke-linejoin="round"/>
                  </svg>
                </button>
              </ng-template>

              <a class="privacy-inline-link" routerLink="/privacy-consent" [queryParams]="{ returnUrl: '/welcome' }">
                {{ 'entry.privacy_link' | translate }}
              </a>
            </div>

            <p class="meta-note">
              <span>{{ needsSetup() ? ('welcome.first_install_note' | translate) : ('entry.local_mode' | translate) }}</span>
              <span aria-hidden="true">·</span>
              <span>{{ 'entry.version_label' | translate }} {{ version }}</span>
            </p>
          </div>

          <aside class="capabilities-panel" [attr.aria-label]="'entry.pillars_aria' | translate">
            <div class="capability-row">
              <span class="cap-index">01</span>
              <div class="cap-body">
                <h2>{{ 'entry.pillar_commercial_title' | translate }}</h2>
                <p>{{ 'entry.pillar_commercial_desc' | translate }}</p>
              </div>
            </div>
            <div class="capability-row">
              <span class="cap-index">02</span>
              <div class="cap-body">
                <h2>{{ 'entry.pillar_stock_title' | translate }}</h2>
                <p>{{ 'entry.pillar_stock_desc' | translate }}</p>
              </div>
            </div>
            <div class="capability-row">
              <span class="cap-index">03</span>
              <div class="cap-body">
                <h2>{{ 'entry.pillar_sales_title' | translate }}</h2>
                <p>{{ 'entry.pillar_sales_desc' | translate }}</p>
              </div>
            </div>
            <div class="capability-row">
              <span class="cap-index">04</span>
              <div class="cap-body">
                <h2>{{ 'entry.pillar_purchases_title' | translate }}</h2>
                <p>{{ 'entry.pillar_purchases_desc' | translate }}</p>
              </div>
            </div>
          </aside>
        </section>
      </main>

      <footer class="entry-footer">
        <div class="footer-left">
          <span>{{ 'entry.brand_full' | translate }}</span>
          <span aria-hidden="true">·</span>
          <span>v{{ version }}</span>
        </div>
        <div class="footer-right">
          <a routerLink="/privacy-consent" [queryParams]="{ returnUrl: '/welcome' }">{{ 'entry.privacy_link' | translate }}</a>
        </div>
      </footer>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      min-height: 100dvh;
    }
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
    .brand-mark {
      width: 30px;
      height: 30px;
      object-fit: contain;
    }
    .brand-name {
      font-size: 1rem;
      font-weight: 700;
      letter-spacing: -0.02em;
    }
    .topbar-end {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-shrink: 0;
    }

    .welcome-main {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: clamp(28px, 5vw, 56px) clamp(20px, 4vw, 48px);
    }
    .welcome-hero {
      width: min(1160px, 100%);
      display: grid;
      grid-template-columns: 1.15fr 0.85fr;
      gap: clamp(32px, 5vw, 72px);
      align-items: center;
    }
    .hero-copy {
      display: flex;
      flex-direction: column;
      gap: 20px;
      min-width: 0;
    }
    .hero-kicker {
      margin: 0;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      font-size: 0.82rem;
      font-weight: 600;
      color: var(--smp-text-secondary);
    }
    .hero-copy h1 {
      margin: 0;
      font-size: clamp(2rem, 3.6vw, 3.1rem);
      font-weight: 700;
      line-height: 1.1;
      letter-spacing: -0.03em;
      color: var(--smp-text);
      text-wrap: balance;
      max-width: 18ch;
    }
    .hero-desc {
      margin: 0;
      font-size: 1rem;
      line-height: 1.65;
      color: var(--smp-text-secondary);
      max-width: 54ch;
    }
    .cta-row {
      display: flex;
      align-items: center;
      gap: 20px;
      flex-wrap: wrap;
      padding-top: 8px;
    }
    .arrow-icon {
      flex-shrink: 0;
      transition: transform 160ms cubic-bezier(0.16, 1, 0.3, 1);
    }
    :host-context(html[dir="rtl"]) .arrow-icon {
      transform: scaleX(-1);
    }
    button[smpButton]:hover .arrow-icon {
      transform: translateX(3px);
    }
    :host-context(html[dir="rtl"]) button[smpButton]:hover .arrow-icon {
      transform: scaleX(-1) translateX(3px);
    }
    .privacy-inline-link {
      font-size: 0.86rem;
      font-weight: 600;
      color: var(--smp-text-secondary);
      text-decoration: none;
      white-space: nowrap;
      border-bottom: 1px solid transparent;
      padding-bottom: 2px;
      transition: color 150ms ease, border-color 150ms ease;
    }
    .privacy-inline-link:hover {
      color: var(--smp-primary);
      border-bottom-color: var(--smp-primary);
    }
    .meta-note {
      margin: 4px 0 0;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      font-size: 0.8rem;
      color: var(--smp-text-tertiary);
      font-variant-numeric: tabular-nums;
    }

    .capabilities-panel {
      background: var(--smp-surface);
      border: 1px solid var(--smp-border);
      border-radius: 14px;
      padding: 8px 28px;
    }
    .capability-row {
      display: grid;
      grid-template-columns: 32px 1fr;
      gap: 14px;
      padding: 20px 0;
      border-bottom: 1px solid var(--smp-border-soft);
      align-items: start;
    }
    .capability-row:last-child {
      border-bottom: 0;
    }
    .cap-index {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-variant-numeric: tabular-nums;
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--smp-primary);
      padding-top: 3px;
    }
    .cap-body h2 {
      margin: 0 0 4px;
      font-size: 0.96rem;
      font-weight: 700;
      color: var(--smp-text);
      line-height: 1.3;
    }
    .cap-body p {
      margin: 0;
      font-size: 0.84rem;
      line-height: 1.5;
      color: var(--smp-text-secondary);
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
    .footer-left {
      display: flex;
      align-items: center;
      gap: 8px;
      white-space: nowrap;
    }
    .footer-right a {
      color: var(--smp-text-secondary);
      text-decoration: none;
      white-space: nowrap;
    }
    .footer-right a:hover {
      color: var(--smp-primary);
      text-decoration: underline;
    }

    @media (max-width: 960px) {
      .welcome-hero {
        grid-template-columns: 1fr;
        gap: 32px;
      }
      .hero-copy h1 { max-width: 24ch; }
    }
    @media (max-width: 560px) {
      .capabilities-panel { padding: 4px 20px; }
      .entry-footer { flex-direction: column; height: auto; padding: 14px 20px; }
    }
    @media (prefers-reduced-motion: reduce) {
      .arrow-icon, .privacy-inline-link { transition: none; }
    }
  `],
})
export class WelcomePage implements OnInit {
  readonly version = APP_VERSION;
  private readonly config = inject(LocalConfigService);
  private readonly health = inject(BackendHealthService);
  private readonly router = inject(Router);

  readonly isPreviewMode = this.health.previewMode;
  readonly companyName = computed(() => {
    const live = this.health.companyName();
    if (live) return live;
    try {
      return localStorage.getItem('smp.welcome.company') || '';
    } catch {
      return '';
    }
  });

  readonly needsSetup = computed(() => {
    const liveReq = this.health.setupRequired();
    if (liveReq !== null) return liveReq;
    return !this.config.hasConfig();
  });

  ngOnInit(): void {
    if (this.health.state() === 'UNKNOWN') {
      this.health.checkCurrent().subscribe();
    }
  }

  startNewInstall(): void {
    localStorage.setItem(WELCOME_INTENT_KEY, 'new-install');
    void this.router.navigate(['/setup']);
  }

  continueToLogin(): void {
    void this.router.navigate(['/login']);
  }
}
