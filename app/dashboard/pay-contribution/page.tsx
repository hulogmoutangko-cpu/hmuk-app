"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/utils/supabase/client";
import SignaturePad, { SignaturePadHandle } from "../../signature-pad";

type Account = { id: string; account_name: string };

export default function PayContributionPage() {
  const router = useRouter();
  const supabase = createClient();
  const sigRef = useRef<SignaturePadHandle>(null);

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [amount, setAmount] = useState("");
  
  // Due date is selectable, payDate is locked to today
  const [dueDate, setDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [payDate] = useState(new Date().toISOString().slice(0, 10));
  
  const [method, setMethod] = useState<"cash" | "bank_transfer">("cash");
  const [banks, setBanks] = useState<{ id: string; name: string; last4: string | null }[]>([]);
  const [bank, setBank] = useState("");
  const [reference, setReference] = useState("");
  const [proof, setProof] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    supabase.from("cash_accounts").select("id, name, last4").eq("is_active", true).order("name")
      .then(({ data }) => setBanks(data ?? []));
  }, [supabase]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadAccounts() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.push("/login");
        return;
      }

      const { data } = await supabase
        .from("coop_accounts")
        .select("id, account_name")
        .eq("profile_id", user.id)
        .order("created_at", { ascending: true });

      const fetchedAccounts = data ?? [];
      setAccounts(fetchedAccounts);
      setSelectedAccountIds(fetchedAccounts.map((a) => a.id));
      setLoadingAccounts(false);
    }
    loadAccounts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleToggleAccount(id: string) {
    setSelectedAccountIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function handleSelectAll() {
    if (selectedAccountIds.length === accounts.length) {
      setSelectedAccountIds([]);
    } else {
      setSelectedAccountIds(accounts.map((a) => a.id));
    }
  }

  // --- Penalty Calculation Logic ---
  const parsedAmount = Number(amount) || 0;
  let isLate = false;

  if (dueDate && payDate) {
    const tDate = new Date(dueDate);
    const aDate = new Date(payDate);
    tDate.setHours(0, 0, 0, 0);
    aDate.setHours(0, 0, 0, 0);

    // Add 4 days grace period to the due date
    const graceEnd = new Date(tDate);
    graceEnd.setDate(graceEnd.getDate() + 4);

    // Check if late
    if (aDate > graceEnd) {
      isLate = true;
    }
  }

  const penaltyPerAccount = isLate ? parsedAmount * 0.10 : 0; // 10% Penalty
  const totalPerAccount = parsedAmount + penaltyPerAccount;
  const calculatedTotal = totalPerAccount * selectedAccountIds.length;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (selectedAccountIds.length === 0) {
      setError("Please select at least one account to pay contributions.");
      return;
    }
    if (!parsedAmount || parsedAmount <= 0) {
      setError("Please enter a valid contribution amount.");
      return;
    }
    if (method === "bank_transfer") {
      if (!bank) { setError("Please choose the bank you paid to."); return; }
      if (!reference.trim() && !proof) { setError("Please enter the reference number or upload a screenshot."); return; }
      if (proof && (!proof.type.startsWith("image/") || proof.size > 3 * 1024 * 1024)) { setError("Screenshot must be an image up to 3 MB."); return; }
    }
    if (!sigRef.current || sigRef.current.isEmpty()) {
      setError("Please provide your signature to confirm this payment.");
      return;
    }

    setLoading(true);

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      router.push("/login");
      return;
    }

    try {
      // 1. Upload signature image
      const blob = await sigRef.current.getBlob();
      if (!blob) throw new Error("Could not capture signature.");

      const path = `${user.id}/contribution-${Date.now()}.png`;

      const { error: uploadError } = await supabase.storage
        .from("contribution-signatures")
        .upload(path, blob, { contentType: "image/png" });

      if (uploadError) throw uploadError;

      const {
        data: { publicUrl },
      } = supabase.storage.from("contribution-signatures").getPublicUrl(path);

      // 2. Loop through each selected account and call the updated RPC function
      let proofUrl: string | null = null;
      if (method === "bank_transfer" && proof) {
        const proofPath = `${user.id}/proof-${crypto.randomUUID()}.${proof.type.split("/")[1]}`;
        const { error: proofError } = await supabase.storage.from("contribution-signatures").upload(proofPath, proof);
        if (proofError) throw proofError;
        proofUrl = supabase.storage.from("contribution-signatures").getPublicUrl(proofPath).data.publicUrl;
      }

      for (const accId of selectedAccountIds) {
        const { error: rpcError } = await supabase.rpc("submit_contribution_with_payment", {
          p_account_id: accId,
          p_amount: parsedAmount,
          p_due_date: dueDate,        // Saved to track payment targets
          p_pay_date: payDate,
          p_signature_url: publicUrl,
          p_penalty_amount: isLate ? penaltyPerAccount : 0,
          p_method: method,
          p_bank: method === "bank_transfer" ? bank : null,
          p_reference: method === "bank_transfer" ? reference.trim() : null,
          p_proof_url: proofUrl,
        });

        if (rpcError) throw rpcError;
      }

      router.push("/dashboard");
      router.refresh();
    } catch (err: any) {
      setError(err.message ?? "Something went wrong.");
      setLoading(false);
    }
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px 16px",
        background: "var(--bg-main)",
      }}
    >
      <div
        style={{
          background: "var(--bg-card)",
          border: "1px solid var(--border-color)",
          borderRadius: 16,
          padding: 28,
          maxWidth: 480,
          width: "100%",
          boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.12)",
        }}
      >
        <Link
          href="/dashboard"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: 13,
            fontWeight: 600,
            color: "var(--text-sub)",
            textDecoration: "none",
            marginBottom: 20,
          }}
        >
          ← Back to Dashboard
        </Link>

        <div style={{ marginBottom: 20 }}>
          <h1 style={{ fontSize: 22, fontWeight: 800, margin: "0 0 4px" }}>
            Pay Contribution
          </h1>
          <p style={{ margin: 0, color: "var(--text-sub)", fontSize: 13 }}>
            Submitted payments are queued for admin review and posting.
          </p>
        </div>

        {error && (
          <div
            style={{
              background: "rgba(239, 68, 68, 0.1)",
              border: "1px solid rgba(239, 68, 68, 0.3)",
              color: "#ef4444",
              padding: "10px 14px",
              borderRadius: 8,
              fontSize: 13,
              marginBottom: 18,
            }}
          >
            {error}
          </div>
        )}

        {loadingAccounts ? (
          <p style={{ color: "var(--text-sub)", fontSize: 14 }}>
            Loading your co-op accounts...
          </p>
        ) : accounts.length === 0 ? (
          <p style={{ color: "var(--text-sub)", fontSize: 14 }}>
            You don't have any registered accounts yet.{" "}
            <Link
              href="/dashboard/new-account"
              style={{ color: "var(--text-main)", fontWeight: 600 }}
            >
              Create one first
            </Link>
            .
          </p>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: "grid", gap: 16 }}>
            {/* Account Selection */}
            <div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 8,
                }}
              >
                <label
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: "var(--text-sub)",
                  }}
                >
                  Target Accounts
                </label>
                <button
                  type="button"
                  onClick={handleSelectAll}
                  style={{
                    background: "none",
                    border: "none",
                    color: "var(--text-main)",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                    padding: 0,
                  }}
                >
                  {selectedAccountIds.length === accounts.length
                    ? "Deselect All"
                    : "Select All"}
                </button>
              </div>

              <div
                style={{
                  display: "grid",
                  gap: 8,
                  maxHeight: 180,
                  overflowY: "auto",
                  padding: 10,
                  background: "var(--bg-card-hover)",
                  border: "1px solid var(--border-color)",
                  borderRadius: 8,
                }}
              >
                {accounts.map((acc) => {
                  const isChecked = selectedAccountIds.includes(acc.id);
                  return (
                    <label
                      key={acc.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        fontSize: 13.5,
                        fontWeight: 500,
                        cursor: "pointer",
                        userSelect: "none",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => handleToggleAccount(acc.id)}
                        style={{
                          width: 16,
                          height: 16,
                          accentColor: "var(--text-main)",
                          cursor: "pointer",
                        }}
                      />
                      <span>{acc.account_name}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Amount Input */}
            <div>
              <label
                htmlFor="amount"
                style={{
                  display: "block",
                  fontSize: 12,
                  fontWeight: 600,
                  color: "var(--text-sub)",
                  marginBottom: 6,
                }}
              >
                Base Amount Per Account (₱)
              </label>
              <input
                id="amount"
                type="number"
                min="1"
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                style={{
                  width: "100%",
                  padding: "10px 12px",
                  borderRadius: 8,
                  border: "1px solid var(--border-color)",
                  background: "var(--bg-card-hover)",
                  color: "var(--text-main)",
                  fontSize: 14,
                  outline: "none",
                  boxSizing: "border-box"
                }}
              />
            </div>

            {/* Dates */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <label
                  htmlFor="dueDate"
                  style={{
                    display: "block",
                    fontSize: 12,
                    fontWeight: 600,
                    color: "var(--text-sub)",
                    marginBottom: 6,
                  }}
                >
                  Contribution Due Date
                </label>
                <input
                  id="dueDate"
                  type="date"
                  required
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "10px 12px",
                    borderRadius: 8,
                    border: "1px solid var(--border-color)",
                    background: "var(--bg-card-hover)",
                    color: "var(--text-main)",
                    fontSize: 14,
                    outline: "none",
                    boxSizing: "border-box"
                  }}
                />
              </div>

              <div>
                <label
                  htmlFor="payDate"
                  style={{
                    display: "block",
                    fontSize: 12,
                    fontWeight: 600,
                    color: "var(--text-sub)",
                    marginBottom: 6,
                  }}
                >
                  Actual Payment Date
                </label>
                <input
                  id="payDate"
                  type="date"
                  required
                  value={payDate}
                  readOnly
                  disabled
                  style={{
                    width: "100%",
                    padding: "10px 12px",
                    borderRadius: 8,
                    border: "1px solid var(--border-color)",
                    background: "var(--bg-main)",
                    color: "var(--text-sub)",
                    fontSize: 14,
                    outline: "none",
                    boxSizing: "border-box",
                    cursor: "not-allowed",
                    opacity: 0.8
                  }}
                />
              </div>
            </div>

            {/* Warning Card */}
            {isLate && parsedAmount > 0 && (
              <div
                style={{
                  background: "rgba(245, 158, 11, 0.1)",
                  border: "1px dashed rgba(245, 158, 11, 0.4)",
                  padding: "10px 14px",
                  borderRadius: 8,
                  fontSize: 13,
                  color: "#d97706",
                }}
              >
                <strong>Late Payment Detected:</strong> The payment date exceeds the 4-day grace period. A 10% penalty (₱{penaltyPerAccount.toFixed(2)}) will be recorded in the penalties table.
              </div>
            )}

            {/* Totals */}
            {selectedAccountIds.length > 0 && Number(amount) > 0 && (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                  background: "rgba(16, 185, 129, 0.08)",
                  border: "1px dashed rgba(16, 185, 129, 0.3)",
                  padding: "12px 14px",
                  borderRadius: 8,
                  fontSize: 13,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", color: "var(--text-sub)" }}>
                  <span>Base Total:</span>
                  <span>₱{(parsedAmount * selectedAccountIds.length).toFixed(2)}</span>
                </div>
                {isLate && (
                  <div style={{ display: "flex", justifyContent: "space-between", color: "#d97706" }}>
                    <span>Penalty Total (10%):</span>
                    <span>+ ₱{(penaltyPerAccount * selectedAccountIds.length).toFixed(2)}</span>
                  </div>
                )}
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4, paddingTop: 8, borderTop: "1px solid rgba(16, 185, 129, 0.2)" }}>
                  <span style={{ color: "var(--text-sub)", fontWeight: 600 }}>
                    Final Payment ({selectedAccountIds.length} account{selectedAccountIds.length > 1 ? "s" : ""}):
                  </span>
                  <strong style={{ fontSize: 15, color: "#10b981" }}>
                    ₱
                    {calculatedTotal.toLocaleString("en-PH", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </strong>
                </div>
              </div>
            )}

            {/* Payment type */}
            <div style={{ display: "grid", gap: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-sub)" }}>Payment Type</div>
              <div style={{ display: "flex", gap: 8 }}>
                {([["cash", "Cash"], ["bank_transfer", "Bank Transfer"]] as const).map(([v, l]) => (
                  <button key={v} type="button" onClick={() => setMethod(v)}
                    style={{ flex: 1, padding: 10, borderRadius: 8, fontWeight: 700, fontSize: 14, cursor: "pointer",
                      border: `1px solid ${method === v ? "var(--primary, #4f46e5)" : "var(--border-color)"}`,
                      background: method === v ? "var(--primary-light, #eef2ff)" : "transparent", color: "inherit" }}>
                    {l}
                  </button>
                ))}
              </div>
              {method === "bank_transfer" && (
                <>
                  <select value={bank} onChange={(e) => setBank(e.target.value)}
                    style={{ padding: "10px 12px", borderRadius: 8, border: "1px solid var(--border-color)", background: "var(--bg-card)", color: "inherit", fontSize: 14 }}>
                    <option value="">Select the bank you paid to...</option>
                    {banks.map((b) => <option key={b.id} value={`${b.name}${b.last4 ? ` ····${b.last4}` : ""}`}>{b.name}{b.last4 ? ` ····${b.last4}` : ""}</option>)}
                  </select>
                  <input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={60} placeholder="Reference number"
                    style={{ padding: "10px 12px", borderRadius: 8, border: "1px solid var(--border-color)", background: "var(--bg-card)", color: "inherit", fontSize: 14 }} />
                  <label style={{ fontSize: 12, color: "var(--text-sub)" }}>
                    Or upload a screenshot of your transfer{" "}
                    <input type="file" accept="image/*" onChange={(e) => setProof(e.target.files?.[0] ?? null)} />
                  </label>
                </>
              )}
            </div>

            {/* Signature Area */}
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: 12,
                  fontWeight: 600,
                  color: "var(--text-sub)",
                  marginBottom: 6,
                }}
              >
                Member Signature
              </label>
              <div
                style={{
                  border: "1px solid var(--border-color)",
                  borderRadius: 8,
                  overflow: "hidden",
                  background: "#ffffff",
                }}
              >
                <SignaturePad ref={sigRef} width={420} height={140} />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-approve-sm"
              style={{
                width: "100%",
                padding: "12px 0",
                fontSize: 14,
                fontWeight: 600,
                marginTop: 4,
                height: 44,
                cursor: loading ? "not-allowed" : "pointer"
              }}
            >
              {loading
                ? "Submitting Payment..."
                : `Submit Payment for ${selectedAccountIds.length} Account${
                    selectedAccountIds.length > 1 ? "s" : ""
                  }`}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}