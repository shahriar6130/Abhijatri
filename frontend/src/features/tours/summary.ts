import type { ClosedTourSummary, OpenTourSummary, TourSummary, TourWorkspace } from '../../api/tours';

/**
 * Turning `GET /tours/{id}/summary` (or `/tours/by-code/{code}`) into what the tour page shows.
 *
 * The summary is not the member workspace: someone who may ask to join gets the request screen without the
 * members-only details (`permissions`, `modules`, `version`, ...), and someone who may not join gets only the title
 * and dates (`open_to_you: false`, spec 6.3). Reading a members-only field from either crashed the page (#218, #219).
 */

/** True when the viewer may not join this tour (women only, men only, students, family groups, ...). */
export const isClosedTour = (summary: TourSummary): summary is ClosedTourSummary => summary.open_to_you === false;

/** A non-member sees the overview and the tourmates; the other tabs are for members. */
const VISITOR_MODULES: TourWorkspace['modules'] = { overview: true, tourmates: true, itinerary: false, discussion: false, budget: false, safety: false };

/** The request screen as a workspace with the members-only details empty: no permissions, no code, visitor tabs. */
export function summaryAsWorkspace(summary: OpenTourSummary): TourWorkspace {
  return {
    ...summary,
    your_member_id: summary.your_member_id ?? '',
    your_state: summary.your_state ?? '',
    version: summary.version ?? 0,
    code: summary.code ?? null,
    private_link: summary.private_link ?? null,
    confirmed_at: summary.confirmed_at ?? null,
    modules: summary.modules ?? { ...VISITOR_MODULES },
    permissions: summary.permissions ?? [],
  };
}
