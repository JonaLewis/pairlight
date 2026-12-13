import { useMutation } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { BriefBox } from "@/components/brief";
import { CardGrid, SpeakerCard } from "@/components/speaker";
import { Button, Chip, Empty, ErrorText, Loading, Notice, Page, Row, Stack, T } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { filterChips, useTaxonomy } from "@/lib/queries";
import type { Filters, SearchResult } from "@/lib/types";
import { color, space } from "@/theme";

export default function Search() {
  const { q } = useLocalSearchParams<{ q?: string }>();
  const { session, loading: authLoading } = useAuth();
  const tax = useTaxonomy().data;
  const [brief, setBrief] = useState(q ?? "");
  const [result, setResult] = useState<SearchResult | null>(null);
  const ran = useRef<string | null>(null);

  const search = useMutation({
    mutationFn: (input: { brief: string; filters?: Filters }) => api<SearchResult>("/v1/search", { body: input }),
    onSuccess: setResult,
  });

  useEffect(() => {
    if (session && q && ran.current !== q) {
      ran.current = q;
      setBrief(q);
      search.mutate({ brief: q });
    }
  }, [session, q]); // eslint-disable-line react-hooks/exhaustive-deps

  const chips = useMemo(() => (result ? filterChips(result.filters, tax) : []), [result, tax]);
  const highlight = useMemo(() => new Set(result?.filters.topics ?? []), [result]);

  const runBrief = (b: string) => {
    setBrief(b);
    router.setParams({ q: b });
  };

  if (!authLoading && !session) {
    return (
      <Page narrow>
        <Stack gap={space.lg}>
          <T.H1>Sign in to search</T.H1>
          <T.Muted>Pairlight reads your brief and finds speakers who fit. Sign in with your work email to see matches; it takes a minute.</T.Muted>
          {q ? <Notice title="Your brief">{q}</Notice> : null}
          <Row gap={space.sm}>
            <Button title="Sign in" onPress={() => router.push({ pathname: "/sign-in", params: { next: `/search?q=${encodeURIComponent(q ?? "")}` } })} />
            <Button title="Browse speakers instead" variant="secondary" onPress={() => router.push("/speakers")} />
          </Row>
        </Stack>
      </Page>
    );
  }

  return (
    <Page>
      <Stack gap={space.lg}>
        <BriefBox key={q} initial={brief} onSubmit={runBrief} loading={search.isPending} compact cta="Search" />

        {result && (
          <Stack gap={space.sm}>
            <Row gap={8} wrap>
              <T.Eyebrow style={{ marginRight: 4 }}>Filters</T.Eyebrow>
              {chips.length ? (
                chips.map((c) => (
                  <Chip key={c.key} label={c.label} selected onRemove={() => search.mutate({ brief, filters: c.remove(result.filters) })} />
                ))
              ) : (
                <T.Small>None. Showing everyone.</T.Small>
              )}
            </Row>
            {result.clarifying_question && <Notice title="One question">{result.clarifying_question}</Notice>}
            {result.relaxed.length > 0 && (
              <Notice tone="warn">{`No exact matches, so we loosened: ${result.relaxed.join(", ")}. These are the closest fits.`}</Notice>
            )}
          </Stack>
        )}

        <ErrorText error={search.error} />

        {search.isPending && !result ? (
          <Loading label="Reading your brief and finding speakers…" />
        ) : result ? (
          <Stack gap={space.md} style={{ opacity: search.isPending ? 0.5 : 1 }}>
            <Row style={{ justifyContent: "space-between" }}>
              <T.Small>{result.results.length} {result.results.length === 1 ? "speaker" : "speakers"}, best fit first</T.Small>
            </Row>
            {result.results.length ? (
              <CardGrid>
                {result.results.map((s) => <SpeakerCard key={s.id} s={s} highlight={highlight} />)}
              </CardGrid>
            ) : (
              <Empty title="No speakers yet" body="We're onboarding new speakers every week. Try a broader brief, or browse everyone." action={<Button variant="secondary" title="Browse speakers" onPress={() => router.push("/speakers")} />} />
            )}
            <RefineBox onRefine={(extra) => runBrief(`${brief}. ${extra}`)} />
          </Stack>
        ) : (
          !q && <T.Muted>Describe the talk you need above.</T.Muted>
        )}
      </Stack>
    </Page>
  );
}

function RefineBox({ onRefine }: { onRefine: (s: string) => void }) {
  return (
    <View style={{ borderTopWidth: 1, borderColor: color.line, paddingTop: space.lg, gap: space.sm, maxWidth: 720 }}>
      <T.H3>Refine</T.H3>
      <T.Small>Add to your brief without starting over, like "has been a CTO" or "in person in Chicago".</T.Small>
      <BriefBox compact onSubmit={onRefine} placeholder="Add a detail…" cta="Refine" />
    </View>
  );
}
