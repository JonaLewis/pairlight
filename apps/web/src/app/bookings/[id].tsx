import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { SignedIn } from "@/components/guard";
import { Avatar, Badge, Button, Card, Chip, DateInput, Divider, ErrorText, Fact, Input, Loading, Notice, Page, Row, Stack, T, useWide } from "@/components/ui";
import { api } from "@/lib/api";
import { dateTime, FORMAT_LABEL, localZone, money, relative } from "@/lib/format";
import type { BookingDetail } from "@/lib/types";
import { color, space } from "@/theme";

export default function BookingPage() {
  return (
    <SignedIn>
      <Detail />
    </SignedIn>
  );
}

const toIso = (local: string) => (local ? new Date(local).toISOString() : "");

function Detail() {
  const { id, sent } = useLocalSearchParams<{ id: string; sent?: string }>();
  const wide = useWide();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["booking", id], queryFn: () => api<BookingDetail>(`/v1/bookings/${id}`) });
  const done = (b: BookingDetail) => {
    qc.setQueryData(["booking", id], b);
    qc.invalidateQueries({ queryKey: ["bookings"] });
    setMode("view");
  };
  const act = useMutation({ mutationFn: (p: { path: string; body: object }) => api<BookingDetail>(`/v1/bookings/${id}/${p.path}`, { body: p.body }), onSuccess: done });

  const [mode, setMode] = useState<"view" | "counter" | "decline" | "cancel">("view");
  const [talkPick, setTalkPick] = useState<string | null>(null);
  const [prepPick, setPrepPick] = useState<string | null>(null);
  const [newTalk, setNewTalk] = useState(["", "", ""]);
  const [newPrep, setNewPrep] = useState(["", "", ""]);
  const [note, setNote] = useState("");
  const [link, setLink] = useState<string | null>(null);

  if (q.isLoading) return <Page><Loading /></Page>;
  if (!q.data) return <Page narrow><ErrorText error={q.error ?? "Not found"} /></Page>;
  const b = q.data;
  const other = b.my_side === "hirer" ? b.speaker.name : b.company_name;
  const open = b.status === "sent" || b.status === "countered";
  const canAccept = !!talkPick && (!b.prep_requested || !!prepPick);

  const header = (
    <Row gap={space.md} align="flex-start" wrap>
      {b.my_side === "hirer" ? <Avatar name={b.speaker.name} uri={b.speaker.photo_url} size={56} /> : <Avatar name={b.company_name} size={56} />}
      <Stack gap={4} style={{ flex: 1, minWidth: 240 }}>
        <T.Eyebrow>{b.my_side === "hirer" ? "Your request to" : "Request from"}</T.Eyebrow>
        <T.H1 style={{ fontSize: 30 }}>{other}</T.H1>
        {b.my_side === "hirer" && <T.Muted>{b.speaker_headline}</T.Muted>}
      </Stack>
      <Badge status={b.status} />
    </Row>
  );

  const facts = (
    <Card style={{ gap: space.md }}>
      <Row gap={space.lg} wrap align="flex-start">
        <Fact label="Format" value={`${FORMAT_LABEL[b.format_kind]}, ${b.duration_min} min`} />
        <Fact label="Price" value={<T.Num style={{ fontSize: 16 }}>{money(b.price_cents)}</T.Num>} />
        <Fact label="Delivery" value={b.delivery === "virtual" ? "Virtual" : `In person, ${b.location}`} />
        <Fact label="Audience" value={`${b.audience_size} people${b.audience_desc ? `, ${b.audience_desc}` : ""}`} />
      </Row>
      {b.goals ? (
        <>
          <Divider />
          <Fact label="Goals" value={b.goals} />
        </>
      ) : null}
    </Card>
  );

  return (
    <Page>
      <Stack gap={space.xl} style={{ maxWidth: 860 }}>
        {sent && b.status === "sent" && <Notice title="Request sent">{`${b.speaker.name} has 72 hours to answer. We'll email you either way.`}</Notice>}
        {header}

        {b.status === "booked" && (
          <Card style={{ gap: space.md, borderColor: color.accentLine }}>
            <T.H2>Confirmed</T.H2>
            <Row gap={space.xl} wrap align="flex-start">
              <Fact label="Talk" value={dateTime(b.talk_start!)} />
              {b.prep_start && <Fact label="Prep call" value={dateTime(b.prep_start)} />}
            </Row>
            <T.Small>Calendar invites went to both of you by email. The Pairlight team will follow up about payment.</T.Small>
            {b.delivery === "virtual" && (
              b.my_side === "hirer" ? (
                <Row gap={space.sm} align="flex-end" wrap>
                  <Input label="Video link" value={link ?? b.meeting_url ?? ""} onChangeText={setLink} placeholder="https://zoom.us/j/…" style={{ flex: 1, minWidth: 260 }} />
                  <Button title="Save link" variant="secondary" disabled={link == null} loading={act.isPending} onPress={() => act.mutate({ path: "link", body: { meeting_url: link || null } })} />
                </Row>
              ) : (
                <Fact label="Video link" value={b.meeting_url ?? "The company will add it before the talk."} />
              )
            )}
          </Card>
        )}

        {b.status === "declined" || b.status === "cancelled" ? (
          <Notice tone="danger" title={b.status === "declined" ? "Declined" : `Cancelled by the ${b.cancelled_by ?? "other side"}`}>{b.decline_reason ?? ""}</Notice>
        ) : null}
        {b.status === "expired" && <Notice tone="warn">This request expired without an answer.</Notice>}

        {facts}

        {open && (
          <Card style={{ gap: space.md }}>
            <Row style={{ justifyContent: "space-between" }} wrap>
              <T.H2>{b.your_turn ? (b.status === "countered" ? "New times proposed" : "Pick a time") : "Proposed times"}</T.H2>
              {b.expires_at && <T.Small>{`${b.your_turn ? "Answer" : "Answer due"} ${relative(b.expires_at)}`}</T.Small>}
            </Row>
            <T.Small>{`Shown in your time zone (${localZone()}).`}</T.Small>
            <Stack gap={space.sm}>
              <T.Label>Talk</T.Label>
              <Row gap={8} wrap>
                {b.talk_slots.map((s) => <Chip key={s} label={dateTime(s)} selected={talkPick === s} onPress={b.your_turn ? () => setTalkPick(s) : undefined} />)}
              </Row>
            </Stack>
            {b.prep_requested && (
              <Stack gap={space.sm}>
                <T.Label>{`Prep call (${b.prep_duration_min} min)`}</T.Label>
                <Row gap={8} wrap>
                  {b.prep_slots.map((s) => <Chip key={s} label={dateTime(s)} selected={prepPick === s} onPress={b.your_turn ? () => setPrepPick(s) : undefined} />)}
                </Row>
              </Stack>
            )}

            {b.your_turn && mode === "view" && (
              <Row gap={space.sm} wrap>
                <Button title="Accept" disabled={!canAccept} loading={act.isPending} onPress={() => act.mutate({ path: "respond", body: { action: "accept", talk_start: talkPick, prep_start: prepPick } })} />
                <Button title="Suggest other times" variant="secondary" onPress={() => setMode("counter")} />
                <Button title={b.my_side === "speaker" ? "Decline" : "Withdraw"} variant="ghost" onPress={() => setMode("decline")} />
              </Row>
            )}
            {!b.your_turn && <T.Small style={{ color: color.faint }}>{`Waiting on ${b.awaiting === "speaker" ? b.speaker.name : b.company_name}.`}</T.Small>}

            {mode === "counter" && (
              <Stack gap={space.md}>
                <Divider />
                <T.H3>Suggest other times</T.H3>
                <Row gap={space.md} wrap>
                  {newTalk.map((v, i) => (
                    <View key={i} style={{ minWidth: 220, flex: 1 }}>
                      <DateInput label={`Talk option ${i + 1}`} value={v} onChange={(x) => setNewTalk(newTalk.map((t, j) => (j === i ? x : t)))} />
                    </View>
                  ))}
                </Row>
                {b.prep_requested && (
                  <Row gap={space.md} wrap>
                    {newPrep.map((v, i) => (
                      <View key={i} style={{ minWidth: 220, flex: 1 }}>
                        <DateInput label={`Prep option ${i + 1}`} value={v} onChange={(x) => setNewPrep(newPrep.map((t, j) => (j === i ? x : t)))} />
                      </View>
                    ))}
                  </Row>
                )}
                <Input label="Note (optional)" value={note} onChangeText={setNote} placeholder="I'm travelling that week; any of these work." />
                <Row gap={space.sm}>
                  <Button
                    title="Send times"
                    loading={act.isPending}
                    disabled={!newTalk.some(Boolean) || (b.prep_requested && !newPrep.some(Boolean))}
                    onPress={() => act.mutate({ path: "respond", body: { action: "counter", talk_slots: newTalk.filter(Boolean).map(toIso), prep_slots: newPrep.filter(Boolean).map(toIso), note } })}
                  />
                  <Button title="Back" variant="ghost" onPress={() => setMode("view")} />
                </Row>
              </Stack>
            )}
          </Card>
        )}

        {(mode === "decline" || mode === "cancel") && (
          <Card style={{ gap: space.md }}>
            <T.H3>{mode === "cancel" ? "Cancel this booking" : b.my_side === "speaker" ? "Decline this request" : "Withdraw this request"}</T.H3>
            <Input label="Reason (shared with the other side)" value={note} onChangeText={setNote} multiline />
            <Row gap={space.sm}>
              <Button
                title="Confirm"
                variant="danger"
                disabled={!note.trim()}
                loading={act.isPending}
                onPress={() => act.mutate(mode === "cancel" ? { path: "cancel", body: { reason: note } } : { path: "respond", body: { action: "decline", reason: note } })}
              />
              <Button title="Back" variant="ghost" onPress={() => setMode("view")} />
            </Row>
          </Card>
        )}

        <ErrorText error={act.error} />

        {(b.status === "booked" || (open && !b.your_turn)) && mode === "view" && (
          <Row gap={space.sm}>
            {b.status === "booked" && new Date(b.talk_start!) < new Date() && (
              <Button title="Mark as delivered" variant="secondary" loading={act.isPending} onPress={() => act.mutate({ path: "delivered", body: {} })} />
            )}
            <Button title={b.status === "booked" ? "Cancel booking" : "Withdraw request"} variant="ghost" onPress={() => setMode("cancel")} />
          </Row>
        )}

        {b.status === "booked" && (
          <T.Small style={{ color: color.faint }}>
            Cancellation policy (applies once payments launch): a full refund if the company cancels 3 or more days before the talk; inside 3 days the speaker is paid in full.
          </T.Small>
        )}

        <Stack gap={space.sm}>
          <T.H3>History</T.H3>
          {b.events.map((e, i) => (
            <Row key={i} gap={space.sm}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color.lineStrong }} />
              <T.Small>{`${e.actor === "system" ? "Pairlight" : e.actor === b.my_side ? "You" : e.actor === "speaker" ? b.speaker.name : b.company_name} ${EVENT[e.kind] ?? e.kind} · ${dateTime(e.created_at)}`}</T.Small>
            </Row>
          ))}
        </Stack>
        <Link href="/bookings"><T.Small>← All requests</T.Small></Link>
      </Stack>
      {!wide && <View />}
    </Page>
  );
}

const EVENT: Record<string, string> = {
  sent: "sent the request",
  countered: "suggested new times",
  booked: "confirmed the booking",
  declined: "declined",
  cancelled: "cancelled",
  expired: "expired the request",
  delivered: "marked it delivered",
  link_updated: "updated the video link",
};
