// Shapes returned by the API (apps/api). Kept by hand; the API is the source of truth.

export type FormatKind = "keynote" | "talk_qa" | "fireside" | "workshop" | "panel" | "lunch_learn";
export type Delivery = "virtual" | "in_person" | "both";

export interface Topic {
  id: string;
  pillar: "ai" | "leadership" | "upskilling";
  name: string;
  angle?: string | null;
}

export interface Format {
  id: string;
  kind: FormatKind;
  durations: number[];
  delivery: Delivery;
  audience_min: number;
  audience_max: number;
  price_cents: number;
}

export interface Video {
  id: string;
  source: "youtube" | "vimeo" | "upload";
  url: string;
  title: string | null;
  is_featured: boolean;
}

export interface SpeakerCard {
  id: string;
  slug: string;
  full_name: string;
  headline: string;
  field: "tech" | "sports" | null;
  photo_url: string | null;
  location: string | null;
  seniority: string | null;
  years_experience: number | null;
  tags: string[];
  bio_short: string;
  topics: Topic[];
  formats: Format[];
  price_from_cents: number | null;
  featured_video: Video | null;
  next_available: string;
  lead_time_days: number;
  why?: string | null;
}

export interface SpeakerProfile extends SpeakerCard {
  bio_long: string;
  links: { label: string; url: string }[];
  past_clients: string[];
  travel_cities: string[];
  time_zone: string;
  videos: Video[];
  testimonials: { name: string; relationship: string; company: string; testimonial: string }[];
}

export interface Filters {
  topics: string[];
  pillars: ("ai" | "leadership" | "upskilling")[];
  field: "tech" | "sports" | null;
  seniority: string[];
  min_years: number | null;
  format: FormatKind | null;
  duration_min: number | null;
  delivery: "virtual" | "in_person" | null;
  location: string | null;
  audience_size: number | null;
  date_from: string | null;
  date_to: string | null;
  max_price_usd: number | null;
  keywords: string[];
}

export const emptyFilters = (): Filters => ({
  topics: [], pillars: [], field: null, seniority: [], min_years: null, format: null, duration_min: null,
  delivery: null, location: null, audience_size: null, date_from: null, date_to: null, max_price_usd: null, keywords: [],
});

export interface SearchResult {
  search_id: string;
  filters: Filters;
  clarifying_question: string | null;
  relaxed: string[];
  results: SpeakerCard[];
}

export interface Taxonomy {
  topics: Topic[];
  pillars: { id: string; label: string }[];
  seniority: { id: string; label: string }[];
  formats: { id: FormatKind; label: string }[];
  fields: { id: string; label: string }[];
}

export interface Me {
  id: string;
  role: "hirer" | "speaker" | "admin";
  full_name: string;
  email: string | null;
  job_title: string | null;
  time_zone: string;
  organization: { id: string; name: string } | null;
  speaker: { id: string; slug: string; status: string } | null;
}

export interface Reference {
  id: string;
  name: string;
  email: string;
  relationship: string;
  company: string;
  context: string;
  status: "pending" | "invited" | "responded" | "expired" | "replaced";
  confirmed: boolean | null;
  testimonial?: string | null;
  show_publicly?: boolean;
  invited_at: string | null;
  responded_at: string | null;
  reminders_sent: number;
}

export interface Application {
  id: string;
  slug: string;
  full_name: string;
  headline: string;
  field: "tech" | "sports" | null;
  photo_url: string | null;
  location: string | null;
  time_zone: string;
  bio_short: string;
  bio_long: string;
  links: { label: string; url: string }[];
  seniority: string | null;
  years_experience: number | null;
  past_clients: string[];
  tags: string[];
  travels: boolean;
  travel_cities: string[];
  status: "draft" | "submitted" | "reference_pending" | "in_review" | "changes_requested" | "approved" | "rejected";
  visibility: "live" | "paused";
  is_seed: boolean;
  weekly_hours: Record<string, [string, string][]>;
  blackout_dates: string[];
  lead_time_days: number;
  max_per_month: number | null;
  topics: Topic[];
  formats: Format[];
  videos: Video[];
  contact_email: string | null;
  contact_phone: string | null;
  review_message: string | null;
  references: Reference[];
}

export interface ReviewDetail extends Application {
  reviewer_notes: string | null;
  credential_flags: string[];
  invite_email: string | null;
}

export type BookingStatus = "sent" | "countered" | "booked" | "declined" | "expired" | "cancelled" | "delivered";

export interface BookingSummary {
  id: string;
  my_side: "hirer" | "speaker";
  your_turn: boolean;
  status: BookingStatus;
  awaiting: "hirer" | "speaker" | null;
  speaker: { id: string; name: string; slug: string; photo_url: string | null };
  company_name: string;
  format_kind: FormatKind;
  duration_min: number;
  delivery: "virtual" | "in_person";
  audience_size: number;
  price_cents: number;
  prep_requested: boolean;
  talk_start: string | null;
  prep_start: string | null;
  next_slot: string | null;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BookingDetail extends BookingSummary {
  speaker_headline: string;
  location: string | null;
  meeting_url: string | null;
  audience_desc: string;
  goals: string;
  talk_slots: string[];
  prep_slots: string[];
  prep_duration_min: number;
  decline_reason: string | null;
  cancelled_by: string | null;
  events: { actor: string; kind: string; detail: Record<string, string>; created_at: string }[];
}
