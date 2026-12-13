import { useQuery } from "@tanstack/react-query";
import { Link } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Badge, Button, Card, ChipPicker, Empty, ErrorText, Loading, Page, Row, Stack, T } from "@/components/ui";
import { api } from "@/lib/api";
import { dateTime, FORMAT_LABEL, money, relative } from "@/lib/format";
import type { FormatKind } from "@/lib/types";
import { color, space } from "@/theme";

interface QueueRow {
  id: string;
  slug: string;
  full_name: string;
  headline: string;
  field: string | null;
  status: string;
  is_seed: boolean;
  submitted_at: string | null;
  updated_at: string;
  credential_flags: string[];
  references_answered: number;
  references_total: number;
}

interface AdminBooking {
  id: string;
  status: string;
  awaiting: string | null;
  company_name: string;
  format_kind: FormatKind;
  duration_min: number;
  price_cents: number;
  talk_start: string | null;
  updated_at: string;
  speaker_name: string;
  speaker_slug: string;
  hirer_name: string;
  hirer_email: string | null;
}

const QUEUES = [
  { id: "open", label: "Needs review" },
  { id: "draft", label: "Drafts" },
  { id: "changes_requested", label: "Changes requested" },
  { id: "approved", label: "Approved" },
  { id: "rejected", label: "Rejected" },
];

export default function Admin() {
  const [tab, setTab] = useState<"applications" | "bookings">("applications");
  return (
    <Page>
      <Stack gap={space.lg}>
        <Row style={{ justifyContent: "space-between" }} wrap>
          <T.H1>Admin</T.H1>
          <Link href="/admin/seed" asChild><Button small title="Invite a seed speaker" icon="person-add-outline" /></Link>
        </Row>
        <ChipPicker options={[{ id: "applications", label: "Speakers" }, { id: "bookings", label: "Booking requests" }]} value={tab} onChange={(v) => v && setTab(v)} />
        {tab === "applications" ? <Applications /> : <Bookings />}
      </Stack>
    </Page>
  );
}

function Applications() {
  const [queue, setQueue] = useState("open");
  const q = useQuery({
    queryKey: ["admin", "applications", queue],
    queryFn: () => api<QueueRow[]>(`/v1/admin/applications${queue === "open" ? "" : `?status=${queue}`}`),
  });
  return (
    <Stack>
      <ChipPicker options={QUEUES} value={queue} onChange={(v) => v && setQueue(v)} />
      {q.isLoading ? <Loading /> : <ErrorText error={q.error} />}
      {q.data?.length === 0 && <Empty title="Nothing here" body="New applications show up once speakers submit them." />}
      {q.data?.map((r) => (
        <Card key={r.id} href={`/admin/${r.id}`}>
          <Row gap={space.md} wrap>
            <View style={{ flex: 1, minWidth: 240 }}>
              <T.H3>{r.full_name}</T.H3>
              <T.Small numberOfLines={1}>{r.headline || "No headline yet"}</T.Small>
            </View>
            {r.is_seed ? <Badge tone="muted" label="Seed" /> : <T.Small>{`References ${r.references_answered}/${Math.max(2, r.references_total)}`}</T.Small>}
            {r.credential_flags.length > 0 && <Badge tone="warn" label={`${r.credential_flags.length} flag${r.credential_flags.length > 1 ? "s" : ""}`} />}
            <Badge status={r.status} />
            <T.Small style={{ width: 90, textAlign: "right" }}>{relative(r.submitted_at ?? r.updated_at)}</T.Small>
          </Row>
        </Card>
      ))}
    </Stack>
  );
}

function Bookings() {
  const q = useQuery({ queryKey: ["admin", "bookings"], queryFn: () => api<AdminBooking[]>("/v1/admin/bookings") });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorText error={q.error} />;
  if (!q.data?.length) return <Empty title="No booking requests yet" />;
  return (
    <Stack gap={space.sm}>
      <T.Small>Booked requests need payment arranged off-platform in V1. Contact the hirer by email.</T.Small>
      {q.data.map((b) => (
        <Card key={b.id}>
          <Row gap={space.md} wrap>
            <View style={{ flex: 1, minWidth: 240 }}>
              <T.H3>{`${b.company_name} → ${b.speaker_name}`}</T.H3>
              <T.Small>{`${FORMAT_LABEL[b.format_kind]} · ${b.duration_min} min · ${money(b.price_cents)} · ${b.hirer_name}${b.hirer_email ? ` <${b.hirer_email}>` : ""}`}</T.Small>
            </View>
            <T.Small>{b.talk_start ? dateTime(b.talk_start) : b.awaiting ? `Waiting on ${b.awaiting}` : ""}</T.Small>
            <Badge status={b.status} />
            <T.Small style={{ width: 90, textAlign: "right", color: color.muted }}>{relative(b.updated_at)}</T.Small>
          </Row>
        </Card>
      ))}
    </Stack>
  );
}
