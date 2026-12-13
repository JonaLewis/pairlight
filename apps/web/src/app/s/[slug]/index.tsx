import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { Link, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { VideoEmbed } from "@/components/speaker";
import { Avatar, Badge, Button, Card, Chip, Divider, ErrorText, Fact, Loading, Page, Row, Stack, T, useWide } from "@/components/ui";
import { api } from "@/lib/api";
import { FORMAT_LABEL, money, SENIORITY_LABEL, shortDate } from "@/lib/format";
import type { SpeakerProfile } from "@/lib/types";
import { color, radius, space } from "@/theme";

export default function Profile() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const wide = useWide();
  const q = useQuery({ queryKey: ["speaker", slug], queryFn: () => api<SpeakerProfile>(`/v1/public/speakers/${slug}`) });
  const [videoIdx, setVideoIdx] = useState(0);

  if (q.isLoading) return <Page><Loading /></Page>;
  if (q.error || !q.data) return <Page narrow><ErrorText error={q.error ?? "Speaker not found"} /></Page>;
  const s = q.data;
  const video = s.videos[videoIdx] ?? s.featured_video;
  const request = () => router.push(`/s/${s.slug}/request`);

  const sidebar = (
    <Card style={{ gap: space.md }}>
      <Stack gap={4}>
        <T.Eyebrow>From</T.Eyebrow>
        <T.Num style={{ fontSize: 28 }}>{money(s.price_from_cents)}</T.Num>
        <T.Small>Fixed price per format · USD</T.Small>
      </Stack>
      <Button title="Request availability" onPress={request} icon="calendar-outline" />
      <Divider />
      <Fact label="Next available" value={shortDate(s.next_available)} />
      <Fact label="Notice needed" value={`${s.lead_time_days} days`} />
      <T.Small style={{ color: color.faint }}>The speaker answers within 72 hours. Add an optional prep call when you request.</T.Small>
    </Card>
  );

  return (
    <Page>
      <View style={{ flexDirection: wide ? "row" : "column", gap: space.xl, alignItems: "flex-start" }}>
        <Stack gap={space.xl} style={{ flex: 1, width: "100%" }}>
          {video ? <VideoEmbed video={video} /> : null}
          {s.videos.length > 1 && (
            <Row gap={8} wrap>
              {s.videos.map((v, i) => (
                <Chip key={v.id} label={v.title || `Video ${i + 1}`} selected={i === videoIdx} onPress={() => setVideoIdx(i)} />
              ))}
            </Row>
          )}

          <Row gap={space.md} align="flex-start">
            <Avatar name={s.full_name} uri={s.photo_url} size={64} />
            <Stack gap={6} style={{ flex: 1 }}>
              <T.H1>{s.full_name}</T.H1>
              <T.Muted style={{ fontSize: 18 }}>{s.headline}</T.Muted>
              <Row gap={8} wrap>
                <Badge tone="accent" label={s.field === "sports" ? "Sports" : "Tech"} />
                {s.seniority && <Badge tone="muted" label={SENIORITY_LABEL[s.seniority]} />}
                {s.years_experience != null && <Badge tone="muted" label={`${s.years_experience} years`} />}
                {s.location && <Badge tone="muted" label={s.location} />}
              </Row>
            </Stack>
          </Row>

          {!wide && sidebar}

          <Stack gap={space.sm}>
            <T.H2>Topics</T.H2>
            {s.topics.map((t) => (
              <View key={t.id} style={{ borderBottomWidth: 1, borderColor: color.line, paddingVertical: 10 }}>
                <T.Body style={{ fontFamily: "Inter_500Medium" }}>{t.name}</T.Body>
                {t.angle ? <T.Small>{t.angle}</T.Small> : null}
              </View>
            ))}
            {s.tags.length > 0 && <Row gap={6} wrap style={{ marginTop: 6 }}>{s.tags.map((t) => <Chip key={t} label={t} />)}</Row>}
          </Stack>

          <Stack gap={space.sm}>
            <T.H2>Formats and prices</T.H2>
            <View style={{ borderWidth: 1, borderColor: color.line, borderRadius: radius.md, overflow: "hidden" }}>
              {s.formats.map((f, i) => (
                <Row key={f.id} style={{ padding: space.md, borderTopWidth: i ? 1 : 0, borderColor: color.line, justifyContent: "space-between" }} wrap>
                  <Stack gap={2} style={{ flex: 1, minWidth: 200 }}>
                    <T.H3>{FORMAT_LABEL[f.kind]}</T.H3>
                    <T.Small>
                      {f.durations.join(" / ")} min · {f.delivery === "both" ? "Virtual or in person" : f.delivery === "virtual" ? "Virtual" : "In person"} · {f.audience_min}–{f.audience_max} people
                    </T.Small>
                  </Stack>
                  <T.Num style={{ fontSize: 18 }}>{money(f.price_cents)}</T.Num>
                </Row>
              ))}
            </View>
          </Stack>

          <Stack gap={space.sm}>
            <T.H2>About</T.H2>
            <T.Body>{s.bio_short}</T.Body>
            {s.bio_long ? <T.Muted>{s.bio_long}</T.Muted> : null}
          </Stack>

          {s.testimonials.length > 0 && (
            <Stack gap={space.sm}>
              <T.H2>From colleagues</T.H2>
              {s.testimonials.map((t, i) => (
                <Card key={i} style={{ gap: 8 }}>
                  <T.Body style={{ fontSize: 17, lineHeight: 27 }}>“{t.testimonial}”</T.Body>
                  <T.Small>{t.name} · {t.relationship} at {t.company}</T.Small>
                </Card>
              ))}
            </Stack>
          )}

          {(s.past_clients.length > 0 || s.links.length > 0) && (
            <Row gap={space.xl} wrap align="flex-start">
              {s.past_clients.length > 0 && <Fact label="Spoken to" value={s.past_clients.join(", ")} />}
              {s.links.length > 0 && (
                <Fact
                  label="Links"
                  value={
                    <Row gap={space.sm} wrap>
                      {s.links.map((l) => (
                        <Pressable key={l.url} onPress={() => Linking.openURL(l.url)}>
                          <Row gap={4}>
                            <T.Body style={{ color: color.accent }}>{l.label}</T.Body>
                            <Ionicons name="open-outline" size={13} color={color.accent} />
                          </Row>
                        </Pressable>
                      ))}
                    </Row>
                  }
                />
              )}
            </Row>
          )}
          <Link href="/speakers"><T.Small style={{ color: color.muted }}>← All speakers</T.Small></Link>
        </Stack>
        {wide && <View style={{ width: 320, position: "sticky" as never, top: 88 }}>{sidebar}</View>}
      </View>
    </Page>
  );
}
