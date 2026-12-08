"use client";
import { useCallback } from "react";
import UpdateNotice from "./UpdateNotice";
import { useCanvasStore } from "@/lib/store";

/** Notes' copy of the update notice: before any reload, the open board is saved and must report "saved". */
export function NotesUpdateNotice() {
  const prepareReload = useCallback(async () => {
    const store = useCanvasStore.getState();
    await Promise.race([store.flushAll(), new Promise((done) => setTimeout(done, 10_000))]);
    return Object.values(useCanvasStore.getState().saveStatus).every((s) => s === "saved" || s === "idle");
  }, []);
  return <UpdateNotice versionUrl="/notes/api/version" prepareReload={prepareReload} />;
}
