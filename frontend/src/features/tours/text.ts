/** Words for the Tours screens. Every code the server sends is shown as a sentence, never as the code (#148). */

export type Pair = readonly [bn: string, en: string];

/** Why a join request can't be sent (backend app/tours/service.py `request_blockers`, spec 8.2). Who blocked whom is never told. */
export const REQUEST_BLOCKER: Record<string, Pair> = {
  RECRUITMENT_CLOSED: ['এই ট্যুরে এখন নতুন সদস্য নেওয়া হচ্ছে না।', 'This tour is not taking new members right now.'],
  TOUR_FULL: ['এই ট্যুরের সব আসন পূর্ণ।', 'This tour is full.'],
  DEADLINE_PASSED: ['যোগ দেওয়ার অনুরোধের শেষ সময় পেরিয়ে গেছে।', 'The deadline for join requests has passed.'],
  REQUEST_NOT_ALLOWED: [
    'আপনি এই ট্যুরে যোগ দেওয়ার অনুরোধ পাঠাতে পারবেন না। শুধু আমন্ত্রণের ট্যুরে কোড লাগে, আর যিনি ট্যুর ছেড়েছেন বা যাঁকে সরানো হয়েছে, তিনি আবার যোগ দিতে পারেন না।',
    "You can't ask to join this tour. Invite-only tours need their code, and someone who left or was removed can't join again.",
  ],
  POLICY_NOT_MET: ['এই ট্যুরের দলের শর্ত আপনার সঙ্গে মেলে না।', "This tour's group rules don't match your profile."],
  ALREADY_MEMBER: ['আপনি ইতিমধ্যে এই ট্যুরের সদস্য।', 'You are already a member of this tour.'],
  DATE_OVERLAP: ['এই তারিখে আপনার আরেকটি ট্যুর আছে।', 'You already have a tour on these dates.'],
  REQUEST_COOLDOWN: ['আপনার আগের অনুরোধ ফিরিয়ে দেওয়া হয়েছে; ৭ দিন পর আবার চেষ্টা করুন।', 'Your last request was declined; you can ask again after 7 days.'],
};

export const blockerText = (code: string, t: (bn: string, en: string) => string): string => {
  const pair = REQUEST_BLOCKER[code];
  return pair ? t(pair[0], pair[1]) : t('এখন যোগ দেওয়ার অনুরোধ পাঠানো যাবে না।', "A join request can't be sent right now.");
};

/** Why an organiser can't approve a request (backend `requester_problem`, spec 8.2). A block is never named. */
export const REQUEST_PROBLEM: Record<string, Pair> = {
  LOST_VERIFICATION: ['তিনি এখন আর যাচাইকৃত সদস্য নন।', 'They are no longer a Verified Member.'],
  UNDER_18: ['তাঁর বয়স ১৮ বছরের কম।', 'They are under 18.'],
  RESTRICTED: ['তাঁর অ্যাকাউন্টে এখন ট্যুরে যোগ দেওয়া বন্ধ আছে।', 'Their account may not join tours right now.'],
  POLICY_NOT_MET: ['এই ট্যুরের দলের শর্ত তাঁর সঙ্গে মেলে না।', "They don't meet this tour's group rules."],
  DATE_OVERLAP: ['এই তারিখে তাঁর আরেকটি ট্যুর আছে।', 'They have another tour on these dates.'],
  NO_SEATS: ['এত আসন খালি নেই।', "There aren't enough free seats."],
};

type T = (bn: string, en: string) => string;

/** A code from the server as words; an unknown future code reads as words too, never as SHOUTED_CODE (#153). */
export function label(map: Record<string, Pair>, code: string | null | undefined, t: T): string {
  if (!code) return '';
  const pair = map[code];
  if (pair) return t(pair[0], pair[1]);
  const words = code.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const LIFECYCLE: Record<string, Pair> = {
  DRAFT: ['খসড়া', 'Draft'],
  RECRUITING: ['সদস্য নেওয়া হচ্ছে', 'Recruiting'],
  CONFIRMED: ['নিশ্চিত', 'Confirmed'],
  ONGOING: ['চলছে', 'Ongoing'],
  COMPLETED: ['শেষ হয়েছে', 'Completed'],
  CANCELLED: ['বাতিল', 'Cancelled'],
  ARCHIVED: ['আর্কাইভ করা', 'Archived'],
};

export const POLICY: Record<string, Pair> = {
  OPEN: ['সবার জন্য খোলা', 'Open to all'],
  WOMEN: ['শুধু নারী', 'Women only'],
  MEN: ['শুধু পুরুষ', 'Men only'],
  STUDENTS: ['শিক্ষার্থী', 'Students'],
  FAMILY: ['পরিবার', 'Family'],
  INVITE_ONLY: ['শুধু আমন্ত্রণে', 'Invite only'],
};

export const ROLE: Record<string, Pair> = {
  CREATOR: ['আয়োজক', 'Organiser'],
  CO_ORGANIZER: ['সহ-আয়োজক', 'Co-organiser'],
  TOURMATE: ['ট্যুরমেট', 'Tourmate'],
};

export const REQUEST_STATE: Record<string, Pair> = {
  PENDING: ['অপেক্ষমাণ', 'pending'],
  APPROVED: ['গৃহীত', 'approved'],
  DECLINED: ['ফিরিয়ে দেওয়া হয়েছে', 'declined'],
  WITHDRAWN: ['প্রত্যাহার করা হয়েছে', 'withdrawn'],
  EXPIRED: ['মেয়াদ শেষ', 'expired'],
  CANCELLED: ['বাতিল', 'cancelled'],
};

export const ALERT: Record<string, Pair> = {
  AT_RISK: ['ন্যূনতম সদস্য পূর্ণ হয়নি, বাতিলের ঝুঁকি', 'below its minimum, may be cancelled'],
  REQUESTS_WAITING: ['যোগ দেওয়ার অনুরোধ অপেক্ষায়', 'join requests waiting'],
  STARTS_SOON: ['শিগগিরই শুরু', 'starts soon'],
};

export const ITEM_KIND: Record<string, Pair> = {
  STOP: ['গন্তব্য', 'Stop'],
  TRANSPORT: ['যাতায়াত', 'Transport'],
  STAY: ['থাকা', 'Stay'],
  NOTE: ['নোট', 'Note'],
};

/** The server's STYLES and PACES (backend app/tours/models.py); the preferences form offers exactly these. */
export const STYLE: Record<string, Pair> = {
  BUDGET: ['কম খরচে', 'Budget'],
  STANDARD: ['মাঝামাঝি', 'Standard'],
  COMFORT: ['আরামদায়ক', 'Comfort'],
};

export const PACE: Record<string, Pair> = {
  RELAXED: ['ধীরে-সুস্থে', 'Relaxed'],
  BALANCED: ['মাঝামাঝি', 'Balanced'],
  PACKED: ['ঠাসা সূচি', 'Packed'],
};

/** The eight divisions as the server names them (backend app/verification/geo.py `DIVISIONS`). */
export const DIVISION: Record<string, Pair> = {
  Barishal: ['বরিশাল', 'Barishal'],
  Chattogram: ['চট্টগ্রাম', 'Chattogram'],
  Dhaka: ['ঢাকা', 'Dhaka'],
  Khulna: ['খুলনা', 'Khulna'],
  Mymensingh: ['ময়মনসিংহ', 'Mymensingh'],
  Rajshahi: ['রাজশাহী', 'Rajshahi'],
  Rangpur: ['রংপুর', 'Rangpur'],
  Sylhet: ['সিলেট', 'Sylhet'],
};

/** Who wrote a chat message that has no member as its sender (the server's SYSTEM lines). */
export const MESSAGE_SENDER: Record<string, Pair> = {
  SYSTEM: ['অভিযাত্রী', 'Abhijatri'],
};

export const SORT: Record<string, Pair> = {
  BEST: ['সবচেয়ে মানানসই', 'Best match'],
  SOONEST: ['সবার আগে শুরু', 'Soonest'],
  SEATS: ['সবচেয়ে বেশি আসন', 'Most seats'],
  NEWEST: ['নতুন', 'Newest'],
};

/** Why a member reports a tour or a person (backend app/tours/reports.py `REASONS`, spec 16.1). */
export const REPORT_REASON: Record<string, Pair> = {
  spam: ['স্প্যাম বা বিজ্ঞাপন', 'Spam or advertising'],
  harassment: ['হয়রানি বা অপমান', 'Harassment or abuse'],
  safety: ['নিরাপত্তার ঝুঁকি', 'A safety risk'],
  false_information: ['ভুল বা বিভ্রান্তিকর তথ্য', 'False or misleading information'],
  privacy: ['ব্যক্তিগত তথ্য প্রকাশ', 'Private information shared'],
  fraud: ['প্রতারণা বা টাকা চাওয়া', 'Fraud or asking for money'],
  other: ['অন্য কারণ', 'Something else'],
};

/** Why an organiser declines a join request (backend app/tours/schemas.py `DeclineIn`). Shown only to the organiser. */
export const DECLINE_REASON: Record<string, Pair> = {
  NOT_A_FIT: ['এই ট্যুরের সঙ্গে মেলে না', 'Not a fit for this tour'],
  GROUP_COMPOSITION: ['দলের গঠনের সঙ্গে মেলে না', "Doesn't suit the group"],
  DATES: ['তারিখ মেলে না', "The dates don't work"],
  OTHER: ['অন্য কারণ', 'Another reason'],
};

/** Why an organiser removes a member (backend app/tours/schemas.py `RemoveIn`). */
export const REMOVE_REASON: Record<string, Pair> = {
  NO_SHOW: ['আসেননি বা যোগাযোগ নেই', 'No-show or no contact'],
  RULE_BREAK: ['ট্যুরের নিয়ম ভেঙেছেন', 'Broke the tour rules'],
  SAFETY: ['নিরাপত্তার কারণে', 'For safety'],
  PLAN_CHANGED: ['পরিকল্পনা বদলেছে', 'The plan changed'],
  OTHER: ['অন্য কারণ', 'Another reason'],
};

/** Age bands of a child joining a Family groups tour (backend app/tours/service.py `AGE_BANDS`, spec 8.3). */
export const COMPANION_AGE: Record<string, Pair> = {
  '0-5': ['০–৫ বছর', '0–5 years'],
  '6-12': ['৬–১২ বছর', '6–12 years'],
  '13-17': ['১৩–১৭ বছর', '13–17 years'],
};

/** Whether a tour takes new members (backend app/tours/models.py `RECRUITMENTS`). */
export const RECRUITMENT: Record<string, Pair> = {
  OPEN: ['নতুন সদস্য নেওয়া হচ্ছে', 'Taking new members'],
  PAUSED: ['সাময়িকভাবে বন্ধ', 'Paused for now'],
  FULL: ['সব আসন পূর্ণ', 'Full'],
  CLOSED: ['নতুন সদস্য নেওয়া বন্ধ', 'Closed to new members'],
  EXPIRED: ['যোগ দেওয়ার শেষ সময় পেরিয়ে গেছে', 'Deadline passed'],
};

/** How the group travels (backend app/tours/models.py `TRANSPORTS`). */
export const TRANSPORT: Record<string, Pair> = {
  BUS: ['বাস', 'Bus'],
  TRAIN: ['ট্রেন', 'Train'],
  LAUNCH: ['লঞ্চ', 'Launch'],
  PRIVATE_CAR: ['ভাড়া করা গাড়ি', 'Private car'],
  MIXED: ['একাধিক বাহন', 'Mixed'],
};

/** What the trip is about (backend app/tours/models.py `ACTIVITIES`). */
export const ACTIVITY: Record<string, Pair> = {
  HIKING: ['হাইকিং', 'Hiking'],
  BEACH: ['সমুদ্রসৈকত', 'Beach'],
  HERITAGE: ['ঐতিহ্য ও ইতিহাস', 'Heritage'],
  FOOD: ['খাবার', 'Food'],
  PHOTOGRAPHY: ['ছবি তোলা', 'Photography'],
  WILDLIFE: ['বন্যপ্রাণী', 'Wildlife'],
  BOATING: ['নৌকাভ্রমণ', 'Boating'],
  CAMPING: ['ক্যাম্পিং', 'Camping'],
  RELIGIOUS_SITES: ['ধর্মীয় স্থান', 'Religious sites'],
  CITY: ['শহর ঘোরা', 'City'],
};

/** What a tour budget is counted per (backend app/tours/models.py `BUDGET_BASES`). */
export const BUDGET_BASIS: Record<string, Pair> = {
  PER_PERSON_PER_DAY: ['জনপ্রতি দৈনিক', 'Per person per day'],
  PER_PERSON_TRIP: ['জনপ্রতি পুরো ভ্রমণে', 'Per person for the whole trip'],
  GROUP_TRIP: ['পুরো দলের পুরো ভ্রমণে', 'Whole group for the whole trip'],
};

/** What the budget covers (backend app/tours/service.py `BUDGET_INCLUDES`). */
export const BUDGET_INCLUDES: Record<string, Pair> = {
  TRANSPORT: ['যাতায়াত', 'Transport'],
  STAY: ['থাকা', 'Stay'],
  FOOD: ['খাবার', 'Food'],
  ENTRY: ['প্রবেশ ফি', 'Entry fees'],
};

/** Create Tour form problems (features/tours/createForm.ts `checkTourForm`), keyed `field:code`. */
export const FORM_PROBLEM: Record<string, Pair> = {
  'title:LENGTH': ['শিরোনাম ৮ থেকে ৮০ অক্ষরের মধ্যে লিখুন।', 'Write a title of 8 to 80 characters.'],
  'destinations:REQUIRED': ['অন্তত একটি গন্তব্য বেছে নিন।', 'Choose at least one destination.'],
  'destinations:TOO_MANY': ['সর্বোচ্চ ১০টি গন্তব্য দেওয়া যায়।', 'A tour can have at most 10 destinations.'],
  'destinations:DUPLICATE': ['একই গন্তব্য দুবার আছে।', 'The same destination is listed twice.'],
  'start_date:REQUIRED': ['শুরুর তারিখ দিন।', 'Choose a start date.'],
  'start_date:TOO_SOON': ['সদস্য খোঁজার সময় দিতে শুরুর তারিখ আজ থেকে অন্তত ৩ দিন পরে দিন।', 'Start at least 3 days from today, so there is time to find members.'],
  'end_date:REQUIRED': ['শেষের তারিখ দিন।', 'Choose an end date.'],
  'end_date:OUT_OF_RANGE': ['শেষের তারিখ শুরুর দিন বা তার পরে, এবং ৩০ দিনের মধ্যে হতে হবে।', 'The end date must be on or after the start, and within 30 days of it.'],
  'recruit_deadline:TOO_LATE': ['যোগ দেওয়ার শেষ সময় শুরুর অন্তত ২৪ ঘণ্টা আগে হতে হবে।', 'The last time to join must be at least 24 hours before the start.'],
  'recruit_deadline:IN_THE_PAST': ['যোগ দেওয়ার শেষ সময় ইতিমধ্যে পেরিয়ে গেছে।', 'That last time to join has already passed.'],
  'recruit_deadline:DEFAULT_PASSED': ['শুরু খুব কাছে, তাই যোগ দেওয়ার শেষ সময় নিজে বেছে নিন।', 'The start is close, so choose the last time to join yourself.'],
  'min_members:OUT_OF_RANGE': ['ন্যূনতম সদস্য ২ থেকে ৩০ জনের মধ্যে দিন।', 'The minimum must be 2 to 30 people.'],
  'max_members:OUT_OF_RANGE': ['সর্বোচ্চ সদস্য ২ থেকে ৩০ জনের মধ্যে দিন।', 'The maximum must be 2 to 30 people.'],
  'max_members:BELOW_MINIMUM': ['সর্বোচ্চ সদস্য ন্যূনতমের চেয়ে কম হতে পারে না।', 'The maximum cannot be below the minimum.'],
  'max_members:BELOW_CURRENT': ['যতজন ইতিমধ্যে যোগ দিয়েছেন, সর্বোচ্চ সদস্য তার চেয়ে কম হতে পারে না।', 'The maximum cannot be below the people who have already joined.'],
  'start_date:NOT_FUTURE': ['শুরুর তারিখ আজকের পরে হতে হবে।', 'The start must be after today.'],
  'policy:STRICTER_WITH_MEMBERS': ['সদস্য যোগ দেওয়ার পর কারা যেতে পারবেন তা আরও সীমিত করা যায় না।', 'Who can join cannot be narrowed once members have joined.'],
  'policy:PRIVATE_TRIP': ['ব্যক্তিগত ট্যুর শুধু আমন্ত্রণে থাকে।', 'A private trip stays invite only.'],
  'policy:POLICY_NOT_MET': ['আপনি নিজে এই দলের শর্ত পূরণ করেন না।', 'You do not meet this group rule yourself.'],
  'join_question:TOO_LONG': ['প্রশ্নটি ২০০ অক্ষরের মধ্যে রাখুন।', 'Keep the question to 200 characters.'],
  'budget_min:OUT_OF_RANGE': ['বাজেট ০ থেকে ১০,০০,০০০ টাকার মধ্যে পুরো টাকায় লিখুন।', 'Enter the budget in whole taka, from 0 to 10,00,000.'],
  'budget_max:OUT_OF_RANGE': ['বাজেট ০ থেকে ১০,০০,০০০ টাকার মধ্যে পুরো টাকায় লিখুন।', 'Enter the budget in whole taka, from 0 to 10,00,000.'],
  'budget_max:BELOW_MINIMUM': ['সর্বোচ্চ বাজেট সর্বনিম্নের চেয়ে কম হতে পারে না।', 'The highest budget cannot be below the lowest.'],
};

/** The tour details a refusal can name, for a code the app has no sentence for yet. */
export const FIELD_NAME: Record<string, Pair> = {
  title: ['শিরোনাম', 'title'], destinations: ['গন্তব্য', 'destinations'], start_date: ['শুরুর তারিখ', 'start date'],
  end_date: ['শেষের তারিখ', 'end date'], recruit_deadline: ['যোগ দেওয়ার শেষ সময়', 'joining deadline'],
  min_members: ['ন্যূনতম সদস্য', 'minimum group size'], max_members: ['সর্বোচ্চ সদস্য', 'maximum group size'], policy: ['কারা যেতে পারবেন', 'who can join'],
  join_question: ['যোগ দেওয়ার প্রশ্ন', 'joining question'], budget_min: ['সর্বনিম্ন বাজেট', 'lowest budget'], budget_max: ['সর্বোচ্চ বাজেট', 'highest budget'],
};

/**
 * The sentence for a problem with one tour detail (#223): the app's own text for the code, else the server's message,
 * else "Check the start date." naming the detail. Create and publish both use it, so one server code reads the same.
 */
export function formProblemText(problem: { field: string; code: string; message?: string }, t: T): string {
  const pair = FORM_PROBLEM[`${problem.field}:${problem.code}`];
  if (pair) return t(pair[0], pair[1]);
  if (problem.message) return problem.message;
  const name = FIELD_NAME[problem.field];
  return name ? t(`${name[0]} আবার দেখুন।`, `Check the ${name[1]}.`) : t('এই ঘরটি আবার দেখুন।', 'Check this box again.');
}
