import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MapPin, Star } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useDestinationCatalog } from '../hooks/useDestinationCatalog';
import { EmptyState, ErrorState, OfflineEmptyState, OfflineSavedNotice, SlowNetworkHint } from '../components/common/StatusViews';
import { communityScore } from '../components/destination/RatingSummary';
import { GuestFeedbackLine, PhotoCredits } from '../components/destination/CardBits';
import { AdvisoriesPanel } from '../components/destination/AdvisoriesPanel';
import { VerifyInvite } from '../components/common/VerifyInvite';
import { destinationImage } from '../data/destinationImages';
import { buttonVariants } from '@/components/ui/button';
import { formatNumber, pick, pickLang } from '../utils/format';
import type { DestinationSummary } from '../types';

/**
 * The member and guest home (owner, 30 Nov 2026): one line of figures; then destination cards with the
 * front page's licensed photos, and beside them a panel of the destinations with advisories in effect
 * (above the cards on a phone). No decorative icons, shadows or hover lifts; a skeleton while loading.
 */
export const OverviewPage: React.FC = () => {
  const { language, t } = useLanguage();
  const { data: catalog, error, loading, reload } = useDestinationCatalog();
  // Offline the list holds only saved destinations, so site-wide counts are not shown.
  const savedOnly = catalog?.saved ?? false;
  const destinations = catalog?.items ?? [];
  const advisoryTotal = destinations.reduce((sum, d) => sum + d.active_advisory_count, 0);
  const guestReviewTotal = destinations.reduce((sum, d) => sum + d.guest_feedback.count, 0);

  const figures = [
    { value: destinations.length, label: t('প্রকাশিত গন্তব্য', 'published destinations') },
    { value: advisoryTotal, label: t('কার্যকর ভ্রমণ সতর্কতা', 'advisories in effect') },
    { value: guestReviewTotal, label: t('প্রকাশিত অতিথি রিভিউ', 'published guest reviews') },
  ];

  return (
    <div className="flex flex-col gap-8 pb-12">
      <div>
        <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold font-title text-foreground tracking-tight">
          {t('স্বাগতম অভিযাত্রীতে', 'Welcome to Abhijatri')}
        </h1>
        <p className="text-sm sm:text-base text-muted-foreground font-body mt-1">
          {t(
            'বাংলাদেশ ভ্রমণের জন্য সূত্র ও তারিখসহ গাইড, নিরাপত্তা সতর্কতা আর মডারেশন করা ভ্রমণকারীর রিভিউ।',
            'Source-dated guides, safety advisories and moderated traveller reviews for travel in Bangladesh.',
          )}
        </p>
      </div>

      {/* #197: what a Verified Member check unlocks, or where an open application stands. */}
      <VerifyInvite />

      {loading && <OverviewSkeleton />}
      {!loading && error !== null && <ErrorState error={error} onRetry={reload} />}

      {!loading && !error && savedOnly && (destinations.length === 0 ? <OfflineEmptyState /> : <OfflineSavedNotice count={destinations.length} />)}
      {!loading && !error && !savedOnly && destinations.length === 0 && (
        <EmptyState
          title={t('এখনো কোনো প্রকাশিত গন্তব্য নেই', 'No published destinations yet')}
          hint={t('গাইড প্রকাশিত হলে এখানে সংখ্যা ও সতর্কতা দেখা যাবে।', 'Counts and advisories appear here once guides are published.')}
        />
      )}
      {!loading && !error && destinations.length > 0 && (
        <>
          {!savedOnly && (
            <dl className="flex flex-wrap gap-x-10 gap-y-3 border-y border-border py-4">
              {figures.map(({ value, label }) => (
                <div key={label} className="flex items-baseline gap-2">
                  <dt className="sr-only">{label}</dt>
                  <dd className="text-2xl font-bold font-title text-foreground">{formatNumber(value, language)}</dd>
                  <dd aria-hidden="true" className="text-sm text-muted-foreground">{label}</dd>
                </div>
              ))}
            </dl>
          )}

          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_15rem] lg:items-start">
            {/* First in reading order (and above the cards on a phone): check before you go. */}
            <AdvisoriesPanel
              destinations={destinations}
              className="tonal-card [--card-radius:0.75rem] shadow-[0_6px_20px_rgb(0_0_0/0.08)] dark:shadow-[0_6px_20px_rgb(0_0_0/0.45)] p-4 lg:order-2 lg:sticky lg:top-20"
            />

            <section aria-labelledby="destinations-heading" className="flex flex-col gap-4 lg:order-1 min-w-0">
              <div className="flex items-center justify-between gap-3">
                <h2 id="destinations-heading" className="text-xl sm:text-2xl font-bold font-title text-foreground">
                  {t('গন্তব্যসমূহ', 'Destinations')}
                </h2>
                <Link to="/destinations" className="inline-flex items-center min-h-11 text-sm font-semibold text-primary hover:underline underline-offset-4">
                  {t('সব দেখুন', 'View all')}
                </Link>
              </div>
              <ul className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(15rem,1fr))]">
                {destinations.slice(0, 6).map((dest) => (
                  <li key={dest.id} className="flex">
                    <DestinationCard destination={dest} />
                  </li>
                ))}
              </ul>
              <PhotoCredits destinations={destinations.slice(0, 6)} />
            </section>
          </div>
        </>
      )}
    </div>
  );
};

/**
 * A compact destination card after the owner's reference images (30 Nov 2026): the licensed photo fades
 * into the card at its bottom, with the name and region (pin icon) on the fade; the Community Rating on
 * the photo when it has one (never merged with Guest Feedback); then Guest Feedback with its count
 * (speech icon) beside "Read about →". The photo credits are listed once under the cards. Soft shadow and
 * rounder corners by the owner's choice; the full ratings are on the destination page.
 */
const DestinationCard: React.FC<{ destination: DestinationSummary }> = ({ destination: d }) => {
  const { language, t } = useLanguage();
  const name = pick(language, d.name_bn, d.name_en);
  const region = pick(language, d.region_bn, d.region_en);
  const image = destinationImage(d.name_en);
  const score = communityScore(d.community_rating);
  const guest = d.guest_feedback;

  const title = (
    <div>
      <h3 lang={pickLang(language, d.name_bn, d.name_en)} className="text-base font-bold font-title text-foreground leading-tight">{name}</h3>
      {region && (
        <p className="mt-1.5 flex items-start gap-1 text-xs leading-snug text-muted-foreground">
          <MapPin size={12} className="shrink-0 mt-px text-primary" aria-hidden="true" />
          <span lang={pickLang(language, d.region_bn, d.region_en)}>{region}</span>
        </p>
      )}
    </div>
  );

  return (
    <article className="tonal-card [--card-radius:0.75rem] shadow-[0_6px_20px_rgb(0_0_0/0.08)] dark:shadow-[0_6px_20px_rgb(0_0_0/0.45)] overflow-hidden flex flex-col w-full">
      {image ? (
        <div className="relative">
          <img
            src={image.srcSmall}
            srcSet={`${image.srcSmall} 480w, ${image.src} 1024w`}
            sizes="(min-width: 1024px) 20rem, 100vw"
            width={image.width}
            height={image.height}
            alt={image.alt[language]}
            loading="lazy"
            decoding="async"
            className="w-full aspect-[16/10] object-cover bg-muted"
          />
          {/* The photo fades into the card, and the name sits on the fade (owner's reference). */}
          <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-3/5 bg-linear-to-t from-card from-25% via-card/80 via-55% to-transparent" />
          <div className="absolute inset-x-0 bottom-0 px-3 pb-1.5">{title}</div>
          {score !== null && (
            <span className="absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-card text-foreground text-xs font-bold">
              <Star size={12} className="fill-foreground" aria-hidden="true" />
              <span className="sr-only">{t('কমিউনিটি রেটিং', 'Community Rating')} </span>
              {formatNumber(score, language, 1)}
            </span>
          )}
        </div>
      ) : (
        <div className="px-3 pt-3">{title}</div>
      )}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-1.5 p-3 pt-2">
        <GuestFeedbackLine guest={guest} />
        <Link to={`/destinations/${d.id}`} className={buttonVariants({ size: 'sm', className: 'min-h-9 px-2.5 gap-1 text-xs' })}>
          {t('বিস্তারিত পড়ুন', 'Read about')}
          <span className="sr-only"> {name}</span>
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
};

/** The figures line, the advisories panel and destination cards as grey blocks, so the page does not jump when data arrives. */
const OverviewSkeleton: React.FC = () => {
  const { t } = useLanguage();
  const block = 'rounded bg-muted';
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-8">
      <span className="sr-only">{t('লোড হচ্ছে…', 'Loading…')}</span>
      <div aria-hidden="true" className="flex flex-wrap gap-x-10 gap-y-3 border-y border-border py-4">
        {[0, 1, 2].map((i) => (
          <span key={i} className="flex items-baseline gap-2">
            <span className={`${block} h-7 w-8`} />
            <span className={`${block} h-4 w-36`} />
          </span>
        ))}
      </div>
      <div aria-hidden="true" className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_15rem] lg:items-start">
        <div className="tonal-card [--card-radius:0.75rem] p-4 flex flex-col gap-3 lg:order-2">
          <span className={`${block} h-5 w-48`} />
          {[0, 1, 2].map((i) => (
            <span key={i} className={`${block} h-4 w-full`} />
          ))}
        </div>
        <div className="flex flex-col gap-4 lg:order-1">
          <span className={`${block} h-7 w-40`} />
          <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(15rem,1fr))]">
            {[0, 1, 2].map((i) => (
              <div key={i} className="tonal-card [--card-radius:0.75rem] overflow-hidden">
                <span className="block w-full aspect-[16/10] bg-muted" />
                <div className="p-3 flex flex-col gap-2">
                  <span className={`${block} h-5 w-32`} />
                  <span className={`${block} h-3 w-20`} />
                  <span className="flex items-center justify-between mt-1">
                    <span className={`${block} h-3 w-24`} />
                    <span className={`${block} h-9 w-24`} />
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <SlowNetworkHint active />
    </div>
  );
};
