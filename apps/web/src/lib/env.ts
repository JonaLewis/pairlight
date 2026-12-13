// EXPO_PUBLIC_* values are inlined into the bundle at build time (Railway build variables in production,
// apps/web/.env locally). Only public values belong here, never a secret key.
export const env = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? "",
  supabasePublishableKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
  apiUrl: (process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:8080").replace(/\/$/, ""),
};

export const configured = !!env.supabaseUrl && !!env.supabasePublishableKey;
