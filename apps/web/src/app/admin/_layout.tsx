import { Stack } from "expo-router";
import { SignedIn } from "@/components/guard";

export default function AdminLayout() {
  return (
    <SignedIn admin>
      <Stack screenOptions={{ headerShown: false }} />
    </SignedIn>
  );
}
