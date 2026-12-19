"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { startPlaytime } from "@/lib/playtime";

export function PlaytimePing() {
  const inNotes = /^\/(?:notes\/)?(?:dashboard|story|view)(?:\/|$)/.test(usePathname());
  useEffect(() => inNotes ? startPlaytime(createClient, "notes") : undefined, [inNotes]);
  return null;
}
