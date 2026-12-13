import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { View } from "react-native";
import { SignedIn } from "@/components/guard";
import { Avatar, Badge, Button, Card, Empty, ErrorText, Loading, Page, Row, Section, Stack, T } from "@/components/ui";
import { api } from "@/lib/api";
import { dateTime, FORMAT_LABEL, money, relative } from "@/lib/format";
import type { BookingSummary } from "@/lib/types";
import { color, space } from "@/theme";

export default function Bookings() {
  return (
    <SignedIn>
      <Inbox />
    </SignedIn>
  );
}

function Inbox() {
  const q = useQuery({ queryKey: ["bookings"], queryFn: () => api<BookingSummary[]>("/v1/bookings") });
  if (q.isLoading) return <Page><Loading /></Page>;
  const all = q.data ?? [];
  const yourTurn = all.filter((b) => b.your_turn);
  const asSpeaker = all.filter((b) => b.my_side === "speaker" && !b.your_turn);
  const asHirer = all.filter((b) => b.my_side === "hirer" && !b.your_turn);

  return (
    <Page>
      <Stack gap={space.xl}>
        <T.H1>Requests</T.H1>
        <ErrorText error={q.error} />
        {!all.length && (
          <Empty title="No requests yet" body="When you request a speaker, or someone requests you, it shows up here." action={<Button title="Find a speaker" onPress={() => router.push("/")} />} />
        )}
        {yourTurn.length > 0 && <List title="Waiting on you" items={yourTurn} />}
        {asHirer.length > 0 && <List title="Speakers you've requested" items={asHirer} />}
        {asSpeaker.length > 0 && <List title="Requests to speak" items={asSpeaker} />}
      </Stack>
    </Page>
  );
}

function List({ title, items }: { title: string; items: BookingSummary[] }) {
  return (
    <Section title={title}>
      <Stack gap={space.sm}>
        {items.map((b) => <Item key={b.id} b={b} />)}
      </Stack>
    </Section>
  );
}

function Item({ b }: { b: BookingSummary }) {
  const who = b.my_side === "hirer" ? b.speaker.name : b.company_name;
  const when = b.talk_start ? dateTime(b.talk_start) : b.next_slot ? `Proposed: ${dateTime(b.next_slot)}` : "";
  return (
    <Card href={`/bookings/${b.id}`} style={{ paddingVertical: space.md }}>
      <Row gap={space.md} wrap>
        {b.my_side === "hirer" ? <Avatar name={b.speaker.name} uri={b.speaker.photo_url} /> : <Avatar name={b.company_name} />}
        <View style={{ flex: 1, minWidth: 220, gap: 2 }}>
          <T.H3>{who}</T.H3>
          <T.Small>{`${FORMAT_LABEL[b.format_kind]} · ${b.duration_min} min · ${b.audience_size} people${b.prep_requested ? " · prep call" : ""}`}</T.Small>
          {when ? <T.Small style={{ color: color.faint }}>{when}</T.Small> : null}
        </View>
        <View style={{ alignItems: "flex-end", gap: 6 }}>
          <Badge status={b.your_turn ? undefined : b.status} tone={b.your_turn ? "accent" : undefined} label={b.your_turn ? "Your turn" : undefined} />
          <T.Num style={{ fontSize: 15 }}>{money(b.price_cents)}</T.Num>
          {b.expires_at && <T.Small style={{ fontSize: 12, color: color.faint }}>{`Expires ${relative(b.expires_at)}`}</T.Small>}
        </View>
      </Row>
    </Card>
  );
}
