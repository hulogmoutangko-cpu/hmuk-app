"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";

type Item = {
  id: string; title: string; message: string; type: string; image_url: string | null;
  created_at: string; user_notifications: { is_read: boolean }[];
};

export default function NotificationHistory() {
  const [supabase] = useState(() => createClient());
  const [items, setItems] = useState<Item[]>([]);
  const [editing, setEditing] = useState<Item | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("notifications")
      .select("id, title, message, type, image_url, created_at, user_notifications(is_read)")
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) setError(error.message);
    else setItems(data as unknown as Item[]);
  }, [supabase]);

  useEffect(() => { load(); }, [load]);

  async function save() {
    if (!editing || !editing.title.trim() || !editing.message.trim()) return setError("Title and message are required.");
    const { id, title, message, type, image_url } = editing;
    const { data, error } = await supabase
      .from("notifications").update({ title: title.trim(), message: message.trim(), type, image_url })
      .eq("id", id).select("id");
    // No rows back means a database policy blocked the change
    if (error || !data?.length) return setError(error?.message ?? "Update was not allowed.");
    setEditing(null);
    setError("");
    await load();
  }

  async function remove(item: Item) {
    if (!window.confirm(`Delete "${item.title}"? It will disappear from members' lists.`)) return;
    const first = await supabase.from("user_notifications").delete().eq("notification_id", item.id);
    if (first.error) return setError(first.error.message);
    const { data, error } = await supabase.from("notifications").delete().eq("id", item.id).select("id");
    if (error || !data?.length) return setError(error?.message ?? "Delete was not allowed.");
    setError("");
    await load();
  }

  return (
    <div className="card" style={{ marginTop: 20 }}>
      <div className="card-header"><div className="card-title">History (latest 50)</div></div>
      {error && <div className="status error">{error}</div>}
      {items.length === 0 && <div className="empty">No notifications yet.</div>}
      {items.map((n) => (
        <div key={n.id} className="section">
          {editing?.id === n.id ? (
            <div style={{ display: "grid", gap: 8 }}>
              <input className="input" maxLength={80} value={editing.title}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
              <textarea className="textarea" maxLength={500} value={editing.message}
                onChange={(e) => setEditing({ ...editing, message: e.target.value })} />
              <select className="input" value={editing.type}
                onChange={(e) => setEditing({ ...editing, type: e.target.value })}>
                <option value="info">Info</option>
                <option value="warning">Warning</option>
                <option value="update">Update</option>
              </select>
              {editing.image_url && (
                <button type="button" className="small-button" onClick={() => setEditing({ ...editing, image_url: null })}>
                  Remove image
                </button>
              )}
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="send-button" onClick={save}>Save</button>
                <button type="button" className="small-button" onClick={() => setEditing(null)}>Cancel</button>
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
              {n.image_url && <img src={n.image_url} alt="" style={{ width: 72, height: 72, objectFit: "cover", borderRadius: 8 }} />}
              <div style={{ flex: 1, minWidth: 200, overflowWrap: "anywhere" }}>
                <div className="card-title">{n.title}</div>
                <div style={{ fontSize: 13, whiteSpace: "pre-wrap" }}>{n.message}</div>
                <div className="send-meta">
                  {new Date(n.created_at).toLocaleString("en-US", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" })}
                  {" · "}{n.type} · read by {n.user_notifications.filter((u) => u.is_read).length} of {n.user_notifications.length}
                </div>
              </div>
              <button type="button" className="small-button" onClick={() => setEditing(n)}>Edit</button>
              <button type="button" className="small-button" style={{ color: "#ef4444" }} onClick={() => remove(n)}>Delete</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
