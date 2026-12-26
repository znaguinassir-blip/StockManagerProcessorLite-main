/**
 * Shared visual layout tokens & rules for harmonized Customer and Supplier
 * directory lists, create/edit forms, and detail drawer sheets.
 * Uses CSS logical properties for full LTR/RTL parity and --smp-* theme tokens.
 */
export const PARTNER_SHARED_STYLES = `
  .partner-page {
    display: grid;
    gap: 14px;
    min-width: 0;
  }
  .header-actions {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }

  /* Compact KPI Strip */
  .kpi-strip {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
    gap: 10px;
  }
  .kpi-tile {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    padding: 11px 14px;
    border-radius: var(--smp-radius-sm, 8px);
    background: var(--smp-surface);
    border: 1px solid var(--smp-border);
    border-inline-start: 3px solid var(--smp-primary);
  }
  .kpi-tile.tone-success { border-inline-start-color: var(--smp-success); }
  .kpi-tile.tone-warning { border-inline-start-color: var(--smp-warning); }
  .kpi-tile.tone-violet { border-inline-start-color: var(--smp-violet); }
  .kpi-tile.tone-danger { border-inline-start-color: var(--smp-danger); }
  .kpi-label { font-size: 0.75rem; font-weight: 600; color: var(--smp-muted); }
  .kpi-value {
    font-size: 1.2rem;
    font-weight: 800;
    color: var(--smp-text);
    font-variant-numeric: tabular-nums;
  }

  /* Unified Toolbar */
  .toolbar-card {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    padding: 11px 16px;
    border-radius: var(--smp-radius-md, 10px);
  }
  .toolbar-intro { display: flex; align-items: baseline; gap: 12px; }
  .filter-count {
    font-size: 1rem;
    font-weight: 800;
    color: var(--smp-text);
    font-variant-numeric: tabular-nums;
  }
  .filter-count span { font-size: 0.78rem; font-weight: 600; color: var(--smp-muted); }
  .reset-link {
    border: 0;
    background: transparent;
    padding: 0;
    color: var(--smp-primary);
    font-size: 0.76rem;
    font-weight: 700;
    cursor: pointer;
  }
  .reset-link:hover { text-decoration: underline; }
  .filter-bar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    flex: 1;
    justify-content: flex-end;
  }
  .search-field {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 220px;
    flex: 1 1 240px;
    max-width: 340px;
    padding: 0 11px;
    height: 36px;
    border: 1px solid var(--smp-border-strong);
    border-radius: var(--smp-radius-sm, 8px);
    background: var(--smp-surface);
    color: var(--smp-muted);
  }
  .search-field:focus-within {
    border-color: var(--smp-primary);
    box-shadow: 0 0 0 3px var(--smp-primary-soft);
  }
  .search-field input {
    width: 100%;
    border: 0;
    background: transparent;
    color: var(--smp-text);
    font: inherit;
    font-size: 0.84rem;
    outline: none;
  }
  .filter-select {
    height: 36px;
    padding: 0 10px;
    border: 1px solid var(--smp-border-strong);
    border-radius: var(--smp-radius-sm, 8px);
    background: var(--smp-surface);
    color: var(--smp-text);
    font: inherit;
    font-size: 0.82rem;
  }
  .filter-group {
    display: flex;
    gap: 3px;
    padding: 3px;
    border: 1px solid var(--smp-border);
    border-radius: 8px;
    background: var(--smp-surface-soft);
  }
  .filter-chip {
    min-height: 28px;
    padding: 4px 10px;
    border: 1px solid transparent;
    border-radius: 6px;
    background: transparent;
    color: var(--smp-muted);
    font-size: 0.76rem;
    font-weight: 600;
    cursor: pointer;
    transition: background 0.14s ease, color 0.14s ease;
  }
  .filter-chip.active {
    border-color: var(--smp-border);
    background: var(--smp-surface);
    color: var(--smp-primary);
  }

  /* Directory Table */
  .table-card {
    display: grid;
    padding: 0;
    overflow: hidden;
    border-radius: var(--smp-radius-md, 10px);
  }
  .data-table { display: grid; }
  .table-row.head {
    background: var(--smp-surface-soft);
    border-bottom: 1px solid var(--smp-border);
    font-size: 0.68rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--smp-muted);
    padding-block: 9px;
  }
  .table-row.clickable { cursor: pointer; transition: background 0.12s ease; }
  .table-row.clickable:hover { background: var(--smp-surface-soft); }
  .table-row.selected {
    background: var(--smp-primary-soft);
    border-inline-start: 3px solid var(--smp-primary);
  }
  .table-row.inactive { opacity: 0.7; }
  .table-row:last-child { border-bottom: 0; }
  .cell-mono {
    font-size: 0.81rem;
    color: var(--smp-text);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
  .cell-muted { color: var(--smp-muted); }
  .mobile-label { display: none; }
  .row-actions {
    display: flex;
    align-items: center;
    gap: 4px;
    justify-content: flex-end;
  }
  .muted-dash { color: var(--smp-muted); font-size: 0.8rem; }

  /* Harmonized Create / Edit Form Layout (Shared by Customer & Supplier) */
  .partner-form-shell {
    width: 100%;
    max-width: 1040px;
    margin-inline: auto;
    display: grid;
    gap: 0;
    padding: 0;
    overflow: hidden;
    border-radius: var(--smp-radius-md, 10px);
    background: var(--smp-surface);
    border: 1px solid var(--smp-border);
  }
  .pf-header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 15px 22px;
    border-bottom: 1px solid var(--smp-border);
    background: var(--smp-surface-soft);
  }
  .pf-header-icon {
    width: 36px;
    height: 36px;
    flex: 0 0 36px;
    display: grid;
    place-items: center;
    border-radius: 8px;
    background: var(--smp-primary-soft);
    color: var(--smp-primary);
  }
  .pf-header-copy { min-width: 0; display: grid; gap: 2px; }
  .pf-kicker {
    font-size: 0.67rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--smp-muted);
  }
  .pf-header h3 {
    margin: 0;
    font-size: 1.05rem;
    font-weight: 800;
    color: var(--smp-text);
  }
  .pf-header-actions {
    margin-inline-start: auto;
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .pf-body {
    display: grid;
    padding: 4px 22px 6px;
  }
  .pf-section {
    display: grid;
    gap: 12px;
    padding: 16px 0;
    border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
  }
  .pf-section:last-child { border-bottom: 0; }
  .pf-section-head {
    display: flex;
    align-items: center;
    gap: 9px;
  }
  .pf-sec-num {
    width: 22px;
    height: 22px;
    flex: 0 0 22px;
    display: grid;
    place-items: center;
    border-radius: 6px;
    background: var(--smp-primary-soft);
    color: var(--smp-primary);
    font-size: 0.72rem;
    font-weight: 800;
  }
  .pf-section-title {
    margin: 0;
    font-size: 0.76rem;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--smp-text);
  }

  .pf-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px 16px;
    align-items: start;
  }
  .pf-span-full { grid-column: 1 / -1; }
  .pf-field {
    display: grid;
    gap: 5px;
    min-width: 0;
  }
  .pf-label {
    font-size: 0.79rem;
    font-weight: 600;
    color: var(--smp-muted);
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .pf-req { color: var(--smp-danger); font-weight: 800; }
  .pf-field input[type='text'],
  .pf-field input[type='email'],
  .pf-field input[type='tel'],
  .pf-field select {
    width: 100%;
    height: 38px;
    padding: 0 11px;
    border: 1px solid var(--smp-border-strong);
    border-radius: var(--smp-radius-sm, 8px);
    background: var(--smp-surface);
    color: var(--smp-text);
    font: inherit;
    font-size: 0.86rem;
    box-sizing: border-box;
    transition: border-color 0.14s ease, box-shadow 0.14s ease;
  }
  .pf-field input:focus,
  .pf-field select:focus {
    outline: none;
    border-color: var(--smp-primary);
    box-shadow: 0 0 0 3px var(--smp-primary-soft);
  }
  .pf-field input.input-valid { border-color: var(--smp-success) !important; }
  .pf-field input.input-invalid { border-color: var(--smp-danger) !important; }

  .pf-status-toggle {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 38px;
    padding: 0 12px;
    border: 1px solid var(--smp-border-strong);
    border-radius: var(--smp-radius-sm, 8px);
    background: var(--smp-surface-soft);
    color: var(--smp-text);
    font-size: 0.84rem;
    font-weight: 600;
    cursor: pointer;
    box-sizing: border-box;
  }
  .pf-status-toggle input[type='checkbox'] {
    width: 16px;
    height: 16px;
    accent-color: var(--smp-primary);
    margin: 0;
  }

  .pf-feedback-row {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
  }
  .field-hint, .field-format { font-size: 0.72rem; color: var(--smp-muted); line-height: 1.35; }
  .field-error { font-size: 0.73rem; color: var(--smp-danger); font-weight: 600; }
  .field-success { font-size: 0.73rem; color: var(--smp-success); font-weight: 600; }
  .field-normalized { font-size: 0.72rem; color: var(--smp-primary); }
  .field-warning { font-size: 0.73rem; color: var(--smp-warning); font-weight: 600; }

  .pf-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
    padding: 12px 22px;
    border-top: 1px solid var(--smp-border);
    background: var(--smp-surface-soft);
  }
  .pf-footer-note { font-size: 0.74rem; color: var(--smp-muted); }
  .pf-footer-actions { display: flex; align-items: center; gap: 8px; margin-inline-start: auto; }

  /* Harmonized Detail Drawer (2-Zone Summary + Detailed/History) */
  .pd-summary {
    display: grid;
    gap: 10px;
    padding: 13px 15px;
    border: 1px solid var(--smp-border);
    border-radius: var(--smp-radius-md, 10px);
    background: var(--smp-surface);
  }
  .pd-summary-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }
  .pd-summary-head h3 {
    margin: 0;
    font-size: 0.78rem;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--smp-muted);
  }
  .pd-meta-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px 16px;
    margin: 0;
  }
  .pd-meta-grid dt {
    font-size: 0.67rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--smp-muted);
  }
  .pd-meta-grid dd {
    margin: 2px 0 0;
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--smp-text);
    overflow-wrap: anywhere;
  }
  .pd-meta-grid dd.mono { font-variant-numeric: tabular-nums; }

  .pd-tabs {
    display: flex;
    gap: 3px;
    padding: 3px;
    border: 1px solid var(--smp-border);
    border-radius: 8px;
    background: var(--smp-surface-soft);
    overflow-x: auto;
  }
  .pd-tab-btn {
    flex: 1 0 auto;
    min-height: 32px;
    padding: 5px 10px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--smp-muted);
    font-size: 0.74rem;
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
    transition: background 0.14s ease, color 0.14s ease;
  }
  .pd-tab-btn.active {
    background: var(--smp-surface);
    color: var(--smp-primary);
    box-shadow: var(--smp-shadow-sm, 0 1px 2px rgba(15, 23, 42, 0.08));
  }

  .pd-section {
    background: var(--smp-surface);
    border: 1px solid var(--smp-border);
    border-radius: var(--smp-radius-md, 10px);
    padding: 13px 15px;
    display: grid;
    gap: 10px;
  }
  .pd-section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }
  .pd-section-head h3 { margin: 0; font-size: 0.85rem; font-weight: 700; color: var(--smp-text); }
  .pd-inline-link {
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--smp-primary);
    text-decoration: none;
  }
  .pd-inline-link:hover { text-decoration: underline; }
  .pd-hint { font-size: 0.72rem; color: var(--smp-muted); }
  .pd-empty { margin: 0; font-size: 0.8rem; color: var(--smp-muted); }

  .pd-kpi-row {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
    gap: 8px;
  }
  .pd-kpi {
    background: var(--smp-surface);
    border: 1px solid var(--smp-border);
    border-radius: var(--smp-radius-sm, 8px);
    padding: 10px 12px;
    display: grid;
    gap: 2px;
  }
  .pd-kpi.primary { background: var(--smp-primary-soft); }
  .pd-kpi.success { background: var(--smp-success-soft); }
  .pd-kpi.warning { background: var(--smp-warning-soft); }
  .pd-kpi.danger { background: var(--smp-danger-soft); }
  .pd-kpi span {
    font-size: 0.66rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--smp-muted);
  }
  .pd-kpi strong {
    font-size: 0.98rem;
    font-weight: 800;
    color: var(--smp-text);
    font-variant-numeric: tabular-nums;
  }
  .pd-kpi small { font-size: 0.7rem; color: var(--smp-muted); }

  .linked-list { display: grid; gap: 7px; }
  .linked-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 9px 11px;
    border: 1px solid var(--smp-border-soft, var(--smp-border));
    border-radius: var(--smp-radius-sm, 8px);
    background: var(--smp-surface-soft);
    text-decoration: none;
    color: inherit;
    transition: border-color 0.12s ease, background 0.12s ease;
  }
  .linked-row:not(.static):hover { border-color: var(--smp-primary); background: var(--smp-surface); }
  .linked-main { display: grid; gap: 2px; min-width: 0; }
  .linked-main strong { font-size: 0.82rem; font-weight: 700; color: var(--smp-text); }
  .linked-main small { font-size: 0.72rem; color: var(--smp-muted); overflow-wrap: anywhere; }
  .linked-side { display: grid; justify-items: end; gap: 3px; flex: 0 0 auto; }
  .linked-side strong { font-size: 0.82rem; font-weight: 700; color: var(--smp-text); font-variant-numeric: tabular-nums; }
  .mono { font-variant-numeric: tabular-nums; }
  .strong { font-weight: 700; }

  /* RTL */
  :host-context(html[dir='rtl']) .partner-form-shell,
  :host-context(html[dir='rtl']) .table-row { direction: rtl; }
  :host-context(html[dir='rtl']) .linked-side { justify-items: start; }

  /* Responsive: 1024 / 768 / 390 */
  @media (max-width: 1024px) {
    .kpi-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .pf-header, .pf-footer { padding-inline: 16px; }
    .pf-body { padding-inline: 16px; }
  }
  @media (max-width: 768px) {
    .toolbar-card { flex-direction: column; align-items: stretch; }
    .filter-bar { justify-content: flex-start; }
    .search-field { max-width: none; }
    .table-row.head { display: none; }
    .table-row { grid-template-columns: 1fr !important; gap: 8px; padding: 12px 14px; }
    .mobile-label {
      display: inline;
      margin-inline-end: 6px;
      font-size: 0.7rem;
      font-weight: 700;
      color: var(--smp-muted);
      text-transform: uppercase;
    }
    .row-actions { justify-content: flex-start; flex-wrap: wrap; }
    .pf-grid { grid-template-columns: 1fr; }
    .pf-header { flex-wrap: wrap; }
    .pf-header-actions { margin-inline-start: 0; width: 100%; justify-content: flex-end; }
    .pf-footer { flex-direction: column; align-items: stretch; }
    .pf-footer-actions { width: 100%; justify-content: flex-end; }
    .pd-meta-grid { grid-template-columns: 1fr; }
  }
  @media (max-width: 440px) {
    .kpi-strip { grid-template-columns: 1fr; }
    .pf-header, .pf-body, .pf-footer { padding-inline: 12px; }
  }
`;
