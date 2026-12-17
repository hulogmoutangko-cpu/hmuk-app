"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import AdminNav from "../admin-nav";
import { manilaDate, cutoffFor, postingDates, postingLabel } from "@/utils/posting";

type Member = { id: string; first_name: string | null; last_name: string | null; email: string | null };
type Account = { id: string; profile_id: string; account_name: string; created_at: string };
type Contribution = { account_id: string; pay_date: string; due_date?: string | null; status: string; post_date?: string | null };

export default function MonitoringPage() {
  const [supabase] = useState(() => createClient());
  const [unpaidOnly, setUnpaidOnly] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [payments, setPayments] = useState<Contribution[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Supabase returns at most 1000 rows per request, so read in pages
    async function all<T>(table: string, columns: string): Promise<T[]> {
      const out: T[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from(table).select(columns).order("id").range(from, from + 999);
        if (error) throw error;
        out.push(...(data as unknown as T[]));
        if (data.length < 1000) return out;
      }
    }
    Promise.all([
      all<Member>("profiles", "id, first_name, last_name, email"),
      all<Account>("coop_accounts", "id, profile_id, account_name, created_at"),
      all<Contribution>("contributions", "*"),
    ])
      .then(([m, a, c]) => { setMembers(m); setAccounts(a); setPayments(c); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [supabase]);

  const dates = postingDates();
  const today = manilaDate();

  // "account|posting date" -> status (approved wins over pending)
  const status = new Map<string, string>();
  for (const c of payments) {
    if (c.status === "rejected") continue;
    const key = `${c.account_id}|${cutoffFor(c.post_date || c.due_date || c.pay_date)}`;
    if (status.get(key) !== "approved") status.set(key, c.status);
  }

  const rows = accounts
    .map((a) => {
      const m = members.find((x) => x.id === a.profile_id);
      const opened = manilaDate(new Date(a.created_at));
      const cells = dates.map((d) => {
        const s = status.get(`${a.id}|${d}`);
        if (s === "approved") return "paid";
        if (s === "pending") return "pending";
        // Not owed if the account opened later; not yet unpaid until the date passes
        return opened <= d && d < today ? "unpaid" : "none";
      });
      return {
        id: a.id,
        name: [m?.first_name, m?.last_name].filter(Boolean).join(" ") || m?.email || "Unnamed Member",
        account: a.account_name,
        count: accounts.filter((x) => x.profile_id === a.profile_id).length,
        cells,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.account.localeCompare(b.account));

  const shown = unpaidOnly ? rows.filter((r) => r.cells.includes("unpaid")) : rows;
  const unpaidCount = rows.reduce((n, r) => n + r.cells.filter((x) => x === "unpaid").length, 0);
  const marks: Record<string, [string, string]> = {
    paid: ["✓", "#16a34a"], pending: ["●", "#d97706"], unpaid: ["✗", "#ef4444"], none: ["", "inherit"],
  };
  const sticky = { position: "sticky", left: 0, background: "var(--bg-card)", whiteSpace: "nowrap" } as const;

  return (
    <div>
      <AdminNav />
      <div className="dashboard-container">
        <h1 style={{ fontSize: 24, fontWeight: 800, margin: "4px 0" }}>Contribution Monitoring</h1>
        <p style={{ color: "var(--text-sub)", fontSize: 13 }}>
          {new Set(accounts.map((a) => a.profile_id)).size} members · {accounts.length} accounts · {unpaidCount} missed payments
        </p>

        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 16, fontSize: 13 }}>
          <label>
            <input type="checkbox" checked={unpaidOnly} onChange={(e) => setUnpaidOnly(e.target.checked)} />{" "}
            Show unpaid only
          </label>
          <span>✓ Paid · ● Pending · ✗ Unpaid · blank = not yet due</span>
        </div>

        {error ? (
          <p style={{ color: "#ef4444" }}>{error}</p>
        ) : loading ? (
          <p>Loading...</p>
        ) : (
          <div className="table-wrapper">
            <table className="table">
              <thead>
                <tr>
                  <th style={sticky}>Member / Account</th>
                  {dates.map((d) => (
                    <th key={d} style={{ textAlign: "center", whiteSpace: "nowrap" }}>
                      {postingLabel(d).replace(/, /, " ’").replace("’20", "’")}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id}>
                    <td style={sticky}>
                      <strong>{r.name}</strong> ({r.count})
                      <div style={{ fontSize: 12, color: "var(--text-sub)" }}>{r.account}</div>
                    </td>
                    {r.cells.map((cell, i) => (
                      <td key={dates[i]} title={cell} style={{ textAlign: "center", fontWeight: 800, color: marks[cell][1] }}>
                        {marks[cell][0]}
                      </td>
                    ))}
                  </tr>
                ))}
                {shown.length === 0 && (
                  <tr><td colSpan={dates.length + 1}>No accounts to show.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
