import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Calculator, CheckCircle2, DownloadCloud, HardDrive, Loader2, RefreshCw, Trash2, X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useOfflinePacks } from '../hooks/useOfflinePacks';
import { useOnlineStatus } from '../hooks/useNetworkState';
import { useDestinationCatalog } from '../hooks/useDestinationCatalog';
import { getPackManifest } from '../api/packs';
import { cancelDownload, download, removePack } from '../offline/packManager';
import type { DestinationSummary } from '../types';
import { isPackExpired } from '../offline/packAdapter';
import { readStorageStatus, type StorageStatus } from '../offline/storageStatus';
import type { StoredPack } from '../offline/db';
import type { OutdatedPack } from '../offline/packStore';
import { ErrorState, LoadingState } from '../components/common/StatusViews';
import { useEstimateOwner } from '../components/planner/KeptEstimates';
import { readEstimates } from '../offline/estimateStore';
import { FAILURE_TEXT, formatSize } from '../components/offline/packText';
import { formatNumber, formatTimestamp, pick, pickLang } from '../utils/format';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';

/** Persistence and space used (PF 18.2; Offline-Frontend-Guideline 4.4). Never claims durability that was refused. */
/** #232: read with the packs, so the card is in the page's first frame instead of popping in afterwards. */
function useStorageStatus(packCount: number | null): StorageStatus | null {
  const [status, setStatus] = useState<StorageStatus | null>(null);
  useEffect(() => {
    void readStorageStatus().then(setStatus); // a later read keeps the card on screen until the new answer
  }, [packCount]);
  return status;
}

const StorageCard: React.FC<{ status: StorageStatus }> = ({ status }) => {
  const { language, t } = useLanguage();
  return (
    <section aria-labelledby="storage-heading" className="tonal-card p-5 flex flex-col gap-2">
      <h2 id="storage-heading" className="inline-flex items-center gap-2 text-sm font-bold font-title text-foreground">
        <HardDrive size={16} aria-hidden="true" />
        {t('এই ডিভাইসের সংরক্ষণ', 'Storage on this device')}
      </h2>
      <p className="text-sm text-foreground">
        {status.persistence === 'granted'
          ? t('ব্রাউজার সংরক্ষিত প্যাক স্থায়ীভাবে রাখার অনুমতি দিয়েছে।', 'The browser has agreed to keep saved packs.')
          : status.persistence === 'refused'
            ? t(
                'ব্রাউজার স্থায়ী সংরক্ষণের অনুমতি দেয়নি: জায়গা কম পড়লে সংরক্ষিত প্যাক মুছে যেতে পারে। যাত্রার আগে প্যাকগুলো এখানে আছে কি না দেখে নিন।',
                'The browser has not agreed to keep saved data: if space runs low, saved packs may be deleted. Check they are still here before you travel.',
              )
            : t('ব্রাউজার জানায়নি সংরক্ষিত প্যাক কতদিন থাকবে।', 'The browser does not say how long saved packs are kept.')}
      </p>
      {status.usageBytes !== null && (
        <p className="text-xs text-muted-foreground">
          {t('এই সাইটের ব্যবহৃত জায়গা', 'Space used by this site')}: {formatSize(status.usageBytes, language)}
        </p>
      )}
    </section>
  );
};

/** Delete with a confirmation (Offline-Frontend-Guideline 5.7): removes only this pack. */
const DeletePackButton: React.FC<{ destinationId: string; name: string; busy: boolean }> = ({ destinationId, name, busy }) => {
  const { t } = useLanguage();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="ghost" disabled={busy} className="text-destructive hover:text-destructive">
          <Trash2 aria-hidden="true" />
          {t('মুছুন', 'Delete')}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(`${name}-এর অফলাইন প্যাক মুছবেন?`, `Delete the offline pack for ${name}?`)}</DialogTitle>
          <DialogDescription>
            {t(
              'শুধু এই প্যাকটি এই ডিভাইস থেকে মুছে যাবে। ইন্টারনেট ছাড়া গাইডটি আর খোলা যাবে না, যদি না আবার সংরক্ষণ করেন।',
              'Only this pack is removed from this device. Without internet the guide will not open unless you save it again.',
            )}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline">{t('বাতিল', 'Cancel')}</Button>
          </DialogClose>
          <DialogClose asChild>
            <Button type="button" variant="destructive" onClick={() => void removePack(destinationId)}>
              <Trash2 aria-hidden="true" />
              {t('মুছুন', 'Delete')}
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const PackRow: React.FC<{ stored: StoredPack; estimated: boolean }> = ({ stored, estimated }) => {
  const { language, t } = useLanguage();
  const online = useOnlineStatus();
  const { jobs } = useOfflinePacks();
  const job = jobs[stored.destination_id];
  const { pack } = stored;
  const name = pick(language, pack.destination.name_bn, pack.destination.name_en);
  const expired = isPackExpired(stored);
  const busy = job?.status === 'downloading';

  const state = busy
    ? { icon: Loader2, spin: true, tone: 'text-primary', text: t('হালনাগাদ হচ্ছে…', 'Updating…') }
    : expired
      ? { icon: AlertTriangle, spin: false, tone: 'text-red-700 dark:text-red-300', text: t('পুরনো: সংযোগ ফিরলে হালনাগাদ করুন', 'Out of date: update when online') }
      : stored.update_available
        ? { icon: RefreshCw, spin: false, tone: 'text-amber-700 dark:text-amber-300', text: t('নতুন তথ্য আছে', 'Update available') }
        : { icon: CheckCircle2, spin: false, tone: 'text-primary', text: t('প্রস্তুত', 'Ready') };
  const StateIcon = state.icon;

  return (
    <li className="tonal-card p-5 flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <Link to={`/destinations/${stored.destination_id}`} lang={pickLang(language, pack.destination.name_bn, pack.destination.name_en)} className="text-lg font-bold font-title text-foreground hover:text-primary [overflow-wrap:anywhere]">
            {name}
          </Link>
          <p className="text-xs text-muted-foreground">
            {t('তৈরি', 'Snapshot')}: {formatTimestamp(pack.generated_at, language)} · {formatSize(stored.size_bytes, language)} ·{' '}
            {t(`${formatNumber(pack.reviews.count, 'bn')}টি রিভিউ`, `${pack.reviews.count} review${pack.reviews.count === 1 ? '' : 's'}`)}
          </p>
          <p className="text-xs text-muted-foreground">
            {t('মেয়াদ', 'Valid until')}: {formatTimestamp(pack.expires_at, language)}
          </p>
        </div>
        <p className={`inline-flex items-center gap-1.5 text-xs font-semibold ${state.tone}`}>
          <StateIcon size={14} className={state.spin ? 'motion-safe:animate-spin' : ''} aria-hidden="true" />
          {state.text}
        </p>
      </div>
      {job?.status === 'failed' && <p role="alert" className="text-xs text-destructive">{t(...FAILURE_TEXT[job.reason])}</p>}
      <div className="flex flex-wrap gap-2">
        <Link to={`/destinations/${stored.destination_id}`} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          {t('খুলুন', 'Open')}
        </Link>
        {estimated && (
          <Link to={`/planner?saved=${encodeURIComponent(stored.destination_id)}`} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            <Calculator aria-hidden="true" />
            {t('রাখা খরচের হিসাব', 'Kept cost estimate')}<span className="sr-only"> {name}</span>
          </Link>
        )}
        {online && (
          <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => void download(stored.destination_id)}>
            <RefreshCw aria-hidden="true" />
            {t('হালনাগাদ', 'Update')}
          </Button>
        )}
        <DeletePackButton destinationId={stored.destination_id} name={name} busy={busy} />
      </div>
    </li>
  );
};

/**
 * A stored pack this app version cannot read (H03; packFormat.ts): saved by an older version, or damaged. It is never
 * opened; Update downloads it again (the reconnect check also does). Delete removes it.
 */
const OutdatedRow: React.FC<{ old: OutdatedPack }> = ({ old }) => {
  const { language, t } = useLanguage();
  const online = useOnlineStatus();
  const { jobs } = useOfflinePacks();
  const job = jobs[old.destination_id];
  const busy = job?.status === 'downloading';
  const name = old.name_bn && old.name_en ? pick(language, old.name_bn, old.name_en) : (old.name_en ?? old.name_bn ?? t('একটি সংরক্ষিত গন্তব্য', 'A saved destination'));
  return (
    <li className="tonal-card p-5 flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-lg font-bold font-title text-foreground [overflow-wrap:anywhere]">{name}</p>
          {old.downloaded_at && (
            <p className="text-xs text-muted-foreground">
              {t('সংরক্ষণ', 'Saved')}: {formatTimestamp(old.downloaded_at, language)}
              {old.size_bytes !== null && ` · ${formatSize(old.size_bytes, language)}`}
            </p>
          )}
        </div>
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
          {busy ? <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />}
          {busy ? t('হালনাগাদ হচ্ছে…', 'Updating…') : t('হালনাগাদ দরকার', 'Needs an update')}
        </p>
      </div>
      <p className="text-sm text-foreground">
        {online
          ? t('অ্যাপের পুরনো সংস্করণে সংরক্ষিত, তাই এই সংস্করণে খোলা যায় না। হালনাগাদ করলে আবার পড়া যাবে।', "Saved by an older version of the app, so this version can't open it. Update it to read it again.")
          : t('অ্যাপের পুরনো সংস্করণে সংরক্ষিত, তাই এই সংস্করণে খোলা যায় না। ইন্টারনেট পেলে নিজে থেকেই হালনাগাদ হবে।', "Saved by an older version of the app, so this version can't open it. It updates itself when you are back online.")}
      </p>
      {job?.status === 'failed' && <p role="alert" className="text-xs text-destructive">{t(...FAILURE_TEXT[job.reason])}</p>}
      <div className="flex flex-wrap gap-2">
        {online && (
          <Button type="button" size="sm" disabled={busy} onClick={() => void download(old.destination_id)}>
            <RefreshCw aria-hidden="true" />
            {t('হালনাগাদ', 'Update')}
          </Button>
        )}
        <DeletePackButton destinationId={old.destination_id} name={name} busy={busy} />
      </div>
    </li>
  );
};

/** One destination not saved yet: its size first (Security 7.4: the user chooses), then Save. */
const SaveRow: React.FC<{ destination: DestinationSummary }> = ({ destination }) => {
  const { language, t } = useLanguage();
  const { jobs } = useOfflinePacks();
  const job = jobs[destination.id];
  const [size, setSize] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getPackManifest(destination.id, controller.signal)
      .then((m) => setSize(m.size_bytes))
      .catch(() => undefined);
    return () => controller.abort();
  }, [destination.id]);

  const busy = job?.status === 'downloading';
  const failed = job?.status === 'failed' ? job.reason : null;

  return (
    <li className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <Link to={`/destinations/${destination.id}`} lang={pickLang(language, destination.name_bn, destination.name_en)} className="text-sm font-bold font-title text-foreground hover:text-primary [overflow-wrap:anywhere]">
            {pick(language, destination.name_bn, destination.name_en)}
          </Link>
          <p lang={pickLang(language, destination.region_bn, destination.region_en)} className="text-xs text-muted-foreground">{pick(language, destination.region_bn, destination.region_en)}</p>
        </div>
        {busy ? (
          <div role="status" aria-live="polite" className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
              <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden="true" />
              {t('সংরক্ষণ হচ্ছে…', 'Saving…')}
            </span>
            <Button type="button" size="sm" variant="ghost" onClick={() => cancelDownload(destination.id)}>
              <X aria-hidden="true" />
              {t('বাতিল', 'Cancel')}
            </Button>
          </div>
        ) : (
          <Button type="button" size="sm" onClick={() => void download(destination.id)}>
            {failed ? <RefreshCw aria-hidden="true" /> : <DownloadCloud aria-hidden="true" />}
            {failed ? t('আবার চেষ্টা করুন', 'Try again') : t('সংরক্ষণ করুন', 'Save')}
            {/* #232: the size's room is kept (invisible) until it arrives, so the button doesn't widen and wrap. */}
            {size !== null ? ` (${formatSize(size, language)})` : <span className="invisible" aria-hidden="true">{` (${formatSize(999 * 1024, language)})`}</span>}
          </Button>
        )}
      </div>
      {failed && <p role="alert" className="text-xs text-destructive">{t(...FAILURE_TEXT[failed])}</p>}
    </li>
  );
};

/**
 * Packs are saved here, not from the destination page (Decisions: "No Save for offline on the destination
 * page"). Online only: the destinations this device has not saved yet.
 */
const SaveDestinations: React.FC<{ saved: Set<string> }> = ({ saved }) => {
  const { t } = useLanguage();
  const { data, error, loading, reload } = useDestinationCatalog();
  const unsaved = (data && !data.saved ? data.items : []).filter((d) => !saved.has(d.id));
  // M1-16: the empty state above points "below", so while the list loads, or if it fails, this section
  // says so (with Try again) instead of showing nothing.
  const listMissing = !data || data.saved;
  if (!listMissing && unsaved.length === 0 && saved.size > 0) return null; // everything is saved already
  const heading = (
    <h2 id="save-heading" className="inline-flex items-center gap-2 text-sm font-bold font-title text-foreground">
      <DownloadCloud size={16} className="text-primary" aria-hidden="true" />
      {t('গন্তব্য সংরক্ষণ করুন', 'Save a destination')}
    </h2>
  );
  if (listMissing && loading) {
    return (
      <section aria-labelledby="save-heading" className="flex flex-col gap-3">
        {heading}
        <LoadingState label={t('গন্তব্যের তালিকা লোড হচ্ছে…', 'Loading destinations…')} />
      </section>
    );
  }
  if (listMissing && error !== null) {
    return (
      <section aria-labelledby="save-heading" className="flex flex-col gap-3">
        {heading}
        <ErrorState error={error} onRetry={reload} />
      </section>
    );
  }
  if (listMissing) {
    // The server did not answer, so the catalogue fell back to what this device has saved: nothing new
    // to save from that, so say the list could not load and offer Try again.
    return (
      <section aria-labelledby="save-heading" role="alert" className="tonal-card p-5 flex flex-col items-start gap-3">
        {heading}
        <p className="text-sm text-foreground">
          {t('সার্ভারে পৌঁছানো যায়নি, তাই গন্তব্যের তালিকা আনা যায়নি।', 'The server could not be reached, so the destination list did not load.')}
        </p>
        <Button type="button" size="sm" onClick={reload}>
          <RefreshCw aria-hidden="true" />
          {t('আবার চেষ্টা করুন', 'Try again')}
        </Button>
      </section>
    );
  }
  if (unsaved.length === 0) {
    return (
      <section aria-labelledby="save-heading" className="tonal-card p-5 flex flex-col gap-3">
        {heading}
        <p className="text-sm text-muted-foreground">{t('এখন সংরক্ষণের মতো কোনো গন্তব্য নেই।', 'There are no destinations to save right now.')}</p>
      </section>
    );
  }
  return (
    <section aria-labelledby="save-heading" className="tonal-card p-5 flex flex-col gap-3">
      {heading}
      <ul className="flex flex-col divide-y divide-border">
        {[...unsaved]
          .sort((a, b) => a.name_en.localeCompare(b.name_en))
          .map((destination) => (
            <SaveRow key={destination.id} destination={destination} />
          ))}
      </ul>
    </section>
  );
};

/** Offline packs (R13; Offline-Frontend-Guideline 5.6, 5.7): what is saved, its state, save, delete, storage. */
export const OfflinePacksPage: React.FC = () => {
  const { t } = useLanguage();
  const online = useOnlineStatus();
  const { packs, outdated, storage } = useOfflinePacks();
  const storageStatus = useStorageStatus(packs?.length ?? null);
  // #232: the page body waits for both, so nothing below the packs is pushed down when the storage card arrives.
  const ready = packs !== null && storageStatus !== null;
  // Destinations with a cost estimate kept on this phone link to it, so the pack and the estimate travel together (#181).
  const owner = useEstimateOwner();
  const [estimated, setEstimated] = useState<Set<string>>(new Set());
  useEffect(() => { if (owner) void readEstimates(owner).then((rows) => setEstimated(new Set(rows.map((row) => row.destination_id)))); }, [owner]);

  return (
    <div className="flex flex-col gap-6 pb-12">
      <div>
        <h1 className="flex items-center gap-2 text-2xl sm:text-3xl font-bold font-title text-foreground tracking-tight">
          <DownloadCloud size={26} className="text-primary shrink-0" aria-hidden="true" />
          {t('অফলাইন প্যাক', 'Offline packs')}
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          {t(
            'সংরক্ষিত গন্তব্য গাইড ইন্টারনেট ছাড়াই খোলা যায়: সতর্কতা, জরুরি নম্বর ও সাম্প্রতিক রিভিউসহ। প্রতিটি প্যাক ৭ দিন বৈধ; সংযোগ ফিরলে নিজে থেকেই হালনাগাদ হয়।',
            'Saved destination guides open without internet, with advisories, emergency numbers and recent reviews. Each pack is valid for 7 days and updates itself when you are back online.',
          )}
        </p>
      </div>

      {!ready && <LoadingState />}

      {ready && storage !== 'ok' && (
        <p role="alert" className="tonal-card p-5 text-sm text-foreground">{t(...FAILURE_TEXT[storage])}</p>
      )}

      {ready && storage === 'ok' && packs.length === 0 && outdated.length === 0 && (
        <div role="status" className="tonal-card p-10 flex flex-col items-center gap-3 text-center">
          <DownloadCloud size={28} className="text-primary" aria-hidden="true" />
          <p className="text-base font-bold font-title text-foreground">{t('এখনো কোনো প্যাক সংরক্ষিত নেই', 'No packs saved yet')}</p>
          <p className="text-xs text-muted-foreground max-w-md">
            {online
              ? t('নিচের তালিকা থেকে একটি গন্তব্য বেছে "সংরক্ষণ করুন" চাপুন।', 'Choose a destination below and press "Save".')
              : t('ইন্টারনেট ফিরলে এখান থেকে গন্তব্য সংরক্ষণ করা যাবে।', 'When you are back online, you can save destinations here.')}
          </p>
        </div>
      )}

      {ready && outdated.length > 0 && (
        <ul className="flex flex-col gap-3">
          {outdated.map((old) => <OutdatedRow key={old.destination_id} old={old} />)}
        </ul>
      )}

      {ready && packs.length > 0 && (
        <ul className="flex flex-col gap-3">
          {[...packs]
            .sort((a, b) => a.pack.destination.name_en.localeCompare(b.pack.destination.name_en))
            .map((stored) => (
              <PackRow key={stored.destination_id} stored={stored} estimated={estimated.has(stored.destination_id)} />
            ))}
        </ul>
      )}

      {/* #232: storage sits under the saved packs and above the list that loads later, which can no longer push it. */}
      {ready && <StorageCard status={storageStatus} />}

      {ready && storage === 'ok' && online && <SaveDestinations saved={new Set([...packs.map((p) => p.destination_id), ...outdated.map((p) => p.destination_id)])} />}
    </div>
  );
};
