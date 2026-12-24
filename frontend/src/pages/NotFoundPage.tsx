import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { buttonVariants } from '@/components/ui/button';

/**
 * An address the app does not know (#171). The address stays in the bar, so the reader can see what was
 * mistyped or which old link failed, and two links lead on.
 */
export const NotFoundPage: React.FC = () => {
  const { t } = useLanguage();
  const { pathname } = useLocation();
  return (
    <section aria-labelledby="not-found-heading" className="tonal-card p-8 max-w-xl flex flex-col gap-4">
      <Compass size={32} className="text-primary" aria-hidden="true" />
      <h1 id="not-found-heading" className="text-2xl font-bold font-title text-foreground">
        {t('পাতাটি পাওয়া যায়নি', 'Page not found')}
      </h1>
      <p className="text-sm text-muted-foreground">
        {t('এই ঠিকানায় কোনো পাতা নেই। ঠিকানাটি ভুল হতে পারে, বা পাতাটি সরানো হয়েছে।', 'There is no page at this address. It may be mistyped, or the page has moved.')}
      </p>
      <p className="text-xs text-muted-foreground break-all font-en">{pathname}</p>
      <div className="flex flex-wrap gap-2">
        <Link to="/destinations" className={buttonVariants()}>
          {t('গন্তব্য দেখুন', 'See destinations')}
        </Link>
        <Link to="/" className={buttonVariants({ variant: 'outline' })}>
          {t('হোমে যান', 'Go home')}
        </Link>
      </div>
    </section>
  );
};
