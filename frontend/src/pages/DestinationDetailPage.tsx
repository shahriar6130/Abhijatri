import React, { lazy } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Calendar, ExternalLink, Map as MapIcon, MapPin, Phone } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { loadDestination } from '../offline/destinationSource';
import { ApiError } from '../api/client';
import { useApiResource } from '../hooks/useApiResource';
import { peekDestinationList } from '../hooks/useDestinationCatalog';
import { EmptyState, ErrorState } from '../components/common/StatusViews';
import { AdvisoryCard } from '../components/destination/AdvisoryCard';
import { ProvenanceNote } from '../components/destination/ProvenanceNote';
import { RatingSummary } from '../components/destination/RatingSummary';
import { CategoryRings, CategoryRingsLegend } from '../components/destination/CategoryRings';
import { PlacesCard } from '../components/destination/PlacesCard';
import { DestinationMap, type MapPoint } from '../components/destination/DestinationMap';
import { MAP_REPORT_URL, openStreetMapUrl } from '../lib/mapTiles';
import { DestinationBanner } from '../components/destination/DestinationBanner';
import { PhotoCredits } from '../components/destination/CardBits';
import { WhenNear } from '../components/common/WhenNear';
import { PlanCostCard } from '../components/planner/PlanCostCard';
import { PackBanner } from '../components/offline/PackBanner';
import { buttonVariants } from '@/components/ui/button';
import { googleMapsPlaceUrl, googleMapsUrl } from '../utils/destinationSort';
import { backToDestinations, isPlainClick } from '../utils/pageMorph';
import { formatCalendarDate, formatNumber, pick, pickLang } from '../utils/format';
import { RatingExplainer } from '../components/destination/RatingExplainer';
import { usePageTitle } from '../utils/pageTitle';

// #233: below the fold; its code loads when it nears the screen, after the guide's name, summary and photo
// (WhenNear). The service worker precaches it, so it still opens offline.
const ReviewFeedSection = lazy(() => import('../components/reviews/ReviewFeedSection').then((m) => ({ default: m.ReviewFeedSection })));

/** One-touch links at the top of a guide: safety first (#150). */
const SECTION_LINKS: [id: string, bn: string, en: string][] = [
  ['warnings', 'সতর্কতা', 'Warnings'],
  ['emergency', 'জরুরি নম্বর', 'Emergency'],
  ['reviews', 'রিভিউ', 'Reviews'],
  ['map', 'মানচিত্র', 'Map'],
];

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Card surface for the page's sections, the same as the destination cards. */
const CARD = 'tonal-card [--card-radius:0.75rem] shadow-[0_6px_20px_rgb(0_0_0/0.08)] dark:shadow-[0_6px_20px_rgb(0_0_0/0.45)]';

/**
 * A destination (owner, 1 Dec 2026). It uses the full width. The heading card is the same card as on
 * the Destinations list, drawn at once from the list this tab already has, so "View" can glide it here
 * (utils/pageMorph); a short loading line follows and the details fade in when they arrive:
 *
 *   [ heading card                                              ]
 *   [ main card: ratings, seven category rings, when to go       ]
 *   [ places to see: slideshow,       ] [ map (OpenStreetMap)   ]
 *   [   search, good to know          ] [ advisories & limits   ]
 *   [ reviews                         ] [ emergency contacts    ]
 *
 * Saving for offline is under Offline packs, not here.
 */
export const DestinationDetailPage: React.FC = () => {
  const { id = '' } = useParams<{ id: string }>();
  const { language, t } = useLanguage();
  const navigate = useNavigate();
  const validId = UUID_PATTERN.test(id);
  // Online the network; offline the downloaded pack first, then the opened-page copy (R13).
  const { data: loaded, error, loading, reload } = useApiResource(
    (signal) => (validId ? loadDestination(id, { signal }) : Promise.reject(new ApiError(404, 'NOT_FOUND', ''))),
    [id],
  );
  const destination = loaded?.profile ?? null;
  // The tab and a screen reader name the guide (#167).
  usePageTitle(destination ? pick(language, destination.name_bn, destination.name_en) : t('গন্তব্য', 'Destination'), t);
  // The heading card can show before the details arrive: the shared list already has this destination.
  const listed = peekDestinationList()?.find((d) => d.id === id) ?? null;
  const banner = destination ?? listed;

  const backLink = (
    <Link
      to="/destinations"
      onClick={(event) => {
        if (!isPlainClick(event)) return;
        event.preventDefault();
        backToDestinations(id, () => navigate('/destinations'));
      }}
      className="self-start inline-flex items-center gap-1.5 min-h-[44px] text-xs font-bold text-primary hover:underline underline-offset-4 font-title"
    >
      <ArrowLeft size={16} aria-hidden="true" />
      {t('সব গন্তব্যে ফিরুন', 'Back to all destinations')}
    </Link>
  );

  const notFound = error instanceof ApiError && error.code === 'NOT_FOUND';
  // Maps searches for the destination by its English name and region (owner, 1 Dec 2026); contacts keep their exact point.
  const mapsLink = destination ? googleMapsPlaceUrl({ name: destination.name_en, region: destination.region_en }, destination) : null;
  // The destination and every contact with a map point, for the OpenStreetMap card.
  const mapPoints: MapPoint[] = destination
    ? [
        ...(destination.latitude !== null && destination.longitude !== null
          ? [{ latitude: destination.latitude, longitude: destination.longitude, label: pick(language, destination.name_bn, destination.name_en), kind: 'destination' as const }]
          : []),
        ...destination.contacts.flatMap((contact) =>
          contact.latitude !== null && contact.longitude !== null
            ? [{ latitude: contact.latitude, longitude: contact.longitude, label: pick(language, contact.name_bn, contact.name_en), kind: 'contact' as const }]
            : [],
        ),
      ]
    : [];

  return (
    <div className="flex flex-col gap-6 pb-12">
      {backLink}
      {loaded?.source === 'pack' && loaded.stored && <PackBanner stored={loaded.stored} />}

      {banner ? (
        <DestinationBanner destination={banner} />
      ) : (
        loading && <div aria-hidden="true" className={`${CARD} h-44 bg-muted`} />
      )}

      {loading && (
        <p role="status" className="text-sm text-muted-foreground motion-safe:animate-in motion-safe:fade-in duration-500">
          {t('বিস্তারিত লোড হচ্ছে…', 'Loading the details…')}
        </p>
      )}

      {!loading && (error || !destination) && (
        notFound ? (
          <EmptyState
            title={t('গন্তব্যটি পাওয়া যায়নি', 'Destination not found')}
            hint={t('লিংকটি পুরনো হতে পারে, অথবা গন্তব্যটি এখন প্রকাশিত নেই।', 'The link may be old, or the destination is no longer published.')}
          />
        ) : (
          <ErrorState
            error={error}
            onRetry={reload}
            offlineHint={t(
              'এই গন্তব্যটি এই ডিভাইসে সংরক্ষিত নেই। অনলাইনে থাকার সময় খোলা গন্তব্য ৭ দিন পর্যন্ত অফলাইনে দেখা যায়।',
              'This destination is not saved on this device. Destinations you open while online stay readable offline for up to 7 days.',
            )}
            offlineAction={
              <Link to="/destinations" className="text-sm font-semibold text-primary underline underline-offset-4">
                {t('সংরক্ষিত গন্তব্য দেখুন', 'See saved destinations')}
              </Link>
            }
          />
        )
      )}

      {!loading && destination && (
        <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_auto_auto_1fr_auto] lg:items-start motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 duration-500">
          {/* On a phone the page reads top to bottom, so warnings and emergency numbers come right after these links,
              before ratings, reviews and costs (#150). On a wide screen they head the right column. */}
          <nav aria-label={t('এই গাইডে', 'On this guide')} className="flex flex-wrap gap-2 lg:col-span-2 lg:row-start-1">
            {SECTION_LINKS.map(([id, bn, en]) => (
              <a key={id} href={`#${id}`} className={buttonVariants({ variant: id === 'warnings' || id === 'emergency' ? 'default' : 'outline', size: 'sm' })}>
                {t(bn, en)}
              </a>
            ))}
          </nav>

          <div className="flex flex-col gap-6 lg:col-start-2 lg:row-start-3">
            {/* Advisories and restrictions in one card: safety before attractions. */}
            <section id="warnings" aria-labelledby="advisories-heading" className={`${CARD} p-5 flex flex-col gap-3 scroll-mt-20`}>
              <h2 id="advisories-heading" className="flex items-center gap-2 text-sm font-bold font-title text-amber-800 dark:text-amber-300">
                <AlertTriangle size={16} aria-hidden="true" />
                {t('সতর্কতা ও বিধিনিষেধ', 'Advisories & Restrictions')}
              </h2>
              {destination.advisories.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('এই মুহূর্তে কোনো কার্যকর সতর্কতা নেই।', 'No advisories are in effect right now.')}</p>
              ) : (
                destination.advisories.map((advisory) => <AdvisoryCard key={advisory.id} advisory={advisory} />)
              )}
              <p className="text-[11px] text-muted-foreground">
                {t(
                  `অবস্থা ${formatCalendarDate(destination.as_of, language)} তারিখ (ঢাকা সময়) অনুযায়ী। ${formatNumber(destination.stale_after_days, language)} দিনের বেশি আগে যাচাই করা সতর্কতা "পুরনো যাচাই" হিসেবে চিহ্নিত।`,
                  `States as of ${formatCalendarDate(destination.as_of, language)} (Dhaka date). Advisories verified more than ${destination.stale_after_days} days ago are flagged as not recently verified.`,
                )}
              </p>
              {(destination.restrictions_bn || destination.restrictions_en) && (
                <div className="flex flex-col gap-1.5 border-t border-border pt-3">
                  <h3 className="text-sm font-bold font-title text-foreground">{t('বিধিনিষেধ', 'Restrictions')}</h3>
                  <p lang={pickLang(language, destination.restrictions_bn, destination.restrictions_en)} className="text-sm font-body leading-relaxed text-muted-foreground">
                    {pick(language, destination.restrictions_bn, destination.restrictions_en)}
                  </p>
                </div>
              )}
            </section>

            <section id="emergency" aria-labelledby="contacts-heading" className={`${CARD} p-5 flex flex-col gap-3 scroll-mt-20`}>
              <h2 id="contacts-heading" className="flex items-center gap-2 text-sm font-bold font-title text-foreground">
                <Phone size={16} className="text-primary" aria-hidden="true" />
                {t('জরুরি যোগাযোগ', 'Emergency contacts')}
              </h2>
              {destination.contacts.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('কোনো যাচাইকৃত নম্বর নেই।', 'No verified numbers yet.')}</p>
              ) : (
                <ul className="flex flex-col gap-4">
                  {destination.contacts.map((contact) => (
                    <li key={contact.id} className="flex flex-col gap-1">
                      <span lang={pickLang(language, contact.name_bn, contact.name_en)} className="text-sm font-semibold text-foreground">{pick(language, contact.name_bn, contact.name_en)}</span>
                      <a href={`tel:${contact.phone.replace(/[\s-]/g, '')}`} className={buttonVariants({ size: 'sm', className: 'self-start font-en' })}>
                        <Phone size={14} aria-hidden="true" />
                        {contact.phone}
                      </a>
                      {contact.latitude !== null && contact.longitude !== null && (
                        <a
                          href={googleMapsUrl(contact.latitude, contact.longitude)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="self-start inline-flex items-center gap-1 min-h-[44px] text-xs font-semibold underline underline-offset-2 text-primary"
                        >
                          <MapPin size={13} aria-hidden="true" />
                          {t('গুগল ম্যাপে দেখুন', 'Open in Google Maps')}
                          <ExternalLink size={11} aria-hidden="true" />
                        </a>
                      )}
                      <ProvenanceNote provenance={contact.provenance} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Main card: both ratings, the seven categories as rings (legend top right), when to go, verified on. */}
          <section aria-labelledby="ratings-heading" className={`${CARD} p-5 sm:p-6 flex flex-col gap-5 lg:col-span-2 lg:row-start-2`}>
            <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
              <h2 id="ratings-heading" className="text-base font-bold font-title text-foreground">
                {t('বিষয়ভিত্তিক রেটিং', 'Ratings by category')}
              </h2>
              <CategoryRingsLegend />
            </div>
            <RatingSummary community={destination.community_rating} guest={destination.guest_feedback} />
            <CategoryRings
              community={destination.community_rating.category_averages}
              guest={destination.guest_feedback.category_averages}
            />
            <RatingExplainer community={destination.community_rating} guest={destination.guest_feedback} />
            {(destination.seasonality_bn || destination.seasonality_en) && (
              <div className="flex flex-col gap-1.5 border-t border-border pt-4">
                <h2 className="flex items-center gap-2 text-sm font-bold font-title text-foreground">
                  <Calendar size={16} className="text-primary" aria-hidden="true" />
                  {t('ভ্রমণের সময়', 'When to go')}
                </h2>
                <p lang={pickLang(language, destination.seasonality_bn, destination.seasonality_en)} className="text-sm font-body leading-relaxed text-foreground">
                  {pick(language, destination.seasonality_bn, destination.seasonality_en)}
                </p>
              </div>
            )}
            {destination.content_verified_on && (
              <p className="text-[11px] text-muted-foreground">
                {t('কনটেন্ট যাচাই', 'Content verified')}: {formatCalendarDate(destination.content_verified_on, language)}
                {destination.content_licence && ` • ${destination.content_licence}`}
              </p>
            )}
          </section>

          {/* Left column: Places to see, then reviews, beside the map, advisories and contacts (owner, 1 Dec 2026). */}
          <div className="flex flex-col gap-6 min-w-0 lg:col-start-1 lg:row-start-3 lg:row-span-2">
            <PlacesCard items={destination.guide_items} className={`${CARD} p-5 sm:p-6 min-w-0`} />
            <div id="reviews" className={`${CARD} p-5 sm:p-6 scroll-mt-20`}>
              <WhenNear className="min-h-40"><ReviewFeedSection destinationId={destination.id} /></WhenNear>
            </div>
          </div>

          <aside className="flex flex-col gap-6 lg:col-start-2 lg:row-start-4">
            <PlanCostCard destinationId={destination.id} packCosts={loaded?.stored?.pack.costs ?? null} className={`${CARD} p-5 flex flex-col gap-3`} />
            <section id="map" aria-labelledby="map-heading" className={`${CARD} p-5 flex flex-col gap-3 scroll-mt-20`}>
              <h2 id="map-heading" className="flex items-center gap-2 text-sm font-bold font-title text-foreground">
                <MapIcon size={16} className="text-primary" aria-hidden="true" />
                {t('মানচিত্র', 'Map')}
              </h2>
              {/* OpenStreetMap through Leaflet; viewed areas keep working offline (DestinationMap, sw.ts). */}
              <DestinationMap
                points={mapPoints}
                label={t(`${pick(language, destination.name_bn, destination.name_en)}-এর মানচিত্র`, `Map of ${destination.name_en}`)}
              />
              {destination.latitude !== null && destination.longitude !== null && (
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                  <a
                    href={openStreetMapUrl(destination.latitude, destination.longitude)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 min-h-[44px] font-semibold underline underline-offset-2 text-primary"
                  >
                    {t('বড় মানচিত্রে খুলুন', 'Open larger map')}
                    <ExternalLink size={11} aria-hidden="true" />
                  </a>
                  <a
                    href={MAP_REPORT_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 min-h-[44px] text-muted-foreground underline underline-offset-2 hover:text-foreground"
                  >
                    {t('মানচিত্রে ভুল জানান', 'Report a map issue')}
                    <ExternalLink size={11} aria-hidden="true" />
                  </a>
                </div>
              )}
              {mapsLink && (
                <a
                  href={mapsLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: 'outline', size: 'sm', className: 'w-full' })}
                >
                  <MapPin size={14} aria-hidden="true" />
                  {t('গুগল ম্যাপে খুলুন', 'Open in Google Maps')}
                  <ExternalLink size={12} aria-hidden="true" />
                </a>
              )}
            </section>
          </aside>

          <div className="lg:col-span-2 lg:row-start-5">
            <PhotoCredits destinations={[destination]} places={destination.guide_items} />
          </div>
        </div>
      )}
    </div>
  );
};
