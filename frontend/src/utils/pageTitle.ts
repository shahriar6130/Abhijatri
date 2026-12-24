import { useEffect } from 'react';

type Translate = (bn: string, en: string) => string;

/**
 * Every page has its own title in the reader's language (#167, WCAG 2.4.2): tabs, bookmarks, history and a
 * screen reader say which page opened. The first match wins, so specific paths come before general ones.
 * Pages that show a name (a guide, a tour, a post) set it themselves with `usePageTitle`; here they get null.
 */
const ROUTE_TITLES: [RegExp, string, string][] = [
  [/^\/$/, 'হোম', 'Home'],
  [/^\/guest$/, 'অতিথি হিসেবে শুরু', 'Continue as a guest'],
  [/^\/login$/, 'সাইন ইন', 'Sign in'],
  [/^\/register$/, 'অ্যাকাউন্ট খুলুন', 'Create an account'],
  [/^\/verify-email$/, 'ইমেইল যাচাই', 'Verify your email'],
  [/^\/forgot-password$/, 'পাসওয়ার্ড ভুলে গেছেন', 'Forgot password'],
  [/^\/reset-password$/, 'নতুন পাসওয়ার্ড', 'Reset password'],
  [/^\/overview$/, 'সারসংক্ষেপ', 'Overview'],
  [/^\/privacy$/, 'গোপনীয়তা নীতি', 'Privacy policy'],
  [/^\/terms$/, 'ব্যবহারের শর্তাবলি', 'Terms of use'],
  [/^\/takedown$/, 'কনটেন্ট সরানোর অনুরোধ', 'Takedown request'],
  [/^\/destinations$/, 'গন্তব্য', 'Destinations'],
  [/^\/planner$/, 'খরচের পরিকল্পনা', 'Cost planner'],
  [/^\/offline-packs$/, 'অফলাইন প্যাক', 'Offline packs'],
  [/^\/trips$/, 'সংরক্ষিত ভ্রমণ', 'Saved trips'],
  [/^\/trips\/[^/]+$/, 'ভ্রমণ পরিকল্পনা', 'Trip plan'],
  [/^\/ledgers\/new$/, 'নতুন খরচের হিসাব', 'New cost split'],
  [/^\/ledgers\/join$/, 'খরচের হিসাবে যোগ দিন', 'Join a cost split'],
  [/^\/ledgers(\/.*)?$/, 'খরচ ভাগাভাগি', 'Cost splitter'],
  [/^\/communities\/new$/, 'নতুন কমিউনিটি', 'New community'],
  [/^\/communities\/invitations$/, 'কমিউনিটির আমন্ত্রণ', 'Community invitations'],
  [/^\/communities\/join$/, 'কমিউনিটিতে যোগ দিন', 'Join a community'],
  [/^\/communities\/blocked$/, 'ব্লক করা সদস্য', 'Blocked members'],
  [/^\/communities\/posts\/[^/]+\/edit$/, 'পোস্ট সম্পাদনা', 'Edit post'],
  [/^\/communities\/posts\/[^/]+$/, 'কমিউনিটি পোস্ট', 'Community post'],
  [/^\/communities\/[^/]+\/new$/, 'নতুন পোস্ট', 'New post'],
  [/^\/communities\/[^/]+\/my-posts$/, 'আমার পোস্ট', 'My posts'],
  [/^\/communities\/[^/]+\/members$/, 'সদস্য', 'Members'],
  [/^\/communities\/[^/]+\/moderation$/, 'মডারেশন', 'Moderation'],
  [/^\/communities\/[^/]+\/manage$/, 'কমিউনিটি পরিচালনা', 'Manage community'],
  [/^\/communities$/, 'কমিউনিটি', 'Communities'],
  [/^\/reviews\/write$/, 'রিভিউ লিখুন', 'Write a review'],
  [/^\/reviews\/receipt$/, 'রিসিপ্ট দিয়ে দেখুন', 'Check with receipt'],
  [/^\/reviews$/, 'রিভিউ', 'Reviews'],
  [/^\/health$/, 'সিস্টেমের অবস্থা', 'System status'],
  [/^\/verify\/status$/, 'যাচাইয়ের অবস্থা', 'Verification status'],
  [/^\/(verify|account\/verification)$/, 'পরিচয় যাচাই', 'Identity verification'],
  [/^\/tours\/find\/people$/, 'সঙ্গী খুঁজুন', 'Find people'],
  [/^\/tours\/find$/, 'ট্যুর খুঁজুন', 'Find tours'],
  [/^\/tours\/new$/, 'নতুন ট্যুর', 'Create a tour'],
  [/^\/tours\/preferences$/, 'ভ্রমণের পছন্দ', 'Travel preferences'],
  [/^\/tours\/requests$/, 'যোগ দেওয়ার অনুরোধ', 'Join requests'],
  [/^\/tours\/invitations$/, 'ট্যুরের আমন্ত্রণ', 'Tour invitations'],
  [/^\/tours$/, 'ট্যুর', 'Tours'],
  [/^\/t\/[^/]+$/, 'ট্যুর', 'Tour'],
  [/^\/account\/reviews\/[^/]+\/edit$/, 'রিভিউ সম্পাদনা', 'Edit review'],
  [/^\/account\/reviews\/[^/]+$/, 'আমার রিভিউ', 'My review'],
  [/^\/account\/reviews$/, 'আমার রিভিউ', 'My reviews'],
  [/^\/account\/appeals$/, 'আপিল', 'Appeals'],
  [/^\/account\/reports$/, 'আমার রিপোর্ট', 'My reports'],
  [/^\/account\/notifications$/, 'নোটিফিকেশন', 'Notifications'],
  [/^\/account\/delete$/, 'অ্যাকাউন্ট মুছুন', 'Delete account'],
  [/^\/account$/, 'অ্যাকাউন্ট', 'Account'],
];

/** Pages that name what they show (a guide, a tour); they set the title when the name is known. */
const NAMED_PAGES = [/^\/destinations\/[^/]+$/, /^\/tours\/[^/]+(\/[^/]+)?$/, /^\/communities\/[^/]+$/];

/** The page's own title, or null for a page that sets its own name, or 'not found' for an unknown address. */
export function routeTitle(pathname: string, t: Translate): string | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  for (const [pattern, bn, en] of ROUTE_TITLES) if (pattern.test(path)) return t(bn, en);
  if (NAMED_PAGES.some((pattern) => pattern.test(path))) return null;
  return t('পাতাটি পাওয়া যায়নি', 'Page not found');
}

/** "সাজেক ভ্যালি | অভিযাত্রী". */
export const fullTitle = (page: string, t: Translate): string => `${page} | ${t('অভিযাত্রী', 'Abhijatri')}`;

/** Sets the browser title while a page is shown; null leaves it to the page. */
export function usePageTitle(page: string | null, t: Translate): void {
  useEffect(() => {
    if (page) document.title = fullTitle(page, t);
  }, [page, t]);
}
