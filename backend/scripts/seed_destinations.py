"""Seed the five semester destinations with sourced bilingual content.

Usage: uv run python scripts/seed_destinations.py [--dry-run] [--force]

Content lives in ``destination_seed_content.py``. The script is idempotent:

- a destination is matched by its English name, so the record made by ``seed_destination.py``
  keeps its id (and any reviews that point at it); a new destination gets a stable UUIDv5;
- profile fields are overwritten, guide items and contacts are replaced;
- advisories are synchronised by their stable id (#176): new ones are added, changed ones updated in
  place and seeded ones that left the file removed. An advisory that staff created or changed through
  ``/api/v1/admin/advisories`` (it has an audit event) is never overwritten or removed by the seed, so a
  re-verification or an expiry made on the live site survives a re-seed;
- the rating aggregate row is created if missing and never reset.

``--dry-run`` prints what would change and writes nothing (run it first against production).
Refuses to write when APP_ENV is production unless --force is given.
"""

import sys
import uuid
from collections import Counter
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

NAMESPACE = uuid.UUID("5b1f0c7e-6f0a-4f6e-9a57-4a2c1d0b7e31")
PROVENANCE_FIELDS = (
    "source_type",
    "source_ref",
    "publisher",
    "effective_on",
    "licence",
)
ADVISORY_FIELDS = (
    "severity",
    "title_bn",
    "title_en",
    "text_bn",
    "text_en",
    "valid_until",
    "is_published",
    "source_type",
    "source_ref",
    "publisher",
    "effective_on",
    "verified_on",
    "next_review_on",
    "licence",
    "researcher",
    "reviewer",
)


def stable_id(*parts: str) -> uuid.UUID:
    return uuid.uuid5(NAMESPACE, ":".join(("abhijatri", *parts)))


def _provenance(item: dict, verified_on, researcher: str) -> dict:
    return {
        **{field: item[field] for field in PROVENANCE_FIELDS},
        "verified_on": item.get("verified_on", verified_on),
        "next_review_on": item.get("next_review_on"),
        "researcher": item.get("researcher", researcher),
        "reviewer": None,  # R01 content review by the content owner is still outstanding
    }


def advisory_values(item: dict, verified_on, researcher: str) -> dict:
    """The column values of one seeded advisory."""
    from app.models import AdvisorySeverity, SourceType

    return {
        "severity": AdvisorySeverity(item["severity"]),
        "title_bn": item["title_bn"],
        "title_en": item["title_en"],
        "text_bn": item["text_bn"],
        "text_en": item["text_en"],
        "valid_until": item["valid_until"],
        "is_published": True,
        **_provenance(item, verified_on, researcher),
        "source_type": SourceType(item["source_type"]),
    }


def staff_managed_advisories(session) -> set[str]:
    """Ids (as text) of advisories that staff created or changed through the admin API: they have an audit event."""
    from sqlalchemy import select

    from app.models import AuditEvent

    return set(session.scalars(select(AuditEvent.target_id).where(AuditEvent.target_type == "advisory").distinct()))


def sync_advisories(session, destination_id: uuid.UUID, key: str, items: list[dict], *, verified_on, researcher: str,
                    staff_managed: set[str]) -> Counter:
    """Make the seeded advisories of one destination match ``items``; staff-managed rows are left alone."""
    from sqlalchemy import select

    from app.models import DestinationAdvisory, utcnow

    counts: Counter = Counter()
    wanted = {stable_id("advisory", key, item["key"]): item for item in items}
    existing = {row.id: row for row in session.scalars(
        select(DestinationAdvisory).where(DestinationAdvisory.destination_id == destination_id)
    )}
    for advisory_id, row in existing.items():
        if str(advisory_id) in staff_managed:
            counts["advisories_kept_staff"] += 1
            continue
        if advisory_id not in wanted:
            session.delete(row)  # a seeded advisory that left the content file
            counts["advisories_removed"] += 1
    for advisory_id, item in wanted.items():
        values = advisory_values(item, verified_on, researcher)
        row = existing.get(advisory_id)
        if row is None:
            session.add(DestinationAdvisory(id=advisory_id, destination_id=destination_id, updated_at=utcnow(), **values))
            counts["advisories_added"] += 1
        elif str(advisory_id) in staff_managed:
            continue  # staff changed it on the live site after it was seeded; that change wins
        elif any(getattr(row, name) != value for name, value in values.items()):
            for name, value in values.items():
                setattr(row, name, value)
            row.updated_at = utcnow()
            counts["advisories_updated"] += 1
    return counts


def seed(session) -> dict[str, dict[str, int]]:
    """Write every destination of the content file (the caller commits). Returns counts per destination key."""
    from destination_seed_content import DESTINATIONS, RESEARCHER, TEAM_TEXT_LICENCE, VERIFIED_ON
    from sqlalchemy import delete, select

    from app.models import (
        ContactKind,
        Destination,
        DestinationContact,
        DestinationGuideItem,
        DestinationRatingStats,
        DestinationStatus,
        GuideCategory,
        SourceType,
        utcnow,
    )

    staff_managed = staff_managed_advisories(session)
    report: dict[str, dict[str, int]] = {}
    for content in DESTINATIONS:
        key = content["key"]
        destination = session.scalar(select(Destination).where(Destination.name_en == content["name_en"]))
        if destination is None:
            destination = Destination(id=stable_id("destination", key))
            session.add(destination)
        destination.status = DestinationStatus.PUBLISHED
        for field in (
            "name_bn",
            "name_en",
            "region_bn",
            "region_en",
            "summary_bn",
            "summary_en",
            "seasonality_bn",
            "seasonality_en",
            "restrictions_bn",
            "restrictions_en",
        ):
            setattr(destination, field, content[field])
        destination.latitude = Decimal(content["latitude"])
        destination.longitude = Decimal(content["longitude"])
        destination.content_licence = TEAM_TEXT_LICENCE
        destination.content_verified_on = VERIFIED_ON
        destination.updated_at = utcnow()
        session.flush()

        if session.get(DestinationRatingStats, destination.id) is None:
            session.add(DestinationRatingStats(destination_id=destination.id))

        # Guide items and contacts have no staff editor yet (GAP-04): the file is their only source.
        for table in (DestinationGuideItem, DestinationContact):
            session.execute(delete(table).where(table.destination_id == destination.id))

        for item in content["guide_items"]:
            session.add(
                DestinationGuideItem(
                    id=stable_id("guide", key, item["key"]),
                    destination_id=destination.id,
                    category=GuideCategory(item["category"]),
                    title_bn=item["title_bn"],
                    title_en=item["title_en"],
                    body_bn=item["body_bn"],
                    body_en=item["body_en"],
                    sort_order=item["sort_order"],
                    is_published=True,
                    **_provenance(item, VERIFIED_ON, RESEARCHER)
                    | {"source_type": SourceType(item["source_type"])},
                )
            )
        counts = sync_advisories(session, destination.id, key, content["advisories"], verified_on=VERIFIED_ON,
                                 researcher=RESEARCHER, staff_managed=staff_managed)
        for item in content["contacts"]:
            session.add(
                DestinationContact(
                    id=stable_id("contact", key, item["key"]),
                    destination_id=destination.id,
                    kind=ContactKind(item["kind"]),
                    name_bn=item["name_bn"],
                    name_en=item["name_en"],
                    phone=item["phone"],
                    is_published=True,
                    **_provenance(item, VERIFIED_ON, RESEARCHER)
                    | {"source_type": SourceType(item["source_type"])},
                )
            )
        session.flush()
        report[key] = {"destination_id": str(destination.id), **dict(counts)}  # type: ignore[dict-item]
    return report


def main() -> None:
    from app.config import get_settings
    from app.db import SessionLocal

    flags = set(sys.argv[1:])
    unknown = flags - {"--dry-run", "--force"}
    if unknown:
        raise SystemExit(f"unknown option: {', '.join(sorted(unknown))}")
    dry_run = "--dry-run" in flags
    if get_settings().is_production and "--force" not in flags and not dry_run:
        raise SystemExit("Refusing to seed a production database without --force (try --dry-run first)")

    with SessionLocal() as session:
        try:
            report = seed(session)
            for key, counts in report.items():
                changes = {k: v for k, v in counts.items() if k != "destination_id"}
                print(f"{key}: destination_id={counts['destination_id']} {changes or 'advisories unchanged'}")
            if dry_run:
                session.rollback()
                print("dry run: nothing was written")
            else:
                session.commit()
        except Exception:
            session.rollback()
            raise


if __name__ == "__main__":
    main()
