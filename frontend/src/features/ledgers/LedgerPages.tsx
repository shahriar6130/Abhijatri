/**
 * Ledger pages (design 8.2): the list, creating a standalone ledger (screen 2), accepting an invitation
 * (token in the URL fragment, so it never reaches a server log) and one ledger's screens.
 */

import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { ApiError } from '../../api/client';
import { acceptInvitation, createLedger, listLedgers, previewInvitation, type LedgerListItem } from '../../api/ledgers';
import { checkBudget, type BudgetBasis } from './budget';
import { repeatedNames } from './names';
import { Notice, primaryButtonClass } from '../../components/auth/AccountUi';
import { SignInLink } from '../../components/common/SignInLink';
import { EmptyState, ErrorState, LoadingState } from '../../components/common/StatusViews';
import { useLanguage } from '../../context/LanguageContext';
import { useSession } from '../../context/SessionContext';
import { field } from './ExpenseForm';
import { BackToLedgers, BalanceWords, LedgerView, Waiting, panel } from './LedgerView';
import { digits, formatTaka } from './money';
import { readLedgers } from './offlineStore';
import { NEVER_MOVES_MONEY, fieldMessage, ledgerError, openLimitText, term } from './text';

const MemberOnly: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { session, status } = useSession();
  const { t } = useLanguage();
  if (status === 'loading') return <LoadingState />;
  if (session.kind !== 'member') {
    return <div className={panel}><p>{t('খরচের খাতা ব্যবহার করতে সাইন ইন করুন।', 'Sign in to use ledgers.')}</p><SignInLink className="underline font-semibold">{t('সাইন ইন করুন', 'Sign in')}</SignInLink></div>;
  }
  return <>{children}</>;
};

/** `/ledgers`: every ledger I am in, standalone and tour-linked, with my confirmed balance. */
export const LedgerListPage: React.FC = () => <MemberOnly><LedgerList /></MemberOnly>;

const LedgerList: React.FC = () => {
  const { t, language } = useLanguage();
  const { session } = useSession();
  const [data, setData] = useState<{ items: LedgerListItem[]; open_count: number; open_limit: number } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [state, setState] = useState<'OPEN' | 'CLOSED' | ''>('OPEN');
  useEffect(() => {
    setData(null);
    listLedgers(state || undefined).then(setData).catch(async (reason) => {
      setError(reason);
      // Offline: list the copies kept on this phone (15.1).
      if (session.kind === 'member') {
        const copies = await readLedgers(session.userId);
        setData({
          open_count: 0, open_limit: 20,
          items: copies.map((c) => {
            const s = c.summary as unknown as { ledger: { id: string; kind: 'STANDALONE' | 'TOUR'; title: string; state: string; tour_public_id: string | null }; you: { role: string; confirmed_balance_paisa: number; pending_incoming_paisa: number; pending_outgoing_paisa: number }; totals: { spent_paisa: number } };
            return { id: s.ledger.id, kind: s.ledger.kind, title: s.ledger.title, state: s.ledger.state, tour_public_id: s.ledger.tour_public_id, role: s.you.role, my_confirmed_balance_paisa: s.you.confirmed_balance_paisa, my_pending_incoming_paisa: s.you.pending_incoming_paisa, my_pending_outgoing_paisa: s.you.pending_outgoing_paisa, total_paisa: s.totals.spent_paisa, needs_my_confirmation: 0, participant_count: 0, start_date: null, end_date: null, updated_at: c.synced_at, seq: c.seq } as LedgerListItem;
          }),
        });
      }
    });
  }, [state, session]);
  return (
    <div className="flex flex-col gap-4 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">{term(t, 'ledgers')}</h1>
        <Link className={`${primaryButtonClass} px-5 inline-flex items-center gap-2`} to="/ledgers/new"><Plus aria-hidden="true" className="size-5" />{t('নতুন খাতা', 'New ledger')}</Link>
      </div>
      <p>{t('ভ্রমণের যৌথ খরচ লিখুন, কে কত দেবেন দেখুন, আর পরিশোধ নিশ্চিত করুন।', "Record a trip's shared spending, see who owes whom, and confirm payments.")}</p>
      <div role="radiogroup" className="flex gap-2">
        {([['OPEN', t('খোলা', 'Open')], ['CLOSED', t('বন্ধ', 'Closed')], ['', t('সব', 'All')]] as const).map(([value, label]) => (
          <button key={value} role="radio" aria-checked={state === value} onClick={() => setState(value)} className={`rounded-full px-4 min-h-11 text-sm ${state === value ? 'bg-primary text-primary-foreground font-semibold' : 'border border-surface-muted/40'}`}>{label}</button>
        ))}
      </div>
      {Boolean(error) && data && <Notice tone="info">{t('সংযোগ নেই: এই ফোনে রাখা খাতাগুলো দেখানো হচ্ছে।', 'No connection: showing the ledgers kept on this phone.')}</Notice>}
      {!data && (error ? <ErrorState error={error} /> : <LoadingState />)}
      {data && data.items.length === 0 && <EmptyState title={t('এখনো কোনো খাতা নেই', 'No ledgers yet')} hint={t('একটি ভ্রমণের জন্য নতুন খাতা খুলুন, অথবা ট্যুর নিশ্চিত হলে তার খাতা এখানে দেখা যাবে।', "Start one for a trip, or a confirmed tour's ledger will appear here.")} />}
      <ul className="grid md:grid-cols-2 gap-3">
        {data?.items.map((l) => (
          <li key={l.id}>
            <Link to={`/ledgers/${l.id}`} className={`${panel} hover:border-primary`}>
              <span className="flex justify-between gap-2"><strong>{l.title}</strong><span className="text-xs">{l.kind === 'TOUR' ? t('ট্যুর', 'Tour') : t('নিজস্ব', 'Standalone')}{l.state !== 'OPEN' ? t(' · বন্ধ', ' · closed') : ''}</span></span>
              <span className="font-semibold"><BalanceWords paisa={l.my_confirmed_balance_paisa} /></span>
              {l.my_pending_outgoing_paisa > 0 && <Waiting>{t(`${formatTaka(l.my_pending_outgoing_paisa, language)} নিশ্চিতকরণের অপেক্ষায়`, `${formatTaka(l.my_pending_outgoing_paisa, language)} waiting for confirmation`)}</Waiting>}
              {l.needs_my_confirmation > 0 && <Waiting>{t(`${digits(l.needs_my_confirmation, language)}টি পরিশোধ আপনার নিশ্চিতকরণের অপেক্ষায়`, `${l.needs_my_confirmation} payment${l.needs_my_confirmation === 1 ? '' : 's'} waiting for you to confirm`)}</Waiting>}
              <span className="text-sm text-muted-foreground">{t('মোট', 'Total')} {formatTaka(l.total_paisa, language)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {data && data.open_limit > 0 && !error && <p className="text-sm text-muted-foreground">{openLimitText(t, data.open_count, data.open_limit, language)}</p>}
    </div>
  );
};

/** Screen 2: title and dates, people as names they can claim later, then an optional budget. */
export const CreateLedgerPage: React.FC = () => <MemberOnly><CreateLedger /></MemberOnly>;

const CreateLedger: React.FC = () => {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [title, setTitle] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [names, setNames] = useState<string[]>(['']);
  const [basis, setBasis] = useState<BudgetBasis>('PER_PERSON_PER_DAY');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [key] = useState(() => crypto.randomUUID());
  const [clientId] = useState(() => crypto.randomUUID());
  const titleOk = title.trim().length >= 2 && title.trim().length <= 80;
  const datesOk = (!start && !end) || (Boolean(start) && Boolean(end) && end >= start);
  // The budget goes with the ledger in one request (#183): if the server refuses it, no ledger is made and the
  // message stays here, instead of a ledger without its budget.
  const budget = checkBudget(min, max, basis, Boolean(start && end));
  const budgetWrong = 'field' in budget ? budget : null;
  const [triedCreate, setTriedCreate] = useState(false);
  // Two people with one name make balances and payments ambiguous (#184).
  const repeated = repeatedNames(names);
  const create = async () => {
    setTriedCreate(true);
    if ('field' in budget) return;
    setBusy(true);
    setError(null);
    try {
      const made = await createLedger({ client_id: clientId, title: title.trim(), start_date: start || null, end_date: end || null, placeholders: names.map((n) => n.trim()).filter(Boolean).map((label) => ({ label })), ...(budget.plan ? { plan: budget.plan } : {}) }, key);
      navigate(`/ledgers/${made.ledger.id}/people`);
    } catch (problem) {
      // Name the budget box the server refused ("plan.min" / "plan.max"), so the message is not a riddle.
      const refused = problem instanceof ApiError ? problem.fieldErrors[0]?.field : undefined;
      const box = refused === 'plan.min' ? t('সর্বনিম্ন', 'Minimum') : refused === 'plan.max' ? t('সর্বোচ্চ', 'Maximum') : '';
      const text = ledgerError(t, problem);
      setError(box && !text.startsWith(box) && (problem as ApiError).fieldErrors[0]?.code !== 'BELOW_MINIMUM' ? `${box}: ${text}` : text);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="max-w-xl flex flex-col gap-4 pb-12">
      <BackToLedgers />
      <h1 className="text-3xl font-bold">{t('নতুন খরচের খাতা', 'New ledger')}</h1>
      <p className="text-sm" aria-live="polite">{t(`ধাপ ${digits(step, 'bn')} / ৩`, `Step ${step} of 3`)}</p>
      <div className={panel}>
        {step === 1 && (
          <>
            <label className="flex flex-col gap-1"><span className="font-semibold">{t('নাম', 'Title')}</span><input className={field} value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder={t('যেমন সিলেট ভ্রমণ', 'e.g. Sylhet trip')} /></label>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1"><span>{t('শুরু (ঐচ্ছিক)', 'Start (optional)')}</span><input type="date" className={field} value={start} onChange={(e) => setStart(e.target.value)} /></label>
              <label className="flex flex-col gap-1"><span>{t('শেষ', 'End')}</span><input type="date" className={field} value={end} onChange={(e) => setEnd(e.target.value)} /></label>
            </div>
            {!datesOk && <p className="text-sm text-error-alert">{t('দুটি তারিখই দিন, আর শেষের তারিখ শুরুর আগে নয়।', 'Give both dates, with the end not before the start.')}</p>}
            <button disabled={!titleOk || !datesOk} className={`${primaryButtonClass} px-5 self-start`} onClick={() => setStep(2)}>{t('পরের ধাপ', 'Next')}</button>
          </>
        )}
        {step === 2 && (
          <>
            <p>{t('যাঁরা যাচ্ছেন তাঁদের নাম লিখুন। তাঁরা পরে আমন্ত্রণ লিংক দিয়ে নিজের নাম দাবি করবেন। চাইলে এই ধাপ বাদ দিন।', 'Add the names of the people going. They claim their name later from an invite link. You can skip this.')}</p>
            {names.map((n, i) => (
              <div key={i} className="flex flex-col gap-1">
                <input className={field} value={n} maxLength={60} aria-label={t(`নাম ${i + 1}`, `Name ${i + 1}`)} aria-invalid={repeated.includes(i)} aria-describedby={repeated.includes(i) ? `name-${i}-repeated` : undefined} onChange={(e) => setNames(names.map((x, j) => (j === i ? e.target.value : x)))} />
                {repeated.includes(i) && <p id={`name-${i}-repeated`} className="text-sm text-error-alert">{t(`"${n.trim()}" নামটি আগেই আছে। আলাদা করে চেনা যায় এমন নাম দিন, যেমন "${n.trim()} (ঢাকা)"।`, `"${n.trim()}" is already on the list. Use a name that tells them apart, such as "${n.trim()} (Dhaka)".`)}</p>}
              </div>
            ))}
            {names.length < 29 && <button className="underline self-start min-h-11" onClick={() => setNames([...names, ''])}>{t('আরেকজন', 'Add another')}</button>}
            <div className="flex gap-3"><button className="underline min-h-11" onClick={() => setStep(1)}>{t('পেছনে', 'Back')}</button><button className={`${primaryButtonClass} px-5`} disabled={repeated.length > 0} onClick={() => setStep(3)}>{t('পরের ধাপ', 'Next')}</button></div>
          </>
        )}
        {step === 3 && (
          <>
            <p className="font-semibold">{term(t, 'plannedBudget')} {t('(ঐচ্ছিক)', '(optional)')}</p>
            <label className="flex flex-col gap-1"><span>{t('বাজেটের হিসাব', 'Budget basis')}</span>
            <select className={field} value={basis} onChange={(e) => setBasis(e.target.value as BudgetBasis)} aria-invalid={budgetWrong?.field === 'basis'} aria-describedby={budgetWrong?.field === 'basis' ? 'budget-problem' : undefined}>
              <option value="PER_PERSON_PER_DAY">{t('জনপ্রতি দৈনিক', 'Per person per day')}</option>
              <option value="PER_PERSON_PER_TRIP">{t('জনপ্রতি পুরো ভ্রমণ', 'Per person, whole trip')}</option>
              <option value="GROUP_PER_TRIP">{t('পুরো দল, পুরো ভ্রমণ', 'Whole group, whole trip')}</option>
            </select></label>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1"><span>{t('সর্বনিম্ন (৳)', 'Minimum (৳)')}</span><input className={field} inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} aria-invalid={triedCreate && budgetWrong?.field === 'min'} aria-describedby={triedCreate && budgetWrong?.field === 'min' ? 'budget-problem' : undefined} /></label>
              <label className="flex flex-col gap-1"><span>{t('সর্বোচ্চ (৳)', 'Maximum (৳)')}</span><input className={field} inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} aria-invalid={triedCreate && budgetWrong?.field === 'max'} aria-describedby={triedCreate && budgetWrong?.field === 'max' ? 'budget-problem' : undefined} /></label>
            </div>
            {budgetWrong && (budgetWrong.field === 'basis' || triedCreate) && <p id="budget-problem" role="alert" className="text-sm text-error-alert">{budgetWrong.code !== 'BELOW_MINIMUM' && budgetWrong.field !== 'basis' ? `${budgetWrong.field === 'min' ? t('সর্বনিম্ন', 'Minimum') : t('সর্বোচ্চ', 'Maximum')}: ` : ''}{fieldMessage(t, budgetWrong.code)}</p>}
            <p className="text-sm">{t('সংরক্ষিত ভ্রমণ পরিকল্পনা থেকে বাজেট নিতে চাইলে খাতা খোলার পর "বাজেট" পাতায় যান।', 'To use a saved Trip Brief, open the Budget page after creating the ledger.')}</p>
            {error && <Notice tone="error">{error}</Notice>}
            <div className="flex gap-3"><button className="underline min-h-11" onClick={() => setStep(2)}>{t('পেছনে', 'Back')}</button>
              <button disabled={busy || budgetWrong?.field === 'basis'} className={`${primaryButtonClass} px-5`} onClick={() => void create()}>{busy ? t('খোলা হচ্ছে…', 'Creating…') : t('খাতা খুলুন', 'Create ledger')}</button></div>
          </>
        )}
      </div>
      <Notice tone="info">{t(NEVER_MOVES_MONEY[0], NEVER_MOVES_MONEY[1])}</Notice>
    </div>
  );
};

/** `/ledgers/join#<token>`: title and inviter's first name only; one message for every bad token. */
export const JoinLedgerPage: React.FC = () => {
  const { t } = useLanguage();
  const { session, status } = useSession();
  const navigate = useNavigate();
  const token = typeof window !== 'undefined' ? window.location.hash.replace(/^#/, '') : '';
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof previewInvitation>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [key] = useState(() => crypto.randomUUID());
  useEffect(() => {
    if (session.kind !== 'member' || token.length < 20) return;
    previewInvitation(token).then(setPreview).catch((problem) => setError(ledgerError(t, problem)));
  }, [session.kind, token, t]);
  if (status === 'loading') return <LoadingState />;
  if (session.kind !== 'member') {
    return <div className={`${panel} max-w-xl`}><p>{t('আমন্ত্রণ গ্রহণ করতে সাইন ইন করুন; তারপর আবার এই লিংক খুলুন।', 'Sign in to accept the invitation, then open this link again.')}</p><SignInLink className="underline font-semibold">{t('সাইন ইন করুন', 'Sign in')}</SignInLink></div>;
  }
  if (token.length < 20) return <Notice tone="error">{ledgerError(t, new ApiError(404, 'INVITATION_INVALID', ''))}</Notice>;
  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      const joined = await acceptInvitation(token, key);
      window.history.replaceState(null, '', window.location.pathname); // drop the token from the address bar
      navigate(`/ledgers/${joined.ledger_id}`);
    } catch (problem) {
      setError(ledgerError(t, problem));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="max-w-xl flex flex-col gap-4">
      <BackToLedgers />
      <div className={panel}>
        <h1 className="text-2xl font-bold">{t('খরচের খাতায় আমন্ত্রণ', 'Ledger invitation')}</h1>
        {error && <Notice tone="error">{error}</Notice>}
        {!preview && !error && <LoadingState />}
        {preview && (
          <>
            <p>{t(`${preview.inviter_first_name} আপনাকে "${preview.ledger_title}" খাতায় যোগ দিতে বলেছেন।`, `${preview.inviter_first_name} invited you to "${preview.ledger_title}".`)}</p>
            <button disabled={busy} className={`${primaryButtonClass} px-5 self-start`} onClick={() => void accept()}>
              {preview.placeholder_label ? t(`এটি আমি: ${preview.placeholder_label}`, `This is me: ${preview.placeholder_label}`) : t('যোগ দিন', 'Join')}
            </button>
          </>
        )}
        <Notice tone="info">{t(NEVER_MOVES_MONEY[0], NEVER_MOVES_MONEY[1])}</Notice>
      </div>
    </div>
  );
};

/** `/ledgers/:ledgerId/*`. */
export const LedgerPage: React.FC = () => {
  const { ledgerId = '' } = useParams();
  return <MemberOnly><LedgerView ledgerId={ledgerId} /></MemberOnly>;
};
