import { useMutation } from "@tanstack/react-query";
import { Link, router } from "expo-router";
import { useState } from "react";
import { Button, ErrorText, Input, Notice, Page, Row, Stack, T, Toggle } from "@/components/ui";
import { api } from "@/lib/api";
import { color, space } from "@/theme";

/** Create a seed speaker (invited by Pairlight, no references needed) and optionally email them the invite. */
export default function Seed() {
  const [form, setForm] = useState({ full_name: "", invite_email: "", headline: "" });
  const [sendInvite, setSendInvite] = useState(true);
  const create = useMutation({
    mutationFn: () =>
      api<{ id: string; invite_url: string }>("/v1/admin/seed-speakers", {
        body: {
          full_name: form.full_name,
          invite_email: form.invite_email,
          send_invite: sendInvite,
          ...(form.headline ? { draft: { full_name: form.full_name, headline: form.headline } } : {}),
        },
      }),
  });

  if (create.data) {
    return (
      <Page narrow>
        <Stack gap={space.lg}>
          <T.H1>{`${form.full_name} is set up`}</T.H1>
          <Notice title={sendInvite ? "Invite emailed" : "Invite not sent yet"}>
            {sendInvite ? "They'll get an email with this link." : "Share this link with them yourself, or send it from their review page."}
          </Notice>
          <T.Label>Invite link</T.Label>
          <T.Body selectable style={{ color: color.accent }}>{create.data.invite_url}</T.Body>
          <Row gap={space.sm}>
            <Button title="Open their profile" onPress={() => router.push(`/admin/${create.data.id}`)} />
            <Button variant="secondary" title="Invite another" onPress={() => { create.reset(); setForm({ full_name: "", invite_email: "", headline: "" }); }} />
          </Row>
        </Stack>
      </Page>
    );
  }

  return (
    <Page narrow>
      <Stack gap={space.lg}>
        <Link href="/admin"><T.Small style={{ color: color.accent }}>← Admin</T.Small></Link>
        <T.H1>Invite a seed speaker</T.H1>
        <T.Muted>Seed speakers skip references. They sign in from the invite, finish their profile and submit, then you approve them here.</T.Muted>
        <Input label="Full name" value={form.full_name} onChangeText={(full_name) => setForm({ ...form, full_name })} />
        <Input label="Email" value={form.invite_email} onChangeText={(invite_email) => setForm({ ...form, invite_email })} keyboardType="email-address" autoCapitalize="none" />
        <Input label="Headline (optional)" value={form.headline} onChangeText={(headline) => setForm({ ...form, headline })} placeholder="Former VP Engineering, now coaching teams through AI adoption" />
        <Toggle label="Email the invite now" value={sendInvite} onChange={setSendInvite} />
        <ErrorText error={create.error} />
        <Button title="Create" onPress={() => create.mutate()} loading={create.isPending} disabled={!form.full_name || !form.invite_email} style={{ alignSelf: "flex-start" }} />
      </Stack>
    </Page>
  );
}
