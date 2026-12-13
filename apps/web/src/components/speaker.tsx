import { Ionicons } from "@expo/vector-icons";
import { Link } from "expo-router";
import { createElement, useState } from "react";
import { Image, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { embedUrl, FORMAT_LABEL, money, SENIORITY_LABEL, shortDate, thumbnail } from "@/lib/format";
import type { SpeakerCard as Card, Video } from "@/lib/types";
import { color, font, radius, space } from "@/theme";
import { Avatar, Row, T } from "./ui";

/** A YouTube or Vimeo player (web: iframe). `preview` plays muted with no controls, for card hovers. */
export function VideoEmbed({ video, preview, rounded = true }: { video: Video; preview?: boolean; rounded?: boolean }) {
  const src = embedUrl(video.url, { autoplay: preview });
  const box = [styles.video, rounded && { borderRadius: radius.md }];
  if (Platform.OS !== "web" || !src) return <VideoPoster video={video} style={box} />;
  return (
    <View style={box}>
      {createElement("iframe", {
        src,
        title: video.title ?? "Speaking video",
        allow: "autoplay; encrypted-media; picture-in-picture; fullscreen",
        allowFullScreen: true,
        style: { border: 0, width: "100%", height: "100%", pointerEvents: preview ? "none" : "auto" },
      })}
    </View>
  );
}

function VideoPoster({ video, style }: { video: Video; style: object }) {
  const thumb = thumbnail(video.url);
  return (
    <View style={[style, { alignItems: "center", justifyContent: "center" }]}>
      {thumb && <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} resizeMode="cover" />}
      <View style={styles.play}>
        <Ionicons name="play" size={18} color={color.text} />
      </View>
    </View>
  );
}

/** A feed card: muted video preview on hover, name, headline, topics, price from, next date, and the match line. */
export function SpeakerCard({ s, highlight }: { s: Card; highlight?: Set<string> }) {
  const [hover, setHover] = useState(false);
  const thumb = s.featured_video ? thumbnail(s.featured_video.url) : null;
  return (
    <Link href={`/s/${s.slug}`} asChild>
      <Pressable
        onHoverIn={() => setHover(true)}
        onHoverOut={() => setHover(false)}
        style={[styles.card, hover && { borderColor: color.lineStrong }, Platform.OS === "web" && ({ transitionDuration: "200ms" } as object)]}
      >
        <View style={styles.media}>
          {hover && s.featured_video ? (
            <VideoEmbed video={s.featured_video} preview rounded={false} />
          ) : thumb ? (
            <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          ) : s.photo_url ? (
            <Image source={{ uri: s.photo_url }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          ) : (
            <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
              <Avatar name={s.full_name} size={64} />
            </View>
          )}
          <View style={styles.fieldTag}>
            <Text style={{ fontFamily: font.medium, fontSize: 11, color: color.text, letterSpacing: 0.6 }}>{s.field === "sports" ? "SPORTS" : "TECH"}</Text>
          </View>
        </View>
        <View style={{ padding: space.md, gap: 10, flex: 1 }}>
          <Row gap={10}>
            <Avatar name={s.full_name} uri={s.photo_url} size={36} />
            <View style={{ flex: 1 }}>
              <T.H3 numberOfLines={1}>{s.full_name}</T.H3>
              <T.Small numberOfLines={1}>
                {[s.seniority && SENIORITY_LABEL[s.seniority], s.years_experience != null && `${s.years_experience} yrs`].filter(Boolean).join(" · ")}
              </T.Small>
            </View>
          </Row>
          <T.Body numberOfLines={2} style={{ fontSize: 15, lineHeight: 22 }}>{s.headline}</T.Body>
          {s.why ? (
            <View style={styles.why}>
              <Ionicons name="sparkles-outline" size={13} color={color.accent} style={{ marginTop: 3 }} />
              <Text style={{ flex: 1, fontFamily: font.regular, fontSize: 13, lineHeight: 19, color: color.text }}>{s.why}</Text>
            </View>
          ) : null}
          <Row gap={6} wrap>
            {s.topics.slice(0, 3).map((t) => (
              <View key={t.id} style={[styles.topic, highlight?.has(t.id) && { borderColor: color.accentLine }]}>
                <Text style={{ fontFamily: font.medium, fontSize: 12, color: highlight?.has(t.id) ? color.accent : color.muted }} numberOfLines={1}>{t.name}</Text>
              </View>
            ))}
          </Row>
          <View style={{ flex: 1 }} />
          <View style={styles.footer}>
            <View>
              <T.Eyebrow>From</T.Eyebrow>
              <T.Num style={{ fontSize: 16 }}>{money(s.price_from_cents)}</T.Num>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <T.Eyebrow>Next available</T.Eyebrow>
              <T.Num style={{ fontSize: 14, color: color.muted }}>{shortDate(s.next_available)}</T.Num>
            </View>
          </View>
          <T.Small numberOfLines={1} style={{ color: color.faint, fontSize: 12 }}>
            {s.formats.map((f) => FORMAT_LABEL[f.kind]).join(" · ")}
          </T.Small>
        </View>
      </Pressable>
    </Link>
  );
}

export function CardGrid({ children }: { children: React.ReactNode }) {
  return <View style={styles.grid}>{children}</View>;
}

const styles = StyleSheet.create({
  video: { width: "100%", aspectRatio: 16 / 9, backgroundColor: "#000", overflow: "hidden" },
  play: { width: 48, height: 48, borderRadius: 24, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.2)" },
  card: { backgroundColor: color.surface, borderRadius: radius.md, borderWidth: 1, borderColor: color.line, overflow: "hidden", flexGrow: 1, flexBasis: 300, maxWidth: 400, minWidth: 280 },
  media: { aspectRatio: 16 / 9, backgroundColor: "#07080A", overflow: "hidden" },
  fieldTag: { position: "absolute", top: 10, left: 10, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: "rgba(11,13,16,0.75)" },
  why: { flexDirection: "row", gap: 8, backgroundColor: color.accentSoft, borderRadius: radius.sm, padding: 10 },
  topic: { borderWidth: 1, borderColor: color.line, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3, maxWidth: 220 },
  footer: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", borderTopWidth: 1, borderColor: color.line, paddingTop: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.md },
});

