import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { claimFreeBundles } from "../lib/courses";

// Formations gratuites déjà réclamées pendant ce chargement de page, par compte.
const claimed = new Set<string>();
import { AuthContext, type AuthContextValue } from "./AuthContext";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  // Résultat de la vérification du rôle, lié à l'utilisateur concerné
  const [adminCheck, setAdminCheck] = useState<{
    uid: string;
    value: boolean;
  } | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setSessionReady(true);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, next) => {
        setSession(next);
      },
    );

    return () => listener.subscription.unsubscribe();
  }, []);

  const uid = session?.user.id;

  // À la connexion, les formations en période gratuite sont données directement (sans panier ni paiement).
  useEffect(() => {
    if (!uid || claimed.has(uid)) return;
    claimed.add(uid);
    void claimFreeBundles();
  }, [uid]);

  useEffect(() => {
    if (!uid) return;
    let cancelled = false;

    supabase
      .from("profiles")
      .select("role, status")
      .eq("id", uid)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) setAdminCheck({ uid, value: data?.role === "admin" && data.status === "active" });
      });

    return () => {
      cancelled = true;
    };
  }, [uid, session?.access_token]);

  const value = useMemo<AuthContextValue>(() => {
    const adminResolved = !uid || adminCheck?.uid === uid;
    return {
      session,
      user: session?.user ?? null,
      isAdmin: !!uid && adminCheck?.uid === uid && adminCheck.value,
      loading: !sessionReady || !adminResolved,
      signOut: async () => {
        await supabase.auth.signOut();
      },
    };
  }, [session, sessionReady, uid, adminCheck]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
