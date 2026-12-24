/**
 * One ledger: the same screens for a standalone ledger and a tour's Budget tab (constraint 5, design 8.1).
 * Only the header (ledger title, or "Back to tour") and the people panel differ. Balances shown are
 * confirmed balances; pending payments sit beside them with a clock and "waiting", never as paid (CS-03).
 */

import React, { createContext, useContext, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { ArrowDownLeft, ArrowLeft, ArrowRight, ArrowUpRight, Clock, CloudOff, Plus, RefreshCw } from 'lucide-react';
import { answerSettlement, type LedgerSummary, type TransferView } from '../../api/ledgers';
import { Notice, primaryButtonClass } from '../../components/auth/AccountUi';
import { ErrorState, LoadingState } from '../../components/common/StatusViews';
import { useLanguage } from '../../context/LanguageContext';
import { useSession } from '../../context/SessionContext';
import { formatDateTime } from '../../utils/format';
import { digits, formatTaka, moneyProblem, parseMoney } from './money';
import { queueOp } from './offlineStore';
import { NEVER_MOVES_MONEY, ledgerError, term } from './text';
import { useLedger, type LedgerState } from './useLedger';
import {
  BalanceScreen, ExpenseDetailScreen, ExpenseEditorScreen, ExpensesScreen, PeopleScreen, PlanScreen, SettleScreen, SettlementsScreen, SyncScreen,
} from './LedgerScreens';

export const panel = 'tonal-card p-5 flex flex-col gap-3';

export interface LedgerContextValue extends LedgerState {
  ledgerId: string;
  base: string;
  can: (permission: string) => boolean;
  name: (participantId: string) => string;
  userId: string | null;
}
const LedgerContext = createContext<LedgerContextValue | null>(null);
export function useLedgerContext(): LedgerContextValue {
  const value = useContext(LedgerContext);
  if (!value) throw new Error('useLedgerContext outside LedgerView');
  return value;
}

/** Confirmed balance in words and an arrow, never colour alone (8.1). */
export const BalanceWords: React.FC<{ paisa: number; you?: boolean; name?: string }> = ({ paisa, you = true, name }) => {
  const { t, language } = useLanguage();
  const amount = formatTaka(Math.abs(paisa), language, { alwaysPaisa: true });
  if (paisa === 0) return <span>{you ? term(t, 'settled') : t(`${name ?? ''}-এর হিসাব মিলে গেছে`, `${name ?? ''} is all square`)}</span>;
  if (paisa < 0) {
    return <span className="inline-flex items-center gap-1"><ArrowUpRight aria-hidden="true" className="size-4" />{you ? `${term(t, 'youOwe')} ${amount}` : t(`${name} দেবেন ${amount}`, `${name} owes ${amount}`)}</span>;
  }
  return <span className="inline-flex items-center gap-1"><ArrowDownLeft aria-hidden="true" className="size-4" />{you ? `${term(t, 'youGetBack')} ${amount}` : t(`${name} পাবেন ${amount}`, `${name} gets back ${amount}`)}</span>;
};

/** A pending amount: amber clock and "waiting", never the green check or "paid" (constraint 3). */
export const Waiting: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 text-sm"><Clock aria-hidden="true" className="size-4" />{children}</span>
);

export const SyncChip: React.FC<{ state: LedgerState; to: string }> = ({ state, to }) => {
  const { t, language } = useLanguage();
  const waiting = state.ops.filter((op) => op.state !== 'SENT').length;
  const attention = state.ops.filter((op) => op.state === 'NEEDS_ATTENTION').length;
  const label = attention
    ? t(`${digits(attention, language)}টি এন্ট্রিতে মনোযোগ দরকার`, `${attention} need attention`)
    : waiting
      ? `${term(t, 'waitingToSync')}: ${digits(waiting, language)}`
      : state.fromCopy ? t('এই ফোনের কপি', 'Copy on this phone') : t('সিঙ্ক হয়েছে', 'Synced');
  return (
    <Link to={to} className={`inline-flex items-center gap-1 rounded-full px-3 min-h-11 text-sm border ${waiting || state.fromCopy ? 'border-amber-600 text-amber-800 dark:text-amber-300' : 'border-surface-muted/40'}`}>
      {state.fromCopy ? <CloudOff aria-hidden="true" className="size-4" /> : <RefreshCw aria-hidden="true" className="size-4" />}{label}
    </Link>
  );
};

export interface LedgerViewProps {
  ledgerId: string;
  /** Tour Budget tab: shows the dashboard only, with "Back to tour" on the nested screens. */
  tour?: { publicId: string; title: string } | null;
}

/** Back to the ledger list, on every ledger page outside a tour (the same link style as other back links). */
export const BackToLedgers: React.FC = () => {
  const { t } = useLanguage();
  return (
    <Link to="/ledgers" className="self-start inline-flex items-center gap-1.5 min-h-11 text-sm font-semibold text-primary underline-offset-4 hover:underline">
      <ArrowLeft size={14} aria-hidden="true" />
      {t('সব খরচের খাতা', 'All ledgers')}
    </Link>
  );
};

/** The ledger's screens, routed under `/ledgers/:ledgerId/*`; in a tour tab only the dashboard. */
export const LedgerView: React.FC<LedgerViewProps> = ({ ledgerId, tour = null }) => {
  const state = useLedger(ledgerId);
  const { t } = useLanguage();
  const { session } = useSession();
  const summary = state.summary;
  const base = `/ledgers/${ledgerId}`;
  // Outside a tour every state keeps a way back to the list, also while loading or after an error.
  const back = tour ? null : <BackToLedgers />;
  if (state.gone) return <div className="flex flex-col gap-4">{back}<Notice tone="error">{t('এই খাতাটি আর আপনার জন্য খোলা নেই। এই ফোনের কপি সরানো হয়েছে; না পাঠানো এন্ট্রি "সিঙ্ক" পাতা থেকে এক্সপোর্ট করা যায়।', 'This ledger is no longer open to you. The copy on this phone was removed; unsent entries can be exported from the Sync page.')}</Notice></div>;
  if (!summary) return <div className="flex flex-col gap-4">{back}{state.loading ? <LoadingState /> : <ErrorState error={state.error} onRetry={() => void state.reload()} />}</div>;
  const value: LedgerContextValue = {
    ...state,
    ledgerId,
    base,
    userId: session.kind === 'member' ? session.userId : null,
    can: (permission) => summary.permissions.includes(permission) && (summary.ledger.state === 'OPEN' || permission === 'settlement.answer' || permission === 'settlement.record_self' || permission === 'ledger.reopen'),
    name: (id) => summary.participants.find((p) => p.id === id)?.label ?? t('প্রাক্তন অংশগ্রহণকারী', 'Former participant'),
  };
  const links: [string, string, string][] = [
    ['', t('সারসংক্ষেপ', 'Overview'), 'end'],
    ['expenses', t('খরচ', 'Expenses'), ''],
    ['people', t('মানুষ', 'People'), ''],
    ['settlements', t('পরিশোধ', 'Settlements'), ''],
    ['plan', t('বাজেট', 'Budget'), ''],
    ['sync', t('সিঙ্ক', 'Sync'), ''],
  ];
  return (
    <LedgerContext.Provider value={value}>
      <div className="flex flex-col gap-4 pb-24">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            {!tour && (summary.ledger.tour_public_id ? <Link className="text-sm underline min-h-11 inline-flex items-center" to={`/tours/${summary.ledger.tour_public_id}/budget`}>← {t('ট্যুরে ফিরুন', 'Back to tour')}</Link> : back)}
            <h1 className="text-2xl font-bold">{tour ? term(t, 'ledger') : summary.ledger.title}</h1>
            {summary.ledger.state !== 'OPEN' && <p className="text-sm font-semibold">{t('খাতাটি বন্ধ: শুধু পাওয়া টাকা লেখা ও নিশ্চিত করা যায়।', 'This ledger is closed: only money received can still be recorded and confirmed.')}</p>}
          </div>
          <SyncChip state={state} to={`${base}/sync`} />
        </header>
        {state.fromCopy && state.copy && (
          <Notice tone="info">{t(`হালনাগাদ করা যায়নি। এই ফোনে রাখা ${formatDateTime(state.copy.synced_at, 'bn')}-এর কপি দেখানো হচ্ছে।`, `Couldn't update. Showing the copy from ${formatDateTime(state.copy.synced_at, 'en')}.`)}</Notice>
        )}
        {!tour && (
          <nav aria-label={t('খাতার অংশ', 'Ledger sections')} className="flex gap-1 overflow-x-auto">
            {links.map(([to, label, end]) => (
              <NavLink key={to} to={to ? `${base}/${to}` : base} end={Boolean(end)}
                className={({ isActive }) => `rounded-full px-4 min-h-11 inline-flex items-center whitespace-nowrap text-sm ${isActive ? 'bg-primary text-primary-foreground font-semibold' : 'border border-surface-muted/40'}`}>
                {label}
              </NavLink>
            ))}
          </nav>
        )}
        {tour ? <Dashboard summary={summary} /> : (
          <Routes>
            <Route index element={<Dashboard summary={summary} />} />
            <Route path="expenses" element={<ExpensesScreen />} />
            <Route path="expenses/new" element={<ExpenseEditorScreen mode="create" />} />
            <Route path="expenses/:expenseId" element={<ExpenseDetailScreen />} />
            <Route path="expenses/:expenseId/edit" element={<ExpenseEditorScreen mode="edit" />} />
            <Route path="expenses/:expenseId/correction" element={<ExpenseEditorScreen mode="correction" />} />
            <Route path="people" element={<PeopleScreen />} />
            <Route path="people/:participantId" element={<BalanceScreen />} />
            <Route path="settle" element={<SettleScreen />} />
            <Route path="settlements" element={<SettlementsScreen />} />
            <Route path="plan" element={<PlanScreen />} />
            <Route path="sync" element={<SyncScreen />} />
            <Route path="*" element={<Navigate to={base} replace />} />
          </Routes>
        )}
      </div>
    </LedgerContext.Provider>
  );
};

/** Screen 1 with screen 8 inside it. */
/** The label on every figure that counts entries this phone has not sent yet. */
export const Provisional: React.FC = () => {
  const { t } = useLanguage();
  return <p className="text-sm text-amber-700 dark:text-amber-400">{t('অস্থায়ী: এই ফোনে রাখা এন্ট্রি ধরে', 'Provisional: includes entries saved on this phone')}</p>;
};

export const queuedAmount = (raw: unknown, language: 'bn' | 'en') => {
  const text = String(raw ?? '');
  return moneyProblem(text) ? text : formatTaka(parseMoney(text), language, { alwaysPaisa: true });
};

const Dashboard: React.FC<{ summary: LedgerSummary }> = ({ summary }) => {
  const ctx = useLedgerContext();
  const { t, language } = useLanguage();
  const [notice, setNotice] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const you = summary.you;
  const provisional = ctx.provisional;
  const myBalance = provisional ? provisional.balances[you.participant_id] ?? you.confirmed_balance_paisa : you.confirmed_balance_paisa;
  const toMe = summary.pending_settlements.filter((s) => s.to === you.participant_id);
  const before = new Map(summary.transfers.map((tr) => [`${tr.from}-${tr.to}`, tr.waiting_paisa]));
  // Queued entries count in every figure on this page, all labelled provisional (15.4).
  const transfers: TransferView[] = provisional?.provisional
    ? provisional.transfers.map((tr) => ({ from: tr.from, to: tr.to, from_name: ctx.name(tr.from), to_name: ctx.name(tr.to), amount_paisa: tr.amount, amount: { amount: (tr.amount / 100).toFixed(2), currency: 'BDT' }, waiting_paisa: Math.min(tr.amount, before.get(`${tr.from}-${tr.to}`) ?? 0) }))
    : summary.transfers;
  const queuedTotal = ctx.ops.reduce((sum, op) => {
    const raw = String(op.body.amount ?? '');
    return op.kind === 'expense.create' && op.state !== 'NEEDS_ATTENTION' && !moneyProblem(raw) ? sum + parseMoney(raw) : sum;
  }, 0);
  const mine = [...transfers].sort((a, b) => Number(b.from === you.participant_id || b.to === you.participant_id) - Number(a.from === you.participant_id || a.to === you.participant_id));
  const allZero = transfers.length === 0 && summary.participants.every((p) => p.confirmed_balance_paisa === 0);

  const answer = async (settlementId: string, version: number, kind: 'CONFIRM' | 'REJECT') => {
    const key = crypto.randomUUID();
    setBusy(settlementId);
    setNotice(null);
    try {
      await answerSettlement(ctx.ledgerId, settlementId, kind, version, null, key);
      setNotice({ tone: 'success', text: kind === 'CONFIRM' ? t('নিশ্চিত করা হয়েছে।', 'Confirmed.') : t('"পাওয়া যায়নি" জানানো হয়েছে।', 'Marked as not received.') });
      await ctx.reload();
    } catch (error) {
      const offline = (error as { status?: number }).status === 0;
      if (offline && ctx.userId) {
        await queueOp(ctx.userId, ctx.ledgerId, { kind: 'settlement.answer', target_id: settlementId, body: { answer: kind, expected_version: version }, idempotency_key: key });
        setNotice({ tone: 'info', text: kind === 'CONFIRM' ? t('আপনার নিশ্চিতকরণ পাঠানো হবে। সার্ভার গ্রহণ না করা পর্যন্ত হিসাব বদলাবে না।', 'Your confirmation will be sent. Balances do not change until the server accepts it.') : t('এই ফোনে রাখা হয়েছে, পরে পাঠানো হবে।', 'Saved on this phone, will sync.') });
        await ctx.reload();
      } else setNotice({ tone: 'error', text: ledgerError(t, error) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="grid lg:grid-cols-3 gap-4">
      <div className="lg:col-span-2 flex flex-col gap-4 order-2 lg:order-1">
        <section className={panel} aria-labelledby="who-owes">
          <h2 id="who-owes" className="text-lg font-bold">{t('কে কাকে দেবেন', 'Who owes whom')}</h2>
          {provisional?.provisional && <Provisional />}
          {mine.length === 0 ? (
            <p>{allZero && summary.pending_settlements.length === 0 ? t('সবার হিসাব মিলে গেছে।', 'Everyone is settled.') : t(`${digits(summary.pending_settlements.length, language)}টি পরিশোধ নিশ্চিত হলে হিসাব মিলবে।`, `Settled once ${summary.pending_settlements.length} payment${summary.pending_settlements.length === 1 ? ' is' : 's are'} confirmed.`)}</p>
          ) : (
            <>
              <ul className="flex flex-col gap-2">
                {mine.map((row) => (
                  <li key={`${row.from}-${row.to}`} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 flex-wrap">{row.from_name}<ArrowRight aria-label={t('দেবেন', 'pays')} className="size-4" />{row.to_name} <strong className="tabular-nums">{formatTaka(row.amount_paisa, language, { alwaysPaisa: true })}</strong></span>
                    <span className="flex items-center gap-3">
                      {row.waiting_paisa > 0 && <Waiting>{row.to === summary.you.participant_id ? t(`আপনার নিশ্চিতকরণের অপেক্ষায় ${formatTaka(row.waiting_paisa, language)}`, `${formatTaka(row.waiting_paisa, language)} waiting for you to confirm`) : t(`${row.to_name}-এর নিশ্চিতকরণের অপেক্ষায় ${formatTaka(row.waiting_paisa, language)}`, `${formatTaka(row.waiting_paisa, language)} waiting for ${row.to_name} to confirm`)}</Waiting>}
                      <details className="text-sm">
                        <summary className="underline cursor-pointer min-h-11 inline-flex items-center">{t('কেন?', 'Why?')}</summary>
                        <p className="max-w-xs">{t(
                          `নিশ্চিত হিসাবে ${row.from_name} মোট খরচের ভাগের চেয়ে কম দিয়েছেন এবং ${row.to_name} বেশি দিয়েছেন। সবচেয়ে কম লেনদেনে সবার হিসাব মেলাতে এই পরিশোধটি বেছে নেওয়া হয়েছে। প্রত্যেকের হিসাব "মানুষ" পাতায় দেখা যায়।`,
                          `On confirmed amounts, ${row.from_name} paid less than their share and ${row.to_name} paid more. This payment is part of the fewest payments that settle everyone. Each person's sums are on the People page.`,
                        )}</p>
                      </details>
                      {((row.from === you.participant_id && summary.ledger.state === 'OPEN') || row.to === you.participant_id) && ctx.can('settlement.record_self') && (
                        <Link className="underline text-sm min-h-11 inline-flex items-center" to={`${ctx.base}/settle?with=${row.from === you.participant_id ? row.to : row.from}&amount=${(row.amount_paisa / 100).toFixed(2)}&direction=${row.from === you.participant_id ? 'PAID' : 'RECEIVED'}`}>{t('পরিশোধ লিখুন', 'Record payment')}</Link>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-sm text-muted-foreground">{summary.transfers_optimal ? t(`${digits(mine.length, language)}টি পরিশোধে সবার হিসাব মিলবে (সর্বনিম্ন)।`, `${mine.length} payment${mine.length === 1 ? ' settles' : 's settle'} everyone (minimum).`) : t(`${digits(mine.length, language)}টি পরিশোধে সবার হিসাব মিলবে (পাওয়া সবচেয়ে কম)।`, `${mine.length} payments settle everyone (fewest found).`)}</p>
            </>
          )}
        </section>
        <RecentExpenses />
        <Notice tone="info">{t(NEVER_MOVES_MONEY[0], NEVER_MOVES_MONEY[1])}</Notice>
      </div>
      <aside className="flex flex-col gap-4 order-1 lg:order-2">
        {toMe.length > 0 && (
          <section className={`${panel} border-2 border-amber-600`} aria-label={t('আপনার উত্তর দরকার', 'Needs your answer')}>
            {toMe.map((s) => (
              <div key={s.id} className="flex flex-col gap-2">
                <p>{t(`${s.from_name} বলছেন তিনি আপনাকে ${formatTaka(s.amount_paisa, language, { alwaysPaisa: true })} দিয়েছেন।`, `${s.from_name} says they paid you ${formatTaka(s.amount_paisa, language, { alwaysPaisa: true })}.`)}</p>
                <div className="flex flex-wrap gap-2">
                  <button disabled={busy === s.id} className={`${primaryButtonClass} px-4`} onClick={() => void answer(s.id, s.version, 'CONFIRM')}>{t('নিশ্চিত করুন', 'Confirm')}</button>
                  <button disabled={busy === s.id} className="rounded-full border px-4 min-h-11" onClick={() => void answer(s.id, s.version, 'REJECT')}>{t('পাইনি', 'Not received')}</button>
                </div>
              </div>
            ))}
          </section>
        )}
        {summary.open_corrections > 0 && <Link className="underline" to={`${ctx.base}/expenses?corrections=1`}>{t(`${digits(summary.open_corrections, language)}টি সংশোধনের অনুরোধ খোলা আছে`, `${summary.open_corrections} correction request${summary.open_corrections === 1 ? '' : 's'} open`)}</Link>}
        {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
        <section className={panel} aria-labelledby="my-balance">
          <h2 id="my-balance" className="text-lg font-bold">{t('আমার হিসাব', 'My balance')}</h2>
          <p className="text-2xl font-bold tabular-nums"><BalanceWords paisa={myBalance} /></p>
          {provisional?.provisional && <Provisional />}
          {you.pending_outgoing_paisa > 0 && <Waiting>{t(`${formatTaka(you.pending_outgoing_paisa, language, { alwaysPaisa: true })} প্রাপকের নিশ্চিতকরণের অপেক্ষায়`, `${formatTaka(you.pending_outgoing_paisa, language, { alwaysPaisa: true })} waiting for the receiver to confirm`)}</Waiting>}
          {you.pending_incoming_paisa > 0 && <Waiting>{t(`${formatTaka(you.pending_incoming_paisa, language, { alwaysPaisa: true })} আপনার নিশ্চিতকরণের অপেক্ষায়`, `${formatTaka(you.pending_incoming_paisa, language, { alwaysPaisa: true })} waiting for you to confirm`)}</Waiting>}
          {ctx.can('settlement.record_self') && <Link className={`${primaryButtonClass} px-4 self-start`} to={`${ctx.base}/settle`}>{summary.ledger.state === 'OPEN' ? term(t, 'settleUp') : t('পাওয়া টাকা লিখুন', 'Record money received')}</Link>}
        </section>
        <section className={panel} aria-labelledby="trip-total">
          <h2 id="trip-total" className="text-lg font-bold">{t('মোট খরচ', 'Trip total')}</h2>
          <p className="text-2xl font-bold tabular-nums">{formatTaka(summary.totals.spent_paisa + queuedTotal, language, { alwaysPaisa: true })}</p>
          {queuedTotal > 0 && <Provisional />}
          <p className="text-sm">{t(`${digits(summary.totals.expense_count, language)}টি খরচ`, `${summary.totals.expense_count} expense${summary.totals.expense_count === 1 ? '' : 's'}`)}{summary.totals.flagged ? t(` · ${digits(summary.totals.flagged, language)}টিতে প্রশ্ন`, ` · ${summary.totals.flagged} flagged`) : ''}</p>
          <Link className="underline text-sm" to={`${ctx.base}/plan`}>{t('বাজেট বনাম খরচ', 'Budget versus actual')}</Link>
        </section>
      </aside>
      {ctx.can('expense.add') && (
        <Link to={`${ctx.base}/expenses/new`} className={`${primaryButtonClass} fixed bottom-6 right-6 z-30 px-5 shadow-lg inline-flex items-center gap-2`}>
          <Plus aria-hidden="true" className="size-5" />{t('খরচ যোগ করুন', 'Add expense')}
        </Link>
      )}
    </div>
  );
};

const RecentExpenses: React.FC = () => {
  const ctx = useLedgerContext();
  const { t, language } = useLanguage();
  const cached = ctx.copy ? Object.values(ctx.copy.expenses) : [];
  const rows = (cached as unknown as { id: string; description: string; amount_paisa: number; incurred_on: string | null; created_at: string | null; deleted: boolean; payers: { name: string }[] }[])
    .filter((e) => !e.deleted)
    // Newest first: by the day it happened, then by when it was entered.
    .sort((a, b) => String(b.incurred_on).localeCompare(String(a.incurred_on)) || String(b.created_at).localeCompare(String(a.created_at)))
    .slice(0, 10);
  const queued = ctx.ops.filter((op) => op.kind === 'expense.create');
  return (
    <section className={panel} aria-labelledby="recent">
      <div className="flex justify-between items-center">
        <h2 id="recent" className="text-lg font-bold">{t('সাম্প্রতিক খরচ', 'Recent expenses')}</h2>
        <Link className="underline text-sm" to={`${ctx.base}/expenses`}>{t('সব দেখুন', 'See all')}</Link>
      </div>
      {rows.length === 0 && queued.length === 0 && <p>{t('এখনো কোনো খরচ নেই। প্রথমটি যোগ করুন: বাস, হোটেল, একবেলার খাবার।', 'No expenses yet. Add the first one: the bus, the hotel, a meal.')}</p>}
      <ul className="flex flex-col divide-y divide-surface-muted/30">
        {queued.map((op) => (
          <li key={op.op_id} className="py-2 flex justify-between gap-2"><span>{String(op.body.description ?? '')} <Waiting>{term(t, 'waitingToSync')}</Waiting></span><span className="tabular-nums">{queuedAmount(op.body.amount, language)}</span></li>
        ))}
        {rows.map((e) => (
          <li key={e.id} className="py-2"><Link to={`${ctx.base}/expenses/${e.id}`} className="flex justify-between gap-2 min-h-11 items-center"><span>{e.description}<span className="block text-sm text-muted-foreground">{term(t, 'paidBy')}: {e.payers.map((p) => p.name).join(', ')}</span></span><span className="tabular-nums">{formatTaka(e.amount_paisa, language, { alwaysPaisa: true })}</span></Link></li>
        ))}
      </ul>
    </section>
  );
};
