"use client";
import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { startPlaytime } from "@/lib/playtime";

/** Counts active time in Notes for signed-in people (see lib/playtime.ts). */
export function PlaytimePing() {
  useEffect(() => startPlaytime(createClient, "notes"), []);
  return null;
}
