import { useCallback, useEffect, useState } from 'react';
import {
  StaffError,
  archiveStaffCommunity,
  claimTask,
  communityPhotoUrl,
  createOpenCommunity,
  createPromotion,
  decideCommunityContent,
  decidePromotion,
  getCommunityQueue,
  heartbeatTask,
  listPromotions,
  listStaffCommunities,
  releaseTask,
  searchUsers,
  setCommunityModerators,
  transferCommunity,
  type CommunityDecision,
  type CommunityQueueItem,
  type CommunityReasonCode,
  type CommunityRow,
  type Promotion,
} from '../api';
import { errorText } from '../logic';
import type { Lang, Role, UserHit } from '../types';
import { Notice, makeT, type T } from '../ui';

/**
 * Community (Docs/api/API.md 5.26, staff part): the queue of community posts, replies and serious reports, every
 * community, and the advisory and price candidates. Every request is authorised again on the server.
 */

type Tab = 'queue' | 'communities' | 'candidates';
const key = () => crypto.randomUUID();
const name = (lang: Lang, c: { name_bn: string | null; name_en: string | null }) => (lang === 'bn' ? c.name_bn ?? c.name_en : c.name_en ?? c.name_bn) ?? '';

const REASON_LABEL: Record<string, [string, string]> = {
  PRE_MODERATION: ['পর্যালোচনার অপেক্ষায়', 'Waiting for review'],
  REPORTED: ['রিপোর্ট করা', 'Reported'],
  AUTO_HIDDEN: ['রিপোর্টে লুকানো', 'Hidden by a report'],
};
const SERIOUS = new Set(['privacy', 'harassment', 'safety_misinformation']);

function decisionWord(t: T, decision: string, status: string, reported: boolean): string {
  if (decision === 'RESTORE' && status === 'PUBLISHED' && reported) return t('রাখুন, রিপোর্ট খারিজ', 'Keep, dismiss report');
  if (decision === 'HIDE' && status === 'HIDDEN' && reported) return t('লুকানোই থাকুক', 'Keep hidden');
  if (decision === 'DELETE' && (status === 'WITHDRAWN' || status === 'DELETED')) return t('রিপোর্ট সঠিক, বন্ধ করুন', 'Close report as upheld');
  const words: Record<string, [string, string]> = {
    PUBLISH: ['প্রকাশ', 'Publish'], REJECT: ['প্রত্যাখ্যান', 'Reject'], HIDE: ['লুকান', 'Hide'], RESTORE: ['ফিরিয়ে আনুন', 'Restore'], DELETE: ['মুছুন', 'Delete'],
  };
  return words[decision] ? t(...words[decision]) : decision;
}

export function Community({ lang, role }: { lang: Lang; role: Role }) {
  const t = makeT(lang);
  const [tab, setTab] = useState<Tab>('queue');
  return (
    <section className="stack">
      <div className="segmented" role="group" aria-label={t('কমিউনিটি', 'Community')}>
        {(['queue', 'communities', 'candidates'] as Tab[]).map((id) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>
            {id === 'queue' ? t('কাজের সারি', 'Queue') : id === 'communities' ? t('কমিউনিটি', 'Communities') : t('প্রস্তাবিত তথ্য', 'Candidates')}
          </button>
        ))}
      </div>
      {tab === 'queue' && <QueueTab lang={lang} />}
      {tab === 'communities' && <CommunitiesTab lang={lang} role={role} />}
      {tab === 'candidates' && <CandidatesTab lang={lang} />}
    </section>
  );
}

/* ====================================================================== queue */

function QueueTab({ lang }: { lang: Lang }) {
  const t = makeT(lang);
  const [reason, setReason] = useState('');
  const [items, setItems] = useState<CommunityQueueItem[] | null>(null);
  const [codes, setCodes] = useState<Record<string, CommunityReasonCode[]>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const load = useCallback(() => {
    setError(null);
    getCommunityQueue(reason || null)
      .then((page) => {
        setItems(page.items);
        setCodes(page.reason_codes);
      })
      .catch((failure) => setError(errorText(failure, lang)));
  }, [reason, lang]);
  useEffect(load, [load]);
  const item = items?.find((i) => i.task.id === selected) ?? null;
  return (
    <div className="queue-layout">
      <div className="list-pane">
        <div className="segmented" role="group" aria-label={t('কারণ', 'Reason')}>
          {['', 'PRE_MODERATION', 'REPORTED', 'AUTO_HIDDEN'].map((r) => (
            <button key={r || 'all'} type="button" aria-pressed={reason === r} onClick={() => setReason(r)}>{r ? t(...REASON_LABEL[r]) : t('সব', 'All')}</button>
          ))}
        </div>
        <button type="button" className="ghost" onClick={load}>{t('আবার লোড', 'Reload')}</button>
        {error && <Notice tone="error">{error}</Notice>}
        {notice && <Notice tone="success">{notice}</Notice>}
        {items === null && !error && <p className="muted">{t('লোড হচ্ছে…', 'Loading…')}</p>}
        {items?.length === 0 && <p className="muted">{t('পর্যালোচনার কিছু নেই।', 'Nothing to review.')}</p>}
        <ul className="list">
          {items?.map((i) => (
            <li key={i.task.id}>
              <button type="button" className={`item${selected === i.task.id ? ' selected' : ''}`} onClick={() => setSelected(i.task.id)}>
                <span className="item-title">{i.content.title ?? (i.content.body ?? '').slice(0, 80)}</span>
                <span className="row small">
                  <span className="tag">{t(...REASON_LABEL[i.reason])}</span>
                  <span className="tag">{i.target_kind === 'POST' ? t('পোস্ট', 'Post') : t('উত্তর', 'Reply')}</span>
                  {i.task.priority >= 2 && <span className="tag warn">{t('জরুরি', 'Urgent')}</span>}
                  {i.flags.includes('PHONE_NUMBER') && <span className="tag warn">{t('ফোন নম্বর', 'Phone number')}</span>}
                  <span className="muted">{name(lang, i.community)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="detail-pane">
        {item ? (
          <QueueDetail
            key={item.task.id}
            lang={lang}
            item={item}
            codes={codes}
            onDone={(text) => {
              setNotice(text);
              setSelected(null);
              load();
            }}
          />
        ) : (
          <p className="muted">{t('বাঁ দিক থেকে একটি কাজ বেছে নিন।', 'Choose a task on the left.')}</p>
        )}
      </div>
    </div>
  );
}

function QueueDetail({ lang, item, codes, onDone }: { lang: Lang; item: CommunityQueueItem; codes: Record<string, CommunityReasonCode[]>; onDone: (text: string) => void }) {
  const t = makeT(lang);
  const [lease, setLease] = useState<string | null>(item.task.lease_token);
  const [decision, setDecision] = useState<CommunityDecision | null>(null);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [target, setTarget] = useState<'ADVISORY_CANDIDATE' | 'PRICE_CANDIDATE'>('ADVISORY_CANDIDATE');
  const content = item.content;
  const reported = item.reports.length > 0;
  // Keep the lease alive while the task is open here, as the main queue does.
  useEffect(() => {
    if (!lease) return undefined;
    const beat = window.setInterval(() => {
      heartbeatTask(item.task.id, lease).catch(() => setLease(null));
    }, 60_000);
    return () => window.clearInterval(beat);
  }, [lease, item.task.id]);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (failure) {
      setError(failure instanceof StaffError && failure.code === 'LEASE_LOST' ? t('লিজ শেষ হয়েছে। আবার নিন।', 'The lease ended. Claim the task again.') : errorText(failure, lang));
      if (failure instanceof StaffError && failure.code === 'LEASE_LOST') setLease(null);
    } finally {
      setBusy(false);
    }
  };
  const choose = (d: CommunityDecision) => {
    setDecision(d);
    setReason(codes[d.toLowerCase()]?.[0]?.code ?? '');
  };
  return (
    <div className="card stack">
      <p className="muted small">{name(lang, item.community)} · {item.target_kind === 'POST' ? t('পোস্ট', 'Post') : t('উত্তর', 'Reply')} · {content.status} · {t('ধাপ', 'Task')} {item.task.id.slice(0, 8)}</p>
      <div className="content-box">
        {content.title && <strong>{content.title}</strong>}
        {content.observed_on && <span className="small">{t('দেখা গেছে', 'Seen on')} {content.observed_on}{content.freshness?.stale ? ` · ${t('পুরোনো হতে পারে', 'may be out of date')}` : ''}</span>}
        <p className="content-text">{content.body ?? t('(লেখা মুছে ফেলা)', '(text removed)')}</p>
        <span className="muted small">{content.author.user_id ? content.author.display_name : t('মুছে ফেলা সদস্য', 'Deleted member')}</span>
        {content.media?.map((m) => (
          <div key={m.id}>
            {photos[m.id] ? <img src={photos[m.id]} alt={m.alt_text} style={{ maxWidth: '100%', borderRadius: 8 }} /> : (
              <button type="button" className="ghost" onClick={() => void communityPhotoUrl(content.id, m.id).then((link) => setPhotos((p) => ({ ...p, [m.id]: link.url }))).catch((failure) => setError(errorText(failure, lang)))}>
                {t('ছবি দেখুন', 'Show photo')}: {m.alt_text}
              </button>
            )}
          </div>
        ))}
      </div>
      {item.flags.includes('PHONE_NUMBER') && <Notice tone="info">{t('লেখায় ফোন নম্বর থাকতে পারে।', 'The text may contain a phone number.')}</Notice>}
      {reported && (
        <ul className="stack small">
          {item.reports.map((r) => (
            <li key={r.id}>
              <strong>{r.reason}</strong>{SERIOUS.has(r.reason) ? ` · ${t('গুরুতর', 'serious')}` : ''} · {r.reporter?.display_name ?? '—'} · {new Date(r.created_at).toLocaleString()}
              {r.community_decided_at && <span className="warn-text"> · {t('কমিউনিটি সিদ্ধান্ত নিয়েছে, স্টাফের সিদ্ধান্ত বাকি', 'decided in the community, waiting for staff')}</span>}
              {r.details && <p className="content-text">{r.details}</p>}
            </li>
          ))}
        </ul>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      <div className="lease-bar row between">
        {lease ? <span>{t('কাজটি আপনার কাছে আছে।', 'You hold this task.')}</span> : <span>{item.task.lease_active ? t('অন্য কেউ কাজটি নিয়েছেন।', 'Someone else holds this task.') : t('সিদ্ধান্ত নিতে আগে কাজটি নিন।', 'Claim the task to decide.')}</span>}
        {lease ? (
          <button type="button" className="ghost" disabled={busy} onClick={() => void run(async () => { await releaseTask(item.task.id, lease); setLease(null); })}>{t('ছেড়ে দিন', 'Release')}</button>
        ) : (
          <button type="button" className="primary" disabled={busy || item.task.lease_active} onClick={() => void run(async () => { const task = await claimTask(item.task.id); setLease(task.lease_token ?? null); })}>{t('কাজটি নিন', 'Claim')}</button>
        )}
      </div>
      {lease && (
        <div className="stack">
          <div className="row">
            {item.decisions.map((d) => (
              <button key={d} type="button" aria-pressed={decision === d} className={decision === d ? 'primary' : 'ghost'} onClick={() => choose(d)}>{decisionWord(t, d, content.status, reported)}</button>
            ))}
            {item.decisions.length === 0 && <span className="muted">{t('কোনো সিদ্ধান্ত নেওয়া যায় না।', 'No decision is possible.')}</span>}
          </div>
          {decision && (
            <form className="stack" onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                const body = { decision, reason_code: reason, note: note.trim() || null, expected_version: item.version, task_id: item.task.id, lease_token: lease };
                await decideCommunityContent(item.target_kind, item.id, body, key());
                onDone(t('সিদ্ধান্ত নেওয়া হয়েছে।', 'Decided.'));
              });
            }}>
              <label htmlFor="c-reason">{t('কারণ', 'Reason')}</label>
              <select id="c-reason" value={reason} onChange={(e) => setReason(e.target.value)}>
                {(codes[decision.toLowerCase()] ?? []).map((c) => <option key={c.code} value={c.code}>{lang === 'bn' ? c.bn : c.en}</option>)}
              </select>
              <label htmlFor="c-note">{t('নোট (ঐচ্ছিক; লেখক দেখবেন)', 'Note (optional; the author sees it)')}</label>
              <textarea id="c-note" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
              <button type="submit" className="primary" disabled={busy || !reason}>{t('নিশ্চিত করুন', 'Confirm')}</button>
            </form>
          )}
        </div>
      )}
      {item.target_kind === 'POST' && content.kind === 'FIELD_REPORT' && content.status === 'PUBLISHED' && (
        <div className="row">
          <select aria-label={t('কী হিসেবে', 'As')} value={target} onChange={(e) => setTarget(e.target.value as typeof target)}>
            <option value="ADVISORY_CANDIDATE">{t('সতর্কবার্তার প্রস্তাব', 'Advisory candidate')}</option>
            <option value="PRICE_CANDIDATE">{t('দামের প্রস্তাব', 'Price candidate')}</option>
          </select>
          <button type="button" className="ghost" disabled={busy} onClick={() => void run(async () => { await createPromotion(content.id, { target }, key()); onDone(t('প্রস্তাব হিসেবে চিহ্নিত।', 'Marked as a candidate.')); })}>{t('প্রস্তাব হিসেবে চিহ্নিত করুন', 'Mark as candidate')}</button>
        </div>
      )}
    </div>
  );
}

/* ====================================================================== communities */

function UserPicker({ lang, onPick }: { lang: Lang; onPick: (user: UserHit) => void }) {
  const t = makeT(lang);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<UserHit[]>([]);
  useEffect(() => {
    if (q.trim().length < 3) {
      setHits([]);
      return undefined;
    }
    const wait = window.setTimeout(() => void searchUsers(q.trim()).then((r) => setHits(r.items)).catch(() => setHits([])), 300);
    return () => window.clearTimeout(wait);
  }, [q]);
  return (
    <div className="stack">
      <input value={q} placeholder={t('নাম বা ইমেইল', 'Name or email')} aria-label={t('সদস্য খুঁজুন', 'Find a member')} onChange={(e) => setQ(e.target.value)} />
      <ul className="list">
        {hits.map((h) => <li key={h.user_id}><button type="button" className="item" onClick={() => onPick(h)}>{h.display_name} <span className="muted small">{h.email}</span></button></li>)}
      </ul>
    </div>
  );
}

function CommunitiesTab({ lang, role }: { lang: Lang; role: Role }) {
  const t = makeT(lang);
  const [filters, setFilters] = useState({ kind: '', status: '', q: '' });
  const [rows, setRows] = useState<CommunityRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState({ kind: 'TOPIC' as 'TOPIC' | 'DESTINATION', slug: '', name_bn: '', name_en: '', destination_id: '' });
  const [acting, setActing] = useState<{ row: CommunityRow; what: 'moderators' | 'transfer' | 'archive' } | null>(null);
  const superadmin = role === 'superadmin';
  const load = useCallback(() => {
    setError(null);
    listStaffCommunities({ kind: filters.kind || undefined, status: filters.status || undefined, q: filters.q.trim().length >= 2 ? filters.q.trim() : undefined })
      .then((page) => setRows(page.items))
      .catch((failure) => setError(errorText(failure, lang)));
  }, [filters, lang]);
  useEffect(load, [load]);
  const create = async () => {
    setError(null);
    try {
      await createOpenCommunity({ kind: form.kind, slug: form.slug.trim(), name_bn: form.name_bn.trim() || null, name_en: form.name_en.trim() || null, destination_id: form.destination_id.trim() || null }, key());
      setNotice(t('কমিউনিটি খোলা হয়েছে।', 'Community created.'));
      setForm({ ...form, slug: '', name_bn: '', name_en: '', destination_id: '' });
      load();
    } catch (failure) {
      setError(errorText(failure, lang) + (failure instanceof StaffError && failure.fieldErrors.length ? ` (${failure.fieldErrors.map((f) => f.field).join(', ')})` : ''));
    }
  };
  return (
    <div className="stack">
      <div className="row">
        <select aria-label={t('ধরন', 'Kind')} value={filters.kind} onChange={(e) => setFilters({ ...filters, kind: e.target.value })}>
          <option value="">{t('সব ধরন', 'All kinds')}</option><option value="DESTINATION">DESTINATION</option><option value="TOPIC">TOPIC</option><option value="PRIVATE">PRIVATE</option>
        </select>
        <select aria-label={t('অবস্থা', 'Status')} value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
          <option value="">{t('সব অবস্থা', 'All states')}</option><option value="ACTIVE">ACTIVE</option><option value="ARCHIVED">ARCHIVED</option>
        </select>
        <input aria-label={t('খুঁজুন', 'Search')} placeholder={t('নাম বা স্লাগ', 'Name or slug')} value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {notice && <Notice tone="success">{notice}</Notice>}
      {superadmin && (
        <form className="card stack" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <h2>{t('খোলা কমিউনিটি তৈরি', 'Create an open community')}</h2>
          <select aria-label={t('ধরন', 'Kind')} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as 'TOPIC' | 'DESTINATION' })}><option value="TOPIC">TOPIC</option><option value="DESTINATION">DESTINATION</option></select>
          <input aria-label="slug" placeholder="slug (lower-case-words)" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase() })} />
          <input aria-label={t('বাংলা নাম', 'Bangla name')} placeholder={t('বাংলা নাম', 'Bangla name')} value={form.name_bn} onChange={(e) => setForm({ ...form, name_bn: e.target.value })} />
          <input aria-label={t('ইংরেজি নাম', 'English name')} placeholder={t('ইংরেজি নাম', 'English name')} value={form.name_en} onChange={(e) => setForm({ ...form, name_en: e.target.value })} />
          {form.kind === 'DESTINATION' && <input aria-label="destination id" placeholder={t('গন্তব্যের আইডি', 'Destination id')} value={form.destination_id} onChange={(e) => setForm({ ...form, destination_id: e.target.value })} />}
          <button type="submit" className="primary" disabled={!form.slug.trim() || (!form.name_bn.trim() && !form.name_en.trim())}>{t('তৈরি করুন', 'Create')}</button>
        </form>
      )}
      <div className="table-wrap">
        <table>
          <thead><tr><th>{t('নাম', 'Name')}</th><th>{t('ধরন', 'Kind')}</th><th>{t('অবস্থা', 'Status')}</th><th>{t('সদস্য', 'Members')}</th><th>{t('মালিক', 'Owner')}</th><th /></tr></thead>
          <tbody>
            {rows?.map((r) => (
              <tr key={r.id}>
                <td>{name(lang, r)} <span className="muted small">{r.slug}</span></td>
                <td>{r.kind}</td><td>{r.status}</td><td>{r.member_count}</td><td>{r.owner?.display_name ?? '—'}</td>
                <td className="row">
                  {superadmin && r.status === 'ACTIVE' && (
                    <>
                      {r.kind !== 'PRIVATE' && <button type="button" className="ghost" onClick={() => setActing({ row: r, what: 'moderators' })}>{t('মডারেটর', 'Moderators')}</button>}
                      {r.kind === 'PRIVATE' && <button type="button" className="ghost" onClick={() => setActing({ row: r, what: 'transfer' })}>{t('মালিকানা', 'Owner')}</button>}
                      <button type="button" className="ghost" onClick={() => setActing({ row: r, what: 'archive' })}>{t('আর্কাইভ', 'Archive')}</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows?.length === 0 && <p className="muted">{t('কিছু নেই।', 'Nothing here.')}</p>}
      {acting && <CommunityAction lang={lang} acting={acting} onClose={() => setActing(null)} onDone={(text) => { setActing(null); setNotice(text); load(); }} />}
    </div>
  );
}

function CommunityAction({ lang, acting, onClose, onDone }: { lang: Lang; acting: { row: CommunityRow; what: 'moderators' | 'transfer' | 'archive' }; onClose: () => void; onDone: (text: string) => void }) {
  const t = makeT(lang);
  const { row, what } = acting;
  const [people, setPeople] = useState<UserHit[]>([]);
  const [reason, setReason] = useState('');
  const [codes, setCodes] = useState<CommunityReasonCode[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (what === 'archive') void getCommunityQueue().then((page) => { setCodes(page.reason_codes.archive ?? []); setReason(page.reason_codes.archive?.[0]?.code ?? ''); }).catch(() => undefined);
  }, [what]);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (what === 'moderators') await setCommunityModerators(row.id, people.map((p) => p.user_id), row.version, key());
      if (what === 'transfer') await transferCommunity(row.id, people[0].user_id, row.version, key());
      if (what === 'archive') await archiveStaffCommunity(row.id, row.version, reason, key());
      onDone(t('সম্পন্ন।', 'Done.'));
    } catch (failure) {
      setError(errorText(failure, lang));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="community-action">
      <div className="card modal-card stack">
        <h2 id="community-action">{name(lang, row)} · {what === 'moderators' ? t('মডারেটর', 'Moderators') : what === 'transfer' ? t('মালিকানা দিন', 'Transfer ownership') : t('আর্কাইভ', 'Archive')}</h2>
        {what === 'moderators' && <p className="muted small">{t('এই তালিকা পুরো মডারেটর তালিকা বদলে দেবে। কাউকে না রাখলে কেউ মডারেটর থাকবেন না।', 'This list replaces all moderators. An empty list removes them all.')}</p>}
        {what === 'archive' && <p className="muted small">{t('কেউ আর লিখতে পারবেন না। এটি ফেরানো যায় না।', 'Nobody can post any more. This cannot be undone.')}</p>}
        {what !== 'archive' && (
          <>
            <ul className="row">{people.map((p) => <li key={p.user_id}><button type="button" className="ghost" onClick={() => setPeople(people.filter((x) => x.user_id !== p.user_id))}>{p.display_name} ✕</button></li>)}</ul>
            <UserPicker lang={lang} onPick={(user) => setPeople(what === 'transfer' ? [user] : people.some((p) => p.user_id === user.user_id) ? people : [...people, user])} />
          </>
        )}
        {what === 'archive' && (
          <select aria-label={t('কারণ', 'Reason')} value={reason} onChange={(e) => setReason(e.target.value)}>
            {codes.map((c) => <option key={c.code} value={c.code}>{lang === 'bn' ? c.bn : c.en}</option>)}
          </select>
        )}
        {error && <Notice tone="error">{error}</Notice>}
        <div className="row">
          <button type="button" className="primary" disabled={busy || (what === 'transfer' && people.length !== 1) || (what === 'archive' && !reason)} onClick={() => void submit()}>{t('নিশ্চিত করুন', 'Confirm')}</button>
          <button type="button" className="ghost" onClick={onClose}>{t('বাতিল', 'Cancel')}</button>
        </div>
      </div>
    </div>
  );
}

/* ====================================================================== candidates */

function CandidatesTab({ lang }: { lang: Lang }) {
  const t = makeT(lang);
  const [status, setStatus] = useState('OPEN');
  const [rows, setRows] = useState<Promotion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refs, setRefs] = useState<Record<string, string>>({});
  const load = useCallback(() => {
    setError(null);
    listPromotions(status || null).then((page) => setRows(page.items)).catch((failure) => setError(errorText(failure, lang)));
  }, [status, lang]);
  useEffect(load, [load]);
  const answer = async (row: Promotion, decision: 'ACCEPTED' | 'DECLINED') => {
    setError(null);
    try {
      await decidePromotion(row.id, { decision, result_ref: decision === 'ACCEPTED' ? refs[row.id]?.trim() || null : null }, key());
      load();
    } catch (failure) {
      setError(errorText(failure, lang));
    }
  };
  return (
    <div className="stack">
      <p className="muted small">{t('সরেজমিন খবর থেকে সতর্কবার্তা বা দামের প্রস্তাব। এখান থেকে কিছু স্বয়ংক্রিয়ভাবে লেখা হয় না: রেকর্ডটি হাতে তৈরি করে তার আইডি দিন।', 'Advisory and price candidates from field reports. Nothing is written automatically: make the record by hand, then give its id here.')}</p>
      <div className="segmented" role="group" aria-label={t('অবস্থা', 'Status')}>
        {['OPEN', 'ACCEPTED', 'DECLINED', ''].map((s) => <button key={s || 'all'} type="button" aria-pressed={status === s} onClick={() => setStatus(s)}>{s || t('সব', 'All')}</button>)}
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {rows?.length === 0 && <p className="muted">{t('কিছু নেই।', 'Nothing here.')}</p>}
      <ul className="stack">
        {rows?.map((row) => (
          <li key={row.id} className="card stack">
            <p className="row small"><span className="tag">{row.target === 'ADVISORY_CANDIDATE' ? t('সতর্কবার্তা', 'Advisory') : t('দাম', 'Price')}</span><span className="tag">{row.status}</span>{row.community && <span className="muted">{name(lang, row.community)}</span>}</p>
            {row.post && <div className="content-box"><strong>{row.post.title}</strong><span className="small">{row.post.report_subject} · {row.post.observed_on}</span><p className="content-text">{row.post.body}</p></div>}
            {row.result_ref && <p className="small">{t('তৈরি রেকর্ড', 'Record made')}: {row.result_ref}</p>}
            {row.status === 'OPEN' && (
              <div className="row">
                <input aria-label={t('রেকর্ডের আইডি', 'Record id')} placeholder={t('তৈরি করা রেকর্ডের আইডি', 'Id of the record you made')} value={refs[row.id] ?? ''} onChange={(e) => setRefs({ ...refs, [row.id]: e.target.value })} />
                <button type="button" className="primary" disabled={!refs[row.id]?.trim()} onClick={() => void answer(row, 'ACCEPTED')}>{t('গ্রহণ', 'Accept')}</button>
                <button type="button" className="ghost" onClick={() => void answer(row, 'DECLINED')}>{t('বাতিল', 'Decline')}</button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
