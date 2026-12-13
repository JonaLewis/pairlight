import { useMutation, useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { SignedIn } from "@/components/guard";
import { Avatar, Button, Card, ChipPicker, DateInput, Divider, ErrorText, Input, Loading, Notice, Page, Row, Stack, T, Toggle, useWide } from "@/components/ui";
import { api } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { FORMAT_LABEL, localZone, money } from "@/lib/format";
import type { BookingDetail, SpeakerProfile } from "@/lib/types";
import { color, space } from "@/theme";

/** datetime-local value ("2027-03-02T13:00", the viewer's local time) → ISO UTC. */
const toIso = (local: string) => (local ? new Date(local).toISOString() : "");
const minLocal = (days: number) => {
  const d = new Date(Date.now() + days * 86_400_000);
  d.setMinutes(0, 0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

export default function RequestPage() {
  return (
    <SignedIn>
      <RequestForm />
    </SignedIn>
  );
}

function RequestForm() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const wide = useWide();
  const me = useMe().data;
  const q = useQuery({ queryKey: ["speaker", slug], queryFn: () => api<SpeakerProfile>(`/v1/public/speakers/${slug}`) });
  const [formatId, setFormatId] = useState<string | null>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const [delivery, setDelivery] = useState<"virtual" | "in_person" | null>(null);
  const [location, setLocation] = useState("");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [audience, setAudience] = useState("");
  const [audienceDesc, setAudienceDesc] = useState("");
  const [goals, setGoals] = useState("");
  const [company, setCompany] = useState("");
  const [talk, setTalk] = useState(["", "", ""]);
  const [prepOn, setPrepOn] = useState(false);
  const [prep, setPrep] = useState(["", "", ""]);

  const create = useMutation({
    mutationFn: (body: object) => api<BookingDetail>("/v1/bookings", { body }),
    onSuccess: (r) => router.replace(`/bookings/${r.id}?sent=1`),
  });

  if (q.isLoading) return <Page><Loading /></Page>;
  if (!q.data) return <Page narrow><ErrorText error={q.error ?? "Speaker not found"} /></Page>;
  const s = q.data;
  const format = s.formats.find((f) => f.id === formatId) ?? null;
  const deliveries = format ? (format.delivery === "both" ? ["virtual", "in_person"] : [format.delivery]) : [];
  const companyName = company || me?.organization?.name || "";

  const submit = () =>
    create.mutate({
      speaker_id: s.id,
      format_id: formatId,
      duration_min: duration,
      delivery,
      location: delivery === "in_person" ? location : null,
      meeting_url: meetingUrl || null,
      audience_size: Number(audience),
      audience_desc: audienceDesc,
      goals,
      company_name: companyName,
      talk_slots: talk.filter(Boolean).map(toIso),
      prep_requested: prepOn,
      prep_slots: prepOn ? prep.filter(Boolean).map(toIso) : [],
    });

  const ready = !!format && !!duration && !!delivery && Number(audience) > 0 && !!companyName && talk.some(Boolean) && (!prepOn || prep.some(Boolean));

  const summary = (
    <Card style={{ gap: space.md }}>
      <Row gap={space.sm}>
        <Avatar name={s.full_name} uri={s.photo_url} size={44} />
        <View style={{ flex: 1 }}>
          <T.H3>{s.full_name}</T.H3>
          <T.Small numberOfLines={2}>{s.headline}</T.Small>
        </View>
      </Row>
      <Divider />
      <Row style={{ justifyContent: "space-between" }}>
        <T.Muted>{format ? `${FORMAT_LABEL[format.kind]}${duration ? `, ${duration} min` : ""}` : "Pick a format"}</T.Muted>
        <T.Num style={{ fontSize: 20 }}>{format ? money(format.price_cents) : "–"}</T.Num>
      </Row>
      <T.Small style={{ color: color.faint }}>
        Fixed price. No payment is taken now: the speaker confirms a time first, and the Pairlight team follows up about payment.
      </T.Small>
    </Card>
  );

  return (
    <Page>
      <View style={{ flexDirection: wide ? "row" : "column", gap: space.xl, alignItems: "flex-start" }}>
        <Stack gap={space.xl} style={{ flex: 1, width: "100%", maxWidth: 720 }}>
          <Stack gap={6}>
            <T.H1>Request availability</T.H1>
            <T.Muted>{`${s.full_name} answers within 72 hours: they'll accept one of your times, suggest others, or decline.`}</T.Muted>
          </Stack>
          {!wide && summary}

          <Stack gap={space.md}>
            <T.H2>The talk</T.H2>
            <ChipPicker
              label="Format"
              options={s.formats.map((f) => ({ id: f.id, label: `${FORMAT_LABEL[f.kind]} · ${money(f.price_cents)}` }))}
              value={formatId}
              onChange={(id: string | null) => {
                setFormatId(id);
                const f = s.formats.find((x) => x.id === id);
                setDuration(f?.durations[0] ?? null);
                setDelivery(f ? (f.delivery === "both" ? null : f.delivery) : null);
              }}
            />
            {format && (
              <ChipPicker label="Length" options={format.durations.map((d) => ({ id: String(d), label: `${d} min` }))} value={duration ? String(duration) : null} onChange={(v: string | null) => setDuration(v ? Number(v) : null)} />
            )}
            {format && deliveries.length > 1 && (
              <ChipPicker label="Delivery" options={[{ id: "virtual", label: "Virtual" }, { id: "in_person", label: "In person" }]} value={delivery} onChange={setDelivery} />
            )}
            {delivery === "in_person" && <Input label="Where" value={location} onChangeText={setLocation} placeholder="Office address or city" />}
            {delivery === "virtual" && <Input label="Video link (optional)" value={meetingUrl} onChangeText={setMeetingUrl} placeholder="https://zoom.us/j/…" hint="You can add it later." />}
            <Row gap={space.md} wrap align="flex-start">
              <Input label="Audience size" value={audience} onChangeText={(v) => setAudience(v.replace(/[^\d]/g, ""))} keyboardType="numeric" placeholder="60" style={{ width: 160 }} hint={format ? `${format.audience_min}–${format.audience_max} for this format` : undefined} />
              <Input label="Who's in the room" value={audienceDesc} onChangeText={setAudienceDesc} placeholder="Engineering and product, mixed seniority" style={{ flex: 1, minWidth: 240 }} />
            </Row>
            <Input label="What you're hoping for" value={goals} onChangeText={setGoals} multiline placeholder="The team is adopting AI coding tools and some people are anxious about what it means for their roles…" />
            <Input label="Company" value={companyName} onChangeText={setCompany} placeholder="Company name" />
          </Stack>

          <Stack gap={space.md}>
            <T.H2>When</T.H2>
            <T.Small>{`Up to three start times, in your time zone (${localZone()}). This speaker needs ${s.lead_time_days} days' notice.`}</T.Small>
            <Row gap={space.md} wrap>
              {talk.map((v, i) => (
                <View key={i} style={{ minWidth: 220, flex: 1 }}>
                  <DateInput label={`Option ${i + 1}${i ? " (optional)" : ""}`} value={v} min={minLocal(s.lead_time_days)} onChange={(x) => setTalk(talk.map((t, j) => (j === i ? x : t)))} />
                </View>
              ))}
            </Row>
          </Stack>

          <Stack gap={space.md}>
            <Toggle label="Add a 30-minute prep call before the talk" value={prepOn} onChange={setPrepOn} />
            {prepOn && (
              <>
                <T.Small>A short video call so the speaker can learn about your team. At least 2 days before the talk.</T.Small>
                <Row gap={space.md} wrap>
                  {prep.map((v, i) => (
                    <View key={i} style={{ minWidth: 220, flex: 1 }}>
                      <DateInput label={`Prep option ${i + 1}${i ? " (optional)" : ""}`} value={v} min={minLocal(1)} onChange={(x) => setPrep(prep.map((t, j) => (j === i ? x : t)))} />
                    </View>
                  ))}
                </Row>
              </>
            )}
          </Stack>

          <ErrorText error={create.error} />
          <Notice>Contact details stay private on both sides. All messages and calendar invites come from Pairlight.</Notice>
          <Button title="Send request" onPress={submit} loading={create.isPending} disabled={!ready} style={{ alignSelf: "flex-start" }} />
        </Stack>
        {wide && <View style={{ width: 340, position: "sticky" as never, top: 88 }}>{summary}</View>}
      </View>
    </Page>
  );
}
