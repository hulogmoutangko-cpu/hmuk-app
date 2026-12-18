"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { manilaDate, postingDates, postingLabel, cutoffFor } from "@/utils/posting";

type Acct = { id: string; account_name: string; profiles: { first_name: string | null; last_name: string | null; email: string | null } | null };

export default function ManualPost({ onDone }: { onDone: () => void }) {
  const [supabase] = useState(() => createClient());
  const [accounts, setAccounts] = useState<Acct[]>([]);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [amount, setAmount] = useState("");
  const [payDate, setPayDate] = useState(manilaDate());
  const [postDate, setPostDate] = useState(() => {
    const d = cutoffFor(manilaDate());
    return postingDates().includes(d) ? d : postingDates()[0];
  });
  const [penalty, setPenalty] = useState("");
  const [note, setNote] = useState("");
  const [proof, setProof] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  useEffect(() => {
    supabase.from("coop_accounts").select("id, account_name, profiles(first_name, last_name, email)").order("account_name")
      .then(({ data }) => setAccounts((data ?? []) as unknown as Acct[]));
  }, [supabase]);

  const label = (a: Acct) =>
    `${[a.profiles?.first_name, a.profiles?.last_name].filter(Boolean).join(" ") || a.profiles?.email || "Member"} — ${a.account_name}`;
  const shown = useMemo(() => accounts.filter((a) => label(a).toLowerCase().includes(search.toLowerCase())), [accounts, search]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setDone("");
    const value = Math.round(Number(amount) * 100) / 100;
    const fee = Math.round(Number(penalty || 0) * 100) / 100;
    if (selected.length === 0) return setError("Tick at least one member account.");
    if (!(value > 0)) return setError("Enter an amount greater than zero.");
    if (fee < 0) return setError("Penalty can't be negative.");
    if (!note.trim()) return setError("A note is required, for example how and to whom it was paid.");
    if (proof && (!proof.type.startsWith("image/") || proof.size > 3 * 1024 * 1024)) return setError("Proof must be an image up to 3 MB.");

    setBusy(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const adminId = auth.user?.id;
      if (!adminId) throw new Error("Not signed in.");

      const dup = await supabase.from("contributions").select("account_id").in("account_id", selected).eq("post_date", postDate).neq("status", "rejected");
      const dupCount = new Set(dup.data?.map((d) => d.account_id)).size;
      if (dupCount && !window.confirm(`${dupCount} selected account(s) already have a payment for that posting date. Post anyway?`)) return;
      if (selected.length > 1 && !window.confirm(`Post ${selected.length} contributions of the same amount to ${postingLabel(postDate)}?`)) return;

      let proofUrl: string | null = null;
      if (proof) {
        const path = `${adminId}/manual-${crypto.randomUUID()}.${proof.type.split("/")[1]}`;
        const up = await supabase.storage.from("contribution-signatures").upload(path, proof);
        if (up.error) throw up.error;
        proofUrl = supabase.storage.from("contribution-signatures").getPublicUrl(path).data.publicUrl;
      }

      let penaltyIds: (string | null)[] = selected.map(() => null);
      if (fee > 0) {
        const p = await supabase.from("penalties")
          .insert(selected.map(() => ({ name: "Late contribution", amount: fee, description: `Manual posting for ${postDate}` })))
          .select("id");
        if (p.error) throw p.error;
        penaltyIds = p.data.map((x) => x.id);
      }

      const { error } = await supabase.from("contributions").insert(
        selected.map((accountId, i) => ({
          account_id: accountId, amount: value, pay_date: payDate, post_date: postDate, status: "approved",
          signature_url: proofUrl, penalty_id: penaltyIds[i], manual: true, manual_note: note.trim(), updated_by: adminId,
        }))
      );
      if (error) {
        const ids = penaltyIds.filter(Boolean) as string[];
        if (ids.length) await supabase.from("penalties").delete().in("id", ids); // undo, nothing was posted
        throw error;
      }

      setDone(`Posted ${selected.length} contribution(s) of ${value.toLocaleString("en-PH", { style: "currency", currency: "PHP" })} each to ${postingLabel(postDate)}.`);
      setSelected([]); setAmount(""); setPenalty(""); setNote(""); setProof(null);
      onDone();
    } catch (err: any) {
      setError(err.message ?? "Could not post the contribution.");
    } finally {
      setBusy(false);
    }
  }

  const field = { padding: "9px 12px", borderRadius: 8, border: "1px solid var(--border-color, #e5e7eb)", background: "var(--bg-card, #fff)", color: "inherit", font: "inherit", fontSize: 13 } as const;

  return (
    <form onSubmit={submit} style={{ display: "grid", gap: 10, maxWidth: 520, padding: 16, marginBottom: 20, border: "1px solid var(--border-color, #e5e7eb)", borderRadius: 12, background: "var(--bg-card, #fff)", fontSize: 13 }}>
      <strong>Post a contribution manually</strong>
      <input style={field} placeholder="Search member or account..." value={search} onChange={(e) => setSearch(e.target.value)} />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span>{selected.length} selected</span>
        <span style={{ display: "flex", gap: 8 }}>
          <button type="button" className="btn-secondary-sm" onClick={() => setSelected(Array.from(new Set([...selected, ...shown.map((a) => a.id)])))}>Select all shown</button>
          <button type="button" className="btn-secondary-sm" onClick={() => setSelected([])}>Clear</button>
        </span>
      </div>
      <div style={{ maxHeight: 220, overflow: "auto", border: "1px solid var(--border-color, #e5e7eb)", borderRadius: 8 }}>
        {shown.map((a) => (
          <label key={a.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "7px 10px", borderBottom: "1px solid var(--border-color, #e5e7eb)", cursor: "pointer" }}>
            <input type="checkbox" checked={selected.includes(a.id)}
              onChange={(e) => setSelected(e.target.checked ? [...selected, a.id] : selected.filter((x) => x !== a.id))} />
            {label(a)}
          </label>
        ))}
        {shown.length === 0 && <div style={{ padding: 10 }}>No accounts found.</div>}
      </div>
      <input style={field} type="number" min="0" step="0.01" placeholder="Amount (for each selected account)" value={amount} onChange={(e) => setAmount(e.target.value)} />
      <label>Date paid <input style={field} type="date" value={payDate} max={manilaDate()} onChange={(e) => setPayDate(e.target.value)} /></label>
      <label>Posting date{" "}
        <select style={field} value={postDate} onChange={(e) => setPostDate(e.target.value)}>
          {postingDates().map((d) => <option key={d} value={d}>{postingLabel(d)}</option>)}
        </select>
      </label>
      <input style={field} type="number" min="0" step="0.01" placeholder="Penalty for each account (optional)" value={penalty} onChange={(e) => setPenalty(e.target.value)} />
      <input style={field} maxLength={200} placeholder="Note, e.g. Paid cash to Admin Ana, receipt #123" value={note} onChange={(e) => setNote(e.target.value)} />
      <label>Proof of payment (optional) <input type="file" accept="image/*" onChange={(e) => setProof(e.target.files?.[0] ?? null)} /></label>
      {error && <div style={{ color: "#ef4444" }}>{error}</div>}
      {done && <div style={{ color: "#16a34a" }}>{done}</div>}
      <button type="submit" disabled={busy} className="btn-secondary-sm">{busy ? "Posting..." : `Post ${selected.length || ""} contribution${selected.length === 1 ? "" : "s"}`}</button>
    </form>
  );
}
