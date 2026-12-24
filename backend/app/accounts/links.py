"""What deleting an account does to every column that points at a person.

``CLEARED``: after a deletion no row points at them any more. ``KEPT``: the row stays and points at the emptied
``users`` row, which has no name, address or way to sign in. ``tests/test_account_deletion.py`` compares these two
lists with the database, so a new table cannot be added without deciding what happens to it.
"""

CLEARED = frozenset(
    {
        # private data: the rows are deleted
        "abuse_signals.user_id", "auth_session_activity.user_id", "discovery_settings.user_id", "emergency_contacts_default.user_id",
        "invitation_optouts.organiser_id", "invitation_optouts.invitee_id", "notification_digests.recipient_user_id",
        "notification_preferences.recipient_user_id", "notifications.recipient_user_id", "one_time_codes.user_id", "phone_numbers.user_id",
        "travel_preferences.user_id", "trip_briefs.owner_user_id", "push_subscriptions.user_id", "user_blocks.blocker_id", "user_platform_roles.user_id",
        "verification_attributes.user_id", "verifications.user_id",
        # content: the row stays without its author
        "reviews.author_user_id", "review_media.uploader_id", "community_posts.author_user_id", "community_replies.author_user_id",
        "community_media.uploader_id", "ledger_participants.user_id", "ledger_invitations.invitee_user_id",
    }
)

KEPT = frozenset(
    {
        # decisions and sanctions: deleting an account is not a way to escape them
        "appeals.appellant_user_id", "appeals.decided_by", "breakglass_grants.staff_id", "enforcement_cases.opened_by",
        "enforcement_cases.subject_user_id", "moderation_actions.actor_user_id", "reports.reporter_user_id", "reports.resolved_by",
        "sanctions.created_by", "sanctions.reversed_by", "sanctions.user_id", "tour_reports.reporter_id", "tour_reports.resolved_by",
        "tour_staff_actions.approved_by", "tour_staff_actions.requested_by", "verification_bans.created_by", "verification_bans.lifted_by",
        "verification_bans.user_id", "verification_cases.applicant_user_id", "verification_cases.decided_by", "verification_evidence.uploaded_by",
        # work done as staff before the role was given up
        "moderation_tasks.assigned_to", "moderation_tasks.claimed_by", "notification_suppressions.created_by", "notification_suppressions.removed_by",
        "notification_templates.created_by", "planner_price_records.created_by", "planner_price_records.updated_by", "planner_season_dates.created_by",
        "review_media.decided_by", "user_roles.granted_by", "user_roles.revoked_by", "user_roles.user_id", "verification_attributes.set_by",
        "verifications.approved_by",
        # community history
        "communities.created_by", "community_invitations.invited_by", "community_invitations.invitee_user_id", "community_join_requests.decided_by",
        "community_join_requests.user_id", "community_media.decided_by", "community_memberships.user_id", "community_moderation_actions.actor_user_id",
        "community_moderation_actions.member_user_id", "community_promotions.decided_by", "community_promotions.promoted_by",
        "community_reports.reporter_user_id", "community_reports.resolved_by",
        # shared tours: the others keep their trip, with a nameless member in it
        "chat_messages.sender_id", "chat_reads.user_id", "checkin_answers.user_id", "checkins.requested_by", "itinerary_items.updated_by",
        "itinerary_suggestions.author_id", "itinerary_suggestions.decided_by", "meeting_points.created_by", "sos_events.raised_by",
        "tour_changes.actor_id", "tour_invitations.invitee_id", "tour_invitations.inviter_id", "tour_join_requests.decided_by",
        "tour_join_requests.user_id", "tour_members.approved_by", "tour_members.user_id", "tours.creator_id",
        # TourMate planning (0030): shared trip work stays; a member's own checklist items are deleted with the account
        "trip_bookings.created_by", "trip_checklist_items.created_by", "trip_checklist_items.done_by", "trip_estimates.calculated_by",
        "trip_invite_links.created_by", "trip_poll_votes.user_id", "trip_polls.created_by",
        # chat photos and polls (0032): like messages, they stay in the group's chat without a name
        "chat_attachments.uploader_id", "chat_polls.created_by", "chat_poll_votes.user_id",
        # the old, read-only tour budget (0026_ledgers); dropped in a later release
        "expense_history.actor_id", "expense_shares.user_id", "expenses.author_id", "expenses.paid_by", "settlements.from_user",
        "settlements.marked_by", "settlements.to_user",
        # whoever blocked this person keeps them blocked, so old tour chat stays hidden for them
        "user_blocks.blocked_id",
    }
)
