"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import AdminNav from "../admin-nav";

type Member = { id: string; first_name: string | null; last_name: string | null; email: string | null };
type Account = { id: string; profile_id: string; account_name: string; created_at: string };
type Contribution = { account_id: string; pay_date: string; due_date?: string | null; status: string };

const thisMonth = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" }).slice(0, 7);

export default function MonitoringPage() {
  const [supabase] = useState(() => createClient());
  const [period, setPeriod] = useState(thisMonth);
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

  // A payment counts for its due date month (or payment date if there is no due date)
  const inPeriod = payments.filter((c) => (c.due_date || c.pay_date).slice(0, 7) === period);
  const approved = new Set(inPeriod.filter((c) => c.status === "approved").map((c) => c.account_id));
  const pending = new Set(inPeriod.filter((c) => c.status === "pending").map((c) => c.account_id));

  const rows = members
    .map((m) => {
      const own = accounts.filter((a) => a.profile_id === m.id);
      // Accounts opened after the selected month do not owe for it
      const due = own.filter(
        (a) => new Date(a.created_at).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" }).slice(0, 7) <= period
      );
      return {
        id: m.id,
        name: [m.first_name, m.last_name].filter(Boolean).join(" ") || m.email || "Unnamed Member",
        total: own.length,
        paid: due.filter((a) => approved.has(a.id)).length,
        pending: due.filter((a) => !approved.has(a.id) && pending.has(a.id)).length,
        unpaid: due.filter((a) => !approved.has(a.id) && !pending.has(a.id)).map((a) => a.account_name),
      };
    })
    .filter((r) => r.total > 0)
    .sort((a, b) => b.unpaid.length - a.unpaid.length || a.name.localeCompare(b.name));

  const shown = unpaidOnly ? rows.filter((r) => r.unpaid.length > 0) : rows;
  const unpaidCount = rows.reduce((n, r) => n + r.unpaid.length, 0);

  return (
    <div>
      <AdminNav />
      <div className="dashboard-container">
        <h1 style={{ fontSize: 24, fontWeight: 800, margin: "4px 0" }}>Contribution Monitoring</h1>
        <p style={{ color: "var(--text-sub)", fontSize: 13 }}>
          {rows.length} members · {accounts.length} accounts · {unpaidCount} unpaid for this period
        </p>

        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 16, fontSize: 13 }}>
          <label>
            Period:{" "}
            <input type="month" value={period} onChange={(e) => setPeriod(e.target.value || thisMonth())} />
          </label>
          <label>
            <input type="checkbox" checked={unpaidOnly} onChange={(e) => setUnpaidOnly(e.target.checked)} />{" "}
            Show unpaid only
          </label>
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
                  <th>Member</th><th>Accounts</th><th>Paid</th><th>Pending</th><th>Unpaid Accounts</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id}>
                    <td style={{ fontWeight: 600 }}>{r.name}</td>
                    <td>{r.total}</td>
                    <td>{r.paid}</td>
                    <td>{r.pending}</td>
                    <td style={{ color: r.unpaid.length ? "#ef4444" : "var(--text-sub)" }}>
                      {r.unpaid.join(", ") || "None"}
                    </td>
                  </tr>
                ))}
                {shown.length === 0 && (
                  <tr><td colSpan={5}>No members to show.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
