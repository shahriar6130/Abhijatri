/**
 * Cost planner contract (E07 API, Docs/api/API.md 5.24; rules in Features/Cost-Planner.md).
 * Exact money values are decimal strings; `display` values are whole BDT rounded to the nearest 10.
 */

export interface BilingualText {
  bn: string;
  en: string;
}

export type PlannerTier = 'economy' | 'standard' | 'premium';
export type PlannerChoiceGroup = 'intercity_transport' | 'accommodation' | 'local_transport';
export type PlannerGroup = 'required' | PlannerChoiceGroup | 'optional';
export type PlannerSourceType = 'official' | 'verified_operator' | 'community_report';
export type PlannerFreshness = 'fresh' | 'stale' | 'expired';

export interface MoneyRange<T = number> {
  low: T;
  expected: T;
  high: T;
}

export interface PlannerDestination {
  id: string;
  name: BilingualText;
  region: BilingualText | null;
  tiers: PlannerTier[];
  items: number;
  stale_records: number;
  is_demo: boolean;
  catalogue_version: string;
}

export interface PlannerOptionTier {
  tier: PlannerTier;
  unit: string;
  unit_label: BilingualText;
  display: MoneyRange;
  source_type: PlannerSourceType;
  verified_on: string;
  freshness: PlannerFreshness;
}

export interface PlannerOptionItem {
  item_key: string;
  name: BilingualText;
  description: BilingualText | null;
  category: string;
  category_label: BilingualText;
  tiers: PlannerOptionTier[];
  /** #249: a fixed-length package fits only a trip of exactly this many days and nights. */
  fixed_days?: number | null;
  fixed_nights?: number | null;
}

export interface PlannerOptionGroup {
  group: PlannerGroup;
  selection: 'required' | 'choice' | 'optional';
  label: BilingualText;
  items: PlannerOptionItem[];
}

export interface PlannerSeasonDate {
  date: string;
  band: 'peak' | 'public_holiday';
  label: BilingualText;
  nationwide: boolean;
}

export interface PlannerOptions {
  destination: { id: string; name: BilingualText };
  rules_version: string;
  catalogue_version: string;
  is_demo: boolean;
  tiers: PlannerTier[];
  groups: PlannerOptionGroup[];
  defaults: { meals_per_day: number; nights: number | null; vehicle_days: number | null };
  season_dates: PlannerSeasonDate[];
  as_of: string;
}

/**
 * The planner prices inside an offline pack (#181, API.md 5.23 `costs`): the options of `GET .../options`
 * evaluated on the pack's `generated_on`, without `destination`, `defaults` and `as_of`.
 */
export interface PackCosts {
  catalogue_version: string;
  rules_version: string;
  is_demo: boolean;
  tiers: PlannerTier[];
  groups: PlannerOptionGroup[];
  season_dates: PlannerSeasonDate[];
}

export interface TravellerTypes {
  adults: number;
  students: number;
  children: number;
}

export interface EstimateRequest {
  destination_id: string;
  start_date: string;
  days: number;
  nights?: number;
  party: number;
  tier: PlannerTier;
  meals_per_day?: number;
  vehicle_days?: number;
  choices: {
    intercity_transport?: string | null;
    accommodation?: string | null;
    local_transport?: string | null;
    activities?: string[];
  };
  traveller_types?: TravellerTypes;
}

export interface PlannerNotice {
  code: string;
  record_id: string | null;
  text: BilingualText;
}

export interface EstimateSource {
  type: PlannerSourceType;
  label: BilingualText;
  reference: string | null;
  url: string | null;
  publisher: string | null;
  verified_on: string;
  valid_until: string | null;
}

export interface EstimateLine {
  item_key: string;
  name: BilingualText;
  category: string;
  category_label: BilingualText;
  unit: string;
  unit_label: BilingualText;
  quantity: number;
  periods: string;
  shared: boolean;
  cost: MoneyRange<string>;
  display: MoneyRange;
  record_id: string;
  source: EstimateSource;
  stale: boolean;
  confidence: string;
  is_demo: boolean;
}

export interface EstimateTrip {
  start_date: string;
  end_date: string;
  days: number;
  nights: number;
  party: number;
  tier: PlannerTier;
  tier_label: BilingualText;
  meals_per_day: number;
  vehicle_days: number;
  choices: EstimateRequest['choices'];
  traveller_types: TravellerTypes | null;
}

export interface Estimate {
  rules_version: string;
  catalogue_version: string;
  as_of: string;
  is_demo: boolean;
  destination: { id: string; name: BilingualText };
  trip: EstimateTrip;
  lines: EstimateLine[];
  total: MoneyRange<string>;
  display_total: MoneyRange;
  per_person: MoneyRange<string>;
  display_per_person: MoneyRange;
  shared_expected: string;
  individual_expected: string;
  display_shared_expected: number;
  display_individual_expected: number;
  confidence: { score: string; label: 'High' | 'Medium' | 'Low'; text: BilingualText };
  assumptions: PlannerNotice[];
  expired: string[];
  no_data: { item_key: string; name: BilingualText }[];
  warnings: PlannerNotice[];
  disclaimer: BilingualText;
}

/** What changes the total (#253, API.md 5.24.2a). */
export interface PlannerAlternative {
  change: 'tier' | PlannerChoiceGroup;
  key: string;
  name: BilingualText;
  display_total: MoneyRange;
  difference: number;
  incomplete: boolean;
}

export interface CompareResult {
  rules_version: string;
  catalogue_version: string;
  base_display_total: MoneyRange;
  base_incomplete: boolean;
  alternatives: PlannerAlternative[];
}

/** Saved Trip Briefs (E09, API.md 5.24.3). */
export interface BriefContact {
  name: string;
  phone?: string | null;
  note?: string | null;
}

export interface TripBriefSummary {
  id: string;
  title: string;
  destination: { id: string; name: BilingualText };
  start_date: string;
  days: number;
  party: number;
  tier: PlannerTier;
  display_total_expected: number;
  display_per_person_expected: number;
  confidence_label: Estimate['confidence']['label'];
  rules_version: string;
  catalogue_version: string;
  /** True when today's prices differ from the snapshot's; null when the destination has no prices now. */
  catalogue_changed: boolean | null;
  is_demo: boolean;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface TripBrief extends TripBriefSummary {
  notes: string | null;
  contacts: BriefContact[];
  estimate: Estimate;
}

export interface TripBriefList {
  items: TripBriefSummary[];
  next_cursor: string | null;
}

export interface RecalculateResult {
  brief: TripBrief;
  previous_display_total: MoneyRange;
  previous_catalogue_version: string;
  changed: boolean;
}

/*
 * Short names used by the form helpers in components/planner (plannerForm, plannerFormat, plannerText).
 * Those files were committed with these imports but the names were never exported, which broke `tsc -b`.
 */
export type ChoiceGroup = PlannerChoiceGroup;
export type OptionGroup = PlannerOptionGroup;
export type Bilingual = BilingualText;
export type ConfidenceLabel = Estimate['confidence']['label'];
