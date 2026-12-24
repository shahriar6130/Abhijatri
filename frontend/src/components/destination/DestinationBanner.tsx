import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, MapPin } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { destinationImage } from '../../data/destinationImages';
import { formatNumber, pick, pickLang } from '../../utils/format';
import { isPlainClick, openDestination } from '../../utils/pageMorph';
import { buttonVariants } from '@/components/ui/button';
import type { RatingSummary } from '../../types';
import { CommunityRatingLine, GuestFeedbackLine } from './CardBits';

/** What the card shows; a list summary and a full destination profile both have it. */
export interface BannerDestination {
  id: string;
  name_bn: string;
  name_en: string;
  region_bn: string | null;
  region_en: string | null;
  summary_bn: string | null;
  summary_en: string | null;
  community_rating: RatingSummary;
  guest_feedback: RatingSummary;
}

/**
 * The full-width destination card (owner, 1 Dec 2026): the destination's photo on the right fades
 * sideways into the card (on a phone it sits on top and fades downwards); on the left the name, region,
 * summary, the Community Rating when there is one and the Guest Feedback. On the Destinations list
 * (`listed`) it also has the advisories boxed top right and "View" bottom right; on the destination page
 * it is the page's heading card, and "View" opens it by gliding this card there (utils/pageMorph).
 * No photo credit on the card: the pages list the credits once.
 */
export const DestinationBanner: React.FC<{
  destination: BannerDestination;
  /** On the Destinations list: the advisory count and the View button. */
  listed?: { advisoryCount: number };
  /** The first card on the list: its photo is the page's largest paint, so it loads first, not lazily (#233). */
  priority?: boolean;
}> = ({ destination: d, listed, priority }) => {
  const first = !listed || priority;
  const { language, t } = useLanguage();
  const navigate = useNavigate();
  const name = pick(language, d.name_bn, d.name_en);
  const region = pick(language, d.region_bn, d.region_en);
  const summary = pick(language, d.summary_bn, d.summary_en);
  const image = destinationImage(d.name_en);
  const Heading = listed ? 'h2' : 'h1';
  const to = `/destinations/${d.id}`;

  return (
    <article
      data-dest-card={d.id}
      className="relative overflow-hidden tonal-card [--card-radius:0.75rem] shadow-[0_6px_20px_rgb(0_0_0/0.08)] dark:shadow-[0_6px_20px_rgb(0_0_0/0.45)]"
    >
      {image && (
        <>
          <img
            src={image.srcSmall}
            srcSet={`${image.srcSmall} 480w, ${image.src} 1024w`}
            sizes="(min-width: 640px) 40rem, 100vw"
            width={image.width}
            height={image.height}
            alt={image.alt[language]}
            loading={first ? 'eager' : 'lazy'}
            // React 18 passes only the lowercase attribute through without a warning (as in EntryLayout).
            {...{ fetchpriority: first ? 'high' : 'auto' }}
            decoding={first ? 'sync' : 'async'}
            className="absolute top-0 inset-x-0 h-44 w-full object-cover bg-muted sm:inset-y-0 sm:left-auto sm:h-full sm:w-[62%]"
          />
          {/* The photo fades into the card: downwards on a phone, sideways from the text on wider screens. */}
          <div
            aria-hidden="true"
            className="absolute top-0 inset-x-0 h-44 bg-linear-to-t from-card from-5% via-card/70 via-40% to-transparent sm:inset-y-0 sm:left-auto sm:h-full sm:w-[62%] sm:bg-linear-to-r sm:from-0% sm:via-card/80 sm:via-30% sm:to-70%"
          />
        </>
      )}

      <div
        className={`relative flex flex-col gap-2 p-5 pb-16 sm:pb-5 sm:pr-0 sm:min-h-44 sm:max-w-[60%] ${image ? 'pt-36 sm:pt-5' : ''}`}
      >
        {/* Same size and text on both pages, so the card does not change while it glides (owner, 1 Dec 2026). */}
        <Heading lang={pickLang(language, d.name_bn, d.name_en)} className="text-xl font-bold font-title text-foreground leading-tight">{name}</Heading>
        {region && (
          <p className="flex items-start gap-1 text-xs text-muted-foreground">
            <MapPin size={13} className="shrink-0 mt-px text-primary" aria-hidden="true" />
            <span lang={pickLang(language, d.region_bn, d.region_en)}>{region}</span>
          </p>
        )}
        {summary && <p lang={pickLang(language, d.summary_bn, d.summary_en)} className="text-sm text-muted-foreground font-body leading-relaxed">{summary}</p>}
        <div className="mt-auto pt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
          <CommunityRatingLine community={d.community_rating} />
          <GuestFeedbackLine guest={d.guest_feedback} />
        </div>
      </div>

      {listed && listed.advisoryCount > 0 && (
        // Advisories in a box at the top right; a solid fill keeps it readable on the photo.
        <span className="absolute top-4 right-4 inline-flex items-center px-2 py-0.5 rounded-md border border-amber-400 bg-card text-xs font-semibold text-amber-800 dark:border-amber-700 dark:text-amber-300">
          {t(
            `${formatNumber(listed.advisoryCount, 'bn')}টি সতর্কতা`,
            `${listed.advisoryCount} ${listed.advisoryCount === 1 ? 'advisory' : 'advisories'}`,
          )}
        </span>
      )}

      {listed && (
        <Link
          to={to}
          onClick={(event) => {
            if (!isPlainClick(event)) return; // a new tab or window opens as usual
            event.preventDefault();
            openDestination(d.id, () => navigate(to));
          }}
          className={buttonVariants({ size: 'sm', className: 'absolute bottom-4 right-4 min-h-9 px-3 gap-1 text-xs' })}
        >
          {t('দেখুন', 'View')}
          <span className="sr-only"> {name}</span>
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      )}
    </article>
  );
};
