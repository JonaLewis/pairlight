import type { FormatKind } from "./types";

export const FORMAT_LABEL: Record<FormatKind, string> = {
  keynote: "Keynote",
  talk_qa: "Talk + Q&A",
  fireside: "Fireside chat",
  workshop: "Workshop",
  panel: "Panel",
  lunch_learn: "Lunch-and-learn",
};

export const SENIORITY_LABEL: Record<string, string> = {
  unpaid: "Unpaid", training: "Training", entry: "Entry", senior: "Senior", manager: "Manager",
  director: "Director", vp: "VP", cxo: "CXO", partner: "Partner", owner: "Owner",
};

export const money = (cents: number | null | undefined) =>
  cents == null ? "" : `$${(cents / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

export const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function dateTime(iso: string | Date, tz = localZone()) {
  return new Date(iso).toLocaleString("en-US", {
    timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
  });
}

export function shortDate(iso: string) {
  // A plain YYYY-MM-DD date: format it without shifting time zones.
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
}

export function relative(iso: string) {
  const ms = new Date(iso).getTime() - Date.now();
  const h = Math.round(Math.abs(ms) / 3_600_000);
  const s = h < 1 ? "under an hour" : h < 48 ? `${h} hours` : `${Math.round(h / 24)} days`;
  return ms >= 0 ? `in ${s}` : `${s} ago`;
}

export const STATUS_LABEL: Record<string, string> = {
  sent: "Waiting on speaker",
  countered: "New times proposed",
  booked: "Booked",
  declined: "Declined",
  expired: "Expired",
  cancelled: "Cancelled",
  delivered: "Delivered",
  draft: "Draft",
  submitted: "Submitted",
  reference_pending: "Waiting on references",
  in_review: "In review",
  changes_requested: "Changes requested",
  approved: "Approved",
  rejected: "Not approved",
};

/** A YouTube or Vimeo link → an embeddable player URL (muted autoplay optional), or null. */
export function embedUrl(url: string, opts: { autoplay?: boolean } = {}): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\.|^m\./, "");
    const auto = opts.autoplay ? "autoplay=1&mute=1&controls=0&loop=1&playsinline=1" : "rel=0";
    if (host === "youtu.be") return `https://www.youtube-nocookie.com/embed/${u.pathname.slice(1)}?${auto}`;
    if (host === "youtube.com") {
      const id = u.searchParams.get("v") ?? u.pathname.split("/").filter(Boolean).pop();
      return id ? `https://www.youtube-nocookie.com/embed/${id}?${auto}${opts.autoplay ? `&playlist=${id}` : ""}` : null;
    }
    if (host === "vimeo.com" || host === "player.vimeo.com") {
      const id = u.pathname.split("/").filter(Boolean).pop();
      return id ? `https://player.vimeo.com/video/${id}?${opts.autoplay ? "autoplay=1&muted=1&background=1" : "dnt=1"}` : null;
    }
  } catch {}
  return null;
}

/** A still for a YouTube video (Vimeo needs an API call, so it gets a placeholder). */
export function thumbnail(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\.|^m\./, "");
    const id = host === "youtu.be" ? u.pathname.slice(1) : host === "youtube.com" ? u.searchParams.get("v") : null;
    return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
  } catch {
    return null;
  }
}

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
