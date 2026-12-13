import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { VideoEmbed } from "@/components/speaker";
import { Badge, Button, Card, ChipPicker, ErrorText, Fact, Input, Loading, Notice, Page, Row, Section, Stack, T } from "@/components/ui";
import { api } from "@/lib/api";
import { dateTime, FORMAT_LABEL, money, SENIORITY_LABEL } from "@/lib/format";
import type { ReviewDetail } from "@/lib/types";
import { color, space } from "@/theme";

type Decision = "approve" | "request_changes" | "reject";
const REVIEWABLE = ["submitted", "reference_pending", "in_review"];

export default function Review() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "application", id], queryFn: () => api<ReviewDetail & { invited_at?: string | null }>(`/v1/admin/applications/${id}`) });
  const [decision, setDecision] = useState<Decision | null>(null);
  const [message, setMessage] = useState("");
  const [notes, setNotes] = useState<string | null>(null);
  const decide = useMutation({
    mutationFn: () => api(`/v1/admin/applications/${id}/decision`, { body: { decision, message, notes: notes ?? undefined } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin"] });
      setDecision(null);
      setMessage("");
    },
  });
  const resend = useMutation({ mutationFn: () => api(`/v1/admin/seed-speakers/${id}/invite`, { body: {} }) });

  if (q.isLoading) return <Page><Loading /></Page>;
  if (!q.data) return <Page><ErrorText error={q.error} /></Page>;
  const s = q.data;
  const reviewable = REVIEWABLE.includes(s.status);

  return (
    <Page>
      <Stack gap={space.xl} style={{ maxWidth: 900 }}>
        <Link href="/admin"><T.Small style={{ color: color.accent }}>← Review queue</T.Small></Link>
        <Row style={{ justifyContent: "space-between" }} wrap gap={space.md}>
          <Stack gap={6}>
            <T.H1>{s.full_name}</T.H1>
            <T.Muted>{s.headline}</T.Muted>
            <Row gap={space.sm}>
              <Badge status={s.status} />
              {s.is_seed && <Badge tone="muted" label="Seed speaker" />}
            </Row>
          </Stack>
          {s.status === "approved" && <Link href={`/s/${s.slug}`}><T.Body style={{ color: color.accent }}>Public profile</T.Body></Link>}
        </Row>

        {s.credential_flags.length > 0 && (
          <Notice tone="warn" title="Check these">
            {s.credential_flags.map((f) => `• ${f}`).join("\n")}
          </Notice>
        )}

        {s.is_seed && s.invite_email && (
          <Card style={{ gap: space.sm }}>
            <T.Label>Invite</T.Label>
            <T.Body>{`${s.invite_email}${s.invited_at ? ` · sent ${dateTime(s.invited_at)}` : ""}`}</T.Body>
            <Row gap={space.sm}>
              <Button small variant="secondary" title="Resend invite" onPress={() => resend.mutate()} loading={resend.isPending} />
              {resend.isSuccess && <T.Small>Sent</T.Small>}
            </Row>
            <ErrorText error={resend.error} />
          </Card>
        )}

        <Section title="Profile">
          <Row gap={space.xl} wrap align="flex-start">
            <Fact label="Field" value={s.field ?? "Not set"} />
            <Fact label="Seniority" value={s.seniority ? SENIORITY_LABEL[s.seniority] ?? s.seniority : "Not set"} />
            <Fact label="Experience" value={s.years_experience != null ? `${s.years_experience} years` : "Not set"} />
            <Fact label="Location" value={s.location ?? "Not set"} />
            <Fact label="Contact" value={[s.contact_email, s.contact_phone].filter(Boolean).join(" · ") || "Account email"} />
          </Row>
          <T.Body>{s.bio_long || s.bio_short || "No bio yet."}</T.Body>
          {s.links.length > 0 && (
            <Row gap={space.md} wrap>
              {s.links.map((l) => <Link key={l.url} href={l.url as never} target="_blank"><T.Body style={{ color: color.accent }}>{l.label || l.url}</T.Body></Link>)}
            </Row>
          )}
          {s.past_clients.length > 0 && <T.Small>{`Past clients: ${s.past_clients.join(", ")}`}</T.Small>}
          <T.Small>{`Topics: ${s.topics.map((t) => t.name).join(", ") || "none"}`}</T.Small>
        </Section>

        <Section title="Formats and prices">
          {s.formats.length === 0 && <T.Muted>None yet.</T.Muted>}
          {s.formats.map((f) => (
            <Row key={f.id} gap={space.md}>
              <T.Body style={{ flex: 1 }}>{`${FORMAT_LABEL[f.kind]} · ${f.durations.join("/")} min · ${f.delivery}`}</T.Body>
              <T.Num>{money(f.price_cents)}</T.Num>
            </Row>
          ))}
        </Section>

        {s.videos.length > 0 && (
          <Section title="Speaking video">
            <View style={{ maxWidth: 640 }}><VideoEmbed video={s.videos[0]} /></View>
          </Section>
        )}

        {!s.is_seed && (
          <Section title="References">
            {s.references.length === 0 && <T.Muted>None added.</T.Muted>}
            {s.references.map((r) => (
              <Card key={r.id} style={{ gap: space.sm }}>
                <Row gap={space.md} wrap>
                  <View style={{ flex: 1, minWidth: 220 }}>
                    <T.H3>{r.name}</T.H3>
                    <T.Small>{`${r.email} · ${r.relationship} at ${r.company}${r.context ? ` · ${r.context}` : ""}`}</T.Small>
                  </View>
                  <Badge status={r.status} />
                  {r.status === "responded" && <Badge tone={r.confirmed ? "good" : "danger"} label={r.confirmed ? "Confirmed" : "Did not confirm"} />}
                </Row>
                {r.testimonial && <T.Body style={{ fontStyle: "italic" }}>{`“${r.testimonial}”`}</T.Body>}
                {r.status === "responded" && <T.Small>{r.show_publicly ? "OK to show publicly" : "Private"}</T.Small>}
                {r.status === "invited" && <T.Small>{`Reminders sent: ${r.reminders_sent}`}</T.Small>}
              </Card>
            ))}
          </Section>
        )}

        <Section title="Decision">
          {s.review_message && <Notice title="Last message to speaker">{s.review_message}</Notice>}
          <Input label="Reviewer notes (team only)" value={notes ?? s.reviewer_notes ?? ""} onChangeText={setNotes} multiline />
          {reviewable ? (
            <>
              {s.status === "reference_pending" && <T.Small>References are still outstanding. You can decide anyway.</T.Small>}
              <ChipPicker
                options={[{ id: "approve", label: "Approve" }, { id: "request_changes", label: "Request changes" }, { id: "reject", label: "Reject" }]}
                value={decision}
                onChange={setDecision}
              />
              {decision && decision !== "approve" && (
                <Input label="Message to the speaker" value={message} onChangeText={setMessage} multiline hint="Emailed to them as written." />
              )}
              <ErrorText error={decide.error} />
              <Button
                title={decision === "approve" ? "Approve and publish" : decision === "reject" ? "Reject" : "Send back for changes"}
                variant={decision === "reject" ? "danger" : "primary"}
                disabled={!decision || (decision !== "approve" && !message.trim())}
                loading={decide.isPending}
                onPress={() => decide.mutate()}
                style={{ alignSelf: "flex-start" }}
              />
            </>
          ) : (
            <T.Small>{`This profile is ${s.status.replace("_", " ")}, so there's nothing to decide right now.`}</T.Small>
          )}
        </Section>
      </Stack>
    </Page>
  );
}
