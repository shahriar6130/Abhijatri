import React, { useState, useEffect } from 'react';
import { Menu, X, Compass } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { checkBackendHealth } from '../../api/health';
import { watchServerHealth } from '../../api/healthWatch';
import { PreferenceToggles } from './PreferenceToggles';
import { NotificationBell } from './NotificationBell';
import { UserMenu } from './UserMenu';

interface NavbarProps {
  onToggleSidebar?: () => void;
  isSidebarOpen?: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({ onToggleSidebar, isSidebarOpen }) => {
  const { t } = useLanguage();
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);

  // Checked at start, on reconnect, when the tab is shown again and every 5 minutes, never per page change (#234).
  useEffect(() => {
    let mounted = true;
    const check = () => {
      checkBackendHealth()
        .then((res) => { if (mounted) setApiOnline(res.status === 'ok'); })
        .catch(() => { if (mounted) setApiOnline(false); });
    };
    const stop = watchServerHealth(check, () => { if (mounted) setApiOnline(false); });
    return () => { mounted = false; stop(); };
  }, []);

  return (
    <header className="sticky top-0 z-30 h-16 w-full bg-background border-b border-border">
      {/* #240: a size container, so the thresholds below are in rem of the page's own text size. At 130 % or 150 %
          text a phone's header would not fit (the page scrolled sideways); a media query in px or rem does not follow
          that. */}
      <div className="@container flex h-full items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Left: Mobile Toggle & Search */}
        <div className="flex items-center gap-3">
          <button
            onClick={onToggleSidebar}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-md text-on-surface hover:bg-surface-sage dark:hover:bg-dark-surface-1 lg:hidden transition-colors"
            aria-label={isSidebarOpen ? t('মেনু বন্ধ করুন', 'Close menu') : t('মেনু খুলুন', 'Open menu')}
            aria-expanded={Boolean(isSidebarOpen)}
          >
            {isSidebarOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          </button>

          {/* Below 380 px the header needs the room for its buttons (user menu added 30 Nov 2026); the sidebar names the app. */}
          <div className="hidden @min-[21.75rem]:flex lg:hidden items-center gap-2">
            <Compass className="text-forest-primary dark:text-neon-lime" size={24} aria-hidden="true" />
            {/* Below 448 px the action buttons need the room (a member's bar with "English" overflowed at
                420–440 px, M1-30); the logo icon stays and the sidebar names the app. */}
            <span className="hidden @min-[26rem]:inline font-title font-bold text-lg text-forest-primary dark:text-neon-lime">
              অভিযাত্রী
            </span>
          </div>

          {/* Global search returns when it is wired to an API (UI-Architecture U10); the destination list has its own filter. */}
        </div>

        {/* Right: Actions */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          {/* Server state only: not a link any more, the check page is for development (owner, 30 Nov 2026). */}
          {/* A live region needs text inside it, not an aria-label (M1-30): the full state is read from
              the screen-reader text; the short word beside the dot is for sighted users. */}
          <span role="status" className="flex items-center gap-2 px-1.5 sm:px-3 min-h-[44px] text-xs text-muted-foreground">
            <span className="sr-only">
              {apiOnline === true
                ? t('সার্ভার চালু আছে', 'Server online')
                : apiOnline === false
                  ? t('সার্ভারে সংযোগ নেই', 'Server unreachable')
                  : t('সার্ভার যাচাই হচ্ছে', 'Checking the server')}
            </span>
            {/* A still dot: the pulsing ring and the icon were decoration (owner's UI checks, 30 Nov 2026). */}
            <span
              aria-hidden="true"
              className={`inline-flex rounded-full h-2 w-2 shrink-0 ${
                apiOnline === true ? 'bg-primary' : apiOnline === false ? 'bg-error-alert' : 'bg-muted-foreground'
              }`}
            ></span>
            <span className="text-[11px] font-medium hidden sm:inline" aria-hidden="true">
              {apiOnline === true
                ? t('সার্ভার চালু', 'Online')
                : apiOnline === false
                  ? t('সংযোগ নেই', 'Offline')
                  : t('যাচাই হচ্ছে', 'Checking')}
            </span>
          </span>

          <NotificationBell />
          {/* Below 20rem of header content (a 352 px screen at normal text) language and theme move to the side menu (#240). */}
          <div className="hidden @min-[20rem]:flex"><PreferenceToggles /></div>
          <UserMenu />
        </div>
      </div>
    </header>
  );
};
