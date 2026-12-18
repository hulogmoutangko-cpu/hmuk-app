"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { manilaDate, postingDates, postingLabel, cutoffFor } from "@/utils/posting";

type Acct = { id: string; account_name: string; profiles: { first_name: string | null; last_name: string | null; email: string | null } | null };

export default function ManualPost({ onDone }: { onDone: () => void }) {
  const [supabase] = useState(() => createClient());
  const [accounts, setAccounts] = useState<Acct[]>([]);
  const [search, setSearch] = useState("");
  const [accountId, setAccountId] = useState("");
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
    if (!accountId) return setError("Choose the member account.");
    if (!(value > 0)) return setError("Enter an amount greater than zero.");
    if (fee < 0) return setError("Penalty can't be negative.");
    if (!note.trim()) return setError("A note is required, for example how and to whom it was paid.");
    if (proof && (!proof.type.startsWith("image/") || proof.size > 3 * 1024 * 1024)) return setError("Proof must be an image up to 3 MB.");

    setBusy(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const adminId = auth.user?.id;
      if (!adminId) throw new Error("Not signed in.");

      const dup = await supabase.from("contributions").select("id").eq("account_id", accountId).eq("post_date", postDate).neq("status", "rejected").limit(1);
      if (dup.data?.length && !window.confirm("This account already has a payment for that posting date. Post another one anyway?")) return;

      let proofUrl: string | null = null;
      if (proof) {
        const path = `${adminId}/manual-${crypto.randomUUID()}.${proof.type.split("/")[1]}`;
        const up = await supabase.storage.from("contribution-signatures").upload(path, proof);
        if (up.error) throw up.error;
        proofUrl = supabase.storage.from("contribution-signatures").getPublicUrl(path).data.publicUrl;
      }

      let penaltyId: string | null = null;
      if (fee > 0) {
        const p = await supabase.from("penalties").insert({ name: "Late contribution", amount: fee, description: `Manual posting for ${postDate}` }).select("id").single();
        if (p.error) throw p.error;
        penaltyId = p.data.id;
      }

      const { error } = await supabase.from("contributions").insert({
        account_id: accountId, amount: value, pay_date: payDate, post_date: postDate, status: "approved",
        signature_url: proofUrl, penalty_id: penaltyId, manual: true, manual_note: note.trim(), updated_by: adminId,
      });
      if (error) throw error;

      setDone(`Posted ${value.toLocaleString("en-PH", { style: "currency", currency: "PHP" })} to ${postingLabel(postDate)}.`);
      setAmount(""); setPenalty(""); setNote(""); setProof(null);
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
      <select style={field} value={accountId} onChange={(e) => setAccountId(e.target.value)} size={Math.min(6, Math.max(2, shown.length))}>
        {shown.map((a) => <option key={a.id} value={a.id}>{label(a)}</option>)}
      </select>
      <input style={field} type="number" min="0" step="0.01" placeholder="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
      <label>Date paid <input style={field} type="date" value={payDate} max={manilaDate()} onChange={(e) => setPayDate(e.target.value)} /></label>
      <label>Posting date{" "}
        <select style={field} value={postDate} onChange={(e) => setPostDate(e.target.value)}>
          {postingDates().map((d) => <option key={d} value={d}>{postingLabel(d)}</option>)}
        </select>
      </label>
      <input style={field} type="number" min="0" step="0.01" placeholder="Penalty amount (optional)" value={penalty} onChange={(e) => setPenalty(e.target.value)} />
      <input style={field} maxLength={200} placeholder="Note, e.g. Paid cash to Admin Ana, receipt #123" value={note} onChange={(e) => setNote(e.target.value)} />
      <label>Proof of payment (optional) <input type="file" accept="image/*" onChange={(e) => setProof(e.target.files?.[0] ?? null)} /></label>
      {error && <div style={{ color: "#ef4444" }}>{error}</div>}
      {done && <div style={{ color: "#16a34a" }}>{done}</div>}
      <button type="submit" disabled={busy} className="btn-secondary-sm">{busy ? "Posting..." : "Post contribution"}</button>
    </form>
  );
}
