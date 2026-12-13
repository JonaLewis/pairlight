import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, TextInput, View } from "react-native";
import { color, font, radius, space } from "@/theme";
import { Button, Row, T } from "./ui";

/** The big "describe the talk you need" box: Enter submits, Shift+Enter adds a line. */
export function BriefBox({ initial = "", onSubmit, loading, placeholder, compact, cta = "Find speakers" }: {
  initial?: string;
  onSubmit: (brief: string) => void;
  loading?: boolean;
  placeholder?: string;
  compact?: boolean;
  cta?: string;
}) {
  const [text, setText] = useState(initial);
  const [focus, setFocus] = useState(false);
  const submit = () => text.trim().length >= 3 && onSubmit(text.trim());
  return (
    <View style={[styles.box, focus && { borderColor: color.accentLine }, compact && { padding: space.sm }]}>
      <Row align="flex-start" gap={space.sm}>
        <Ionicons name="sparkles-outline" size={18} color={color.accent} style={{ marginTop: compact ? 11 : 14 }} />
        <TextInput
          value={text}
          onChangeText={setText}
          multiline
          placeholder={placeholder ?? "A 45-minute virtual talk for our 60-person engineering team on staying focused with AI tools, early March, around $3k."}
          placeholderTextColor={color.faint}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          onKeyPress={(e) => {
            const ne = e.nativeEvent as { key: string; shiftKey?: boolean };
            if (Platform.OS === "web" && ne.key === "Enter" && !ne.shiftKey) {
              (e as unknown as { preventDefault: () => void }).preventDefault();
              submit();
            }
          }}
          style={[styles.input, compact && { minHeight: 44, fontSize: 15 }, Platform.OS === "web" && ({ outlineStyle: "none" } as object)]}
          accessibilityLabel="Describe the talk you need"
        />
      </Row>
      <Row style={{ justifyContent: "space-between", marginTop: compact ? 4 : space.sm }}>
        <T.Small style={{ color: color.faint, fontSize: 12 }}>{compact ? "" : "Topic, audience, format, dates, budget: whatever you know."}</T.Small>
        <Button title={cta} onPress={submit} loading={loading} disabled={text.trim().length < 3} small={compact} icon="arrow-forward" />
      </Row>
    </View>
  );
}

export function ExampleBriefs({ onPick }: { onPick: (b: string) => void }) {
  const examples = [
    "Lunch-and-learn on using AI without losing focus, 40 people, virtual, under $2,500",
    "Former pro athlete on resilience for our sales kickoff in Austin, 200 people, in person",
    "Fireside chat with a CTO on how AI changes engineering careers, next month",
  ];
  return (
    <Row gap={8} wrap>
      {examples.map((e) => (
        <Pressable key={e} onPress={() => onPick(e)} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.example, hovered && { borderColor: color.lineStrong, backgroundColor: color.raised }]}>
          <T.Small style={{ fontSize: 13 }}>{e}</T.Small>
        </Pressable>
      ))}
    </Row>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: color.surface, borderWidth: 1, borderColor: color.lineStrong, borderRadius: radius.lg, padding: space.md },
  input: { flex: 1, minHeight: 84, color: color.text, fontFamily: font.regular, fontSize: 17, lineHeight: 26, paddingVertical: 10 },
  example: { borderWidth: 1, borderColor: color.line, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8 },
});
