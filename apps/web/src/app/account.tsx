import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { SignedIn } from "@/components/guard";
import { Button, ErrorText, Input, Page, Row, Stack, T } from "@/components/ui";
import { api } from "@/lib/api";
import { signOut, useMe } from "@/lib/auth";
import { localZone } from "@/lib/format";
import type { Me } from "@/lib/types";
import { space } from "@/theme";

export default function Account() {
  return (
    <SignedIn>
      <AccountInner />
    </SignedIn>
  );
}

function AccountInner() {
  const me = useMe().data;
  const qc = useQueryClient();
  const [saved, setSaved] = useState(false);
  const [form, setForm] = useState(() => fromMe(me));
  const [shown, setShown] = useState(me);
  if (shown !== me) {
    setShown(me);
    setForm(fromMe(me));
  }
  const save = useMutation({
    mutationFn: () =>
      api<Me>("/v1/me", {
        method: "PATCH",
        body: { full_name: form.full_name, job_title: form.job_title || null, time_zone: form.time_zone, ...(form.company_name ? { company_name: form.company_name } : {}) },
      }),
    onSuccess: (m) => { qc.setQueryData(["me"], m); setSaved(true); },
  });
  if (!me) return null;
  const set = (k: keyof typeof form) => (v: string) => { setForm({ ...form, [k]: v }); setSaved(false); };

  return (
    <Page narrow>
      <Stack gap={space.lg}>
        <T.H1>Account</T.H1>
        <T.Muted>{me.email}</T.Muted>
        <Input label="Your name" value={form.full_name} onChangeText={set("full_name")} />
        <Input label="Job title" value={form.job_title} onChangeText={set("job_title")} placeholder="Head of People" />
        <Input label="Company" value={form.company_name} onChangeText={set("company_name")} hint="Shown to speakers on your booking requests." />
        <Input
          label="Time zone"
          value={form.time_zone}
          onChangeText={set("time_zone")}
          hint={form.time_zone !== localZone() ? `This device is on ${localZone()}.` : "Times are shown in this zone."}
        />
        {form.time_zone !== localZone() && <Button small variant="ghost" title={`Use ${localZone()}`} onPress={() => set("time_zone")(localZone())} style={{ alignSelf: "flex-start" }} />}
        <ErrorText error={save.error} />
        <Row gap={space.sm}>
          <Button title="Save" onPress={() => save.mutate()} loading={save.isPending} disabled={!form.full_name} />
          {saved && <T.Small>Saved</T.Small>}
        </Row>
        <Button variant="secondary" title="Sign out" onPress={() => signOut()} style={{ alignSelf: "flex-start", marginTop: space.xl }} />
      </Stack>
    </Page>
  );
}

const fromMe = (me?: Me) => ({
  full_name: me?.full_name ?? "",
  job_title: me?.job_title ?? "",
  company_name: me?.organization?.name ?? "",
  time_zone: me?.time_zone ?? localZone(),
});
