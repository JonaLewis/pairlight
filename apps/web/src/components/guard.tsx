import { router, usePathname } from "expo-router";
import type { ReactNode } from "react";
import { useAuth, useMe } from "@/lib/auth";
import { Button, Loading, Page, Stack, T } from "./ui";

/** Renders children only for a signed-in person (optionally an admin); otherwise asks them to sign in. */
export function SignedIn({ children, admin }: { children: ReactNode; admin?: boolean }) {
  const { session, loading } = useAuth();
  const me = useMe();
  const path = usePathname();
  if (loading || (session && me.isLoading)) return <Page><Loading /></Page>;
  if (!session) {
    return (
      <Page narrow>
        <Stack>
          <T.H1>Sign in to continue</T.H1>
          <T.Muted>You'll come straight back here.</T.Muted>
          <Button title="Sign in" onPress={() => router.push({ pathname: "/sign-in", params: { next: path } })} style={{ alignSelf: "flex-start" }} />
        </Stack>
      </Page>
    );
  }
  if (admin && me.data?.role !== "admin") {
    return (
      <Page narrow>
        <T.H1>Admins only</T.H1>
      </Page>
    );
  }
  return <>{children}</>;
}
