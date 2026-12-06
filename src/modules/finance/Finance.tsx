import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import { addMonths, differenceInCalendarDays, format, parseISO, subMonths } from 'date-fns';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Wallet, Plus, LayoutDashboard, ArrowLeftRight, PiggyBank, Repeat, Landmark, Target, ChevronLeft, ChevronRight, TrendingUp, TrendingDown, Search, Copy, Check, ShieldCheck } from 'lucide-react';
import { repo } from '@/db/repo';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, TX_TYPE, type Account, type Budget, type Fund, type Subscription, type Transaction } from '@/db/schema';
import { Badge, Button, Card, EmptyState, Input, PageHeader, Progress, Segmented, Select, fadeUp, stagger } from '@/design/ui';
import { DataTable, EntityModal, SERIES, StatTile, chartAxis, chartTip, useRows, type EditState, type FieldDef } from '@/design/records';
import { useSettings } from '@/hooks';
import { advanceDate, budgetStatus, fundSaved, monthKey, monthSummary, monthlyCost, netWorth, netWorthHistory } from '@/services/finance';
import { cn, dayKey, formatMoney } from '@/lib/utils';
import { toast } from 'sonner';

type Tab = 'overview' | 'transactions' | 'budget' | 'subscriptions' | 'savings' | 'networth';
const TX_LABEL: Record<string, string> = { expense: 'Expense', income: 'Income', saving: 'Saving', investment: 'Investment', transfer: 'Transfer', debt_payment: 'Debt payment' };
const txFields = (cur: string): FieldDef[] => [
  { key: 'type', label: 'Type', type: 'select', options: TX_TYPE.map((t) => ({ value: t, label: TX_LABEL[t] })), required: true },
  { key: 'amount', label: `Amount (${cur})`, type: 'number', required: true, min: 0 },
  { key: 'date', label: 'Date', type: 'date', required: true },
  { key: 'category', label: 'Category', type: 'text' },
  { key: 'description', label: 'Description', type: 'text', span: 2 },
  { key: 'method', label: 'Payment method', type: 'text', placeholder: 'UPI, card, cash…' },
  { key: 'accountId', label: 'Account', type: 'ref', ref: { table: 'accounts', label: (r) => r.name } },
  { key: 'fundId', label: 'Savings goal', type: 'ref', ref: { table: 'funds', label: (r) => r.name }, show: (v) => v.type === 'saving' },
  { key: 'projectId', label: 'Project', type: 'ref', ref: { table: 'projects', label: (r) => r.name } },
  { key: 'notes', label: 'Notes', type: 'textarea' },
];
const subFields = (cur: string): FieldDef[] => [
  { key: 'name', label: 'Subscription', type: 'text', required: true, span: 2 },
  { key: 'amount', label: `Amount (${cur})`, type: 'number', required: true, min: 0 },
  { key: 'cycle', label: 'Billing cycle', type: 'select', options: ['weekly', 'monthly', 'quarterly', 'yearly'], required: true },
  { key: 'nextDate', label: 'Next renewal', type: 'date' },
  { key: 'category', label: 'Category', type: 'text' },
  { key: 'active', label: 'Active', type: 'bool', placeholder: 'Currently subscribed' },
  { key: 'notes', label: 'Notes', type: 'textarea' },
];
const fundFields = (cur: string): FieldDef[] => [
  { key: 'name', label: 'Goal', type: 'text', required: true, span: 2, placeholder: 'e.g. Emergency fund, New laptop' },
  { key: 'target', label: `Target (${cur})`, type: 'number', required: true, min: 0 },
  { key: 'targetDate', label: 'Target date', type: 'date' },
  { key: 'color', label: 'Colour', type: 'color', span: 2 },
  { key: 'notes', label: 'Notes', type: 'textarea' },
];
const accountFields = (cur: string): FieldDef[] => [
  { key: 'name', label: 'Account', type: 'text', required: true, span: 2 },
  { key: 'kind', label: 'Asset or liability', type: 'select', options: [{ value: 'asset', label: 'Asset' }, { value: 'liability', label: 'Liability (debt)' }], required: true },
  { key: 'type', label: 'Type', type: 'select', options: ['bank', 'cash', 'wallet', 'investment', 'property', 'loan', 'credit_card', 'other'], required: true },
  { key: 'balance', label: `Current balance (${cur})`, type: 'number', required: true },
  { key: 'principal', label: 'Original amount (debts)', type: 'number', min: 0, show: (v) => v.kind === 'liability' },
  { key: 'interestRate', label: 'Interest rate %', type: 'number', min: 0, max: 100, show: (v) => v.kind === 'liability' },
  { key: 'notes', label: 'Notes', type: 'textarea' },
];

export default function Finance() {
  const s = useSettings();
  const cur = s?.currency ?? 'INR';
  const money = (n: number) => formatMoney(n, cur);
  const [params] = useSearchParams();
  const [tab, setTab] = useState<Tab>('overview');
  const [month, setMonth] = useState(monthKey(new Date()));
  const tx = useRows<Transaction>('transactions', undefined, (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const budgets = useRows<Budget>('budgets');
  const subs = useRows<Subscription>('subscriptions', undefined, (a, b) => (a.nextDate ?? '9').localeCompare(b.nextDate ?? '9'));
  const funds = useRows<Fund>('funds');
  const accounts = useRows<Account>('accounts');
  const [editTx, setEditTx] = useState<EditState>(params.get('add') === 'expense' ? 'new' : null);
  const [editSub, setEditSub] = useState<EditState>(null);
  const [editFund, setEditFund] = useState<EditState>(null);
  const [editAcc, setEditAcc] = useState<EditState>(null);
  const ms = (m: number) => format(addMonths(parseISO(month + '-01'), m), 'yyyy-MM');

  return (
    <>
      <PageHeader eyebrow="Life" title="Finance" icon={Wallet} description={<span className="flex items-center gap-1.5"><ShieldCheck size={13} className="text-success" /> Entered by you, stored on this device. No bank connections, no payments.</span>}
        actions={<Button variant="primary" icon={Plus} onClick={() => setEditTx('new')}>Transaction</Button>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="overflow-x-auto"><Segmented layoutId="fin-tab" value={tab} onChange={setTab} options={[{ value: 'overview', label: 'Overview', icon: LayoutDashboard }, { value: 'transactions', label: 'Transactions', icon: ArrowLeftRight }, { value: 'budget', label: 'Budget', icon: Target }, { value: 'subscriptions', label: 'Subscriptions', icon: Repeat }, { value: 'savings', label: 'Savings goals', icon: PiggyBank }, { value: 'networth', label: 'Net worth & debt', icon: Landmark }]} /></div>
        <div className="flex-1" />
        {['overview', 'transactions', 'budget'].includes(tab) && (
          <div className="flex items-center rounded-lg border border-line bg-s1">
            <Button variant="ghost" size="icon" icon={ChevronLeft} onClick={() => setMonth(ms(-1))} aria-label="Previous month" />
            <span className="w-28 text-center text-[13px] font-medium">{format(parseISO(month + '-01'), 'MMMM yyyy')}</span>
            <Button variant="ghost" size="icon" icon={ChevronRight} onClick={() => setMonth(ms(1))} aria-label="Next month" />
          </div>
        )}
      </div>
      {tab === 'overview' && <Overview tx={tx ?? []} budgets={budgets ?? []} subs={subs ?? []} funds={funds ?? []} accounts={accounts ?? []} month={month} money={money} />}
      {tab === 'transactions' && <Transactions tx={tx ?? []} month={month} money={money} onEdit={setEditTx} />}
      {tab === 'budget' && <BudgetView budgets={budgets ?? []} tx={tx ?? []} month={month} money={money} />}
      {tab === 'subscriptions' && <Subs subs={subs ?? []} money={money} onEdit={setEditSub} />}
      {tab === 'savings' && <Funds funds={funds ?? []} tx={tx ?? []} money={money} onEdit={setEditFund} />}
      {tab === 'networth' && <NetWorth accounts={accounts ?? []} money={money} onEdit={setEditAcc} />}

      <EntityModal state={editTx} onClose={() => setEditTx(null)} title="transaction" noun="transaction" table="transactions" fields={txFields(cur)} defaults={{ date: dayKey(), type: 'expense', category: 'Food' }} />
      <EntityModal state={editSub} onClose={() => setEditSub(null)} title="subscription" noun="subscription" table="subscriptions" fields={subFields(cur)} defaults={{ cycle: 'monthly', active: true, category: 'Subscriptions' }} />
      <EntityModal state={editFund} onClose={() => setEditFund(null)} title="savings goal" noun="savings goal" table="funds" fields={fundFields(cur)} defaults={{ color: '#3ccf91' }} />
      <EntityModal state={editAcc} onClose={() => setEditAcc(null)} title="account" noun="account" table="accounts" fields={accountFields(cur)} defaults={{ kind: 'asset', type: 'bank' }}
        afterSave={async (row) => {
          const h = (row.history ?? []).filter((x: { date: string }) => x.date !== dayKey());
          await repo('accounts').update(row.id, { history: [...h, { date: dayKey(), balance: row.balance }] });
        }} />
    </>
  );
}

function QuickAdd({ money }: { money: (n: number) => string }) {
  const [v, setV] = useState({ type: 'expense' as 'expense' | 'income', amount: '', category: 'Food', description: '', date: dayKey(), method: '' });
  const cats = v.type === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
  const save = async () => {
    const amount = Number(v.amount);
    if (!(amount > 0)) return toast.error('Enter an amount');
    const snapshot = { ...v };
    setV({ ...v, amount: '', description: '' });
    await repo('transactions').create({ ...snapshot, amount });
    toast.success(`${snapshot.type === 'expense' ? 'Expense' : 'Income'} of ${money(amount)} added`);
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }} className="card flex flex-wrap items-center gap-2 p-3">
      <Segmented layoutId="qa-type" value={v.type} onChange={(type) => setV({ ...v, type, category: type === 'expense' ? 'Food' : 'Allowance' })} options={[{ value: 'expense', label: 'Expense', icon: TrendingDown }, { value: 'income', label: 'Income', icon: TrendingUp }]} />
      <Input type="number" inputMode="decimal" min={0} step="any" value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value })} placeholder="Amount" className="w-28" aria-label="Amount" />
      <Select value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })} className="w-36" aria-label="Category">{cats.map((c) => <option key={c}>{c}</option>)}</Select>
      <Input value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} placeholder="Description" className="min-w-[140px] flex-1" aria-label="Description" />
      <Input value={v.method} onChange={(e) => setV({ ...v, method: e.target.value })} placeholder="Method" className="w-24" aria-label="Payment method" />
      <Input type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} className="w-36" aria-label="Date" />
      <Button type="submit" variant="primary" icon={Plus}>Add</Button>
    </form>
  );
}

function Overview({ tx, budgets, subs, funds, accounts, month, money }: { tx: Transaction[]; budgets: Budget[]; subs: Subscription[]; funds: Fund[]; accounts: Account[]; month: string; money: (n: number) => string }) {
  const empty = !tx.length && !accounts.length && !budgets.length;
  return (
    <>
      <QuickAdd money={money} />
      {empty ? <div className="card"><EmptyState icon={Wallet} title="Your finances start empty" body="Log an expense or income above. Totals, budgets and trends are calculated only from what you enter." className="py-12" /></div> : <OverviewBody tx={tx} budgets={budgets} subs={subs} funds={funds} accounts={accounts} month={month} money={money} />}
    </>
  );
}

function OverviewBody({ tx, budgets, subs, funds, accounts, month, money }: { tx: Transaction[]; budgets: Budget[]; subs: Subscription[]; funds: Fund[]; accounts: Account[]; month: string; money: (n: number) => string }) {
  const sum = monthSummary(tx, month);
  const b = budgetStatus(budgets, tx, month);
  const nw = netWorth(accounts);
  const trend = Array.from({ length: 12 }, (_, i) => { const m = format(subMonths(parseISO(month + '-01'), 11 - i), 'yyyy-MM'); const s = monthSummary(tx, m); return { label: format(parseISO(m + '-01'), 'MMM yy'), Income: Math.round(s.income), Expenses: Math.round(s.expenses) }; });
  const cats = Object.entries(sum.byCategory).sort((a, b) => b[1] - a[1]);
  const subMonthly = subs.filter((x) => x.active).reduce((a, x) => a + monthlyCost(x), 0);
  return (
    <motion.div initial="hidden" animate="show" variants={stagger()} className="mt-4 space-y-4">
      <motion.div variants={fadeUp} className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatTile label="Income" value={money(sum.income)} icon={TrendingUp} tone="good" />
        <StatTile label="Expenses" value={money(sum.expenses)} icon={TrendingDown} />
        <StatTile label="Net (income − expenses)" value={money(sum.net)} tone={sum.net < 0 ? 'bad' : 'good'} icon={PiggyBank} sub={sum.saved ? `${money(sum.saved)} moved to savings` : undefined} />
        <StatTile label="Budget remaining" value={b.limit ? money(b.remaining) : '—'} sub={b.limit ? `of ${money(b.limit)} budgeted` : 'No budget this month'} tone={b.limit && b.remaining < 0 ? 'bad' : undefined} icon={Target} />
        <StatTile label="Net worth" value={accounts.length ? money(nw.net) : '—'} sub={accounts.length ? `${money(nw.liabilities)} in debts` : 'Add accounts to track'} icon={Landmark} />
      </motion.div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <motion.div variants={fadeUp} className="lg:col-span-2">
          <Card title="Monthly trend" icon={TrendingUp}><div className="h-[230px]"><ResponsiveContainer><BarChart data={trend}><CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="label" {...chartAxis} /><YAxis width={52} {...chartAxis} /><Tooltip {...chartTip} formatter={(v) => money(Number(v))} /><Legend wrapperStyle={{ fontSize: 11 }} /><Bar dataKey="Income" fill="#3ccf91" radius={[3, 3, 0, 0]} /><Bar dataKey="Expenses" fill="var(--accent)" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
        </motion.div>
        <motion.div variants={fadeUp}>
          <Card title="Where money went" icon={TrendingDown}>
            {!cats.length ? <EmptyState icon={TrendingDown} title="No expenses this month" /> : cats.slice(0, 8).map(([c, v], i) => (
              <div key={c} className="mb-2.5"><div className="mb-1 flex justify-between text-[12.5px]"><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: SERIES[i % SERIES.length] }} />{c}</span><span className="num text-subtle">{money(v)} · {Math.round((v / sum.expenses) * 100)}%</span></div><Progress value={(v / cats[0][1]) * 100} height={4} color={SERIES[i % SERIES.length]} /></div>
            ))}
          </Card>
        </motion.div>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <motion.div variants={fadeUp}>
          <Card title="Savings goals" icon={PiggyBank}>
            {!funds.length ? <div className="py-2 text-[12.5px] text-subtle">No savings goals yet.</div> : funds.map((f) => { const saved = fundSaved(f.id, tx); return <div key={f.id} className="mb-3"><div className="mb-1 flex justify-between text-[12.5px]"><span>{f.name}</span><span className="num text-subtle">{money(saved)} / {money(f.target)}</span></div><Progress value={(saved / f.target) * 100} height={5} color={f.color} /></div>; })}
          </Card>
        </motion.div>
        <motion.div variants={fadeUp}>
          <Card title={`Subscriptions · ${money(subMonthly)}/mo`} icon={Repeat}>
            {!subs.filter((x) => x.active).length ? <div className="py-2 text-[12.5px] text-subtle">No active subscriptions tracked.</div> : subs.filter((x) => x.active).slice(0, 6).map((x) => (
              <div key={x.id} className="flex items-center gap-2 py-1 text-[13px]"><span className="flex-1 truncate">{x.name}</span>{x.nextDate && <Badge color={differenceInCalendarDays(parseISO(x.nextDate), new Date()) <= 3 ? 'var(--warning)' : undefined}>{format(parseISO(x.nextDate), 'd MMM')}</Badge>}<span className="num w-24 text-right text-muted">{money(x.amount)}</span></div>
            ))}
          </Card>
        </motion.div>
      </div>
    </motion.div>
  );
}

function Transactions({ tx, month, money, onEdit }: { tx: Transaction[]; month: string; money: (n: number) => string; onEdit: (t: EditState) => void }) {
  const [q, setQ] = useState('');
  const [type, setType] = useState('all');
  const [allTime, setAllTime] = useState(false);
  const list = tx.filter((t) => (allTime || t.date.startsWith(month)) && (type === 'all' || t.type === type) && (!q || `${t.description} ${t.category} ${t.notes} ${t.method}`.toLowerCase().includes(q.toLowerCase())));
  const total = list.reduce((a, t) => a + (t.type === 'income' ? t.amount : t.type === 'expense' ? -t.amount : 0), 0);
  return (
    <>
      <QuickAdd money={money} />
      <div className="h-4" />
      <Card title={`${list.length} transactions · net ${money(total)}`} icon={ArrowLeftRight} action={
        <div className="flex flex-wrap gap-2">
          <div className="relative"><Search size={13} className="absolute top-1/2 left-2.5 -translate-y-1/2 text-subtle" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="h-8 w-36 py-1 pl-7 text-[12.5px]" /></div>
          <Select value={type} onChange={(e) => setType(e.target.value)} className="h-8 w-auto py-1 text-[12.5px]" aria-label="Type"><option value="all">All types</option>{TX_TYPE.map((t) => <option key={t} value={t}>{TX_LABEL[t]}</option>)}</Select>
          <label className="flex items-center gap-1.5 text-[12px] text-muted"><input type="checkbox" checked={allTime} onChange={(e) => setAllTime(e.target.checked)} className="accent-[var(--accent)]" />All time</label>
        </div>
      }>
        <DataTable rows={list.slice(0, 300)} icon={ArrowLeftRight} empty="No transactions" onOpen={onEdit} columns={[
          { label: 'Date', render: (t) => <span className="num text-muted">{format(parseISO(t.date), 'd MMM yy')}</span> },
          { label: 'Description', render: (t) => <div><div>{t.description || t.category}</div>{t.method && <div className="text-[11px] text-subtle">{t.method}</div>}</div> },
          { label: 'Category', render: (t) => <Badge>{t.category}</Badge>, hideMobile: true },
          { label: 'Type', render: (t) => <span className="text-[12px] text-subtle">{TX_LABEL[t.type]}</span>, hideMobile: true },
          { label: 'Amount', className: 'text-right', render: (t) => <span className={cn('num font-medium', t.type === 'income' && 'text-success')}>{t.type === 'expense' ? '−' : t.type === 'income' ? '+' : ''}{money(t.amount)}</span> },
        ]} />
      </Card>
    </>
  );
}

function BudgetView({ budgets, tx, month, money }: { budgets: Budget[]; tx: Transaction[]; month: string; money: (n: number) => string }) {
  const st = budgetStatus(budgets, tx, month);
  const { byCategory } = monthSummary(tx, month);
  const [draft, setDraft] = useState({ category: 'Food', limit: '' });
  const prev = format(subMonths(parseISO(month + '-01'), 1), 'yyyy-MM');
  const prevBudgets = budgets.filter((b) => b.month === prev);
  const upsert = async (category: string, limit: number) => {
    const ex = budgets.find((b) => b.month === month && b.category === category);
    if (ex) await repo('budgets').update(ex.id, { limit }); else await repo('budgets').create({ month, category, limit });
  };
  const unbudgeted = Object.entries(byCategory).filter(([c]) => !st.rows.some((r) => r.category === c));
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]">
      <Card title={`Budget · ${money(st.spent)} of ${money(st.limit)}`} icon={Target}>
        {st.limit > 0 && <Progress value={(st.spent / st.limit) * 100} height={8} className="mb-4" color={st.spent > st.limit ? 'var(--danger)' : undefined} />}
        {!st.rows.length ? <EmptyState icon={Target} title="No budget for this month" body={prevBudgets.length ? undefined : 'Set limits per category on the right.'} action={prevBudgets.length ? <Button icon={Copy} onClick={async () => { for (const b of prevBudgets) await upsert(b.category, b.limit); toast.success('Copied last month’s budget'); }}>Copy last month ({prevBudgets.length})</Button> : undefined} /> : st.rows.sort((a, b) => b.spent / b.limit - a.spent / a.limit).map((r) => (
          <div key={r.id} className="group mb-3">
            <div className="mb-1 flex items-center justify-between text-[13px]"><span>{r.category}</span><span className={cn('num text-[12px]', r.remaining < 0 ? 'text-danger' : 'text-subtle')}>{money(r.spent)} / {money(r.limit)} · {r.remaining < 0 ? `${money(-r.remaining)} over` : `${money(r.remaining)} left`}</span></div>
            <div className="flex items-center gap-2"><Progress value={r.limit ? (r.spent / r.limit) * 100 : 100} height={6} color={r.remaining < 0 ? 'var(--danger)' : r.spent / r.limit > 0.85 ? 'var(--warning)' : undefined} /><button className="text-[11px] text-subtle opacity-0 group-hover:opacity-100 hover:text-danger" onClick={() => repo('budgets').purge(r.id)}>remove</button></div>
          </div>
        ))}
        {unbudgeted.length > 0 && <div className="mt-4 border-t border-line pt-3 text-[12px] text-subtle">Spending without a budget: {unbudgeted.map(([c, v]) => `${c} ${money(v)}`).join(' · ')}</div>}
      </Card>
      <Card title="Set a limit" icon={Plus}>
        <form onSubmit={async (e) => { e.preventDefault(); const l = Number(draft.limit); if (!(l >= 0) || draft.limit === '') return toast.error('Enter a limit'); await upsert(draft.category, l); setDraft({ ...draft, limit: '' }); toast.success('Budget saved'); }} className="space-y-2.5">
          <Select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select>
          <Input type="number" min={0} value={draft.limit} onChange={(e) => setDraft({ ...draft, limit: e.target.value })} placeholder="Monthly limit" />
          <Button type="submit" variant="primary" className="w-full">Save for {format(parseISO(month + '-01'), 'MMMM')}</Button>
        </form>
      </Card>
    </div>
  );
}

function Subs({ subs, money, onEdit }: { subs: Subscription[]; money: (n: number) => string; onEdit: (s: EditState) => void }) {
  const active = subs.filter((s) => s.active);
  const monthly = active.reduce((a, s) => a + monthlyCost(s), 0);
  const paid = async (s: Subscription) => {
    await repo('transactions').create({ date: dayKey(), amount: s.amount, type: 'expense', category: s.category || 'Subscriptions', description: s.name, method: '' });
    if (s.nextDate) await repo('subscriptions').update(s.id, { nextDate: advanceDate(s.nextDate, s.cycle) });
    toast.success(`Logged ${money(s.amount)} for ${s.name}`);
  };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3"><StatTile label="Monthly cost" value={money(monthly)} icon={Repeat} /><StatTile label="Yearly cost" value={money(monthly * 12)} icon={Repeat} /><StatTile label="Active" value={active.length} icon={Check} /></div>
      <Card title="Subscription tracker" icon={Repeat} action={<Button size="sm" variant="primary" icon={Plus} onClick={() => onEdit('new')}>Add</Button>}>
        <DataTable rows={subs} icon={Repeat} empty="No subscriptions tracked" onOpen={onEdit} columns={[
          { label: 'Name', render: (s) => <span className={cn(!s.active && 'text-subtle line-through')}>{s.name}</span> },
          { label: 'Amount', render: (s) => <span className="num">{money(s.amount)} <span className="text-subtle">/ {s.cycle.replace('ly', '')}</span></span> },
          { label: 'Monthly', render: (s) => <span className="num text-muted">{money(monthlyCost(s))}</span>, hideMobile: true },
          { label: 'Renews', render: (s) => (s.nextDate ? <span className="num">{format(parseISO(s.nextDate), 'd MMM yy')}</span> : '—') },
          { label: '', render: (s) => s.active && <button onClick={(e) => { e.stopPropagation(); paid(s); }} className="rounded-md border border-line px-2 py-1 text-[11.5px] text-muted hover:border-line-strong">Mark paid</button> },
        ]} />
      </Card>
    </div>
  );
}

function Funds({ funds, tx, money, onEdit }: { funds: Fund[]; tx: Transaction[]; money: (n: number) => string; onEdit: (s: EditState) => void }) {
  const [amt, setAmt] = useState<Record<string, string>>({});
  if (!funds.length) return <div className="card"><EmptyState icon={PiggyBank} title="No savings goals" body="Set a target, then log contributions as you save." action={<Button variant="primary" icon={Plus} onClick={() => onEdit('new')}>Add savings goal</Button>} /></div>;
  return (
    <>
      <div className="mb-3 flex justify-end"><Button variant="primary" icon={Plus} onClick={() => onEdit('new')}>Savings goal</Button></div>
      <motion.div initial="hidden" animate="show" variants={stagger()} className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {funds.map((f) => {
          const saved = fundSaved(f.id, tx);
          const days = f.targetDate ? differenceInCalendarDays(parseISO(f.targetDate), new Date()) : null;
          return (
            <motion.div key={f.id} variants={fadeUp} className="card p-4">
              <div className="mb-1 flex items-center gap-2"><span className="flex-1 text-[15px] font-semibold">{f.name}</span><button className="text-[12px] text-subtle hover:text-fg" onClick={() => onEdit(f)}>Edit</button></div>
              <div className="num mb-2 text-[13px] text-muted">{money(saved)} of {money(f.target)}{days != null && ` · ${days >= 0 ? `${days} days left` : 'target date passed'}`}</div>
              <Progress value={(saved / f.target) * 100} height={8} color={f.color} />
              <form className="mt-3 flex gap-2" onSubmit={async (e) => { e.preventDefault(); const a = Number(amt[f.id]); if (!(a > 0)) return toast.error('Enter an amount'); await repo('transactions').create({ date: dayKey(), amount: a, type: 'saving', category: 'Savings', description: `Saved toward ${f.name}`, fundId: f.id }); setAmt({ ...amt, [f.id]: '' }); toast.success(`${money(a)} added to ${f.name}`); }}>
                <Input type="number" min={0} value={amt[f.id] ?? ''} onChange={(e) => setAmt({ ...amt, [f.id]: e.target.value })} placeholder="Contribution" className="h-8 py-1" />
                <Button type="submit" size="sm">Add</Button>
              </form>
            </motion.div>
          );
        })}
      </motion.div>
    </>
  );
}

function NetWorth({ accounts, money, onEdit }: { accounts: Account[]; money: (n: number) => string; onEdit: (s: EditState) => void }) {
  const nw = netWorth(accounts);
  const hist = useMemo(() => netWorthHistory(accounts).map((h) => ({ date: format(parseISO(h.date), 'd MMM yy'), net: Math.round(h.net) })), [accounts]);
  const debts = accounts.filter((a) => a.kind === 'liability');
  const [bal, setBal] = useState<Record<string, string>>({});
  const update = async (a: Account) => {
    const v = Number(bal[a.id]);
    if (bal[a.id] === undefined || bal[a.id] === '' || Number.isNaN(v)) return;
    await repo('accounts').update(a.id, { balance: v, history: [...a.history.filter((h) => h.date !== dayKey()), { date: dayKey(), balance: v }] });
    setBal({ ...bal, [a.id]: '' });
    toast.success(`${a.name} updated`);
  };
  if (!accounts.length) return <div className="card"><EmptyState icon={Landmark} title="No accounts yet" body="Add what you own (bank, cash, investments) and what you owe (loans, cards). You update the balances yourself. Nothing connects to a bank." action={<Button variant="primary" icon={Plus} onClick={() => onEdit('new')}>Add account</Button>} /></div>;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3"><StatTile label="Assets" value={money(nw.assets)} tone="good" /><StatTile label="Liabilities" value={money(nw.liabilities)} /><StatTile label="Net worth" value={money(nw.net)} tone={nw.net < 0 ? 'bad' : 'good'} /></div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="Net worth over time" icon={TrendingUp}>{hist.length < 2 ? <EmptyState icon={TrendingUp} title="Update balances over time to see a trend" /> : <div className="h-[200px]"><ResponsiveContainer><LineChart data={hist}><CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="date" {...chartAxis} /><YAxis width={56} {...chartAxis} /><Tooltip {...chartTip} formatter={(v) => money(Number(v))} /><Line type="monotone" dataKey="net" stroke="var(--accent)" strokeWidth={2} dot={{ r: 3 }} /></LineChart></ResponsiveContainer></div>}</Card>
        <Card title="Debt repayment" icon={Landmark}>
          {!debts.length ? <div className="py-2 text-[12.5px] text-subtle">No debts recorded.</div> : debts.map((d) => {
            const paid = d.principal ? Math.max(0, d.principal - Math.abs(d.balance)) : null;
            return <div key={d.id} className="mb-3"><div className="mb-1 flex justify-between text-[12.5px]"><span>{d.name}{d.interestRate ? <span className="text-subtle"> · {d.interestRate}%</span> : ''}</span><span className="num text-subtle">{money(Math.abs(d.balance))} left{d.principal ? ` of ${money(d.principal)}` : ''}</span></div>{d.principal ? <Progress value={(paid! / d.principal) * 100} height={5} color="var(--success)" /> : <div className="text-[11px] text-subtle">Add the original amount to see repayment progress.</div>}</div>;
          })}
        </Card>
      </div>
      <Card title="Accounts" icon={Landmark} action={<Button size="sm" variant="primary" icon={Plus} onClick={() => onEdit('new')}>Add</Button>}>
        {accounts.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center gap-2 border-b border-line py-2 last:border-0">
            <button onClick={() => onEdit(a)} className="min-w-0 flex-1 text-left"><div className="text-[13.5px]">{a.name}</div><div className="text-[11.5px] text-subtle">{a.kind === 'asset' ? 'Asset' : 'Liability'} · {a.type.replace('_', ' ')} · updated {a.history.length ? format(parseISO(a.history[a.history.length - 1].date), 'd MMM') : '—'}</div></button>
            <span className={cn('num w-32 text-right font-medium', a.kind === 'liability' && 'text-danger')}>{a.kind === 'liability' ? '−' : ''}{money(Math.abs(a.balance))}</span>
            <form onSubmit={(e) => { e.preventDefault(); update(a); }} className="flex gap-1"><Input type="number" step="any" value={bal[a.id] ?? ''} onChange={(e) => setBal({ ...bal, [a.id]: e.target.value })} placeholder="New balance" className="h-8 w-32 py-1 text-[12.5px]" /><Button type="submit" size="sm">Update</Button></form>
          </div>
        ))}
      </Card>
    </div>
  );
}
