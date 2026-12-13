import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Button, ChipPicker, ErrorText, Input, Loading, Notice, Page, Stack, T, Toggle } from "@/components/ui";
import { api } from "@/lib/api";
import { color, space } from "@/theme";

interface Form {
  speaker_name: string;
  headline: string;
  name: string;
  relationship: string;
  company: string;
  status: string;
}

/** Public form a colleague reference fills in from the emailed link. No account needed. */
export default function ReferenceForm() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const q = useQuery({ queryKey: ["reference", token], queryFn: () => api<Form>(`/v1/public/references/${token}`), retry: false });
  const [confirmed, setConfirmed] = useState<"yes" | "no" | null>(null);
  const [testimonial, setTestimonial] = useState("");
  const [showPublicly, setShowPublicly] = useState(true);
  const send = useMutation({
    mutationFn: () => api(`/v1/public/references/${token}`, { body: { confirmed: confirmed === "yes", testimonial, show_publicly: showPublicly } }),
  });

  if (q.isLoading) return <Page><Loading /></Page>;
  if (q.error || !q.data) {
    return (
      <Page narrow>
        <Notice tone="danger" title="This link doesn't work">It may have been replaced. You can ignore the email.</Notice>
      </Page>
    );
  }
  const f = q.data;
  const first = f.speaker_name.split(" ")[0];
  if (send.isSuccess || f.status === "responded") {
    return (
      <Page narrow>
        <Stack gap={space.md}>
          <T.H1>Thank you</T.H1>
          <T.Muted>{`Your answer helps ${first} get reviewed. There's nothing else to do.`}</T.Muted>
        </Stack>
      </Page>
    );
  }

  return (
    <Page narrow>
      <Stack gap={space.lg}>
        <T.Eyebrow style={{ color: color.accent }}>Colleague reference</T.Eyebrow>
        <T.H1>{`Vouch for ${f.speaker_name}`}</T.H1>
        <T.Muted>
          {`${first} applied to speak on Pairlight, where companies book speakers for team talks on AI, leadership and upskilling. ` +
            `They listed you as a ${f.relationship} from ${f.company}. This takes about two minutes.`}
        </T.Muted>
        <ChipPicker
          label={`Did you work with ${first} at ${f.company}?`}
          options={[{ id: "yes", label: "Yes, I did" }, { id: "no", label: "No, I don't know them" }]}
          value={confirmed}
          onChange={setConfirmed}
        />
        {confirmed === "yes" && (
          <>
            <Input
              label={`What's ${first} like to learn from? (optional)`}
              value={testimonial}
              onChangeText={setTestimonial}
              multiline
              maxLength={1200}
              placeholder="A sentence or two about their expertise and how they communicate."
              hint={`${testimonial.length}/1200`}
            />
            <Toggle label={`Show my words on ${first}'s public profile, with my name and company`} value={showPublicly} onChange={setShowPublicly} />
          </>
        )}
        <ErrorText error={send.error} />
        <Button title="Send" onPress={() => send.mutate()} loading={send.isPending} disabled={!confirmed} style={{ alignSelf: "flex-start" }} />
        <T.Small>Only the Pairlight team sees your email address. We won't add you to any list.</T.Small>
      </Stack>
    </Page>
  );
}
