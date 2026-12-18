"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import AdminNav from "../admin-nav";

type Acct = "cash" | "bank";
type Entry = {
  id: string; created_at: string; created_by: string; kind: string;
  from_account: Acct | null; to_account: Acct | null; amount: number; note: string; reversed_of: string | null;
};

const NAME: Record<Acct, string> = { cash: "Cash on Hand", bank: "Cash in Bank" };
const ACTIONS = {
  deposit: { label: "Deposit to bank (cash → bank)", kind: "transfer", from: "cash", to: "bank" },
  withdraw: { label: "Withdraw from bank (bank → cash)", kind: "transfer", from: "bank", to: "cash" },
  adj_in_cash: { label: "Other money received, not in the system (cash)", kind: "adjustment", from: null, to: "cash" },
  adj_in_bank: { label: "Other money received, not in the system (bank)", kind: "adjustment", from: null, to: "bank" },
  adj_out_cash: { label: "Expense or payout, not in the system (cash)", kind: "adjustment", from: "cash", to: null },
  adj_out_bank: { label: "Expense or payout, not in the system (bank)", kind: "adjustment", from: "bank", to: null },
} as const;
type ActionKey = keyof typeof ACTIONS;
type Count = { id: string; created_at: string; created_by: string; counted_cash: number; counted_bank: number; expected_cash: number; expected_bank: number; note: string | null };

const peso = (n: number) => `₱${n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function CashPage() {
  const [supabase] = useState(() => createClient());
  const [entries, setEntries] = useState<Entry[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [action, setAction] = useState<ActionKey>("deposit");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [system, setSystem] = useState<{ item: string; amount: number }[]>([]);
  const [counts, setCounts] = useState<Count[]>([]);
  const [cCash, setCCash] = useState("");
  const [cBank, setCBank] = useState("");
  const [cNote, setCNote] = useState("");

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("cash_ledger").select("*").order("created_at", { ascending: false });
    if (error) return setError(error.message);
    const list = data as Entry[];
    setEntries(list);
    const sys = await supabase.rpc("system_cash");
    if (sys.error) return setError(sys.error.message);
    setSystem(sys.data.map((r: { item: string; amount: number }) => ({ item: r.item, amount: Number(r.amount) })));
    const cnt = await supabase.from("cash_counts").select("*").order("created_at", { ascending: false }).limit(10);
    const countList = (cnt.data ?? []) as Count[];
    setCounts(countList);
    const ids = Array.from(new Set([...list, ...countList].map((e) => e.created_by)));
    if (ids.length) {
      const { data: p } = await supabase.from("profiles").select("id, first_name, last_name, email").in("id", ids);
      setNames(Object.fromEntries((p ?? []).map((x) => [x.id, [x.first_name, x.last_name].filter(Boolean).join(" ") || x.email || "Admin"])));
    }
  }, [supabase]);

  useEffect(() => { load(); }, [load]);

  // System total plus non-system adjustments is what the coop should hold in all
  const systemTotal = system.reduce((n, r) => n + r.amount, 0);
  const adjustments = entries.reduce((n, e) => n + (!e.from_account ? Number(e.amount) : !e.to_account ? -Number(e.amount) : 0), 0);
  const total = systemTotal + adjustments;
  const bankBalance = entries.reduce((n, e) => n + (e.to_account === "bank" ? Number(e.amount) : 0) - (e.from_account === "bank" ? Number(e.amount) : 0), 0);
  const balance = (a: Acct) => (a === "bank" ? bankBalance : total - bankBalance);
  const reversed = new Set(entries.map((e) => e.reversed_of).filter(Boolean));

  async function record(row: Partial<Entry>) {
    setBusy(true);
    setError("");
    const { error } = await supabase.from("cash_ledger").insert(row);
    if (error) setError(error.message);
    setBusy(false);
    return !error;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const value = Math.round(Number(amount) * 100) / 100;
    if (!(value > 0)) return setError("Enter an amount greater than zero.");
    if (!note.trim()) return setError("A note is required so everyone knows what this was for.");
    const a = ACTIONS[action];
    if (await record({ kind: a.kind, from_account: a.from, to_account: a.to, amount: value, note: note.trim() })) {
      setAmount("");
      setNote("");
      await load();
    }
  }

  async function saveCount() {
    setBusy(true);
    setError("");
    const { error } = await supabase.from("cash_counts").insert({
      counted_cash: Number(cCash), counted_bank: Number(cBank),
      expected_cash: Math.round(balance("cash") * 100) / 100, expected_bank: Math.round(balance("bank") * 100) / 100,
      note: cNote.trim() || null,
    });
    if (error) setError(error.message);
    else { setCCash(""); setCBank(""); setCNote(""); await load(); }
    setBusy(false);
  }

  async function reverse(en: Entry) {
    const reason = window.prompt("Reason for reversing this entry (required):");
    if (!reason?.trim()) return;
    if (await record({ kind: "reversal", from_account: en.to_account, to_account: en.from_account, amount: en.amount, note: reason.trim(), reversed_of: en.id })) await load();
  }

  const box = { border: "1px solid var(--border-color, #e5e7eb)", borderRadius: 12, background: "var(--bg-card, #fff)", padding: 16 } as const;
  const field = { padding: "9px 12px", borderRadius: 8, border: "1px solid var(--border-color, #e5e7eb)", background: "var(--bg-card, #fff)", color: "inherit", font: "inherit", fontSize: 13 } as const;

  return (
    <div>
      <AdminNav />
      <div className="dashboard-container">
        <h1 style={{ fontSize: 24, fontWeight: 800, margin: "4px 0" }}>Cash Monitoring</h1>
        <p style={{ color: "var(--text-sub)", fontSize: 13 }}>The total always comes from the system (contributions, penalties, loan payments, loans released and withdrawals). You only record where the money is held. Entries can't be edited or deleted, only reversed.</p>

        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
          {([["Cash on Hand", balance("cash"), "#16a34a"], ["Cash in Bank", balance("bank"), "#2563eb"], ["Total (matches system)", total, "#7c3aed"]] as const).map(([l, v, c]) => (
            <div key={l} style={{ ...box, borderTop: `3px solid ${c}`, minWidth: 190 }}>
              <div style={{ fontSize: 12, color: "var(--text-sub)" }}>{l}</div>
              <div style={{ fontSize: 24, fontWeight: 800, color: c }}>{peso(v)}</div>
            </div>
          ))}
        </div>

        <form onSubmit={submit} style={{ ...box, display: "grid", gap: 10, maxWidth: 520, marginBottom: 20 }}>
          <strong>Record a movement</strong>
          <select style={field} value={action} onChange={(e) => setAction(e.target.value as ActionKey)}>
            {(Object.keys(ACTIONS) as ActionKey[]).map((k) => <option key={k} value={k}>{ACTIONS[k].label}</option>)}
          </select>
          <input style={field} type="number" min="0" step="0.01" placeholder="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <input style={field} maxLength={200} placeholder="Note (what is this for?)" value={note} onChange={(e) => setNote(e.target.value)} />
          {error && <div style={{ color: "#ef4444", fontSize: 13 }}>{error}</div>}
          <button type="submit" disabled={busy} className="btn-secondary-sm">{busy ? "Saving..." : "Save entry"}</button>
        </form>

        <div style={{ ...box, marginBottom: 20, maxWidth: 520, fontSize: 13 }}>
          <strong>How the total is made up</strong>
          {system.map((r) => (
            <div key={r.item} style={{ display: "flex", justifyContent: "space-between", padding: "4px 0" }}>
              <span>{r.item}</span><span>{peso(r.amount)}</span>
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0" }}>
            <span>Other adjustments (recorded below)</span><span>{peso(adjustments)}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0 0", borderTop: "1px solid var(--border-color, #e5e7eb)", fontWeight: 800 }}>
            <span>Total</span><span>{peso(total)}</span>
          </div>
        </div>

        <div style={{ ...box, marginBottom: 20, maxWidth: 520, display: "grid", gap: 10, fontSize: 13 }}>
          <strong>Verify actual count</strong>
          <input style={field} type="number" step="0.01" placeholder="Cash actually counted" value={cCash} onChange={(e) => setCCash(e.target.value)} />
          <input style={field} type="number" step="0.01" placeholder="Bank balance per statement" value={cBank} onChange={(e) => setCBank(e.target.value)} />
          <input style={field} maxLength={200} placeholder="Note (optional)" value={cNote} onChange={(e) => setCNote(e.target.value)} />
          <button type="button" className="btn-secondary-sm" disabled={busy || cCash === "" || cBank === ""} onClick={saveCount}>Save count</button>
          {counts.map((c) => {
            const dc = Number(c.counted_cash) - Number(c.expected_cash);
            const db = Number(c.counted_bank) - Number(c.expected_bank);
            const ok = Math.abs(dc) < 0.005 && Math.abs(db) < 0.005;
            return (
              <div key={c.id} style={{ borderTop: "1px solid var(--border-color, #e5e7eb)", paddingTop: 8, color: ok ? "#16a34a" : "#ef4444" }}>
                {new Date(c.created_at).toLocaleDateString("en-US", { timeZone: "Asia/Manila", dateStyle: "medium" })} · {names[c.created_by] ?? "Admin"}:{" "}
                {ok ? "Balanced" : `Cash ${dc >= 0 ? "over" : "short"} ${peso(Math.abs(dc))}, Bank ${db >= 0 ? "over" : "short"} ${peso(Math.abs(db))}`}
                {c.note ? ` · ${c.note}` : ""}
              </div>
            );
          })}
        </div>

        <div style={{ overflow: "auto", maxHeight: "60vh", ...box, padding: 0 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: "left", position: "sticky", top: 0, background: "var(--bg-card, #fff)" }}>
                {["Date", "Movement", "Amount", "By", "Note", ""].map((h) => <th key={h} style={{ padding: "10px 12px" }}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {entries.map((en) => (
                <tr key={en.id} style={{ borderTop: "1px solid var(--border-color, #e5e7eb)", opacity: reversed.has(en.id) ? 0.5 : 1 }}>
                  <td style={{ padding: "10px 12px", whiteSpace: "nowrap" }}>
                    {new Date(en.created_at).toLocaleString("en-US", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" })}
                  </td>
                  <td style={{ padding: "10px 12px" }}>
                    {en.from_account ? NAME[en.from_account] : "Outside"} → {en.to_account ? NAME[en.to_account] : "Outside"}
                    <div style={{ fontSize: 11, color: "var(--text-sub)" }}>
                      {en.kind.replace("_", " ")}{reversed.has(en.id) ? " · reversed" : ""}
                    </div>
                  </td>
                  <td style={{ padding: "10px 12px", fontWeight: 700 }}>{peso(Number(en.amount))}</td>
                  <td style={{ padding: "10px 12px" }}>{names[en.created_by] ?? "Admin"}</td>
                  <td style={{ padding: "10px 12px", overflowWrap: "anywhere" }}>{en.note}</td>
                  <td style={{ padding: "10px 12px" }}>
                    {en.kind !== "reversal" && !reversed.has(en.id) && (
                      <button type="button" className="btn-secondary-sm" onClick={() => reverse(en)}>Reverse</button>
                    )}
                  </td>
                </tr>
              ))}
              {entries.length === 0 && <tr><td colSpan={6} style={{ padding: 16 }}>No entries yet. All the money starts as Cash on Hand until you record a deposit.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
