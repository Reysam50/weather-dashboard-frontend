"use client";

import { useEffect, useRef, useState } from "react";
import UserTable from "@/components/admin/UserTable";
import UserForm from "@/components/admin/UserForm";
import SettingsPanel from "@/components/admin/SettingsPanel";
import { useStationContext } from "@/lib/StationContext";
import { mapUser } from "@/lib/apiMappers";
import AdminLoading from "./loading";
import type { User } from "@/lib/types";
import { type AdminSettings } from "@/lib/adminSettings";
import { useAdminSettings } from "@/lib/AdminSettingsContext";
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from "@/lib/mockAuth";
import { downloadText, toCsv } from "@/lib/csv";
import { useAuth } from "@/lib/AuthContext";
import { apiFetch, ApiError } from "@/lib/api";

/**
 * Admin & Access — rebuilt to match admin_access_control_panel_redesigned.
 * Per stakeholder-analysis.md, Administrator and Technical Team both get
 * full /users access (api-specification.md §3) — gated at the nav level
 * (lib/headerNav.ts), not inside this page.
 *
 * The redesign's "Station Widget Configuration" tab is dropped per your
 * call — it configured the old drag-and-drop dashboard grid, which the
 * Live Telemetry screen no longer has, so nothing would read it. That
 * also orphaned lib/widgetCatalog.ts, lib/dashboardLayout.ts,
 * lib/stationWidgetConfig.ts, components/admin/StationWidgetPicker.tsx,
 * and components/dashboard/SortableWidget.tsx — all deleted.
 *
 * System & Map Preferences are saved to the backend (GET/PATCH /settings)
 * through AdminSettingsContext, using a draft/publish model: nothing is
 * saved until you hit Publish Changes, and a failed save shows an error and
 * keeps your draft. The basemap theme is stored as `basemap`; the two
 * sensor/rain tolerances need their backend columns (see
 * lib/adminSettings.ts) before they persist server-side.
 *
 * The roster comes from GET /users; handleSaveUser and handleDeleteUser
 * call POST/PATCH/DELETE /users/{id} (api-specification.md §3) and only
 * update the list once the server confirms — a failed call shows an error
 * and changes nothing. Station scope is edited exclusively through "Edit
 * Permissions" (UserForm, PATCH /users/{id}).
 *
 * Not shown, by decision (11-screen-sync/admin.md §3): per-user 2FA status,
 * last activity/IP, session revoke, and the audit log.
 */

type Tab = "rbac" | "system";

/** Takes newly saved settings without losing fields still being edited.
 * draft 06:00, before 08:00, saved 08:00 -> 06:00 (your edit is kept)
 * draft 08:00, before 08:00, saved 07:00 -> 07:00 (someone else's change) */
function rebaseDraft(draft: AdminSettings, before: AdminSettings, saved: AdminSettings): AdminSettings {
  const next = { ...saved };
  function keepEdit<K extends keyof AdminSettings>(key: K) {
    if (draft[key] !== before[key]) next[key] = draft[key];
  }
  (Object.keys(saved) as (keyof AdminSettings)[]).forEach(keepEdit);
  return next;
}

export default function AdminPage() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<Tab>("rbac");

  const { stations } = useStationContext();
  const [users, setUsers] = useState<User[]>([]);
  const [usersStatus, setUsersStatus] = useState<"loading" | "ready" | "error">("loading");
  const [usersError, setUsersError] = useState<string | null>(null);
  const [usersRefetch, setUsersRefetch] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setUsersStatus("loading");
    apiFetch<Parameters<typeof mapUser>[0][]>("/users")
      .then((raw) => {
        if (cancelled) return;
        setUsers(raw.map(mapUser));
        setUsersStatus("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        setUsersError(err instanceof ApiError ? err.message : "Could not reach the users API.");
        setUsersStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [usersRefetch]);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [isAddingUser, setIsAddingUser] = useState(false);

  const [roleFilter, setRoleFilter] = useState<"all" | User["role"]>("all");
  const [stationFilter, setStationFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // "Saved" settings now live in the shared AdminSettingsContext (so
  // Publish below propagates to the header + Station Map immediately,
  // everywhere, not just to localStorage) — this page only keeps its own
  // local "draft" on top of that, matching the redesign's "pending
  // changes get broadcast on Publish" framing.
  const { settings: savedSettings, updateSettings } = useAdminSettings();
  const [draftSettings, setDraftSettings] = useState<AdminSettings>(savedSettings);
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);

  const previousSaved = useRef(savedSettings);
  useEffect(() => {
    const before = previousSaved.current;
    previousSaved.current = savedSettings;
    setDraftSettings((draft) => rebaseDraft(draft, before, savedSettings));
  }, [savedSettings]);

  const isDirty = JSON.stringify(draftSettings) !== JSON.stringify(savedSettings);

  const [isSavingUser, setIsSavingUser] = useState(false);
  const [saveUserError, setSaveUserError] = useState<string | null>(null);

  async function handleSaveUser(input: Omit<User, "id"> & { id?: string; tempPassword?: string }) {
    setIsSavingUser(true);
    setSaveUserError(null);
    const { tempPassword, ...userFields } = input;
    try {
      if (userFields.id) {
        // PATCH /users/{id} — all fields optional per api-specification.md
        // §3; name and email are included alongside role/stations.
        const id = userFields.id;
        await apiFetch(`/users/${id}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: userFields.name,
            email: userFields.email,
            role: userFields.role,
            stations: userFields.role === "station_operator" ? userFields.stationIds : [],
          }),
        });
        setUsers((prev) => prev.map((u) => (u.id === id ? { ...userFields, id } : u)));
      } else {
        const created = await apiFetch<{ id: string }>("/users", {
          method: "POST",
          body: JSON.stringify({
            name: userFields.name,
            email: userFields.email,
            password: tempPassword,
            role: userFields.role,
            stations: userFields.role === "station_operator" ? userFields.stationIds : [],
          }),
        });
        setUsers((prev) => [...prev, { ...userFields, id: created.id }]);
      }
      setEditingUser(null);
      setIsAddingUser(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 422) {
        setSaveUserError("Station Operators need at least one assigned station.");
        return;
      }
      setSaveUserError(
        err instanceof ApiError && err.status === 409
          ? "A user with that email already exists."
          : err instanceof ApiError
          ? err.message
          : "Couldn't reach the server to save this user. Please try again."
      );
    } finally {
      setIsSavingUser(false);
    }
  }

  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function handleDeleteUser(user: User) {
    setDeleteError(null);
    try {
      // DELETE /users/{id} — soft-delete per api-specification.md §3.
      await apiFetch(`/users/${user.id}`, { method: "DELETE" });
      setUsers((prev) => prev.filter((u) => u.id !== user.id));
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : "Couldn't delete that user. Please try again.");
    }
  }

  function handleSettingsChange(patch: Partial<AdminSettings>) {
    setDraftSettings((prev) => ({ ...prev, ...patch }));
  }

  function handleDiscard() {
    setDraftSettings(savedSettings);
    setPublishError(null);
  }

  // PATCH /settings — only commits to the shared context (and so the rest of
  // the app) once the server accepts it; a failure keeps the draft intact.
  async function handlePublish() {
    setIsPublishing(true);
    setPublishError(null);
    try {
      await updateSettings(draftSettings);
    } catch (err) {
      setPublishError(
        err instanceof ApiError && err.status === 403
          ? "You don't have permission to change system settings."
          : err instanceof ApiError
          ? err.message
          : "Couldn't reach the server to publish these settings. Please try again."
      );
    } finally {
      setIsPublishing(false);
    }
  }

  const showForm = isAddingUser || editingUser !== null;

  const filteredUsers = users.filter((u) => {
    if (roleFilter !== "all" && u.role !== roleFilter) return false;
    // Administrators and the Technical Team see every station.
    if (stationFilter !== "all" && u.role === "station_operator" && !u.stationIds.includes(stationFilter)) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      if (!u.name.toLowerCase().includes(q) && !u.email.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  function handleExportRoster() {
    const rows = users.map((u) => {
      const names = u.stationIds.map((id) => stations.find((s) => s.id === id)?.name ?? "Unknown").join("; ");
      return [u.name, u.email, ROLE_DESCRIPTIONS[u.role], u.role === "station_operator" ? names : "All stations"];
    });
    downloadText("user-roster.csv", toCsv(["Name", "Email", "Role", "Stations"], rows));
  }

  const TABS: { id: Tab; label: string; icon: string; badge?: string }[] = [
    { id: "rbac", label: "Users & Roles", icon: "manage_accounts", badge: usersStatus === "ready" ? String(users.length) : undefined },
    { id: "system", label: "System & Map Preferences", icon: "tune" },
  ];

  return (
    <div className={`flex flex-col gap-5 ${activeTab === "system" ? "pb-44 sm:pb-28" : ""}`}>
      {/* HUD strip */}
      <div className="w-full bg-card-bg rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 border border-border-line font-mono text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-primary-container">shield_lock</span>
            <span className="text-primary-container font-bold tracking-wider">
              USERS &amp; SETTINGS
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          
          <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/20 text-secondary font-semibold">
            {ROLE_LABELS[user.role]}
          </span>
        </div>
      </div>

      {/* Tab bar */}
      <div className="flex items-center justify-between flex-wrap gap-3 bg-[#080c14] p-1 rounded-2xl border border-border-line">
        <div className="flex items-center gap-1 flex-wrap">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl font-mono text-xs transition-all ${
                activeTab === tab.id
                  ? "bg-card-bg text-primary-container font-semibold shadow-sm"
                  : "text-on-surface-variant hover:text-white hover:bg-card-bg-subtle"
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">{tab.icon}</span>
              <span>{tab.label}</span>
              {tab.badge && (
                <span className="px-1.5 py-0.5 rounded bg-card-bg-subtle text-[10px]">{tab.badge}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* TAB: RBAC */}
      {activeTab === "rbac" && usersStatus === "loading" && <AdminLoading />}
      {activeTab === "rbac" && usersStatus === "error" && (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <span className="material-symbols-outlined text-[32px] text-rose-400">cloud_off</span>
          <p className="text-white font-semibold">Couldn&apos;t load the user roster</p>
          <p className="text-sm text-slate-400">{usersError}</p>
          <button
            type="button"
            onClick={() => setUsersRefetch((n) => n + 1)}
            className="px-4 py-2 rounded-lg bg-primary-container text-slate-950 font-bold text-sm hover:bg-primary transition-colors"
          >
            Retry
          </button>
        </div>
      )}
      {activeTab === "rbac" && usersStatus === "ready" && (
        <div className="flex flex-col gap-4">
          <div className="bg-card-bg p-3 rounded-2xl flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 border border-border-line">
            <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-slate-500">
                  search
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search users by name or email..."
                  className="w-full bg-[#080c14] text-white placeholder:text-slate-500 font-mono text-xs pl-9 pr-3 py-2 rounded-xl focus:outline-none focus:border-cyan-400 border border-border-line transition-colors"
                />
              </div>
              <div className="flex items-center gap-2 bg-[#080c14] px-3 py-1.5 rounded-xl border border-border-line">
                <span className="material-symbols-outlined text-[16px] text-slate-500">filter_alt</span>
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as typeof roleFilter)}
                  className="bg-transparent text-white font-mono text-xs focus:outline-none cursor-pointer"
                >
                  <option value="all">All Roles ({users.length})</option>
                  <option value="administrator">Administrator</option>
                  <option value="technical_team">Technical Team</option>
                  <option value="station_operator">Station Operator</option>
                </select>
              </div>
              <div className="flex items-center gap-2 bg-[#080c14] px-3 py-1.5 rounded-xl border border-border-line">
                <span className="material-symbols-outlined text-[16px] text-slate-500">podcasts</span>
                <select
                  value={stationFilter}
                  onChange={(e) => setStationFilter(e.target.value)}
                  className="bg-transparent text-white font-mono text-xs focus:outline-none cursor-pointer"
                >
                  <option value="all">All Stations</option>
                  {stations.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportRoster}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-card-bg-subtle hover:bg-slate-700 text-white font-mono text-xs transition-colors border border-border-line"
              >
                <span className="material-symbols-outlined text-[16px]">file_download</span>
                <span>Export Roster CSV</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsAddingUser(true);
                  setEditingUser(null);
                }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary-container text-slate-950 font-bold text-xs shadow-md hover:bg-primary transition-all"
              >
                <span className="material-symbols-outlined text-[18px]">person_add</span>
                <span>Add New User</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 font-mono">
            <MetricChip label="TOTAL USERS" value={String(users.length).padStart(2, "0")} unit="Registered" icon="groups" color="text-primary-container" />
            <MetricChip label="TOTAL STATIONS" value={String(stations.length).padStart(2, "0")} unit="Weather stations" icon="cell_tower" color="text-tertiary" />
          </div>

          {deleteError && (
            <div className="px-4 py-2.5 rounded-xl bg-error/10 border border-error/25 text-error text-xs font-mono">
              {deleteError}
            </div>
          )}

          <UserTable
            users={filteredUsers}
            totalCount={users.length}
            currentUserId={user.id}
            stations={stations}
            onEdit={(user) => {
              setSaveUserError(null);
              setEditingUser(user);
              setIsAddingUser(false);
            }}
            onDeleteUser={handleDeleteUser}
          />
        </div>
      )}

      {activeTab === "system" && <SettingsPanel draft={draftSettings} onChange={handleSettingsChange} />}

      {showForm && (
        <UserForm
          stations={stations}
          editingUser={editingUser}
          onSave={handleSaveUser}
          isSaving={isSavingUser}
          error={saveUserError}
          onCancel={() => {
            setEditingUser(null);
            setIsAddingUser(false);
            setSaveUserError(null);
          }}
        />
      )}

      {/* Publish bar: only the settings tab has anything to publish */}
      {activeTab === "system" && (
        <div className="fixed bottom-4 inset-x-4 mx-auto max-w-[1100px] z-30 bg-card-bg-subtle/95 backdrop-blur-md rounded-2xl p-3 flex items-center justify-between flex-wrap gap-3 shadow-xl border border-border-line">
          <div className="flex items-center gap-3">
            <span className={`w-2.5 h-2.5 rounded-full ${isDirty ? "bg-secondary animate-pulse" : "bg-primary-container"}`} />
            <div className="flex flex-col">
              <span className="font-mono text-xs font-semibold text-white">
                {isDirty ? "Unpublished changes" : "No unsaved changes"}
              </span>
              {publishError ? (
                <span className="font-mono text-[11px] text-error">{publishError}</span>
              ) : (
                <span className="font-mono text-[11px] text-on-surface-variant">
                  {isDirty
                    ? "Pending changes apply to everyone once published."
                    : "All settings are saved."}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleDiscard}
              disabled={!isDirty}
              className="px-3 py-2 rounded-xl bg-card-bg hover:bg-slate-700 text-on-surface-variant hover:text-white font-mono text-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed border border-border-line"
            >
              Discard Edits
            </button>
            <button
              type="button"
              onClick={handlePublish}
              disabled={!isDirty || isPublishing}
              className="flex items-center gap-2 px-5 py-2 rounded-xl bg-primary-container text-slate-950 font-bold text-xs shadow-md hover:bg-primary transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <span className={`material-symbols-outlined text-[18px] ${isPublishing ? "animate-spin" : ""}`}>
                {isPublishing ? "progress_activity" : "save"}
              </span>
              <span>{isPublishing ? "Publishing…" : "Publish Changes"}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function MetricChip({
  label,
  value,
  unit,
  icon,
  color,
}: {
  label: string;
  value: string;
  unit: string;
  icon: string;
  color: string;
}) {
  return (
    <div className="bg-card-bg p-3 rounded-2xl flex items-center justify-between border border-border-line shadow-sm">
      <div>
        <div className="text-[10px] text-on-surface-variant">{label}</div>
        <div className={`text-xl font-bold ${color}`}>
          {value} <span className="text-xs text-on-surface-variant font-normal">{unit}</span>
        </div>
      </div>
      <span className={`material-symbols-outlined text-[28px] ${color}`}>{icon}</span>
    </div>
  );
}