import { lazy, Suspense, useState } from 'react';
import { useSession } from '../../context/SessionContext';
import { deleteMemberDrafts, isMembersUnsent, listDrafts } from '../../offline/draftStore';
import { waitingCount } from '../../features/ledgers/offlineStore';
import { waitingChatCount } from '../../offline/tourChat';
import { playHandoff } from '../common/HandoffCurtain';

const SignOutDraftsDialog = lazy(() => import('./SignOutDraftsDialog'));

/**
 * Sign-out with unsent member drafts (Offline-Frontend-Guideline 6.7, default "warn, then keep or
 * delete"). Kept drafts stay on the device and show only to the same member when they sign in again.
 * Without such drafts it signs out at once, as before.
 */
export function useGuardedSignOut() {
  const { session, signOut } = useSession();
  const [asking, setAsking] = useState<{ count: number; ledgerCount: number; chatCount: number; userId: string; after?: () => void; everywhere?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  // Signing out (or a guest's Exit) fades out, shows "Signing out… hang tight" while it happens and
  // the page changes underneath, then fades in (owner, 30 Nov 2026; the same step as signing in).
  const finish = async (after?: () => void, everywhere = false) => {
    let finished!: () => void;
    const signedOut = new Promise<void>((resolve) => {
      finished = resolve;
    });
    const label: [string, string] =
      session.kind === 'member' ? ['সাইন আউট হচ্ছে… একটু অপেক্ষা করুন', 'Signing out… Hang tight'] : ['বের হচ্ছেন… একটু অপেক্ষা করুন', 'Leaving… Hang tight'];
    await playHandoff(
      () => {
        void signOut({ everywhere })
          .catch(() => undefined)
          .finally(() => {
            after?.();
            finished();
          });
      },
      signedOut,
      label,
    );
    await signedOut;
  };

  /** `everywhere` signs the member out on every device, not only this one (#170). */
  const request = async (after?: () => void, everywhere = false) => {
    if (session.kind === 'member') {
      const userId = session.userId;
      const listed = await listDrafts({ kind: 'member', userId });
      const count = listed.ok ? listed.value.filter((d) => isMembersUnsent(d, userId)).length : 0;
      // Unsent ledger entries are removed at sign-out (Cost Splitter 15.2, CST-X07): warn first.
      const ledgerCount = await waitingCount(userId).catch(() => 0);
      // Tour chat messages written offline and not yet sent (#146).
      const chatCount = await waitingChatCount(userId).catch(() => 0);
      if (count > 0 || ledgerCount > 0 || chatCount > 0) {
        setAsking({ count, ledgerCount, chatCount, userId, after, everywhere });
        return;
      }
    }
    await finish(after, everywhere);
  };

  const choose = async (removeDrafts: boolean) => {
    if (!asking) return;
    setBusy(true);
    if (removeDrafts) await deleteMemberDrafts(asking.userId);
    const { after, everywhere } = asking;
    setAsking(null);
    setBusy(false);
    await finish(after, everywhere);
  };

  const dialog = asking ? (
    <Suspense fallback={null}>
      <SignOutDraftsDialog count={asking.count} ledgerCount={asking.ledgerCount} chatCount={asking.chatCount} busy={busy} onCancel={() => setAsking(null)} onChoose={(remove) => void choose(remove)} />
    </Suspense>
  ) : null;

  return { request, dialog };
}
