import { createClient } from "@supabase/supabase-js";
import { Platform } from "react-native";
import { env } from "./env";

// Supabase is used for sign-in only. All data goes through the Pairlight API, so the product rules
// (who sees what, contact details hidden) live in one place. On the web the session persists in
// localStorage and the magic-link / Google redirect is finished from the URL (PKCE).
export const supabase = createClient(env.supabaseUrl || "http://localhost:54321", env.supabasePublishableKey || "missing", {
  auth: {
    flowType: "pkce",
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: Platform.OS === "web",
  },
});
