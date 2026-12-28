"use client";

import { useEffect, useState } from "react";
import type { User, Station } from "@/lib/types";
import { ROLE_DESCRIPTIONS } from "@/lib/mockAuth";

interface UserTableProps {
  users: User[];
  /** Unfiltered number of users, for "Showing N of M". */
  totalCount: number;
  currentUserId: string;
  stations: Station[];
  onEdit: (user: User) => void;
  onDeleteUser: (user: User) => void;
}

const ROLE_BADGE_STYLES: Record<User["role"], string> = {
  technical_team: "bg-primary-container/15 text-primary-container",
  administrator: "bg-tertiary/15 text-tertiary",
  station_operator: "bg-secondary/15 text-secondary",
};

const ROLE_DOT: Record<User["role"], string> = {
  technical_team: "bg-primary-container",
  administrator: "bg-tertiary",
  station_operator: "bg-secondary",
};

const AVATAR_STYLES: Record<User["role"], string> = {
  technical_team: "bg-primary-container text-slate-950",
  administrator: "bg-tertiary text-slate-950",
  station_operator: "bg-secondary text-slate-950",
};

function initials(name: string) {
  return name
    .split(" ")
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/**
 * User & RBAC roster table — matches GET /users (api-specification.md §3).
 * Only shows what the API actually returns (name/email/role/stations) —
 * the 2FA, last-activity and session columns that used to be here were
 * driven by a fabricated per-user profile, with no backing endpoint.
 */
export default function UserTable({
  users,
  totalCount,
  currentUserId,
  stations,
  onEdit,
  onDeleteUser,
}: UserTableProps) {
  const [pendingDelete, setPendingDelete] = useState<User | null>(null);

  useEffect(() => {
    if (!pendingDelete) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPendingDelete(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pendingDelete]);

  function stationNames(ids: string[]) {
    if (ids.length === 0) return "—";
    return ids.map((id) => stations.find((s) => s.id === id)?.name ?? "Unknown").join(", ");
  }

  return (
    <div className="bg-card-bg rounded-2xl border border-border-line overflow-hidden shadow-md">
      <div className="overflow-x-auto">
        <table className="w-full text-left font-mono text-xs">
          <thead>
            <tr className="bg-[#080c14] text-on-surface-variant uppercase tracking-wider text-[11px]">
              <th className="py-3 px-4">User</th>
              <th className="py-3 px-4">Email</th>
              <th className="py-3 px-4">Role</th>
              <th className="py-3 px-4">Assigned Stations</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-line text-slate-300">
            {users.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                  {totalCount === 0 ? "No users yet." : "No users match these filters."}
                </td>
              </tr>
            ) : (
              users.map((user, i) => {
                const isSelf = user.id === currentUserId;
                return (
                  <tr
                    key={user.id}
                    className={`hover:bg-slate-800/40 transition-colors ${
                      i % 2 === 0 ? "bg-card-bg-subtle/40" : ""
                    }`}
                  >
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold flex-shrink-0 ${AVATAR_STYLES[user.role]}`}
                        >
                          {initials(user.name)}
                        </div>
                        <div className="flex flex-col">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-white text-[13px]">{user.name}</span>
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-primary-container">{user.email}</td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded font-semibold ${ROLE_BADGE_STYLES[user.role]}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${ROLE_DOT[user.role]}`} />
                        {ROLE_DESCRIPTIONS[user.role]}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-1.5 text-slate-200">
                        <span className="material-symbols-outlined text-[14px] text-slate-500">
                          {user.role === "station_operator" ? "sensors" : "hub"}
                        </span>
                        <span>
                          {user.role === "station_operator" ? stationNames(user.stationIds) : (user.stationIds.length ? stationNames(user.stationIds) : "All stations")}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEdit(user)}
                          title="Edit Permissions"
                          aria-label={`Edit ${user.name}`}
                          className="p-1.5 rounded bg-card-bg-subtle hover:bg-slate-700 text-on-surface-variant hover:text-primary-container transition-colors"
                        >
                          <span className="material-symbols-outlined text-[16px]">edit</span>
                        </button>
                        {/* A disabled button shows no tooltip in some browsers, so the span carries it. */}
                        <span title={isSelf ? "You can't delete your own account" : "Delete user"}>
                          <button
                            type="button"
                            onClick={() => setPendingDelete(user)}
                            disabled={isSelf}
                            aria-label={isSelf ? "You can't delete your own account" : `Delete ${user.name}`}
                            className="p-1.5 rounded bg-card-bg-subtle hover:bg-slate-700 text-on-surface-variant hover:text-error transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <span className="material-symbols-outlined text-[16px]">person_remove</span>
                          </button>
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <div className="bg-[#080c14] px-4 py-2.5 flex items-center justify-between flex-wrap gap-2 font-mono text-[11px] text-on-surface-variant">
        <span>
          Showing {users.length} of {totalCount} users
        </span>
      </div>

      {pendingDelete && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setPendingDelete(null)} />
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-user-title"
            aria-describedby="delete-user-text"
            className="relative w-full max-w-sm bg-card-bg border border-border-hover rounded-2xl shadow-2xl p-5 space-y-3"
          >
            <h2 id="delete-user-title" className="text-base font-bold text-white">
              Delete {pendingDelete.name}?
            </h2>
            <p id="delete-user-text" className="text-sm text-slate-300 break-words">
              {pendingDelete.email} will no longer be able to sign in.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                autoFocus
                onClick={() => setPendingDelete(null)}
                className="px-4 py-2 rounded-lg border border-border-line text-slate-300 hover:bg-slate-800/50 text-sm"
              >
                Keep
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteUser(pendingDelete);
                  setPendingDelete(null);
                }}
                className="px-4 py-2 rounded-lg bg-error/20 text-error font-bold text-sm hover:bg-error/30"
              >
                Delete user
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}