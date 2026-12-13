import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, useFonts } from "@expo-google-fonts/inter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DarkTheme, Stack, ThemeProvider, type ErrorBoundaryProps, type Theme } from "expo-router";
import { StatusBar } from "expo-status-bar";
import Head from "expo-router/head";
import { View } from "react-native";
import { Button, Page, Stack as VStack, T } from "@/components/ui";
import { AuthProvider } from "@/lib/auth";
import { color } from "@/theme";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: (n, e) => n < 2 && (e as { status?: number }).status !== 404 } },
});

const navigationTheme: Theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, primary: color.accent, background: color.bg, card: color.bg, text: color.text, border: color.line, notification: color.accent },
};

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  if (!fontsLoaded) return <View style={{ flex: 1, backgroundColor: color.bg }} />;
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider value={navigationTheme}>
        <AuthProvider>
          <Head>
            <title>Pairlight · Speakers for team talks on AI, leadership and upskilling</title>
            <meta name="description" content="Book vetted tech and sports speakers for internal team talks. Describe the talk you need; Pairlight finds the right speaker." />
          </Head>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg }, animation: "fade" }} />
          <StatusBar style="light" />
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <Page narrow>
      <VStack>
        <T.H1>Something went wrong</T.H1>
        <T.Muted>{error.message}</T.Muted>
        <Button title="Try again" onPress={retry} style={{ alignSelf: "flex-start" }} />
      </VStack>
    </Page>
  );
}
