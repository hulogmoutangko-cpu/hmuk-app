"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";

type Unread = {
  id: string;
  notifications: { title: string; message: string; image_url: string | null } | null;
};

export default function NotificationPopup({ userId }: { userId?: string }) {
  const [supabase] = useState(() => createClient());
  const [queue, setQueue] = useState<Unread[]>([]);

  useEffect(() => {
    if (!userId) return;
    supabase
      .from("user_notifications")
      .select("id, notifications(title, message, image_url)")
      .eq("user_id", userId)
      .eq("is_read", false)
      .order("created_at", { ascending: false })
      .limit(5)
      .then(({ data }) => setQueue(((data ?? []) as unknown as Unread[]).filter((n) => n.notifications)));
  }, [supabase, userId]);

  const current = queue[0];
  if (!current?.notifications) return null;
  const { title, message, image_url } = current.notifications;

  async function markRead() {
    setQueue((q) => q.slice(1));
    await supabase.from("user_notifications").update({ is_read: true }).eq("id", current.id);
  }

  return (
    <div role="dialog" aria-modal="true" aria-label={title}
      style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div style={{ width: "100%", maxWidth: 400, maxHeight: "85vh", overflow: "auto", background: "var(--bg-card, #fff)", color: "var(--text-main, #111)", borderRadius: 16, padding: 20 }}>
        {image_url && <img src={image_url} alt="" style={{ display: "block", width: "100%", borderRadius: 10, marginBottom: 12 }} />}
        <h2 style={{ fontSize: 18, fontWeight: 800, margin: "0 0 8px" }}>{title}</h2>
        <p style={{ fontSize: 14, whiteSpace: "pre-wrap", overflowWrap: "anywhere", margin: "0 0 16px" }}>{message}</p>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" onClick={() => setQueue([])}
            style={{ flex: 1, padding: 10, borderRadius: 8, border: "1px solid var(--border-color, #ddd)", background: "transparent", color: "inherit", cursor: "pointer" }}>
            Later
          </button>
          <button type="button" onClick={markRead}
            style={{ flex: 1, padding: 10, borderRadius: 8, border: 0, background: "var(--primary, #4f46e5)", color: "#fff", fontWeight: 700, cursor: "pointer" }}>
            {queue.length > 1 ? `Got it (${queue.length - 1} more)` : "Got it"}
          </button>
        </div>
      </div>
    </div>
  );
}
