import React, { lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { routeTitle, usePageTitle } from './utils/pageTitle';
import { NotFoundPage } from './pages/NotFoundPage';
import { ThemeProvider } from './context/ThemeContext';
import { SessionProvider } from './context/SessionContext';
import { UpdatePrompt } from './components/common/UpdatePrompt';
import { useReconnectPackCheck } from './hooks/useOfflinePacks';
import { AppLayout } from './components/layout/AppLayout';
import { StaffOnly } from './components/common/StaffOnly';
import { HandoffCurtain } from './components/common/HandoffCurtain';
import { BootCurtain } from './components/common/BootCurtain';
import { EntryLayout } from './components/layout/EntryLayout';
import { GuestEntryPage } from './pages/GuestEntryPage';
import { OverviewPage } from './pages/OverviewPage';
import { DestinationsPage } from './pages/DestinationsPage';
import { DestinationDetailPage } from './pages/DestinationDetailPage';

/*
 * Code splitting (Frontend-Implemented 5i): the landing, guest entry, overview and destination pages
 * are in the first download; every other page loads when first opened. The service worker precaches
 * all of them in the background, so later visits and offline use do not wait.
 */
const page = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] })));
const SignInPage = page(() => import('./pages/SignInPage'), 'SignInPage');
const PrivacyPage = page(() => import('./pages/PrivacyPage'), 'PrivacyPage');
const TermsPage = page(() => import('./pages/TermsPage'), 'TermsPage');
const TakedownPage = page(() => import('./pages/TakedownPage'), 'TakedownPage');
const RegisterPage = page(() => import('./pages/RegisterPage'), 'RegisterPage');
const VerifyEmailPage = page(() => import('./pages/VerifyEmailPage'), 'VerifyEmailPage');
const ForgotPasswordPage = page(() => import('./pages/ForgotPasswordPage'), 'ForgotPasswordPage');
const ResetPasswordPage = page(() => import('./pages/ResetPasswordPage'), 'ResetPasswordPage');
const VerificationPage = page(() => import('./pages/VerificationPage'), 'VerificationPage');
const ToursPage = page(() => import('./pages/ToursPage'), 'ToursPage');
const FindToursPage = page(() => import('./pages/ToursPage'), 'FindToursPage');
const CreateTourPage = page(() => import('./pages/ToursPage'), 'CreateTourPage');
const EditTourPage = page(() => import('./pages/ToursPage'), 'EditTourPage');
const TourDetailPage = page(() => import('./pages/ToursPage'), 'TourDetailPage');
const TourCodePage = page(() => import('./pages/ToursPage'), 'TourCodePage');
const TourPreferencesPage = page(() => import('./pages/ToursPage'), 'TourPreferencesPage');
const FindPeoplePage = page(() => import('./pages/ToursPage'), 'FindPeoplePage');
const TourRequestsPage = page(() => import('./pages/ToursPage'), 'TourRequestsPage');
const TourInvitationsPage = page(() => import('./pages/ToursPage'), 'TourInvitationsPage');
const AppealsPage = page(() => import('./pages/AppealsPage'), 'AppealsPage');
const MyReportsPage = page(() => import('./pages/MyReportsPage'), 'MyReportsPage');
const MyReviewsPage = page(() => import('./pages/MyReviewsPage'), 'MyReviewsPage');
const ReviewDetailPage = page(() => import('./pages/ReviewDetailPage'), 'ReviewDetailPage');
const ReviewEditPage = page(() => import('./pages/ReviewEditPage'), 'ReviewEditPage');
const NotificationsPage = page(() => import('./pages/NotificationsPage'), 'NotificationsPage');
const PlannerPage = page(() => import('./pages/PlannerPage'), 'PlannerPage');
const OfflinePacksPage = page(() => import('./pages/OfflinePacksPage'), 'OfflinePacksPage');
const SavedTripsPage = page(() => import('./pages/SavedTripsPage'), 'SavedTripsPage');
const TripBriefPage = page(() => import('./pages/SavedTripsPage'), 'TripBriefPage');
const LedgerListPage = page(() => import('./features/ledgers/LedgerPages'), 'LedgerListPage');
const CreateLedgerPage = page(() => import('./features/ledgers/LedgerPages'), 'CreateLedgerPage');
const JoinLedgerPage = page(() => import('./features/ledgers/LedgerPages'), 'JoinLedgerPage');
const LedgerPage = page(() => import('./features/ledgers/LedgerPages'), 'LedgerPage');
// Community (Docs/Frontend/Community-Frontend.md 3.1): five chunks, so most members never download moderation or manage.
const CommunityListPage = page(() => import('./features/community/CommunityPages'), 'CommunityListPage');
const CreateCommunityPage = page(() => import('./features/community/CommunityPages'), 'CreateCommunityPage');
const CommunityInvitationsPage = page(() => import('./features/community/CommunityPages'), 'CommunityInvitationsPage');
const JoinCommunityPage = page(() => import('./features/community/CommunityPages'), 'JoinCommunityPage');
const BlockedPeoplePage = page(() => import('./features/community/CommunityPages'), 'BlockedPeoplePage');
const CommunityPage = page(() => import('./features/community/CommunityPages'), 'CommunityPage');
const MyPostsPage = page(() => import('./features/community/CommunityPages'), 'MyPostsPage');
const CommunityPostPage = page(() => import('./features/community/CommunityPost'), 'CommunityPostPage');
const ComposerPage = page(() => import('./features/community/CommunityComposer'), 'ComposerPage');
const EditPostPage = page(() => import('./features/community/CommunityComposer'), 'EditPostPage');
const ModerationPage = page(() => import('./features/community/CommunityModeration'), 'ModerationPage');
const MembersPage = page(() => import('./features/community/CommunityManage'), 'MembersPage');
const ManagePage = page(() => import('./features/community/CommunityManage'), 'ManagePage');
const AccountDeletionPage = page(() => import('./pages/AccountDeletionPage'), 'AccountDeletionPage');
// The server check page is a development aid for staff only (owner, 30 Nov 2026): it is not part of a
// production build (`/health` there falls through to the front page), and in development it opens only
// for a signed-in moderator or superadmin (StaffOnly).
const HealthCheckPage = import.meta.env.DEV ? page(() => import('./pages/HealthCheckPage'), 'HealthCheckPage') : null;
const WriteReviewPage = page(() => import('./pages/ReviewsPage'), 'WriteReviewPage');
const ReviewReceiptPage = page(() => import('./pages/ReviewsPage'), 'ReviewReceiptPage');

/** Checks downloaded packs whenever the connection returns (R13, Offline-Frontend-Guideline 5.3). */
const PackReconnect: React.FC = () => {
  useReconnectPackCheck();
  return null;
};

/** Old `/reviews` links (including `?destination=`) open the writing page. */
const ReviewsRedirect: React.FC = () => {
  const { search } = useLocation();
  return <Navigate to={`/reviews/write${search}`} replace />;
};

/** The browser title of the current address, in the reader's language (#167). */
const RouteTitle: React.FC = () => {
  const { pathname } = useLocation();
  const { t } = useLanguage();
  usePageTitle(routeTitle(pathname, t), t);
  return null;
};

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <SessionProvider>
          <UpdatePrompt />
          <PackReconnect />
          <BrowserRouter>
            {/* Before the routes, so a page that names itself (a guide, a tour) sets the title after it (#167). */}
            <RouteTitle />
            <Routes>
              {/* Public entry: choose guest or sign in. It is an entry point, never a gate:
                  every app route below opens directly for guests (Execution.md rule 1). */}
              {/* Front page and account pages share one frame so they slide into each other (owner, 22 Nov 2026). */}
              <Route element={<EntryLayout />}>
                <Route index element={null} />
                <Route path="guest" element={<GuestEntryPage />} />
                <Route path="login" element={<SignInPage />} />
                <Route path="register" element={<RegisterPage />} />
                <Route path="verify-email" element={<VerifyEmailPage />} />
                <Route path="forgot-password" element={<ForgotPasswordPage />} />
                <Route path="reset-password" element={<ResetPasswordPage />} />
              </Route>
              <Route element={<AppLayout />}>
                <Route path="overview" element={<OverviewPage />} />
                {/* In the app shell so the sidebar and header stay (owner, 30 Nov 2026). */}
                <Route path="privacy" element={<PrivacyPage />} />
                <Route path="terms" element={<TermsPage />} />
                <Route path="takedown" element={<TakedownPage />} />
                <Route path="destinations" element={<DestinationsPage />} />
                <Route path="destinations/:id" element={<DestinationDetailPage />} />
                <Route path="planner" element={<PlannerPage />} />
                <Route path="offline-packs" element={<OfflinePacksPage />} />
                <Route path="trips" element={<SavedTripsPage />} />
                <Route path="trips/:briefId" element={<TripBriefPage />} />
                {/* Cost Splitter (Features/Cost-Splitter-System-Design.md 8.2). */}
                <Route path="ledgers" element={<LedgerListPage />} />
                <Route path="ledgers/new" element={<CreateLedgerPage />} />
                <Route path="ledgers/join" element={<JoinLedgerPage />} />
                <Route path="ledgers/:ledgerId/*" element={<LedgerPage />} />
                {/* Static paths first; the backend never gives a community one of these slugs. */}
                <Route path="communities" element={<CommunityListPage />} />
                <Route path="communities/new" element={<CreateCommunityPage />} />
                <Route path="communities/invitations" element={<CommunityInvitationsPage />} />
                <Route path="communities/join" element={<JoinCommunityPage />} />
                <Route path="communities/blocked" element={<BlockedPeoplePage />} />
                <Route path="communities/posts/:postId" element={<CommunityPostPage />} />
                <Route path="communities/posts/:postId/edit" element={<EditPostPage />} />
                <Route path="communities/:slug" element={<CommunityPage />} />
                <Route path="communities/:slug/new" element={<ComposerPage />} />
                <Route path="communities/:slug/my-posts" element={<MyPostsPage />} />
                <Route path="communities/:slug/members" element={<MembersPage />} />
                <Route path="communities/:slug/moderation" element={<ModerationPage />} />
                <Route path="communities/:slug/manage" element={<ManagePage />} />
                <Route path="reviews" element={<ReviewsRedirect />} />
                <Route path="reviews/write" element={<WriteReviewPage />} />
                <Route path="reviews/receipt" element={<ReviewReceiptPage />} />
                {HealthCheckPage && <Route path="health" element={<StaffOnly><HealthCheckPage /></StaffOnly>} />}
                <Route path="verify" element={<VerificationPage />} />
                <Route path="verify/status" element={<VerificationPage />} />
                <Route path="account/verification" element={<Navigate to="/verify" replace />} />
                <Route path="tours" element={<ToursPage />} />
                <Route path="tours/find" element={<FindToursPage />} />
                <Route path="tours/find/people" element={<FindPeoplePage />} />
                <Route path="tours/new" element={<CreateTourPage />} />
                <Route path="tours/preferences" element={<TourPreferencesPage />} />
                <Route path="tours/requests" element={<TourRequestsPage />} />
                <Route path="tours/invitations" element={<TourInvitationsPage />} />
                <Route path="tours/:publicId/edit" element={<EditTourPage />} />
                <Route path="tours/:publicId" element={<TourDetailPage />} />
                <Route path="tours/:publicId/:tab" element={<TourDetailPage />} />
                <Route path="t/:code" element={<TourCodePage />} />
                <Route path="account" element={<Navigate to="/account/reviews" replace />} />
                <Route path="account/reviews" element={<MyReviewsPage />} />
                <Route path="account/reviews/:id" element={<ReviewDetailPage />} />
                <Route path="account/reviews/:id/edit" element={<ReviewEditPage />} />
                <Route path="account/appeals" element={<AppealsPage />} />
                <Route path="account/reports" element={<MyReportsPage />} />
                <Route path="account/notifications" element={<NotificationsPage />} />
                <Route path="account/delete" element={<AccountDeletionPage />} />
                {/* An unknown address keeps the address and says so, with the menu around it (#171). */}
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Routes>
            {/* "Loading… hang tight" between signing in (or a guest's Continue) and the dashboard. */}
            <HandoffCurtain />
            {/* Lifts the boot screen from index.html once the first view is ready (every refresh). */}
            <BootCurtain />
          </BrowserRouter>
        </SessionProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
};

export default App;
