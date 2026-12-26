import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, EventEmitter, Output, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ThemeService } from '../../core/services/theme.service';
import { SupportedLanguage, TranslationService } from '../../core/services/translation.service';

@Component({
  selector: 'app-entry-controls',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, TranslatePipe],
  template: `
    <div class="entry-controls">
      <div class="lang-group" role="group" [attr.aria-label]="'entry.language_aria' | translate">
        <button
          *ngFor="let lang of languages"
          type="button"
          class="lang-btn"
          [class.active]="currentLang() === lang"
          [attr.aria-pressed]="currentLang() === lang"
          (click)="setLanguage(lang)"
        >
          {{ lang.toUpperCase() }}
        </button>
      </div>

      <button
        type="button"
        class="theme-btn"
        [attr.aria-label]="(isDark() ? 'entry.theme_light' : 'entry.theme_dark') | translate"
        [title]="(isDark() ? 'entry.theme_light' : 'entry.theme_dark') | translate"
        (click)="themeService.toggle()"
      >
        <svg *ngIf="isDark()" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" width="16" height="16" aria-hidden="true">
          <circle cx="12" cy="12" r="4"/>
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>
        </svg>
        <svg *ngIf="!isDark()" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" width="16" height="16" aria-hidden="true">
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
        </svg>
      </button>
    </div>
  `,
  styles: [`
    :host {
      display: inline-flex;
      align-items: center;
    }
    .entry-controls {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }
    .lang-group {
      display: inline-flex;
      align-items: center;
      padding: 3px;
      background: var(--smp-surface-soft);
      border: 1px solid var(--smp-border);
      border-radius: 8px;
      gap: 2px;
    }
    .lang-btn {
      min-width: 34px;
      height: 28px;
      padding: 0 8px;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: var(--smp-text-secondary);
      font-family: inherit;
      font-size: 0.75rem;
      font-weight: 600;
      letter-spacing: 0.02em;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
      transition: background 150ms cubic-bezier(0.16, 1, 0.3, 1), color 150ms cubic-bezier(0.16, 1, 0.3, 1);
    }
    .lang-btn:hover {
      color: var(--smp-text);
    }
    .lang-btn.active {
      background: var(--smp-surface);
      color: var(--smp-primary);
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
    }
    .theme-btn {
      width: 36px;
      height: 36px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: 1px solid var(--smp-border);
      border-radius: 8px;
      background: var(--smp-surface);
      color: var(--smp-text-secondary);
      cursor: pointer;
      flex-shrink: 0;
      transition: border-color 150ms cubic-bezier(0.16, 1, 0.3, 1), color 150ms cubic-bezier(0.16, 1, 0.3, 1), background 150ms cubic-bezier(0.16, 1, 0.3, 1);
    }
    .theme-btn:hover {
      color: var(--smp-text);
      border-color: var(--smp-border-strong);
      background: var(--smp-surface-soft);
    }
    .lang-btn:focus-visible,
    .theme-btn:focus-visible {
      outline: 2px solid var(--smp-focus-ring);
      outline-offset: 2px;
    }
    @media (prefers-reduced-motion: reduce) {
      .lang-btn, .theme-btn { transition: none; }
    }
  `],
})
export class EntryControlsComponent {
  readonly translationService = inject(TranslationService);
  readonly themeService = inject(ThemeService);
  readonly languages: SupportedLanguage[] = ['fr', 'en', 'ar'];
  @Output() languageChange = new EventEmitter<SupportedLanguage>();

  currentLang(): SupportedLanguage {
    return this.translationService.getCurrentLanguage();
  }

  isDark(): boolean {
    return this.themeService.effectiveTheme() === 'dark';
  }

  setLanguage(lang: SupportedLanguage): void {
    this.translationService.setLanguage(lang);
    this.languageChange.emit(lang);
  }
}
