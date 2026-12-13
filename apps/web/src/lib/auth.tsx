import type { Session } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Platform } from "react-native";
import { api } from "./api";
import { supabase } from "./supabase";
import type { Me } from "./types";

type AuthState = { session: Session | null; loading: boolean };
const AuthContext = createContext<AuthState>({ session: null, loading: true });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ session: null, loading: true });
  const qc = useQueryClient();
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setState({ session: data.session, loading: false }));
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") qc.clear();
      setState({ session, loading: false });
    });
    return () => data.subscription.unsubscribe();
  }, [qc]);
  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

/** The signed-in person's profile from the API (role, company, speaker status). */
export function useMe() {
  const { session } = useAuth();
  return useQuery({ queryKey: ["me", session?.user.id], queryFn: () => api<Me>("/v1/me"), enabled: !!session });
}

const origin = () => (Platform.OS === "web" && typeof window !== "undefined" ? window.location.origin : "");

/** Email a one-time sign-in link that returns to `next` on this site. */
export async function sendMagicLink(email: string, next: string) {
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${origin()}${next}`, shouldCreateUser: true },
  });
  if (error) throw error;
}

export async function signInWithGoogle(next: string) {
  const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${origin()}${next}` } });
  if (error) throw error;
}

export const signOut = () => supabase.auth.signOut();
