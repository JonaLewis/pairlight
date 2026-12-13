import { Ionicons } from "@expo/vector-icons";
import { Link, router, usePathname } from "expo-router";
import { createElement, useState, type ComponentProps, type ReactNode } from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { signOut, useAuth, useMe } from "@/lib/auth";
import { initials, STATUS_LABEL } from "@/lib/format";
import { color, font, maxWidth, radius, space, type } from "@/theme";

type PressState = { pressed: boolean; hovered?: boolean; focused?: boolean };
const webOnly = (s: object) => (Platform.OS === "web" ? s : {});
const transition = webOnly({ transitionDuration: "180ms", transitionProperty: "background-color, border-color, opacity, transform" });

// ---------------------------------------------------------------------------------------------------------
// Text

export const T = {
  Display: (p: ComponentProps<typeof Text>) => <Text {...p} style={[type.display, p.style]} />,
  H1: (p: ComponentProps<typeof Text>) => <Text role="heading" {...p} style={[type.h1, p.style]} />,
  H2: (p: ComponentProps<typeof Text>) => <Text role="heading" {...p} style={[type.h2, p.style]} />,
  H3: (p: ComponentProps<typeof Text>) => <Text {...p} style={[type.h3, p.style]} />,
  Body: (p: ComponentProps<typeof Text>) => <Text {...p} style={[type.body, p.style]} />,
  Muted: (p: ComponentProps<typeof Text>) => <Text {...p} style={[type.bodyMuted, p.style]} />,
  Small: (p: ComponentProps<typeof Text>) => <Text {...p} style={[type.small, p.style]} />,
  Label: (p: ComponentProps<typeof Text>) => <Text {...p} style={[type.label, p.style]} />,
  Eyebrow: (p: ComponentProps<typeof Text>) => <Text {...p} style={[type.eyebrow, p.style]} />,
  Num: (p: ComponentProps<typeof Text>) => <Text {...p} style={[type.number, p.style]} />,
};

// ---------------------------------------------------------------------------------------------------------
// Layout

export function Row({ children, gap = space.sm, style, wrap, align = "center" }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle>; wrap?: boolean; align?: ViewStyle["alignItems"] }) {
  return <View style={[{ flexDirection: "row", alignItems: align, gap, flexWrap: wrap ? "wrap" : "nowrap" }, style]}>{children}</View>;
}

export function Stack({ children, gap = space.md, style }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ gap }, style]}>{children}</View>;
}

export const Divider = () => <View style={{ height: 1, backgroundColor: color.line }} />;

export function useWide() {
  return useWindowDimensions().width >= 900;
}

/** Every page: the top bar, then centered content on the 12-column max width. */
export function Page({ children, narrow, footer = true }: { children: ReactNode; narrow?: boolean; footer?: boolean }) {
  const wide = useWide();
  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <TopNav />
      <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
        <View style={{ width: "100%", maxWidth: narrow ? 760 : maxWidth, alignSelf: "center", paddingHorizontal: wide ? space.xl : space.md, paddingVertical: wide ? space.xxl : space.lg, flexGrow: 1 }}>
          {children}
        </View>
        {footer && <Footer />}
      </ScrollView>
    </View>
  );
}

function NavLink({ href, label }: { href: string; label: string }) {
  const path = usePathname();
  const active = path === href || (href !== "/" && path.startsWith(href));
  return (
    <Link href={href as never} asChild>
      <Pressable style={(s: PressState) => [styles.navLink, transition, s.hovered && { backgroundColor: color.raised }]}>
        <Text style={[type.label, { color: active ? color.text : color.muted }]}>{label}</Text>
      </Pressable>
    </Link>
  );
}

export function Logo() {
  return (
    <Link href="/" asChild>
      <Pressable accessibilityLabel="Pairlight home">
        <Row gap={10}>
          <View style={styles.logoMark}>
            <View style={styles.logoDot} />
          </View>
          <Text style={{ fontFamily: font.semibold, fontSize: 17, color: color.text, letterSpacing: -0.3 }}>Pairlight</Text>
        </Row>
      </Pressable>
    </Link>
  );
}

function TopNav() {
  const { session } = useAuth();
  const me = useMe().data;
  const wide = useWide();
  const [open, setOpen] = useState(false);
  const links = [
    { href: "/speakers", label: "Browse speakers" },
    ...(session ? [{ href: "/bookings", label: "Requests" }] : []),
    { href: "/apply", label: me?.speaker ? "Your speaker profile" : "Become a speaker" },
    ...(me?.role === "admin" ? [{ href: "/admin", label: "Admin" }] : []),
  ];
  return (
    <View style={styles.nav}>
      <View style={[styles.navInner, { paddingHorizontal: wide ? space.xl : space.md }]}>
        <Logo />
        {wide ? (
          <Row gap={space.xxs}>
            {links.map((l) => <NavLink key={l.href} {...l} />)}
            <View style={{ width: space.sm }} />
            {session ? (
              <AccountMenu name={me?.full_name || me?.email || ""} />
            ) : (
              <Button small title="Sign in" variant="secondary" onPress={() => router.push("/sign-in")} />
            )}
          </Row>
        ) : (
          <IconButton icon={open ? "close" : "menu"} label="Menu" onPress={() => setOpen(!open)} />
        )}
      </View>
      {!wide && open && (
        <Stack gap={space.xxs} style={{ padding: space.md, borderTopWidth: 1, borderColor: color.line }}>
          {links.map((l) => <NavLink key={l.href} {...l} />)}
          {session ? (
            <>
              <NavLink href="/account" label="Account" />
              <Button small title="Sign out" variant="ghost" onPress={() => signOut()} />
            </>
          ) : (
            <Button title="Sign in" onPress={() => router.push("/sign-in")} />
          )}
        </Stack>
      )}
    </View>
  );
}

function AccountMenu({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable onPress={() => setOpen(!open)} accessibilityLabel="Account menu">
        <Avatar name={name} size={32} />
      </Pressable>
      {open && (
        <View style={styles.menu}>
          <Link href="/account" asChild>
            <Pressable onPress={() => setOpen(false)} style={(s: PressState) => [styles.menuItem, s.hovered && { backgroundColor: color.raised }]}>
              <T.Small style={{ color: color.text }}>Account</T.Small>
            </Pressable>
          </Link>
          <Pressable
            onPress={() => { setOpen(false); signOut(); router.replace("/"); }}
            style={(s: PressState) => [styles.menuItem, s.hovered && { backgroundColor: color.raised }]}
          >
            <T.Small style={{ color: color.text }}>Sign out</T.Small>
          </Pressable>
        </View>
      )}
    </View>
  );
}

function Footer() {
  return (
    <View style={{ borderTopWidth: 1, borderColor: color.line, paddingVertical: space.lg, marginTop: space.xxl }}>
      <View style={{ width: "100%", maxWidth, alignSelf: "center", paddingHorizontal: space.xl }}>
        <Row style={{ justifyContent: "space-between" }} wrap>
          <T.Small>Pairlight · Vetted tech and sports speakers for team talks on AI, leadership and upskilling.</T.Small>
          <T.Small style={{ color: color.faint }}>US only · Prices in USD</T.Small>
        </Row>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Controls

type ButtonProps = {
  title: string;
  onPress?: () => void;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  small?: boolean;
  loading?: boolean;
  disabled?: boolean;
  icon?: ComponentProps<typeof Ionicons>["name"];
  style?: StyleProp<ViewStyle>;
};

export function Button({ title, onPress, variant = "primary", small, loading, disabled, icon, style }: ButtonProps) {
  const fg = variant === "primary" ? color.accentInk : variant === "danger" ? color.danger : color.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      style={(s: PressState) => [
        styles.button,
        small && styles.buttonSmall,
        variant === "primary" && { backgroundColor: s.pressed ? color.accentPressed : color.accent, borderColor: "transparent" },
        variant === "secondary" && { backgroundColor: s.hovered ? color.raised : "transparent", borderColor: color.lineStrong },
        variant === "ghost" && { backgroundColor: s.hovered ? color.raised : "transparent", borderColor: "transparent" },
        variant === "danger" && { backgroundColor: s.hovered ? color.dangerSoft : "transparent", borderColor: "rgba(240,138,138,0.4)" },
        variant === "primary" && s.hovered && !s.pressed && { opacity: 0.92 },
        (disabled || loading) && { opacity: 0.45 },
        transition,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={fg} />
      ) : (
        <Row gap={6}>
          {icon && <Ionicons name={icon} size={small ? 15 : 17} color={fg} />}
          <Text style={{ fontFamily: font.semibold, fontSize: small ? 13 : 15, color: fg }}>{title}</Text>
        </Row>
      )}
    </Pressable>
  );
}

export function IconButton({ icon, label, onPress }: { icon: ComponentProps<typeof Ionicons>["name"]; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityLabel={label} onPress={onPress} style={(s: PressState) => [styles.iconButton, s.hovered && { backgroundColor: color.raised }]}>
      <Ionicons name={icon} size={20} color={color.text} />
    </Pressable>
  );
}

type InputProps = Omit<ComponentProps<typeof TextInput>, "style"> & { label?: string; hint?: string; error?: string | null; style?: StyleProp<ViewStyle>; inputStyle?: StyleProp<TextStyle> };

export function Input({ label, hint, error, style, inputStyle, multiline, ...rest }: InputProps) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={[{ gap: 6 }, style]}>
      {label && <T.Label>{label}</T.Label>}
      <TextInput
        placeholderTextColor={color.faint}
        multiline={multiline}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        {...rest}
        style={[
          styles.input,
          multiline && { minHeight: 110, paddingTop: 12, textAlignVertical: "top" },
          focus && { borderColor: color.accentLine },
          !!error && { borderColor: color.danger },
          webOnly({ outlineStyle: "none" }),
          inputStyle,
        ]}
      />
      {error ? <T.Small style={{ color: color.danger }}>{error}</T.Small> : hint ? <T.Small style={{ color: color.faint }}>{hint}</T.Small> : null}
    </View>
  );
}

/** Native date/time pickers on the web (<input type="date|datetime-local">). */
export function DateInput({ label, value, onChange, mode = "datetime", min, hint }: { label?: string; value: string; onChange: (v: string) => void; mode?: "date" | "datetime"; min?: string; hint?: string }) {
  if (Platform.OS !== "web") return <Input label={label} value={value} onChangeText={onChange} placeholder={mode === "date" ? "YYYY-MM-DD" : "YYYY-MM-DDTHH:MM"} hint={hint} />;
  return (
    <View style={{ gap: 6 }}>
      {label && <T.Label>{label}</T.Label>}
      {createElement("input", {
        type: mode === "date" ? "date" : "datetime-local",
        value,
        min,
        onChange: (e: { target: { value: string } }) => onChange(e.target.value),
        style: {
          background: color.raised, color: color.text, border: `1px solid ${color.line}`, borderRadius: radius.sm,
          height: 44, padding: "0 12px", fontFamily: font.regular, fontSize: 15, colorScheme: "dark", outline: "none",
        },
      })}
      {hint && <T.Small style={{ color: color.faint }}>{hint}</T.Small>}
    </View>
  );
}

export function Chip({ label, selected, onPress, onRemove, tone = "default" }: { label: string; selected?: boolean; onPress?: () => void; onRemove?: () => void; tone?: "default" | "accent" }) {
  const accent = selected || tone === "accent";
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress && !onRemove}
      style={(s: PressState) => [
        styles.chip,
        accent && { backgroundColor: color.accentSoft, borderColor: color.accentLine },
        !accent && s.hovered && onPress && { borderColor: color.lineStrong, backgroundColor: color.raised },
        transition,
      ]}
    >
      <Row gap={6}>
        <Text style={{ fontFamily: font.medium, fontSize: 13, color: accent ? color.accent : color.muted }}>{label}</Text>
        {onRemove && (
          <Pressable onPress={onRemove} accessibilityLabel={`Remove ${label}`} hitSlop={8}>
            <Ionicons name="close" size={13} color={accent ? color.accent : color.muted} />
          </Pressable>
        )}
      </Row>
    </Pressable>
  );
}

/** Pick one (or several) from a short list, as chips. */
export function ChipPicker<V extends string>({ options, value, onChange, multi, label }: {
  options: { id: V; label: string }[];
  value: V | V[] | null;
  onChange: (v: any) => void;
  multi?: boolean;
  label?: string;
}) {
  const selected = (id: V) => (Array.isArray(value) ? value.includes(id) : value === id);
  return (
    <View style={{ gap: 8 }}>
      {label && <T.Label>{label}</T.Label>}
      <Row gap={8} wrap>
        {options.map((o) => (
          <Chip
            key={o.id}
            label={o.label}
            selected={selected(o.id)}
            onPress={() => {
              if (!multi) return onChange(selected(o.id) ? null : o.id);
              const arr = (value as V[]) ?? [];
              onChange(arr.includes(o.id) ? arr.filter((x) => x !== o.id) : [...arr, o.id]);
            }}
          />
        ))}
      </Row>
    </View>
  );
}

export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Pressable onPress={() => onChange(!value)} accessibilityRole="switch" accessibilityState={{ checked: value }}>
      <Row gap={10}>
        <View style={[styles.check, value && { backgroundColor: color.accent, borderColor: color.accent }]}>
          {value && <Ionicons name="checkmark" size={13} color={color.accentInk} />}
        </View>
        <T.Body style={{ fontSize: 15 }}>{label}</T.Body>
      </Row>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Surfaces and feedback

export function Card({ children, style, onPress, href, padded = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; href?: string; padded?: boolean }) {
  const body = (s: PressState) => [styles.card, padded && { padding: space.lg }, (onPress || href) && s.hovered && { borderColor: color.lineStrong, backgroundColor: "#13171D" }, transition, style];
  if (href) {
    return (
      <Link href={href as never} asChild>
        <Pressable style={body}>{children}</Pressable>
      </Link>
    );
  }
  if (onPress) return <Pressable onPress={onPress} style={body}>{children}</Pressable>;
  return <View style={body({ pressed: false })}>{children}</View>;
}

export function Badge({ status, label, tone }: { status?: string; label?: string; tone?: "accent" | "good" | "warn" | "danger" | "muted" }) {
  const t = tone ?? (status ? toneFor(status) : "muted");
  const c = { accent: color.accent, good: color.good, warn: color.warn, danger: color.danger, muted: color.muted }[t];
  return (
    <View style={[styles.badge, { borderColor: c + "55" }]}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c }} />
      <Text style={{ fontFamily: font.medium, fontSize: 12, color: c }}>{label ?? STATUS_LABEL[status ?? ""] ?? status}</Text>
    </View>
  );
}

function toneFor(status: string): "accent" | "good" | "warn" | "danger" | "muted" {
  if (["booked", "approved", "delivered", "responded"].includes(status)) return "good";
  if (["sent", "countered", "in_review", "submitted", "reference_pending", "invited"].includes(status)) return "accent";
  if (["changes_requested", "expired", "pending"].includes(status)) return "warn";
  if (["declined", "cancelled", "rejected"].includes(status)) return "danger";
  return "muted";
}

export function Notice({ children, tone = "accent", title }: { children?: ReactNode; tone?: "accent" | "warn" | "danger"; title?: string }) {
  const c = { accent: color.accent, warn: color.warn, danger: color.danger }[tone];
  return (
    <View style={[styles.notice, { borderColor: c + "44", backgroundColor: c + "10" }]}>
      {title && <T.H3 style={{ fontSize: 15, color: c }}>{title}</T.H3>}
      {typeof children === "string" ? <T.Small style={{ color: color.text }}>{children}</T.Small> : children}
    </View>
  );
}

export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null;
  return <Notice tone="danger">{error instanceof Error ? error.message : String(error)}</Notice>;
}

export function Loading({ label }: { label?: string }) {
  return (
    <View style={{ paddingVertical: space.xxl, alignItems: "center", gap: space.sm }}>
      <ActivityIndicator color={color.accent} />
      {label && <T.Small>{label}</T.Small>}
    </View>
  );
}

export function Empty({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <View style={[styles.card, { padding: space.xl, alignItems: "center", gap: space.sm }]}>
      <T.H3>{title}</T.H3>
      {body && <T.Muted style={{ textAlign: "center", maxWidth: 480 }}>{body}</T.Muted>}
      {action}
    </View>
  );
}

export function Avatar({ name, uri, size = 40 }: { name: string; uri?: string | null; size?: number }) {
  if (uri) return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color.raised }} />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color.raised, borderWidth: 1, borderColor: color.line, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontFamily: font.semibold, fontSize: size * 0.36, color: color.muted }}>{initials(name)}</Text>
    </View>
  );
}

/** Label + value pair used on detail pages. */
export function Fact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <View style={{ gap: 2, minWidth: 140 }}>
      <T.Eyebrow>{label}</T.Eyebrow>
      {typeof value === "string" || typeof value === "number" ? <T.Body>{value}</T.Body> : value}
    </View>
  );
}

export function Section({ title, subtitle, children, right }: { title: string; subtitle?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <View style={{ gap: space.md }}>
      <Row style={{ justifyContent: "space-between" }} align="flex-end">
        <View style={{ gap: 4, flex: 1 }}>
          <T.H2>{title}</T.H2>
          {subtitle && <T.Muted>{subtitle}</T.Muted>}
        </View>
        {right}
      </Row>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  nav: { borderBottomWidth: 1, borderColor: color.line, backgroundColor: "rgba(11,13,16,0.92)", zIndex: 10, ...webOnly({ position: "sticky", top: 0, backdropFilter: "blur(12px)" }) },
  navInner: { height: 64, width: "100%", maxWidth, alignSelf: "center", flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  navLink: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.sm },
  logoMark: { width: 22, height: 22, borderRadius: 7, borderWidth: 1.5, borderColor: color.accent, alignItems: "center", justifyContent: "center" },
  logoDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.accent },
  menu: { position: "absolute", right: 0, top: 42, width: 180, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, borderRadius: radius.md, padding: 6, zIndex: 20 },
  menuItem: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.sm },
  button: { height: 44, paddingHorizontal: 18, borderRadius: radius.sm, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  buttonSmall: { height: 34, paddingHorizontal: 12 },
  iconButton: { width: 40, height: 40, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  input: { backgroundColor: color.raised, borderWidth: 1, borderColor: color.line, borderRadius: radius.sm, minHeight: 44, paddingHorizontal: 12, color: color.text, fontFamily: font.regular, fontSize: 15 },
  chip: { paddingHorizontal: 12, height: 32, borderRadius: radius.pill, borderWidth: 1, borderColor: color.line, justifyContent: "center", backgroundColor: color.surface },
  check: { width: 20, height: 20, borderRadius: 6, borderWidth: 1, borderColor: color.lineStrong, alignItems: "center", justifyContent: "center" },
  card: { backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, borderRadius: radius.md },
  badge: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, height: 24, borderRadius: radius.pill, borderWidth: 1, alignSelf: "flex-start" },
  notice: { borderWidth: 1, borderRadius: radius.md, padding: space.md, gap: 4 },
});
