"use client";

import { useState } from "react";
import { createClient } from "@/utils/supabase/client";
import LoadingGif from "@/components/LoadingGif";
import AdminNav from "../admin-nav";

export default function LoadingIconPage() {
  const [supabase] = useState(() => createClient());
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function upload() {
    if (!file) return;
    if (file.type !== "image/gif" || file.size > 1024 * 1024) return setMessage("Please choose a GIF up to 1 MB.");
    setBusy(true);
    const { error } = await supabase.storage
      .from("branding")
      .upload("loading.gif", file, { upsert: true, cacheControl: "60", contentType: "image/gif" });
    setMessage(error ? error.message : "Saved. It may take a few minutes to show for everyone.");
    setBusy(false);
  }

  return (
    <div>
      <AdminNav />
      <div className="dashboard-container">
        <h1 style={{ fontSize: 24, fontWeight: 800, margin: "4px 0" }}>Loading Icon</h1>
        <p style={{ color: "var(--text-sub)", fontSize: 13 }}>Upload a new GIF (up to 1 MB) to replace the loading animation.</p>
        <div style={{ display: "grid", gap: 12, justifyItems: "start", fontSize: 13 }}>
          <div>Current:</div>
          <LoadingGif size={96} />
          <input type="file" accept="image/gif" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setMessage(""); }} />
          <button type="button" className="btn-secondary-sm" disabled={!file || busy} onClick={upload}>
            {busy ? "Uploading..." : "Upload"}
          </button>
          {message && <p>{message}</p>}
        </div>
      </div>
    </div>
  );
}
