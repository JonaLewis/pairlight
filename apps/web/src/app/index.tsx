import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { View } from "react-native";
import { BriefBox, ExampleBriefs } from "@/components/brief";
import { CardGrid, SpeakerCard } from "@/components/speaker";
import { Button, Page, Row, Section, Stack, T, useWide } from "@/components/ui";
import { api } from "@/lib/api";
import { emptyFilters, type SpeakerCard as Card } from "@/lib/types";
import { color, space } from "@/theme";

export default function Home() {
  const wide = useWide();
  const featured = useQuery({
    queryKey: ["browse", "home"],
    queryFn: () => api<{ results: Card[] }>("/v1/public/speakers/browse", { body: emptyFilters() }),
  });
  const go = (brief: string) => router.push({ pathname: "/search", params: { q: brief } });

  return (
    <View style={{ flex: 1 }}>
      <Page>
        <Stack gap={space.xxl}>
          <Stack gap={space.lg} style={{ maxWidth: 820, paddingTop: wide ? space.xl : 0 }}>
            <T.Eyebrow style={{ color: color.accent }}>Speakers for team talks</T.Eyebrow>
            <T.Display style={!wide && { fontSize: 36, lineHeight: 42, letterSpacing: -1 }}>
              Help your team grow through the shift to AI.
            </T.Display>
            <T.Muted style={{ fontSize: 18, lineHeight: 28, maxWidth: 640 }}>
              Book vetted speakers from tech and sports for lunch-and-learns, offsites and all-hands on AI, leadership
              and upskilling. Describe the talk you need and we'll find the right people.
            </T.Muted>
            <BriefBox onSubmit={go} />
            <ExampleBriefs onPick={go} />
          </Stack>

          <View style={{ flexDirection: wide ? "row" : "column", gap: space.md }}>
            {[
              ["Vetted, not listed", "Every speaker is reviewed by our team and vouched for by two colleagues."],
              ["Fixed prices", "Each format has a set price, shown up front. No quotes, no haggling."],
              ["Talk plus prep call", "Request the talk and an optional prep call so the speaker knows your team."],
            ].map(([title, body]) => (
              <View key={title} style={{ flex: 1, borderTopWidth: 1, borderColor: color.line, paddingTop: space.md, gap: 6 }}>
                <T.H3>{title}</T.H3>
                <T.Small>{body}</T.Small>
              </View>
            ))}
          </View>

          {!!featured.data?.results.length && (
            <Section title="Featured speakers" right={<Button small variant="secondary" title="Browse all" onPress={() => router.push("/speakers")} />}>
              <CardGrid>
                {featured.data.results.slice(0, 6).map((s) => <SpeakerCard key={s.id} s={s} />)}
              </CardGrid>
            </Section>
          )}

          <Row style={{ borderWidth: 1, borderColor: color.line, borderRadius: 16, padding: space.xl, justifyContent: "space-between" }} wrap gap={space.md}>
            <View style={{ gap: 6, flex: 1, minWidth: 260 }}>
              <T.H2>Speak on Pairlight</T.H2>
              <T.Muted>Founders, operators, athletes and coaches who've led teams through change. Apply in about 15 minutes.</T.Muted>
            </View>
            <Button title="Apply to speak" variant="secondary" onPress={() => router.push("/apply")} />
          </Row>
        </Stack>
      </Page>
    </View>
  );
}

