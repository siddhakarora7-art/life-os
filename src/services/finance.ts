import { addMonths, addWeeks, addYears, format, parseISO } from 'date-fns';
import type { Account, Budget, Subscription, Transaction } from '@/db/schema';

export const monthKey = (d: Date | string) => (typeof d === 'string' ? d.slice(0, 7) : format(d, 'yyyy-MM'));

export function monthSummary(tx: Transaction[], month: string) {
  const m = tx.filter((t) => t.date.startsWith(month));
  const sum = (type: Transaction['type']) => m.filter((t) => t.type === type).reduce((a, t) => a + t.amount, 0);
  const income = sum('income');
  const expenses = sum('expense');
  const byCategory: Record<string, number> = {};
  for (const t of m.filter((x) => x.type === 'expense')) byCategory[t.category || 'Other'] = (byCategory[t.category || 'Other'] ?? 0) + t.amount;
  return { income, expenses, net: income - expenses, saved: sum('saving'), invested: sum('investment'), debtPaid: sum('debt_payment'), byCategory, count: m.length };
}

export function budgetStatus(budgets: Budget[], tx: Transaction[], month: string) {
  const { byCategory } = monthSummary(tx, month);
  const rows = budgets.filter((b) => b.month === month).map((b) => ({ ...b, spent: byCategory[b.category] ?? 0, remaining: b.limit - (byCategory[b.category] ?? 0) }));
  const limit = rows.reduce((a, r) => a + r.limit, 0);
  const spentInBudgeted = rows.reduce((a, r) => a + r.spent, 0);
  return { rows, limit, spent: spentInBudgeted, remaining: limit - spentInBudgeted };
}

const PER_MONTH = { weekly: 52 / 12, monthly: 1, quarterly: 1 / 3, yearly: 1 / 12 } as const;
export const monthlyCost = (s: Subscription) => s.amount * PER_MONTH[s.cycle];
export function advanceDate(date: string, cycle: Subscription['cycle']) {
  const d = parseISO(date);
  const n = cycle === 'weekly' ? addWeeks(d, 1) : cycle === 'monthly' ? addMonths(d, 1) : cycle === 'quarterly' ? addMonths(d, 3) : addYears(d, 1);
  return format(n, 'yyyy-MM-dd');
}

export function netWorth(accounts: Account[]) {
  const assets = accounts.filter((a) => a.kind === 'asset').reduce((s, a) => s + a.balance, 0);
  const liabilities = accounts.filter((a) => a.kind === 'liability').reduce((s, a) => s + Math.abs(a.balance), 0);
  return { assets, liabilities, net: assets - liabilities };
}

/** Net worth over time from each account's balance history (carrying the last known balance forward). */
export function netWorthHistory(accounts: Account[]) {
  const dates = [...new Set(accounts.flatMap((a) => a.history.map((h) => h.date)))].sort();
  return dates.map((d) => {
    let net = 0;
    for (const a of accounts) {
      const last = [...a.history].filter((h) => h.date <= d).sort((x, y) => x.date.localeCompare(y.date)).pop();
      if (last) net += a.kind === 'asset' ? last.balance : -Math.abs(last.balance);
    }
    return { date: d, net };
  });
}

export const fundSaved = (fundId: string, tx: Transaction[]) => tx.filter((t) => t.fundId === fundId && t.type === 'saving').reduce((a, t) => a + t.amount, 0);
