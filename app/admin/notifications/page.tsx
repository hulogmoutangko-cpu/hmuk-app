"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/utils/supabase/client";
import AdminNav from "../admin-nav";
import NotificationHistory from "./history";

interface Profile {
  id: string;
  email: string;
  first_name?: string;
  last_name?: string;
  role?: string;
}

type TargetType = "all" | "selected";
type NotificationType = "info" | "warning" | "update";

const MAX_TITLE_LENGTH = 80;
const MAX_MESSAGE_LENGTH = 500;

const navItems = [
  { label: "Dashboard", href: "/admin", icon: "⌂" },
  { label: "Contributions", href: "/admin/contributions", icon: "◈" },
  { label: "Database", href: "/admin/database", icon: "▦" },
  { label: "Invites", href: "/admin/invites", icon: "✉" },
  { label: "Loan Payments", href: "/admin/loan-payments", icon: "₱" },
  { label: "Loans", href: "/admin/loans", icon: "▤" },
  { label: "Members", href: "/admin/members", icon: "♙" },
  { label: "Notifications", href: "/admin/notifications", icon: "♢" },
  { label: "Settings", href: "/admin/settings", icon: "⚙" },
];

const notificationTypes: {
  value: NotificationType;
  label: string;
  description: string;
  icon: string;
}[] = [
  {
    value: "info",
    label: "Information",
    description: "General announcements and updates",
    icon: "i",
  },
  {
    value: "warning",
    label: "Alert",
    description: "Important notices requiring attention",
    icon: "!",
  },
  {
    value: "update",
    label: "System Update",
    description: "Changes, maintenance, or new features",
    icon: "↻",
  },
];

const presetTemplates = [
  {
    label: "Contribution Reminder",
    type: "warning" as NotificationType,
    title: "Semi-Monthly Contribution Due",
    message: "Friendly reminder to settle your co-op contribution for this period to keep your account active and in good standing.",
  },
  {
    label: "Loan Disbursement",
    type: "info" as NotificationType,
    title: "Loan Successfully Disbursed",
    message: "Your loan application has been approved and successfully processed. Please check your co-op account details.",
  },
  {
    label: "System Maintenance",
    type: "update" as NotificationType,
    title: "Scheduled System Maintenance",
    message: "Our platform will undergo brief scheduled maintenance to improve performance. Thank you for your patience.",
  },
];

export default function AdminNotificationsPage() {
  const supabase = createClient();

  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [targetType, setTargetType] = useState<TargetType>("all");
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");

  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [type, setType] = useState<NotificationType>("info");

  const [loading, setLoading] = useState(false);
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState("");

  useEffect(() => {
    if (!image) return setPreview("");
    const url = URL.createObjectURL(image);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  function pickImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    if (file && (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024)) {
      e.target.value = "";
      setStatus({ type: "error", message: "Use a JPG, PNG or WEBP image up to 2 MB." });
      return setImage(null);
    }
    setStatus(null);
    setImage(file);
  }
  const [status, setStatus] = useState<
    | {
        type: "success" | "error" | "warning";
        message: string;
      }
    | null
  >(null);

  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    async function fetchProfiles() {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, email, first_name, last_name, role")
        .neq("role", "admin")
        .order("first_name", { ascending: true });

      if (error) {
        console.error("Error fetching profiles:", error.message);
        setStatus({
          type: "error",
          message: "Unable to load member profiles.",
        });
        return;
      }

      if (data) {
        setProfiles(data);
      }
    }

    fetchProfiles();
  }, [supabase]);

  const filteredProfiles = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return profiles;

    return profiles.filter((profile) => {
      const name = `${profile.first_name ?? ""} ${profile.last_name ?? ""}`.trim();
      return (
        name.toLowerCase().includes(query) ||
        profile.email.toLowerCase().includes(query)
      );
    });
  }, [profiles, search]);

  const selectedType = notificationTypes.find((item) => item.value === type);

  function getDisplayName(profile: Profile) {
    const name = `${profile.first_name ?? ""} ${profile.last_name ?? ""}`.trim();
    return name || profile.email;
  }

  function handleSelectUser(userId: string) {
    setSelectedUserIds((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId]
    );
    setStatus(null);
  }

  function selectAllFiltered() {
    const filteredIds = filteredProfiles.map((profile) => profile.id);
    setSelectedUserIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
  }

  function clearSelection() {
    setSelectedUserIds([]);
  }

  function handleTargetChange(value: TargetType) {
    setTargetType(value);
    setStatus(null);
    if (value === "all") {
      setSelectedUserIds([]);
    }
  }

  function applyTemplate(template: typeof presetTemplates[0]) {
    setTitle(template.title);
    setMessage(template.message);
    setType(template.type);
    setStatus(null);
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    setStatus(null);

    const cleanTitle = title.trim();
    const cleanMessage = message.trim();

    if (!cleanTitle) {
      setStatus({ type: "error", message: "Please enter a notification title." });
      return;
    }

    if (!cleanMessage) {
      setStatus({ type: "error", message: "Please enter a notification message." });
      return;
    }

    if (targetType === "selected" && selectedUserIds.length === 0) {
      setStatus({ type: "error", message: "Please select at least one recipient." });
      return;
    }

    setLoading(true);

    try {
      let imageUrl: string | null = null;
      if (image) {
        const path = `${crypto.randomUUID()}.${image.type.split("/")[1]}`;
        const { error: uploadError } = await supabase.storage.from("notification-images").upload(path, image);
        if (uploadError) throw uploadError;
        imageUrl = supabase.storage.from("notification-images").getPublicUrl(path).data.publicUrl;
      }

      const { data: notif, error: notifErr } = await supabase
        .from("notifications")
        .insert({
          title: cleanTitle,
          message: cleanMessage,
          type,
          target_type: targetType,
          image_url: imageUrl,
        })
        .select()
        .single();

      if (notifErr || !notif) {
        throw notifErr ?? new Error("Failed to create notification.");
      }

      let recipientIds: string[] = [];
      if (targetType === "all") {
        recipientIds = profiles.map((profile) => profile.id);
      } else {
        recipientIds = selectedUserIds;
      }

      if (recipientIds.length > 0) {
        const userNotifs = recipientIds.map((userId) => ({
          notification_id: notif.id,
          user_id: userId,
          is_read: false,
        }));

        const { error: userNotifErr } = await supabase
          .from("user_notifications")
          .insert(userNotifs);

        if (userNotifErr) {
          throw userNotifErr;
        }
      }

      const pushRes = await fetch("/api/send-notification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: cleanTitle,
          message: cleanMessage,
          targetType,
          recipientIds,
          imageUrl,
        }),
      });

      const pushData = await pushRes.json().catch(() => null);

      if (!pushRes.ok) {
        setStatus({
          type: "warning",
          message: "The notification was saved, but the push notification could not be sent.",
        });
        return;
      }

      if (pushData && typeof pushData.recipients === "number" && pushData.recipients === 0) {
        setStatus({
          type: "warning",
          message: "The notification was saved, but OneSignal matched 0 push recipients.",
        });
        return;
      }

      setStatus({
        type: "success",
        message:
          targetType === "all"
            ? `Notification sent to ${profiles.length} member accounts.`
            : `Notification sent to ${selectedUserIds.length} selected member${
                selectedUserIds.length === 1 ? "" : "s"
              }.`,
      });

      setTitle("");
      setMessage("");
      setImage(null);
      setSelectedUserIds([]);
      setSearch("");
    } catch (error) {
      setStatus({
        type: "error",
        message: error instanceof Error ? error.message : "Failed to send notification.",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <style jsx global>{`
.page-header{margin-bottom:20px}
.eyebrow{font-size:11px;font-weight:700;text-transform:uppercase;color:var(--primary)}
.page-title{font-size:24px;font-weight:800;margin:4px 0}
.page-description,.card-description,.type-description,.audience-description,.recipient-email,.send-meta,.counter,.meta-label,.preview-label{font-size:12px;color:var(--text-sub)}
.workspace{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:20px;align-items:start}
.card{background:var(--bg-card);border:1px solid var(--border-color);border-radius:12px;box-shadow:var(--shadow-sm);overflow:hidden}
.card-header,.preview-header,.section,.preview-body,.send-row{padding:16px}
.card-header,.preview-header,.section{border-bottom:1px solid var(--border-color)}
.card-title,.label,.type-name,.audience-title,.recipient-name,.push-title,.meta-value{font-size:13px;font-weight:700}
.label-row,.recipient-toolbar,.selection-summary,.send-row,.meta-row,.phone-top{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px}
.audience-grid,.type-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}
.audience-grid>*,.type-grid>*,.template-chip,.small-button{background:var(--bg-card);color:var(--text-main);border:1px solid var(--border-color);border-radius:8px;padding:10px;text-align:left;cursor:pointer;font:inherit;font-size:13px}
.audience-grid>.active,.type-grid>.active,.audience-grid>.selected,.type-grid>.selected{border-color:var(--primary);background:var(--primary-light)}
.templates-scroll{display:flex;gap:8px;overflow-x:auto}
.template-chip{white-space:nowrap}
.input,.textarea,.search{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid var(--border-color);border-radius:8px;background:var(--bg-card);color:var(--text-main);font:inherit;font-size:13px}
.textarea{min-height:110px;resize:vertical}
.recipient-box{margin-top:12px}
.recipient-list{max-height:260px;overflow:auto;border:1px solid var(--border-color);border-radius:8px}
.recipient-row{display:flex;align-items:center;gap:10px;padding:8px 12px;border-bottom:1px solid var(--border-color);cursor:pointer}
.avatar,.type-icon{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:50%;background:var(--primary-light);color:var(--primary);font-weight:700}
.recipient-info{display:flex;flex-direction:column}
.send-button{background:var(--primary);color:#fff;border:0;border-radius:8px;padding:10px 20px;font-weight:700;cursor:pointer}
.send-button:disabled{opacity:.5;cursor:not-allowed}
.push-notification{border:1px solid var(--border-color);border-radius:12px;padding:12px;margin-bottom:12px;overflow-wrap:anywhere}
.push-brand{font-size:11px;color:var(--text-sub)}
.push-message{font-size:12px;margin-top:4px}
.status,.empty{padding:12px 16px;font-size:13px}
.status.success{color:#16a34a}.status.error{color:#ef4444}.status.warning{color:#d97706}
@media(max-width:900px){.workspace{grid-template-columns:1fr}}
`}</style>

      <div>
        <AdminNav />
        <div className="dashboard-container">
        <div className="content">
          <div className="page-header">
              <div>
                <div className="eyebrow">Administration</div>
                <h1 className="page-title">Send Notification</h1>
                <p className="page-description">
                  Send announcements and important updates directly to member accounts.
                </p>
              </div>
            </div>

            {status && (
              <div className={`status ${status.type}`} role="status">
                <strong>
                  {status.type === "success" ? "✓" : status.type === "warning" ? "!" : "×"}
                </strong>
                <span>{status.message}</span>
              </div>
            )}

            <form onSubmit={handleSend}>
              <div className="workspace">
                <section className="card composer">
                  <div className="card-header">
                    <h2 className="card-title">Notification Composer</h2>
                    <p className="card-description">
                      Configure the audience and message you want to send.
                    </p>
                  </div>

                  {/* Pre-message Templates Section */}
                  <div className="section">
                    <div className="label-row">
                      <label className="label">Quick Templates</label>
                      <span className="counter">Click to auto-fill</span>
                    </div>
                    <div className="templates-scroll">
                      {presetTemplates.map((template, idx) => (
                        <button
                          key={idx}
                          type="button"
                          className="template-chip"
                          onClick={() => applyTemplate(template)}
                        >
                          <span>✦</span> {template.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Audience */}
                  <div className="section">
                    <div className="label-row">
                      <label className="label">Audience</label>
                      <span className="counter">
                        {targetType === "all"
                          ? `${profiles.length} members`
                          : `${selectedUserIds.length} selected`}
                      </span>
                    </div>

                    <div className="audience-grid">
                      <button
                        type="button"
                        className={`audience-option ${
                          targetType === "all" ? "active" : ""
                        }`}
                        onClick={() => handleTargetChange("all")}
                      >
                        <div className="audience-title">All Members</div>
                        <div className="audience-description">
                          Send to all registered member subscriptions.
                        </div>
                      </button>

                      <button
                        type="button"
                        className={`audience-option ${
                          targetType === "selected" ? "active" : ""
                        }`}
                        onClick={() => handleTargetChange("selected")}
                      >
                        <div className="audience-title">Selected Members</div>
                        <div className="audience-description">
                          Choose exactly which members should receive it.
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* Recipients */}
                  {targetType === "selected" && (
                    <div className="section">
                      <div className="label-row">
                        <label className="label">Recipients</label>
                        <span className="counter">{selectedUserIds.length} selected</span>
                      </div>

                      <div className="recipient-box">
                        <div className="recipient-toolbar">
                          <input
                            className="search"
                            placeholder="Search members..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                          />
                          <button
                            type="button"
                            className="small-button"
                            onClick={selectAllFiltered}
                          >
                            Select all
                          </button>
                          <button
                            type="button"
                            className="small-button"
                            onClick={clearSelection}
                          >
                            Clear
                          </button>
                        </div>

                        <div className="recipient-list">
                          {filteredProfiles.length === 0 ? (
                            <div className="empty">No members found.</div>
                          ) : (
                            filteredProfiles.map((profile) => {
                              const selected = selectedUserIds.includes(profile.id);
                              const name = getDisplayName(profile);
                              const initials = name
                                .split(" ")
                                .map((part) => part[0])
                                .join("")
                                .slice(0, 2)
                                .toUpperCase();

                              return (
                                <label key={profile.id} className="recipient-row">
                                  <input
                                    type="checkbox"
                                    className="checkbox"
                                    checked={selected}
                                    onChange={() => handleSelectUser(profile.id)}
                                  />
                                  <div className="avatar">{initials}</div>
                                  <div className="recipient-info">
                                    <div className="recipient-name">{name}</div>
                                    <div className="recipient-email">{profile.email}</div>
                                  </div>
                                </label>
                              );
                            })
                          )}
                        </div>

                        <div className="selection-summary">
                          {selectedUserIds.length === 0
                            ? "No recipients selected"
                            : `${selectedUserIds.length} member${
                                selectedUserIds.length === 1 ? "" : "s"
                              } will receive this notification`}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Type */}
                  <div className="section">
                    <div className="label-row">
                      <label className="label">Notification Type</label>
                    </div>

                    <div className="type-grid">
                      {notificationTypes.map((notificationType) => (
                        <button
                          key={notificationType.value}
                          type="button"
                          className={`type-option ${
                            type === notificationType.value ? "active" : ""
                          }`}
                          onClick={() => setType(notificationType.value)}
                        >
                          <div className="type-icon">{notificationType.icon}</div>
                          <div className="type-name">{notificationType.label}</div>
                          <div className="type-description">
                            {notificationType.description}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Title */}
                  <div className="section">
                    <div className="label-row">
                      <label htmlFor="notification-title" className="label">
                        Title
                      </label>
                      <span className="counter">
                        {title.length}/{MAX_TITLE_LENGTH}
                      </span>
                    </div>

                    <input
                      id="notification-title"
                      className="input"
                      type="text"
                      required
                      maxLength={MAX_TITLE_LENGTH}
                      placeholder="e.g. Scheduled Maintenance Update"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </div>

                  {/* Message */}
                  <div className="section">
                    <div className="label-row">
                      <label htmlFor="notification-message" className="label">
                        Message
                      </label>
                      <span className="counter">
                        {message.length}/{MAX_MESSAGE_LENGTH}
                      </span>
                    </div>

                    <textarea
                      id="notification-message"
                      className="textarea"
                      required
                      maxLength={MAX_MESSAGE_LENGTH}
                      placeholder="Write your notification message..."
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                    />
                  </div>

                  <div style={{ padding: 16, fontSize: 13 }}>
                    <div className="label">Image (optional, up to 2 MB)</div>
                    {image ? (
                      <button type="button" className="small-button" onClick={() => setImage(null)}>
                        Remove {image.name}
                      </button>
                    ) : (
                      <input type="file" accept="image/jpeg,image/png,image/webp" onChange={pickImage} />
                    )}
                  </div>

                  {/* Send */}
                  <div className="send-row">
                    <div className="send-meta">
                      {targetType === "all"
                        ? `This will notify ${profiles.length} member accounts.`
                        : `${selectedUserIds.length} selected recipient${
                            selectedUserIds.length === 1 ? "" : "s"
                          }.`}
                      <br />
                      Push delivery will be handled by OneSignal.
                    </div>

                    <button
                      className="send-button"
                      type="submit"
                      disabled={
                        loading ||
                        (targetType === "selected" && selectedUserIds.length === 0)
                      }
                    >
                      {loading ? "Sending..." : "Send Notification →"}
                    </button>
                  </div>
                </section>

                {/* Preview */}
                <aside className="card preview-card">
                  <div className="preview-header">
                    <div className="preview-label">Live Preview</div>
                    <h2 className="card-title" style={{ marginTop: 6 }}>
                      Push notification
                    </h2>
                  </div>

                  <div className="preview-body">
                    <div className="phone">
                      <div className="phone-top">
                        <span>HMUK</span>
                        <span>now</span>
                      </div>

                      <div className="push-notification">
                        {preview && (
                          <img src={preview} alt="" style={{ width: "100%", borderRadius: 8, marginBottom: 8 }} />
                        )}
                        <div className="push-brand">
                          <span className="push-dot" />
                          HMUK
                        </div>

                        <div className="push-title">
                          {title.trim() || "Your notification title"}
                        </div>

                        <div className="push-message">
                          {message.trim() || "Your notification message will appear here."}
                        </div>
                      </div>
                    </div>

                    <div className="preview-meta">
                      <div className="meta-row">
                        <span className="meta-label">Type</span>
                        <span className="meta-value">{selectedType?.label}</span>
                      </div>

                      <div className="meta-row">
                        <span className="meta-label">Audience</span>
                        <span className="meta-value">
                          {targetType === "all"
                            ? "All Members"
                            : `${selectedUserIds.length} selected`}
                        </span>
                      </div>

                      <div className="meta-row">
                        <span className="meta-label">Delivery</span>
                        <span className="meta-value">Push Notification</span>
                      </div>
                    </div>
                  </div>
                </aside>
              </div>
            </form>
          </div>
          <NotificationHistory key={String(loading)} />
        </div>
      </div>
    </>
  );
}