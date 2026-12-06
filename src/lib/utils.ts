import { clsx, type ClassValue } from 'clsx';
import { format, differenceInYears, parseISO, isValid } from 'date-fns';

export const cn = (...v: ClassValue[]) => clsx(v);

export const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);

/** Local calendar date key, e.g. 2026-12-06 */
export const dayKey = (d: Date = new Date()) => format(d, 'yyyy-MM-dd');

export const fromDayKey = (k: string) => parseISO(k);

export const safeDate = (v?: string | number | null) => {
  if (v == null || v === '') return null;
  const d = typeof v === 'number' ? new Date(v) : parseISO(v);
  return isValid(d) ? d : null;
};

export function ageFrom(dob?: string | null, now = new Date()) {
  const d = safeDate(dob);
  if (!d) return null;
  const years = differenceInYears(now, d);
  // fractional age for precise display
  const lastBday = new Date(d);
  lastBday.setFullYear(d.getFullYear() + years);
  const next = new Date(lastBday);
  next.setFullYear(lastBday.getFullYear() + 1);
  const frac = (now.getTime() - lastBday.getTime()) / (next.getTime() - lastBday.getTime());
  return { years, precise: years + frac, daysToBirthday: Math.ceil((next.getTime() - now.getTime()) / 86400000) };
}

export function greeting(h = new Date().getHours()) {
  if (h < 5) return 'Burning the midnight oil';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  if (h < 21) return 'Good evening';
  return 'Good night';
}

export const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

export function formatMoney(n: number, currency = 'INR') {
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(n);
  } catch {
    return `${currency} ${n.toFixed(0)}`;
  }
}

export const minutesToLabel = (m?: number | null) => {
  if (!m) return '—';
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return h ? `${h}h${mm ? ` ${mm}m` : ''}` : `${mm}m`;
};

/** SHA-256 hex of a string (used for PIN hashing; never store raw PINs). */
export async function sha256(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const plural = (n: number, w: string, p = w + 's') => `${n} ${n === 1 ? w : p}`;
