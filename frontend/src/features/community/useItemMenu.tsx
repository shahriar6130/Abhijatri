import React, { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { isPost, withdrawPost, withdrawReply, type Post, type Reply } from '../../api/community';
import { newIdempotencyKey } from '../../api/client';
import { useLanguage } from '../../context/LanguageContext';
import { useSession } from '../../context/SessionContext';
import type { MenuAction } from './components';
import { BlockDialog, ConfirmDialog, InviteDialog, ReportDialog } from './dialogs';
import { cacheDrop } from './logic';

export interface ItemEvents {
  /** The item left the list for this reader (withdrawn, or hidden at once by a report). */
  onRemoved: (itemId: string) => void;
  /** A newer copy of the item came back from the server. */
  onChanged: (item: Post | Reply) => void;
  /** Everything this person wrote leaves the loaded lists. */
  onAuthorBlocked: (userId: string) => void;
  /** A short sentence for the page's live region. */
  onNotice: (text: string) => void;
}

/**
 * The menu of a post or reply, built from the server's `actions` (CF 1.4): the server decides what is allowed, this
 * only shows it. Invite appears for another living member (CD-2); the dialog then lists the communities that allow it.
 */
export function useItemMenu(slug: string | null, events: ItemEvents) {
  const { t } = useLanguage();
  const { session } = useSession();
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<React.ReactNode>(null);
  const close = useCallback(() => setDialog(null), []);

  const menuFor = useCallback(
    (item: Post | Reply): MenuAction[] => {
      const post = isPost(item);
      const kind = post ? 'POST' : 'REPLY';
      const menu: MenuAction[] = [];
      const author = item.author;
      if (post && item.actions.includes('edit')) menu.push({ label: t('সম্পাদনা', 'Edit'), onSelect: () => navigate(`/communities/posts/${item.id}/edit`) });
      if (item.actions.includes('withdraw')) {
        menu.push({
          label: t('প্রত্যাহার', 'Withdraw'),
          danger: true,
          onSelect: () => {
            const key = newIdempotencyKey();
            setDialog(
              <ConfirmDialog
                title={post ? t('পোস্টটি প্রত্যাহার করবেন?', 'Withdraw this post?') : t('উত্তরটি প্রত্যাহার করবেন?', 'Withdraw this reply?')}
                description={t('এটি সরিয়ে নেওয়া হবে। প্রকাশিত লেখা বদলাতে চাইলে প্রত্যাহার করে আবার লিখুন।', 'It will be removed. To change something published, withdraw it and post again.')}
                confirm={t('প্রত্যাহার করুন', 'Withdraw')}
                danger
                onClose={close}
                onConfirm={async () => {
                  const updated = post ? await withdrawPost(item.id, item.version, key) : await withdrawReply(item.id, item.version, key);
                  cacheDrop('feed:'); // a saved feed (back navigation) must not show it again
                  events.onChanged(updated);
                  events.onRemoved(item.id);
                  events.onNotice(t('প্রত্যাহার করা হয়েছে।', 'Withdrawn.'));
                }}
              />,
            );
          },
        });
      }
      if (item.actions.includes('report')) {
        menu.push({
          label: t('রিপোর্ট', 'Report'),
          onSelect: () =>
            setDialog(
              <ReportDialog
                target={{ kind, id: item.id }}
                onClose={close}
                onDone={(hidden) => {
                  if (hidden) events.onRemoved(item.id);
                  events.onNotice(t('ধন্যবাদ। মডারেটররা দেখবেন।', 'Thanks. Moderators will look at it.'));
                }}
              />,
            ),
        });
      }
      if (item.actions.includes('block_author') && author.user_id) {
        const person = { user_id: author.user_id, display_name: author.display_name };
        menu.push({
          label: t('লেখককে ব্লক করুন', 'Block author'),
          danger: true,
          onSelect: () =>
            setDialog(
              <BlockDialog
                person={person}
                onClose={close}
                onDone={() => {
                  events.onAuthorBlocked(person.user_id);
                  events.onNotice(t('ব্লক করা হয়েছে।', 'Blocked.'));
                }}
              />,
            ),
        });
      }
      if (author.user_id && !author.is_you && session.kind === 'member' && session.verifiedMember) {
        const person = { user_id: author.user_id, display_name: author.display_name };
        menu.push({ label: t('আমার কমিউনিটিতে আমন্ত্রণ', 'Invite to my community'), onSelect: () => setDialog(<InviteDialog person={person} onClose={close} />) });
      }
      if (item.actions.includes('moderate') && slug) menu.push({ label: t('মডারেশনে দেখুন', 'Open in moderation'), onSelect: () => navigate(`/communities/${slug}/moderation`) });
      return menu;
    },
    [t, navigate, close, events, session, slug],
  );

  return { menuFor, dialog };
}
