import { ChangeDetectionStrategy, Component, Input, Output, EventEmitter, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { InventorySessionLineResponse } from '../../models/inventory-session-line.model';

@Component({
  selector: 'app-inventory-count-input',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="count-input">
      <input
        #inputEl
        type="number"
        [attr.aria-label]="line.label"
        class="smp-input count-field"
        [placeholder]="line.expectedQuantity.toString()"
        [value]="value"
        (input)="onInput($event)"
        (blur)="onBlur()"
        (keydown.enter)="onEnter()"
        min="0"
      />
    </div>
  `,
  styles: [`
    .count-input {
      display: inline-flex;
      justify-content: flex-end;
    }

    .count-field {
      box-sizing: border-box;
      width: 104px;
      height: 36px;
      min-height: 36px;
      padding: 4px 10px;
      text-align: end;
      font-variant-numeric: tabular-nums;
      font-weight: 600;
      font-size: 0.875rem;
      border: 1px solid var(--smp-border);
      border-radius: 6px;
      background: var(--smp-surface);
      color: var(--smp-text);
      transition: border-color 0.14s ease, box-shadow 0.14s ease;
    }

    .count-field:focus {
      outline: none;
      border-color: var(--smp-primary);
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--smp-primary) 20%, transparent);
    }
  `],
})
export class InventoryCountInputComponent {
  @Input({ required: true }) line!: InventorySessionLineResponse;
  @Input() value: number | null = null;
  @Output() counted = new EventEmitter<number>();
  @Output() valueChange = new EventEmitter<number | null>();
  @Output() enter = new EventEmitter<void>();

  @ViewChild('inputEl') inputRef!: ElementRef<HTMLInputElement>;
  private skipNextBlur = false;

  focus(): void {
    this.inputRef.nativeElement.focus();
  }

  onInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const val = input.value;
    if (val === '') {
      this.value = null;
      this.valueChange.emit(null);
      return;
    }
    const num = Number(val);
    if (Number.isNaN(num)) return;
    const clamped = Math.max(0, num);
    if (input.value !== String(clamped)) {
      input.value = String(clamped);
    }
    this.value = clamped;
    this.valueChange.emit(clamped);
  }

  onBlur(): void {
    if (this.skipNextBlur) {
      this.skipNextBlur = false;
      return;
    }
    if (this.value !== null) {
      this.counted.emit(this.value);
    }
  }

  onEnter(): void {
    if (this.value !== null) {
      this.skipNextBlur = true;
      queueMicrotask(() => { this.skipNextBlur = false; });
      this.counted.emit(this.value);
      this.enter.emit();
    }
  }
}
