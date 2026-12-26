import { CommonModule } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  QueryList,
  ViewChildren,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { catchError, finalize, of } from 'rxjs';
import { AuthRepository } from '../../../core/repositories/auth.repository';
import { BackendHealthService } from '../../../core/services/backend-health.service';
import { TranslationService } from '../../../core/services/translation.service';
import { AuthSessionService } from '../../../core/services/auth-session.service';
import { APP_VERSION } from '../../../core/config/version';
import { EntryControlsComponent } from '../../../shared/ui/entry-controls.component';
import { SmpFieldComponent } from '../../../shared/ui/smp-field.component';
import { SmpPasswordFieldComponent } from '../../../shared/ui/smp-password-field.component';
import { SmpButtonComponent } from '../../../shared/ui/smp-button.component';

@Component({
  selector: 'app-login-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    TranslatePipe,
    EntryControlsComponent,
    SmpFieldComponent,
    SmpPasswordFieldComponent,
    SmpButtonComponent,
  ],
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

      <main class="login-main">
        <div class="login-layout">
          <section class="identity-panel">
            <p class="identity-kicker">
              <span>{{ 'entry.brand_full' | translate }}</span>
              <ng-container *ngIf="companyName()">
                <span aria-hidden="true">·</span>
                <span>{{ companyName() }}</span>
              </ng-container>
            </p>

            <h1>{{ 'auth.login.title' | translate }}</h1>
            <p class="identity-desc">{{ 'auth.login.description' | translate }}</p>

            <div class="identity-meta">
              <div class="meta-line">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" width="16" height="16" aria-hidden="true">
                  <rect x="3" y="4" width="18" height="16" rx="2"/>
                  <path d="M7 9h10M7 13h6"/>
                </svg>
                <span>{{ 'entry.local_mode' | translate }}</span>
              </div>
              <div class="meta-line">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" width="16" height="16" aria-hidden="true">
                  <path d="M12 2l7 4v6c0 5-3.5 9-7 10-3.5-1-7-5-7-10V6l7-4z"/>
                </svg>
                <span>{{ 'auth.login.session_note' | translate }}</span>
              </div>
            </div>

            <div class="preview-panel" *ngIf="isPreviewMode()">
              <p class="preview-title">{{ 'entry.preview_badge' | translate }}</p>
              <p class="preview-copy">{{ 'entry.preview_notice' | translate }}</p>
              <div class="preview-creds">
                <span class="preview-creds-label">{{ 'entry.preview_demo_title' | translate }}</span>
                <div class="cred-rows">
                  <code>{{ 'entry.preview_admin' | translate }}</code>
                  <code>{{ 'entry.preview_agent' | translate }}</code>
                </div>
              </div>
            </div>
          </section>

          <form class="login-card" (ngSubmit)="submit()" novalidate>
            <div class="card-head">
              <h2>{{ 'auth.login.heading' | translate }}</h2>
              <p>{{ 'auth.login.subtitle' | translate }}</p>
            </div>

            <p class="notice-expired" *ngIf="sessionExpired() && !error()" role="status">
              {{ 'entry.session_expired' | translate }}
            </p>

            <app-smp-field
              [label]="'auth.login.username_label' | translate"
              [required]="true"
              [error]="fieldError('username')"
            >
              <svg icon viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" width="16" height="16" aria-hidden="true">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
                <circle cx="12" cy="7" r="4"/>
              </svg>
              <input
                #usernameInput
                name="username"
                [(ngModel)]="username"
                (input)="clearFieldError('username')"
                autocomplete="username"
                [placeholder]="'auth.login.username_placeholder' | translate"
                [attr.aria-invalid]="fieldError('username') ? 'true' : null"
              />
            </app-smp-field>

            <app-smp-field
              [label]="'auth.login.password_label' | translate"
              [required]="true"
              [error]="fieldError('password')"
            >
              <svg icon viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" width="16" height="16" aria-hidden="true">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
                <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
              </svg>
              <app-smp-password-field
                name="password"
                [(ngModel)]="password"
                (input)="clearFieldError('password')"
                autocomplete="current-password"
              />
            </app-smp-field>

            <p class="error-msg" *ngIf="error()" role="alert">{{ error() }}</p>

            <button
              smpButton
              variant="primary"
              size="lg"
              type="submit"
              class="submit-btn"
              [disabled]="loading()"
              [loading]="loading()"
            >
              {{ loading() ? ('auth.login.logging_in' | translate) : ('auth.login.submit_btn' | translate) }}
            </button>

            <div class="card-links">
              <a routerLink="/welcome">{{ 'entry.back_welcome' | translate }}</a>
              <span aria-hidden="true">·</span>
              <a routerLink="/privacy-consent" [queryParams]="{ returnUrl: '/login' }">{{ 'entry.privacy_link' | translate }}</a>
            </div>
          </form>
        </div>
      </main>

      <footer class="entry-footer">
        <span>{{ 'entry.brand_full' | translate }} · v{{ version }}</span>
        <span *ngIf="companyName()">{{ companyName() }}</span>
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
    .brand-mark { width: 30px; height: 30px; object-fit: contain; }
    .brand-name { font-size: 1rem; font-weight: 700; letter-spacing: -0.02em; }
    .topbar-end { display: flex; align-items: center; gap: 12px; flex-shrink: 0; }

    .login-main {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: clamp(24px, 4vw, 52px) clamp(20px, 4vw, 48px);
    }
    .login-layout {
      width: min(1080px, 100%);
      display: grid;
      grid-template-columns: 1.05fr minmax(340px, 440px);
      gap: clamp(32px, 5vw, 72px);
      align-items: center;
    }
    .identity-panel {
      display: flex;
      flex-direction: column;
      gap: 18px;
      min-width: 0;
    }
    .identity-kicker {
      margin: 0;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      font-size: 0.82rem;
      font-weight: 600;
      color: var(--smp-text-secondary);
    }
    .identity-panel h1 {
      margin: 0;
      font-size: clamp(1.9rem, 3.2vw, 2.65rem);
      font-weight: 700;
      line-height: 1.12;
      letter-spacing: -0.03em;
      color: var(--smp-text);
      text-wrap: balance;
      max-width: 18ch;
    }
    .identity-desc {
      margin: 0;
      font-size: 0.96rem;
      line-height: 1.65;
      color: var(--smp-text-secondary);
      max-width: 48ch;
    }
    .identity-meta {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding-top: 4px;
    }
    .meta-line {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 0.85rem;
      color: var(--smp-text-secondary);
    }
    .meta-line svg { color: var(--smp-primary); flex-shrink: 0; }

    .preview-panel {
      margin-top: 6px;
      padding: 16px 18px;
      border: 1px solid var(--smp-warning-border);
      background: var(--smp-warning-soft);
      border-radius: 10px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .preview-title {
      margin: 0;
      font-size: 0.8rem;
      font-weight: 700;
      color: var(--smp-warning-text);
    }
    .preview-copy {
      margin: 0;
      font-size: 0.8rem;
      line-height: 1.45;
      color: var(--smp-text-secondary);
    }
    .preview-creds {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding-top: 4px;
      border-top: 1px solid color-mix(in srgb, var(--smp-warning-border) 55%, transparent);
    }
    .preview-creds-label {
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--smp-text-secondary);
    }
    .cred-rows {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
    }
    .cred-rows code {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.78rem;
      color: var(--smp-text);
    }

    .login-card {
      background: var(--smp-surface);
      border: 1px solid var(--smp-border);
      border-radius: 14px;
      padding: clamp(24px, 3vw, 34px);
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .card-head { display: flex; flex-direction: column; gap: 4px; }
    .card-head h2 {
      margin: 0;
      font-size: 1.4rem;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--smp-text);
    }
    .card-head p {
      margin: 0;
      font-size: 0.86rem;
      color: var(--smp-text-secondary);
    }
    .notice-expired {
      margin: 0;
      padding: 10px 12px;
      border: 1px solid var(--smp-warning-border);
      border-radius: 8px;
      background: var(--smp-warning-soft);
      color: var(--smp-warning-text);
      font-size: 0.84rem;
      font-weight: 600;
    }
    .error-msg {
      margin: 0;
      padding: 10px 12px;
      border: 1px solid var(--smp-danger-border);
      border-radius: 8px;
      background: var(--smp-danger-soft);
      color: var(--smp-danger);
      font-size: 0.84rem;
      font-weight: 600;
    }
    .submit-btn { width: 100%; margin-top: 2px; }
    .card-links {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      padding-top: 6px;
      font-size: 0.8rem;
      color: var(--smp-text-tertiary);
    }
    .card-links a {
      color: var(--smp-text-secondary);
      text-decoration: none;
      white-space: nowrap;
    }
    .card-links a:hover {
      color: var(--smp-primary);
      text-decoration: underline;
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

    @media (max-width: 900px) {
      .login-layout { grid-template-columns: 1fr; max-width: 480px; gap: 24px; }
      .identity-panel h1 { max-width: 24ch; }
    }
    @media (max-width: 520px) {
      .entry-footer { flex-direction: column; height: auto; padding: 14px 20px; }
    }
  `],
})
export class LoginPage implements OnInit, AfterViewInit {
  readonly version = APP_VERSION;
  private readonly auth = inject(AuthRepository);
  private readonly health = inject(BackendHealthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly translate = inject(TranslateService);
  private readonly translationService = inject(TranslationService);
  private readonly session = inject(AuthSessionService);

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly fieldErrors = signal<Record<string, string>>({});
  readonly sessionExpired = signal(false);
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

  username = '';
  password = '';

  @ViewChildren('usernameInput') usernameInputRef!: QueryList<ElementRef>;

  ngOnInit(): void {
    if (this.route.snapshot.queryParamMap.get('reason') === 'expired') {
      this.sessionExpired.set(true);
    }
    if (this.health.state() === 'UNKNOWN') {
      this.health.checkCurrent().subscribe();
    }
    // Already authenticated users go straight to their authorized workspace
    if (this.session.isAuthenticated()) {
      const target = this.session.role() === 'AGENT' ? '/app/pos-management/daily-session' : '/app/dashboard';
      void this.router.navigate([target]);
    }
  }

  ngAfterViewInit(): void {
    setTimeout(() => this.usernameInputRef.first?.nativeElement.focus(), 100);
  }

  fieldError(field: string): string | null {
    return this.fieldErrors()[field] ?? null;
  }

  clearFieldError(field: string): void {
    this.fieldErrors.update((e) => {
      const c = { ...e };
      delete c[field];
      return c;
    });
  }

  submit(): void {
    this.error.set(null);
    this.sessionExpired.set(false);

    if (!this.username.trim()) {
      this.fieldErrors.set({ username: this.translate.instant('auth.login.username_required') });
      this.usernameInputRef.first?.nativeElement.focus();
      return;
    }
    if (!this.password) {
      this.fieldErrors.set({ password: this.translate.instant('auth.login.password_required') });
      return;
    }

    this.loading.set(true);
    this.fieldErrors.set({});

    this.auth
      .login({ username: this.username.trim(), password: this.password })
      .pipe(
        catchError((err) => {
          if (err.status === 0 || err.status === 504) {
            this.error.set(this.translate.instant('auth.login.network_error'));
          } else if (err.status === 429) {
            this.error.set(this.translate.instant('auth.login.too_many_attempts'));
          } else if (err.status === 401) {
            this.error.set(this.translate.instant('auth.login.invalid_credentials'));
          } else {
            this.error.set(this.translate.instant('auth.login.server_error'));
          }
          return of(null);
        }),
        finalize(() => this.loading.set(false)),
      )
      .subscribe((result) => {
        if (result) {
          const preferredLang = this.session.user()?.preferredLanguage || this.translationService.getCurrentLanguage();
          this.translationService.setLanguage(preferredLang);
          const target = this.session.role() === 'AGENT' ? '/app/pos-management/daily-session' : '/app/dashboard';
          void this.router.navigate([target]);
        }
      });
  }
}
