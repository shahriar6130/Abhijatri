import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { HardDrive } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useSession } from '../../context/SessionContext';
import { estimateOwner, forgetEstimate, readEstimates, type KeptEstimate } from '../../offline/estimateStore';
import { formatNumber, formatTimestamp, pick, pickLang } from '../../utils/format';
import { formatTaka } from '../../utils/planner';
import { EstimateResult } from './EstimateResult';
import { TripLinks } from './TripLinks';
import { Button } from '@/components/ui/button';

const muted = 'text-on-surface-variant dark:text-on-dark-muted';

/** The session's owner key for kept estimates (guest tag or member id), or null while it is not known. */
export function useEstimateOwner(): string | null {
  const { session } = useSession();
  return estimateOwner(session.kind === 'member' ? { kind: 'member', userId: session.userId } : { kind: 'guest', guestTag: session.guestTag });
}

/**
 * Estimates kept on this device (#181): readable without a connection, for guests too. `?saved=<destination id>`
 * opens one directly (the offline pack links here). A kept estimate is a copy from the day it was made.
 */
export const KeptEstimates: React.FC<{ refresh: number }> = ({ refresh }) => {
  const { language, t } = useLanguage();
  const owner = useEstimateOwner();
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState<KeptEstimate[] | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const openId = params.get('saved');
  useEffect(() => {
    if (!owner) { setRows([]); return; }
    let live = true;
    void readEstimates(owner).then((found) => { if (live) setRows(found); });
    return () => { live = false; };
  }, [owner, refresh]);
  const open = rows?.find((row) => row.destination_id === openId) ?? null;
  useEffect(() => { if (open) requestAnimationFrame(() => heading.current?.focus()); }, [open]);
  if (!rows || rows.length === 0) return null;
  const taka = (value: number) => formatTaka(value, (n) => formatNumber(n, language));
  const show = (id: string | null) => setParams((current) => { const next = new URLSearchParams(current); if (id) next.set('saved', id); else next.delete('saved'); return next; }, { replace: true });
  if (open) {
    return (
      <section aria-label={t('এই ডিভাইসে রাখা হিসাব', 'Estimate kept on this device')} className="flex flex-col gap-4">
        <p role="status" className="rounded-xl border p-3 text-sm bg-muted border-border flex gap-2">
          <HardDrive size={18} aria-hidden="true" className="shrink-0 mt-0.5" />
          <span>
            {t(
              `এটি ${formatTimestamp(open.saved_at, language)}-এ করা হিসাবের কপি, এই ডিভাইসে রাখা। ইন্টারনেট ছাড়াও দেখা যায়, কিন্তু এর পরে দাম বদলে থাকতে পারে; সংযোগ পেলে আবার হিসাব করুন।`,
              `This is a copy of the estimate made on ${formatTimestamp(open.saved_at, language)}, kept on this device. It opens without internet, but prices may have changed since; calculate again when you are online.`,
            )}
          </span>
        </p>
        <EstimateResult ref={heading} estimate={open.estimate} outdated={false} />
        <TripLinks destination={open.estimate.destination} />
        <Button type="button" variant="outline" className="self-start" onClick={() => show(null)}>{t('সব রাখা হিসাব দেখুন', 'Show all kept estimates')}</Button>
      </section>
    );
  }
  return (
    <section aria-labelledby="kept-estimates-heading" className="tonal-card p-5 flex flex-col gap-3">
      <h2 id="kept-estimates-heading" className="text-lg font-bold font-title flex gap-2 items-center"><HardDrive size={18} aria-hidden="true" />{t('এই ডিভাইসে রাখা হিসাব', 'Estimates kept on this device')}</h2>
      <p className={`text-sm ${muted}`}>{t('প্রতিটি গন্তব্যের শেষ হিসাব এখানে থাকে, ইন্টারনেট ছাড়াও খোলা যায়।', 'The last estimate for each destination stays here and opens without internet.')}</p>
      <ul className="flex flex-col divide-y divide-border">
        {rows.map((row) => {
          const name = pick(language, row.estimate.destination.name.bn, row.estimate.destination.name.en);
          return (
            <li key={row.destination_id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
              <div className="flex flex-col">
                <strong lang={pickLang(language, row.estimate.destination.name.bn, row.estimate.destination.name.en)}>{name}</strong>
                <span className={`text-sm ${muted}`}>{taka(row.estimate.display_total.expected)} · {formatTimestamp(row.saved_at, language)}</span>
              </div>
              <div className="flex gap-2">
                <Button type="button" size="sm" onClick={() => show(row.destination_id)}>{t('খুলুন', 'Open')}<span className="sr-only"> {name}</span></Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => void forgetEstimate(row.owner, row.destination_id).then(() => setRows(rows.filter((other) => other !== row)))}>{t('মুছুন', 'Delete')}<span className="sr-only"> {name}</span></Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
