"use client";

// "Farmers online": who has the HydroSense dashboard open right now (Supabase Realtime Presence).
// A farmer's open dashboard joins the channel under its System ID; the admin Overview watches it.
// Presence ends by itself when the tab closes or the connection drops (Supabase notices within ~30 s).
// Only the System ID is shared on the channel, never a name or email: the admin maps IDs to names.
import { useEffect, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_PUBLIC_URL, SUPABASE_PUBLISHABLE_KEY } from "./camera-live";

const CHANNEL = "farmers-online";

let client: SupabaseClient | null = null;
const supabase = () =>
  (client ??= createClient(SUPABASE_PUBLIC_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  }));

/** Farmer dashboard: mark this farmer online while the page is open. Pass null to skip (e.g. admin Farm View). */
export function useAnnounceOnline(systemId: string | null) {
  useEffect(() => {
    if (!systemId) return;
    const channel = supabase().channel(CHANNEL, { config: { presence: { key: systemId } } });
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") channel.track({ since: Date.now() });
    });
    return () => {
      supabase().removeChannel(channel);
    };
  }, [systemId]);
}

/** Admin: the System IDs of farmers who have the dashboard open now. null until the first answer. */
export function useFarmersOnline(): Set<string> | null {
  const [online, setOnline] = useState<Set<string> | null>(null);
  useEffect(() => {
    const channel = supabase().channel(CHANNEL);
    channel
      .on("presence", { event: "sync" }, () => setOnline(new Set(Object.keys(channel.presenceState()))))
      .subscribe();
    return () => {
      supabase().removeChannel(channel);
    };
  }, []);
  return online;
}
