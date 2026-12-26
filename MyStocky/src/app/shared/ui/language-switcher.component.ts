import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslationService } from '../../core/services/translation.service';

@Component({
  selector: 'app-language-switcher',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule],
  template: `
    <select class="lang-select" [ngModel]="translationService.getCurrentLanguage()" (ngModelChange)="setLanguage($event)">
      <option *ngFor="let lang of translationService.supportedLanguages; trackBy: trackByIndex" [value]="lang">
        {{ flags[lang] }} {{ labels[lang] }}
      </option>
    </select>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        align-items: center;
      }
      .lang-select {
        height: 32px;
        padding-inline: 8px 6px;
        border: 1px solid var(--smp-border);
        background: var(--smp-surface-soft);
        color: var(--smp-text);
        border-radius: var(--smp-radius-sm);
        font: inherit;
        font-weight: 700;
        font-size: 0.75rem;
        line-height: 1;
        cursor: pointer;
        transition: background var(--smp-transition-fast), border-color var(--smp-transition-fast);
        max-width: 96px;
      }
      .lang-select:hover {
        background: var(--smp-surface-hover);
        border-color: var(--smp-border-strong);
      }
      .lang-select:focus-visible {
        outline: 2px solid var(--smp-primary);
        outline-offset: 2px;
      }
    `,
  ],
})
export class LanguageSwitcherComponent {
  readonly trackByIndex = (i: number) => i;
  readonly translationService = inject(TranslationService);

  readonly flags: Record<string, string> = { fr: '🇫🇷', ar: '🇹🇳', en: '🇬🇧' };
  readonly labels: Record<string, string> = { fr: 'FR', ar: 'AR', en: 'EN' };

  setLanguage(lang: string): void {
    this.translationService.setLanguage(lang);
  }
}
