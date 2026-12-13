import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams, usePathname } from "expo-router";
import { Button, ErrorText, Loading, Notice, Page, Stack, T } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { color, space } from "@/theme";

/** A seeded speaker's invite: sign in, attach the prepared profile to this account, then finish it on /apply. */
export default function Invite() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { session, loading } = useAuth();
  const path = usePathname();
  const qc = useQueryClient();
  const info = useQuery({ queryKey: ["invite", token], queryFn: () => api<{ full_name: string; claimed: boolean }>(`/v1/public/invites/${token}`) });
  const claim = useMutation({
    mutationFn: () => api(`/v1/invites/${token}/claim`, { body: {} }),
    onSuccess: () => {
      qc.invalidateQueries();
      router.replace("/apply");
    },
  });

  if (info.isLoading || loading) return <Page><Loading /></Page>;
  if (info.error) {
    return (
      <Page narrow>
        <Notice tone="danger" title="This invite link doesn't work">Ask the Pairlight team to send you a new one.</Notice>
      </Page>
    );
  }
  const first = info.data!.full_name.split(" ")[0];
  return (
    <Page narrow>
      <Stack gap={space.lg}>
        <T.Eyebrow style={{ color: color.accent }}>You're invited</T.Eyebrow>
        <T.H1>{`Welcome to Pairlight, ${first}`}</T.H1>
        <T.Muted>
          We've started a speaker profile for you. Sign in to review it, add your formats and prices, and submit. As an invited speaker you
          don't need references; our team does a quick final review.
        </T.Muted>
        {info.data!.claimed && <Notice tone="warn">This invite has already been used. If that was you, sign in and open your speaker profile.</Notice>}
        <ErrorText error={claim.error} />
        {!session ? (
          <Button title="Sign in to continue" onPress={() => router.push({ pathname: "/sign-in", params: { next: path } })} style={{ alignSelf: "flex-start" }} />
        ) : (
          <Button title="Open my profile" onPress={() => claim.mutate()} loading={claim.isPending} style={{ alignSelf: "flex-start" }} />
        )}
      </Stack>
    </Page>
  );
}
