import { StatusTone } from '../../../shared/ui/status-badge.component';
import { AgentDailySession } from '../models/agent-daily-session.model';

export type SessionAnomalyCode =
  | 'OVERLAP'
  | 'INVALID_WINDOW'
  | 'AUTO_CLOSED'
  | 'SHORTAGE'
  | 'SURPLUS'
  | 'LEGACY'
  | 'UNASSIGNED';

export interface SessionInterval {
  startMs: number | null;
  endMs: number | null;
  invalid: boolean;
  isOngoing: boolean;
}

export interface SessionOverlapGroup {
  agentId: string;
  agentName: string;
  dateKey: string;
  sessionIds: string[];
}

export function toLocalDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function getSessionDateKey(session: AgentDailySession): string {
  if (session.sessionDate && /^\d{4}-\d{2}-\d{2}/.test(session.sessionDate)) {
    return session.sessionDate.slice(0, 10);
  }
  const ref = session.openedAt || session.scheduledStart || session.closedAt || session.scheduledEnd;
  if (!ref) return '';
  const parsed = new Date(ref);
  return Number.isNaN(parsed.getTime()) ? '' : toLocalDateKey(parsed);
}

export function getSessionInterval(session: AgentDailySession, nowMs = Date.now()): SessionInterval {
  const startRaw = session.openedAt || session.scheduledStart;
  const endRaw = session.closedAt || session.scheduledEnd;
  const startMs = startRaw ? new Date(startRaw).getTime() : NaN;
  const endMs = endRaw ? new Date(endRaw).getTime() : NaN;
  const validStart = Number.isFinite(startMs) ? startMs : null;
  const validEnd = Number.isFinite(endMs) ? endMs : null;

  if (validStart !== null && validEnd !== null && validEnd < validStart) {
    return { startMs: validStart, endMs: validEnd, invalid: true, isOngoing: false };
  }

  if (validStart !== null && validEnd === null && session.status === 'OPEN') {
    return {
      startMs: validStart,
      endMs: Math.max(validStart + 60_000, nowMs),
      invalid: false,
      isOngoing: true,
    };
  }

  return { startMs: validStart, endMs: validEnd, invalid: false, isOngoing: false };
}

export function sessionSortKey(session: AgentDailySession): number {
  const startRaw = session.openedAt || session.scheduledStart;
  if (startRaw) {
    const ms = new Date(startRaw).getTime();
    if (Number.isFinite(ms)) return ms;
  }
  const dk = getSessionDateKey(session);
  if (dk) {
    const ms = new Date(`${dk}T00:00:00`).getTime();
    if (Number.isFinite(ms)) return ms;
  }
  return 0;
}

export function detectSessionAnomalies(
  sessions: AgentDailySession[],
  nowMs = Date.now(),
): {
  byId: Map<string, SessionAnomalyCode[]>;
  overlaps: SessionOverlapGroup[];
} {
  const byId = new Map<string, SessionAnomalyCode[]>();
  const addCode = (id: string, code: SessionAnomalyCode) => {
    const list = byId.get(id) ?? [];
    if (!list.includes(code)) {
      list.push(code);
      byId.set(id, list);
    }
  };

  // Group non-cancelled sessions by agent to check time-interval overlaps without auto-correcting.
  const byAgent = new Map<string, { session: AgentDailySession; interval: SessionInterval }[]>();

  for (const s of sessions) {
    const id = s.id;
    if (!id) continue;

    const interval = getSessionInterval(s, nowMs);
    if (interval.invalid) addCode(id, 'INVALID_WINDOW');
    if (s.autoClosed) addCode(id, 'AUTO_CLOSED');
    if (s.cashStatus === 'SHORTAGE') addCode(id, 'SHORTAGE');
    if (s.cashStatus === 'SURPLUS') addCode(id, 'SURPLUS');
    if (s.legacySnapshot) addCode(id, 'LEGACY');
    if (!s.agentId && !s.agentName) addCode(id, 'UNASSIGNED');

    if (s.agentId && s.status !== 'CANCELLED' && interval.startMs !== null && interval.endMs !== null && !interval.invalid) {
      const bucket = byAgent.get(s.agentId) ?? [];
      bucket.push({ session: s, interval });
      byAgent.set(s.agentId, bucket);
    }
  }

  const overlaps: SessionOverlapGroup[] = [];
  const seenPairs = new Set<string>();

  for (const [agentId, entries] of byAgent.entries()) {
    entries.sort((a, b) => (a.interval.startMs ?? 0) - (b.interval.startMs ?? 0));
    for (let i = 0; i < entries.length; i++) {
      const a = entries[i];
      for (let j = i + 1; j < entries.length; j++) {
        const b = entries[j];
        if ((b.interval.startMs ?? 0) >= (a.interval.endMs ?? 0)) break;
        const aId = a.session.id!;
        const bId = b.session.id!;
        const pairKey = [aId, bId].sort().join('::');
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);

        addCode(aId, 'OVERLAP');
        addCode(bId, 'OVERLAP');
        overlaps.push({
          agentId,
          agentName: a.session.agentName || b.session.agentName || agentId,
          dateKey: getSessionDateKey(a.session) || getSessionDateKey(b.session),
          sessionIds: [aId, bId],
        });
      }
    }
  }

  return { byId, overlaps };
}

export function isAlertAnomaly(code: SessionAnomalyCode): boolean {
  return (
    code === 'OVERLAP' ||
    code === 'INVALID_WINDOW' ||
    code === 'SHORTAGE' ||
    code === 'SURPLUS' ||
    code === 'AUTO_CLOSED'
  );
}

export function hasAlertAnomaly(codes: SessionAnomalyCode[] | undefined): boolean {
  return Boolean(codes && codes.some(isAlertAnomaly));
}

export function sessionStatusTone(status?: string): StatusTone {
  switch ((status || '').toUpperCase()) {
    case 'OPEN':
      return 'success';
    case 'SCHEDULED':
      return 'primary';
    case 'CANCELLED':
    case 'SUSPENDED':
      return 'danger';
    default:
      return 'secondary';
  }
}

export function sessionInitials(session: AgentDailySession): string {
  return (session.agentName || session.agentId || '?')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

export function formatSessionDuration(
  session: AgentDailySession,
  overrideMinutes?: number | null,
): string {
  let mins: number | null = null;
  if (typeof overrideMinutes === 'number' && overrideMinutes >= 0) {
    mins = overrideMinutes;
  } else if (typeof session.durationMinutes === 'number' && session.durationMinutes >= 0) {
    mins = session.durationMinutes;
  } else {
    const startRaw = session.openedAt || session.scheduledStart;
    const endRaw = session.closedAt || session.scheduledEnd;
    if (startRaw && endRaw) {
      const diff = new Date(endRaw).getTime() - new Date(startRaw).getTime();
      if (Number.isFinite(diff) && diff >= 0) mins = Math.floor(diff / 60000);
    } else if (session.openedAt && session.status === 'OPEN') {
      const diff = Date.now() - new Date(session.openedAt).getTime();
      if (Number.isFinite(diff) && diff >= 0) mins = Math.floor(diff / 60000);
    }
  }
  if (mins === null) return '—';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

export function formatTimeLocal(value: string | null | undefined, locale: string): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
}

export function formatDateTimeLocal(value: string | null | undefined, locale: string): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' });
}

export function formatWindowLocal(
  session: AgentDailySession,
  locale: string,
  inProgressLabel: string,
): string {
  const start = session.openedAt || session.scheduledStart;
  const end = session.closedAt || session.scheduledEnd;
  if (!start && !end) return '—';
  const startLabel = formatTimeLocal(start, locale);
  const endLabel = session.status === 'OPEN' && !session.closedAt
    ? inProgressLabel
    : formatTimeLocal(end, locale);
  return `${startLabel} – ${endLabel}`;
}
