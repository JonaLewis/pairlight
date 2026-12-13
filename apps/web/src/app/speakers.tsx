import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";
import { CardGrid, SpeakerCard } from "@/components/speaker";
import { Button, ChipPicker, Empty, ErrorText, Input, Loading, Notice, Page, Stack, T, useWide } from "@/components/ui";
import { api } from "@/lib/api";
import { useTaxonomy } from "@/lib/queries";
import { emptyFilters, type Filters, type SpeakerCard as Card } from "@/lib/types";
import { color, space } from "@/theme";

/** Browse everyone with plain filters (no AI): topic, field, seniority, years, format, delivery, budget. */
export default function Speakers() {
  const wide = useWide();
  const tax = useTaxonomy().data;
  const [f, setF] = useState<Filters>(emptyFilters());
  const [budget, setBudget] = useState("");
  const set = (patch: Partial<Filters>) => setF((x) => ({ ...x, ...patch }));
  const q = useQuery({
    queryKey: ["browse", f],
    queryFn: () => api<{ results: Card[]; relaxed: string[] }>("/v1/public/speakers/browse", { body: f }),
    placeholderData: (prev) => prev,
  });
  const active = JSON.stringify(f) !== JSON.stringify(emptyFilters());

  const filters = (
    <Stack gap={space.lg}>
      <ChipPicker label="Field" options={[{ id: "tech", label: "Tech" }, { id: "sports", label: "Sports" }]} value={f.field} onChange={(field) => set({ field })} />
      <ChipPicker label="Pillar" multi options={[{ id: "ai", label: "AI" }, { id: "leadership", label: "Leadership" }, { id: "upskilling", label: "Upskilling" }]} value={f.pillars} onChange={(pillars) => set({ pillars })} />
      {tax && (
        <ChipPicker label="Topics" multi options={tax.topics.filter((t) => !f.pillars.length || f.pillars.includes(t.pillar)).map((t) => ({ id: t.id, label: t.name }))} value={f.topics} onChange={(topics) => set({ topics })} />
      )}
      {tax && <ChipPicker label="Format" options={tax.formats} value={f.format} onChange={(format) => set({ format })} />}
      <ChipPicker label="Delivery" options={[{ id: "virtual", label: "Virtual" }, { id: "in_person", label: "In person" }]} value={f.delivery} onChange={(delivery) => set({ delivery })} />
      {tax && <ChipPicker label="Seniority" multi options={tax.seniority} value={f.seniority} onChange={(seniority) => set({ seniority })} />}
      <ChipPicker
        label="Experience"
        options={[{ id: "5", label: "5+ years" }, { id: "10", label: "10+ years" }, { id: "20", label: "20+ years" }]}
        value={f.min_years != null ? String(f.min_years) : null}
        onChange={(v: string | null) => set({ min_years: v ? Number(v) : null })}
      />
      <Input
        label="Budget (USD, max)"
        value={budget}
        keyboardType="numeric"
        placeholder="e.g. 5000"
        onChangeText={(v) => {
          const clean = v.replace(/[^\d]/g, "");
          setBudget(clean);
          set({ max_price_usd: clean ? Number(clean) : null });
        }}
      />
      {active && <Button small variant="ghost" title="Clear filters" onPress={() => { setF(emptyFilters()); setBudget(""); }} style={{ alignSelf: "flex-start" }} />}
    </Stack>
  );

  return (
    <Page>
      <Stack gap={space.xl}>
        <Stack gap={6}>
          <T.H1>Browse speakers</T.H1>
          <T.Muted>Every speaker is reviewed by the Pairlight team. Prices are fixed per format.</T.Muted>
        </Stack>
        <View style={{ flexDirection: wide ? "row" : "column", gap: space.xl, alignItems: "flex-start" }}>
          <View style={{ width: wide ? 280 : "100%", borderRightWidth: wide ? 1 : 0, borderColor: color.line, paddingRight: wide ? space.lg : 0 }}>{filters}</View>
          <View style={{ flex: 1, width: "100%", gap: space.md }}>
            <ErrorText error={q.error} />
            {q.data?.relaxed.length ? <Notice tone="warn">{`No exact matches, so we loosened: ${q.data.relaxed.join(", ")}.`}</Notice> : null}
            {q.isLoading ? (
              <Loading />
            ) : q.data?.results.length ? (
              <>
                <T.Small>{q.data.results.length} speakers</T.Small>
                <CardGrid>
                  {q.data.results.map((s) => <SpeakerCard key={s.id} s={s} highlight={new Set(f.topics)} />)}
                </CardGrid>
              </>
            ) : (
              <Empty title="No speakers listed yet" body="We're onboarding our first speakers now. Check back soon." />
            )}
          </View>
        </View>
      </Stack>
    </Page>
  );
}
