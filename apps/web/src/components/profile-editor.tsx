import { useState } from "react";
import { View } from "react-native";
import { useTaxonomy } from "@/lib/queries";
import { FORMAT_LABEL } from "@/lib/format";
import type { Application, FormatKind } from "@/lib/types";
import { color, radius, space } from "@/theme";
import { Button, Card, ChipPicker, DateInput, Input, Row, Section, Stack, T, Toggle } from "./ui";

/** The editable profile, as sent to PUT /v1/me/speaker (and the admin's draft editor). */
export interface Draft {
  full_name: string;
  headline: string;
  field: "tech" | "sports" | null;
  photo_url: string;
  location: string;
  bio_short: string;
  bio_long: string;
  seniority: string | null;
  years_experience: string;
  past_clients: string;
  tags: string;
  links: { label: string; url: string }[];
  topics: { id: string; angle: string }[];
  formats: { kind: FormatKind; durations: number[]; delivery: "virtual" | "in_person" | "both"; audience_min: string; audience_max: string; price_usd: string }[];
  videos: { url: string; title: string }[];
  lead_time_days: string;
  days: string[];
  hours: [string, string];
  blackout_dates: string[];
  contact_email: string;
  contact_phone: string;
}

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

export function toDraft(a: Application): Draft {
  const days = Object.keys(a.weekly_hours ?? {});
  const firstWindow = days.length ? a.weekly_hours[days[0]]?.[0] : undefined;
  return {
    full_name: a.full_name,
    headline: a.headline,
    field: a.field,
    photo_url: a.photo_url ?? "",
    location: a.location ?? "",
    bio_short: a.bio_short,
    bio_long: a.bio_long,
    seniority: a.seniority,
    years_experience: a.years_experience?.toString() ?? "",
    past_clients: a.past_clients.join(", "),
    tags: a.tags.join(", "),
    links: a.links,
    topics: a.topics.map((t) => ({ id: t.id, angle: t.angle ?? "" })),
    formats: a.formats.map((f) => ({ kind: f.kind, durations: f.durations, delivery: f.delivery, audience_min: String(f.audience_min), audience_max: String(f.audience_max), price_usd: String(f.price_cents / 100) })),
    videos: a.videos.map((v) => ({ url: v.url, title: v.title ?? "" })),
    lead_time_days: String(a.lead_time_days),
    days,
    hours: firstWindow ?? ["10:00", "16:00"],
    blackout_dates: a.blackout_dates ?? [],
    contact_email: a.contact_email ?? "",
    contact_phone: a.contact_phone ?? "",
  };
}

const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
const num = (s: string) => (s.trim() === "" ? null : Number(s));

export function fromDraft(d: Draft) {
  return {
    full_name: d.full_name,
    headline: d.headline,
    field: d.field,
    photo_url: d.photo_url || null,
    location: d.location || null,
    bio_short: d.bio_short,
    bio_long: d.bio_long,
    seniority: d.seniority,
    years_experience: num(d.years_experience),
    past_clients: list(d.past_clients),
    tags: list(d.tags),
    links: d.links.filter((l) => l.url),
    topics: d.topics.map((t) => ({ id: t.id, angle: t.angle || null })),
    formats: d.formats.map((f) => ({ kind: f.kind, durations: f.durations, delivery: f.delivery, audience_min: Number(f.audience_min) || 1, audience_max: Number(f.audience_max) || 300, price_usd: Number(f.price_usd) || 0 })),
    videos: d.videos.filter((v) => v.url).map((v, i) => ({ url: v.url, title: v.title || null, is_featured: i === 0 })),
    lead_time_days: Number(d.lead_time_days) || 0,
    weekly_hours: Object.fromEntries(d.days.map((day) => [day, [d.hours]])),
    blackout_dates: d.blackout_dates,
    contact_email: d.contact_email || null,
    contact_phone: d.contact_phone || null,
  };
}

export function ProfileEditor({ draft, set }: { draft: Draft; set: (d: Draft) => void }) {
  const tax = useTaxonomy().data;
  const patch = (p: Partial<Draft>) => set({ ...draft, ...p });
  const [blackout, setBlackout] = useState("");

  return (
    <Stack gap={space.xxl}>
      <Section title="Basics" subtitle="What hirers see first.">
        <Card style={{ gap: space.md }}>
          <Row gap={space.md} wrap align="flex-start">
            <Input label="Full name" value={draft.full_name} onChangeText={(full_name) => patch({ full_name })} style={{ flex: 1, minWidth: 240 }} />
            <Input label="Location" value={draft.location} onChangeText={(location) => patch({ location })} placeholder="Austin, TX" style={{ flex: 1, minWidth: 200 }} />
          </Row>
          <Input label="Headline" value={draft.headline} onChangeText={(headline) => patch({ headline })} maxLength={140} placeholder="Former VP Engineering who led 400 engineers through AI adoption" hint={`${draft.headline.length}/140`} />
          <ChipPicker label="Field" options={[{ id: "tech", label: "Tech" }, { id: "sports", label: "Sports" }]} value={draft.field} onChange={(field) => patch({ field })} />
          {tax && <ChipPicker label="Seniority (LinkedIn's standard levels)" options={tax.seniority} value={draft.seniority} onChange={(seniority) => patch({ seniority })} />}
          <Row gap={space.md} wrap align="flex-start">
            <Input label="Years of experience" value={draft.years_experience} onChangeText={(v) => patch({ years_experience: v.replace(/[^\d]/g, "") })} keyboardType="numeric" style={{ width: 200 }} />
            <Input label="Photo URL" value={draft.photo_url} onChangeText={(photo_url) => patch({ photo_url })} placeholder="https://…" hint="A square headshot works best." style={{ flex: 1, minWidth: 260 }} />
          </Row>
          <Input label="Short bio" value={draft.bio_short} onChangeText={(bio_short) => patch({ bio_short })} multiline maxLength={600} hint={`${draft.bio_short.length}/600 · shown on cards and at the top of your profile`} />
          <Input label="Longer bio (optional)" value={draft.bio_long} onChangeText={(bio_long) => patch({ bio_long })} multiline />
          <Input label="Companies or teams you've spoken to (comma separated)" value={draft.past_clients} onChangeText={(past_clients) => patch({ past_clients })} />
          <Input label="Tags (comma separated)" value={draft.tags} onChangeText={(tags) => patch({ tags })} placeholder="copilots, career change, coaching" />
        </Card>
      </Section>

      <Section title="Topics" subtitle="Up to 8, each with an optional one-line angle.">
        <Card style={{ gap: space.lg }}>
          {tax &&
            (["ai", "leadership", "upskilling"] as const).map((pillar) => (
              <ChipPicker
                key={pillar}
                label={{ ai: "AI", leadership: "Leadership", upskilling: "Upskilling" }[pillar]}
                multi
                options={tax.topics.filter((t) => t.pillar === pillar).map((t) => ({ id: t.id, label: t.name }))}
                value={draft.topics.map((t) => t.id)}
                onChange={(ids: string[]) => {
                  if (ids.length > 8) return;
                  patch({ topics: ids.map((id) => draft.topics.find((t) => t.id === id) ?? { id, angle: "" }) });
                }}
              />
            ))}
          {draft.topics.map((t) => (
            <Input key={t.id} label={`Your angle on ${tax?.topics.find((x) => x.id === t.id)?.name ?? t.id}`} value={t.angle} maxLength={140} placeholder="Leading a team whose jobs AI is rewriting" onChangeText={(angle) => patch({ topics: draft.topics.map((x) => (x.id === t.id ? { ...x, angle } : x)) })} />
          ))}
        </Card>
      </Section>

      <Section title="Formats and prices" subtitle="One fixed price in USD per format. Hirers book at that price.">
        <Stack gap={space.sm}>
          {(Object.keys(FORMAT_LABEL) as FormatKind[]).map((kind) => {
            const f = draft.formats.find((x) => x.kind === kind);
            const update = (p: Partial<Draft["formats"][number]>) => patch({ formats: draft.formats.map((x) => (x.kind === kind ? { ...x, ...p } : x)) });
            return (
              <Card key={kind} style={{ gap: space.md }}>
                <Toggle
                  label={FORMAT_LABEL[kind]}
                  value={!!f}
                  onChange={(on) =>
                    patch({
                      formats: on
                        ? [...draft.formats, { kind, durations: [45], delivery: "virtual", audience_min: "10", audience_max: "300", price_usd: "" }]
                        : draft.formats.filter((x) => x.kind !== kind),
                    })
                  }
                />
                {f && (
                  <>
                    <ChipPicker
                      label="Lengths"
                      multi
                      options={[30, 45, 60, 90, 120, 180].map((d) => ({ id: String(d), label: `${d} min` }))}
                      value={f.durations.map(String)}
                      onChange={(v: string[]) => v.length && update({ durations: v.map(Number).sort((a, b) => a - b) })}
                    />
                    <ChipPicker label="Delivery" options={[{ id: "virtual", label: "Virtual" }, { id: "in_person", label: "In person" }, { id: "both", label: "Both" }]} value={f.delivery} onChange={(v) => v && update({ delivery: v })} />
                    <Row gap={space.md} wrap>
                      <Input label="Price (USD)" value={f.price_usd} onChangeText={(v) => update({ price_usd: v.replace(/[^\d]/g, "") })} keyboardType="numeric" placeholder="3000" style={{ width: 160 }} />
                      <Input label="Audience from" value={f.audience_min} onChangeText={(v) => update({ audience_min: v.replace(/[^\d]/g, "") })} keyboardType="numeric" style={{ width: 140 }} />
                      <Input label="to" value={f.audience_max} onChangeText={(v) => update({ audience_max: v.replace(/[^\d]/g, "") })} keyboardType="numeric" style={{ width: 140 }} />
                    </Row>
                  </>
                )}
              </Card>
            );
          })}
        </Stack>
      </Section>

      <Section title="Speaking video" subtitle="YouTube or Vimeo links, up to 5. The first is featured on your profile.">
        <Card style={{ gap: space.md }}>
          {draft.videos.map((v, i) => (
            <Row key={i} gap={space.sm} align="flex-end" wrap>
              <Input label={i === 0 ? "Featured video" : `Video ${i + 1}`} value={v.url} onChangeText={(url) => patch({ videos: draft.videos.map((x, j) => (j === i ? { ...x, url } : x)) })} placeholder="https://www.youtube.com/watch?v=…" style={{ flex: 2, minWidth: 260 }} />
              <Input label="Title (optional)" value={v.title} onChangeText={(title) => patch({ videos: draft.videos.map((x, j) => (j === i ? { ...x, title } : x)) })} style={{ flex: 1, minWidth: 180 }} />
              <Button small variant="ghost" title="Remove" onPress={() => patch({ videos: draft.videos.filter((_, j) => j !== i) })} />
            </Row>
          ))}
          {draft.videos.length < 5 && <Button small variant="secondary" title="Add a video" icon="add" onPress={() => patch({ videos: [...draft.videos, { url: "", title: "" }] })} style={{ alignSelf: "flex-start" }} />}
        </Card>
      </Section>

      <Section title="Availability" subtitle="Set by hand for now; Google Calendar sync is coming.">
        <Card style={{ gap: space.md }}>
          <ChipPicker label="Days you speak" multi options={DAYS.map((d) => ({ id: d, label: d[0].toUpperCase() + d.slice(1) }))} value={draft.days} onChange={(days) => patch({ days })} />
          <Row gap={space.md} wrap>
            <Input label="From" value={draft.hours[0]} onChangeText={(v) => patch({ hours: [v, draft.hours[1]] })} placeholder="10:00" style={{ width: 120 }} />
            <Input label="To" value={draft.hours[1]} onChangeText={(v) => patch({ hours: [draft.hours[0], v] })} placeholder="16:00" style={{ width: 120 }} />
            <Input label="Notice needed (days)" value={draft.lead_time_days} onChangeText={(v) => patch({ lead_time_days: v.replace(/[^\d]/g, "") })} keyboardType="numeric" style={{ width: 200 }} />
          </Row>
          <Stack gap={space.sm}>
            <T.Label>Dates you're not available</T.Label>
            <Row gap={8} wrap>
              {draft.blackout_dates.map((d) => (
                <View key={d} style={{ borderWidth: 1, borderColor: color.line, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, flexDirection: "row", gap: 6 }}>
                  <T.Small>{d}</T.Small>
                  <T.Small style={{ color: color.accent }} onPress={() => patch({ blackout_dates: draft.blackout_dates.filter((x) => x !== d) })}>×</T.Small>
                </View>
              ))}
            </Row>
            <Row gap={space.sm} align="flex-end">
              <DateInput mode="date" value={blackout} onChange={setBlackout} />
              <Button small variant="secondary" title="Add date" disabled={!blackout} onPress={() => { patch({ blackout_dates: [...new Set([...draft.blackout_dates, blackout])].sort() }); setBlackout(""); }} />
            </Row>
          </Stack>
        </Card>
      </Section>

      <Section title="Contact" subtitle="Private. Hirers never see these; we use them to send you requests.">
        <Card style={{ gap: space.md }}>
          <Row gap={space.md} wrap>
            <Input label="Email for requests" value={draft.contact_email} onChangeText={(contact_email) => patch({ contact_email })} keyboardType="email-address" autoCapitalize="none" style={{ flex: 1, minWidth: 240 }} />
            <Input label="Phone (optional)" value={draft.contact_phone} onChangeText={(contact_phone) => patch({ contact_phone })} style={{ flex: 1, minWidth: 200 }} />
          </Row>
        </Card>
      </Section>
    </Stack>
  );
}
