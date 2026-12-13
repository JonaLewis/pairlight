import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Button, Card, ErrorText, Input, Notice, Page, Stack, T } from "@/components/ui";
import { sendMagicLink, signInWithGoogle, useAuth } from "@/lib/auth";
import { configured } from "@/lib/env";
import { space } from "@/theme";

export default function SignIn() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const target = next && next.startsWith("/") ? next : "/";
  const { session } = useAuth();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (session) router.replace(target as never);
  }, [session, target]);

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      await sendMagicLink(email.trim(), target);
      setSent(true);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page narrow>
      <Stack gap={space.lg} style={{ maxWidth: 440, alignSelf: "center", width: "100%", paddingTop: space.xl }}>
        <Stack gap={6}>
          <T.H1>Sign in</T.H1>
          <T.Muted>Use your work email. We'll send you a link; no password needed.</T.Muted>
        </Stack>
        {!configured && <Notice tone="warn">Sign-in isn't configured yet: set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY.</Notice>}
        <Card style={{ gap: space.md }}>
          {sent ? (
            <Stack gap={6}>
              <T.H3>Check your email</T.H3>
              <T.Muted>{`We sent a sign-in link to ${email}. Open it on this device.`}</T.Muted>
              <Button variant="ghost" small title="Use a different email" onPress={() => setSent(false)} style={{ alignSelf: "flex-start" }} />
            </Stack>
          ) : (
            <>
              <Input label="Work email" value={email} onChangeText={setEmail} autoComplete="email" keyboardType="email-address" autoCapitalize="none" placeholder="you@company.com" onSubmitEditing={send} />
              <Button title="Email me a sign-in link" onPress={send} loading={busy} disabled={!/^\S+@\S+\.\S+$/.test(email)} />
              <Button title="Continue with Google" variant="secondary" icon="logo-google" onPress={() => signInWithGoogle(target).catch(setError)} />
            </>
          )}
          <ErrorText error={error} />
        </Card>
        <T.Small style={{ textAlign: "center" }}>By continuing you agree to be contacted about your requests and bookings.</T.Small>
      </Stack>
    </Page>
  );
}
