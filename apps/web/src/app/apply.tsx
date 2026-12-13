import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { SignedIn } from "@/components/guard";
import { fromDraft, ProfileEditor, toDraft, type Draft } from "@/components/profile-editor";
import { Badge, Button, Card, ChipPicker, ErrorText, Input, Loading, Notice, Page, Row, Section, Stack, T } from "@/components/ui";
import { api } from "@/lib/api";
import { STATUS_LABEL } from "@/lib/format";
import type { Application, Reference } from "@/lib/types";
import { color, space } from "@/theme";

export default function Apply() {
  return (
    <SignedIn>
      <ApplyInner />
    </SignedIn>
  );
}

const EDITABLE = ["draft", "changes_requested", "approved"];

function ApplyInner() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["application"], queryFn: () => api<Application | null>("/v1/me/speaker") });
  const setApp = (a: Application) => {
    qc.setQueryData(["application"], a);
    qc.invalidateQueries({ queryKey: ["me"] });
  };
  const start = useMutation({ mutationFn: () => api<Application>("/v1/me/speaker", { body: {} }), onSuccess: setApp });

  if (q.isLoading) return <Page><Loading /></Page>;
  const app = q.data;

  if (!app) {
    return (
      <Page narrow>
        <Stack gap={space.lg}>
          <T.Eyebrow style={{ color: color.accent }}>Speak on Pairlight</T.Eyebrow>
          <T.H1>Help teams grow through the shift to AI</T.H1>
          <T.Muted>
            Pairlight lists tech and sports speakers on AI, leadership and upskilling for internal team talks at US companies.
            Every speaker is reviewed by our team.
          </T.Muted>
          <Stack gap={space.sm}>
            {[
              "Build your profile: topics, formats with fixed prices, and a speaking video (about 15 minutes).",
              "Add two colleagues who can vouch for your work. We email them a short form.",
              "Our team reviews your application. Once approved, companies can find and book you.",
            ].map((s, i) => (
              <Row key={i} gap={space.sm} align="flex-start">
                <T.Num style={{ color: color.accent, width: 20 }}>{i + 1}</T.Num>
                <T.Body style={{ flex: 1 }}>{s}</T.Body>
              </Row>
            ))}
          </Stack>
          <ErrorText error={start.error} />
          <Button title="Start your application" onPress={() => start.mutate()} loading={start.isPending} style={{ alignSelf: "flex-start" }} />
          <T.Small>Got a personal invite from the Pairlight team? Use the link in that email instead.</T.Small>
        </Stack>
      </Page>
    );
  }
  return <Editor app={app} onChange={setApp} />;
}

function Editor({ app, onChange }: { app: Application; onChange: (a: Application) => void }) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(app));
  const [dirty, setDirty] = useState(false);
  // Reset the form whenever the server copy changes (save, submit), without an effect.
  const [shown, setShown] = useState(app);
  if (shown !== app) {
    setShown(app);
    setDraft(toDraft(app));
    setDirty(false);
  }
  const editable = EDITABLE.includes(app.status);

  const save = useMutation({ mutationFn: () => api<Application>("/v1/me/speaker", { method: "PUT", body: fromDraft(draft) }), onSuccess: onChange });
  const submit = useMutation({
    mutationFn: async () => {
      if (dirty) onChange(await api<Application>("/v1/me/speaker", { method: "PUT", body: fromDraft(draft) }));
      return api<Application>("/v1/me/speaker/submit", { body: {} });
    },
    onSuccess: onChange,
  });
  const visibility = useMutation({
    mutationFn: (v: "live" | "paused") => api<Application>("/v1/me/speaker/visibility", { body: { visibility: v } }),
    onSuccess: onChange,
  });

  return (
    <Page>
      <Stack gap={space.xl} style={{ maxWidth: 880 }}>
        <Row style={{ justifyContent: "space-between" }} wrap gap={space.md}>
          <Stack gap={6}>
            <T.H1>{app.status === "approved" ? "Your speaker profile" : "Your application"}</T.H1>
            <Row gap={space.sm}>
              <Badge status={app.status} />
              {app.is_seed && <Badge tone="muted" label="Invited speaker" />}
              {app.status === "approved" && <Badge tone={app.visibility === "live" ? "good" : "warn"} label={app.visibility === "live" ? "Live" : "Paused"} />}
            </Row>
          </Stack>
          {app.status === "approved" && (
            <Row gap={space.sm}>
              <Link href={`/s/${app.slug}`}><T.Body style={{ color: color.accent }}>View public profile</T.Body></Link>
              <Button small variant="secondary" title={app.visibility === "live" ? "Pause profile" : "Go live"} loading={visibility.isPending} onPress={() => visibility.mutate(app.visibility === "live" ? "paused" : "live")} />
            </Row>
          )}
        </Row>

        <StatusNotice app={app} />

        {editable ? (
          <>
            <ProfileEditor draft={draft} set={(d) => { setDraft(d); setDirty(true); }} />
            {!app.is_seed && app.status !== "approved" && <References app={app} onChange={onChange} />}
            <ErrorText error={save.error ?? submit.error} />
            <View style={{ position: "sticky" as never, bottom: 0, backgroundColor: color.bg, borderTopWidth: 1, borderColor: color.line, paddingVertical: space.md }}>
              <Row gap={space.sm}>
                <Button title={app.status === "approved" ? "Save changes" : "Save draft"} variant={app.status === "approved" ? "primary" : "secondary"} onPress={() => save.mutate()} loading={save.isPending} disabled={!dirty} />
                {app.status !== "approved" && <Button title="Submit for review" onPress={() => submit.mutate()} loading={submit.isPending} />}
                {dirty && <T.Small>Unsaved changes</T.Small>}
              </Row>
            </View>
          </>
        ) : (
          !app.is_seed && <References app={app} onChange={onChange} />
        )}
      </Stack>
    </Page>
  );
}

function StatusNotice({ app }: { app: Application }) {
  switch (app.status) {
    case "draft":
      return <Notice>{app.is_seed ? "You were invited by the Pairlight team, so no references are needed. Check your profile, add formats and prices, and submit." : "Fill in your profile, add two colleague references, then submit. You can save and come back any time."}</Notice>;
    case "reference_pending":
      return <Notice title="Waiting on your references">We've emailed your colleagues. Once both reply, our team reviews your application. We remind them after 3 and 7 days.</Notice>;
    case "submitted":
    case "in_review":
      return <Notice title="In review">Our team is reviewing your application. We'll email you when it's done, usually within a few days.</Notice>;
    case "changes_requested":
      return <Notice tone="warn" title="Changes requested">{app.review_message ?? "Please update your profile and resubmit."}</Notice>;
    case "rejected":
      return <Notice tone="danger" title={STATUS_LABEL.rejected}>{app.review_message ?? ""}</Notice>;
    case "approved":
      return <Notice title="You're live">Edits to your profile go live when you save.</Notice>;
  }
}

const RELATIONSHIPS = [
  { id: "manager", label: "Manager" },
  { id: "peer", label: "Peer" },
  { id: "report", label: "Report" },
  { id: "client", label: "Client" },
  { id: "teammate", label: "Teammate" },
  { id: "coach", label: "Coach" },
];

function References({ app, onChange }: { app: Application; onChange: (a: Application) => void }) {
  const [form, setForm] = useState({ name: "", email: "", relationship: "peer", company: "", context: "" });
  const [replacing, setReplacing] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: () => api<Application>(replacing ? `/v1/me/speaker/references/${replacing}/replace` : "/v1/me/speaker/references", { body: form }),
    onSuccess: (a) => { onChange(a); setForm({ name: "", email: "", relationship: "peer", company: "", context: "" }); setReplacing(null); },
  });
  const remove = useMutation({ mutationFn: (id: string) => api<Application>(`/v1/me/speaker/references/${id}`, { method: "DELETE" }), onSuccess: onChange });
  const refs = app.references;
  const canAdd = (["draft", "changes_requested"].includes(app.status) && refs.length < 2) || !!replacing;

  return (
    <Section title="Colleague references" subtitle="Two people who've worked with you. We email each a two-minute form to confirm and, if they like, write a testimonial.">
      <Stack gap={space.sm}>
        {refs.map((r: Reference) => (
          <Card key={r.id} style={{ paddingVertical: space.md }}>
            <Row gap={space.md} wrap>
              <View style={{ flex: 1, minWidth: 220 }}>
                <T.H3>{r.name}</T.H3>
                <T.Small>{`${r.email} · ${r.relationship} at ${r.company}`}</T.Small>
              </View>
              <Badge status={r.status} label={{ pending: "Not sent yet", invited: "Waiting", responded: "Replied", expired: "No reply", replaced: "Replaced" }[r.status]} />
              {r.status === "pending" && <Button small variant="ghost" title="Remove" onPress={() => remove.mutate(r.id)} />}
              {(r.status === "invited" || r.status === "expired") && <Button small variant="secondary" title="Replace" onPress={() => setReplacing(r.id)} />}
            </Row>
          </Card>
        ))}
        {canAdd && (
          <Card style={{ gap: space.md }}>
            <T.H3>{replacing ? "Replace with someone else" : `Add reference ${refs.length + 1} of 2`}</T.H3>
            <Row gap={space.md} wrap>
              <Input label="Name" value={form.name} onChangeText={(name) => setForm({ ...form, name })} style={{ flex: 1, minWidth: 200 }} />
              <Input label="Work email" value={form.email} onChangeText={(email) => setForm({ ...form, email })} keyboardType="email-address" autoCapitalize="none" style={{ flex: 1, minWidth: 220 }} hint="A work address helps us verify." />
            </Row>
            <ChipPicker label="They were your" options={RELATIONSHIPS} value={form.relationship} onChange={(relationship) => relationship && setForm({ ...form, relationship })} />
            <Row gap={space.md} wrap>
              <Input label="Where you worked together" value={form.company} onChangeText={(company) => setForm({ ...form, company })} placeholder="Company or team" style={{ flex: 1, minWidth: 200 }} />
              <Input label="Context (optional)" value={form.context} onChangeText={(context) => setForm({ ...form, context })} placeholder="2019–2023, platform team" style={{ flex: 1, minWidth: 200 }} />
            </Row>
            <ErrorText error={add.error ?? remove.error} />
            <Row gap={space.sm}>
              <Button title={replacing ? "Replace and email them" : "Add reference"} variant="secondary" onPress={() => add.mutate()} loading={add.isPending} disabled={!form.name || !form.email || !form.company} />
              {replacing && <Button title="Cancel" variant="ghost" onPress={() => setReplacing(null)} />}
            </Row>
          </Card>
        )}
        {refs.length < 2 && !canAdd && <T.Small>Need to change a reference? Contact the Pairlight team.</T.Small>}
      </Stack>
    </Section>
  );
}
