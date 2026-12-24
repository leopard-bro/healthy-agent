/** Claude + Notion Inspired Collapsible Conversation History Panel (Time-Grouped, Searchable, Inline Rename & Safe Delete) */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, MessageSquare, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import type { ChatSessionItem } from "../services/types";
import {
  formatRelativeTime,
  formatSessionTitle,
  getSessionTimeBucket,
  type SessionTimeBucket,
} from "../utils/humanize";

interface Props {
  sessions: ChatSessionItem[];
  activeSessionId: string | null;
  disabled?: boolean;
  onSelectSession: (sessionId: string) => void;
  onNewSession: () => void;
  onRenameSession: (sessionId: string, newTitle: string) => Promise<void>;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onClose: () => void;
}

const BUCKET_ORDER: SessionTimeBucket[] = ["今天", "昨天", "近 7 天", "更早"];

export const SessionHistoryPanel: React.FC<Props> = ({
  sessions,
  activeSessionId,
  disabled = false,
  onSelectSession,
  onNewSession,
  onRenameSession,
  onDeleteSession,
  onClose,
}) => {
  const [query, setQuery] = useState("");
  const [onlyInterrupted, setOnlyInterrupted] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const editInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingId) {
      editInputRef.current?.focus();
      editInputRef.current?.select();
    }
  }, [editingId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (editingId) {
          setEditingId(null);
        } else if (confirmDeleteId) {
          setConfirmDeleteId(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editingId, confirmDeleteId, onClose]);

  const interruptedCount = useMemo(
    () => sessions.filter((s) => s.is_interrupted).length,
    [sessions]
  );

  // Automatically reset filter if no interrupted sessions remain
  useEffect(() => {
    if (interruptedCount === 0 && onlyInterrupted) {
      setOnlyInterrupted(false);
    }
  }, [interruptedCount, onlyInterrupted]);

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = sessions.filter((s) => {
      if (onlyInterrupted && !s.is_interrupted) return false;
      if (!q) return true;
      const cleanTitle = formatSessionTitle(s.title).toLowerCase();
      return cleanTitle.includes(q) || s.title.toLowerCase().includes(q);
    });

    const buckets: Record<SessionTimeBucket, ChatSessionItem[]> = {
      今天: [],
      昨天: [],
      "近 7 天": [],
      更早: [],
    };
    for (const s of filtered) {
      buckets[getSessionTimeBucket(s.updated_at)].push(s);
    }
    return BUCKET_ORDER.filter((b) => buckets[b].length > 0).map((b) => ({
      label: b,
      items: buckets[b],
    }));
  }, [sessions, query, onlyInterrupted]);

  const startRename = (s: ChatSessionItem) => {
    setConfirmDeleteId(null);
    setEditingId(s.id);
    setEditDraft(formatSessionTitle(s.title));
  };

  const commitRename = async (sessionId: string) => {
    const trimmed = editDraft.trim();
    if (!trimmed) {
      setEditingId(null);
      return;
    }
    setBusyId(sessionId);
    try {
      await onRenameSession(sessionId, trimmed);
      setEditingId(null);
    } finally {
      setBusyId(null);
    }
  };

  const commitDelete = async (sessionId: string) => {
    setBusyId(sessionId);
    try {
      await onDeleteSession(sessionId);
      setConfirmDeleteId(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <aside
      aria-label="历史对话记录"
      className="flex h-full w-full flex-col bg-[#F1F5F9] text-[#0F172A]"
    >
      {/* Top Quiet Editorial Header */}
      <div className="border-b border-[rgba(15,23,42,0.08)] px-4 pb-3.5 pt-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <h3 className="font-display text-sm font-semibold text-[#0F172A]">对话记录</h3>
            <span className="font-mono text-xs text-[#64748B] tabular-nums">{sessions.length}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#64748B] transition-colors duration-150 hover:bg-[#E2E8F0] hover:text-[#0F172A]"
            title="收起对话记录 (Esc)"
            aria-label="收起对话记录"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Tactile New Consultation Action */}
        <button
          type="button"
          disabled={disabled}
          onClick={onNewSession}
          className="surface-card mt-3 flex h-9 w-full items-center justify-center gap-1.5 rounded-lg text-xs font-medium text-[#0F172A] transition-[background-color,box-shadow] duration-150 hover:bg-[#FFFFFF] hover:shadow-[0_0_0_1px_rgba(15,23,42,0.16),0_2px_6px_rgba(15,23,42,0.04)] disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5 role-accent-text" strokeWidth={2} />
          <span>新建健康咨询</span>
        </button>

        {/* Compact Instant Search */}
        {sessions.length > 0 && (
          <div className="relative mt-2.5">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]"
              strokeWidth={1.5}
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索历史对话"
              className="h-8 w-full rounded-lg border border-[rgba(15,23,42,0.1)] bg-[#F8FAFC] pl-8 pr-7 text-xs text-[#0F172A] outline-none transition-colors duration-150 placeholder:text-[#64748B] focus:border-[rgba(15,23,42,0.24)] focus:bg-[#FFFFFF]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-1.5 top-1/2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-[#64748B] hover:bg-[#E2E8F0] hover:text-[#0F172A]"
                aria-label="清空搜索"
              >
                <X className="h-3 w-3" strokeWidth={1.5} />
              </button>
            )}
          </div>
        )}

        {/* Conditional HITL Pending Filter (Only shown when pending confirmations exist) */}
        {interruptedCount > 0 && (
          <div className="mt-2.5 grid grid-cols-2 rounded-lg bg-[#E2E8F0] p-0.5">
            <button
              type="button"
              onClick={() => setOnlyInterrupted(false)}
              className={`h-6 rounded-md text-[11px] font-medium transition-colors duration-150 ${
                !onlyInterrupted
                  ? "bg-[#FFFFFF] text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.06)]"
                  : "text-[#475569] hover:text-[#0F172A]"
              }`}
            >
              全部
            </button>
            <button
              type="button"
              onClick={() => setOnlyInterrupted(true)}
              className={`inline-flex h-6 items-center justify-center gap-1 rounded-md text-[11px] font-medium transition-colors duration-150 ${
                onlyInterrupted
                  ? "bg-[#FFFFFF] text-[#B45309] shadow-[0_1px_2px_rgba(15,23,42,0.06)]"
                  : "text-[#475569] hover:text-[#0F172A]"
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[#B45309]" />
              <span className="tabular-nums">待确认 {interruptedCount}</span>
            </button>
          </div>
        )}
      </div>

      {/* Time-Grouped Conversation List */}
      <div className="clinical-scroll flex-1 overflow-y-auto px-2.5 py-2">
        {sessions.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-14 text-center">
            <MessageSquare className="mb-2.5 h-5 w-5 text-[#94A3B8]" strokeWidth={1.5} />
            <p className="text-xs font-medium text-[#475569]">暂无历史咨询记录</p>
            <p className="mt-1 text-[11px] leading-5 text-[#64748B]">
              发起健康咨询后会自动按时间归档，方便随时回溯。
            </p>
          </div>
        ) : grouped.length === 0 ? (
          <div className="px-3 py-10 text-center">
            <p className="text-xs text-[#64748B]">未找到匹配的对话记录</p>
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="mt-2 text-xs font-medium text-[#0F172A] underline decoration-[rgba(15,23,42,0.28)] underline-offset-4 hover:decoration-[#0F172A]"
              >
                清空搜索条件
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3 pb-3">
            {grouped.map((group) => (
              <section key={group.label}>
                <div className="px-2 pb-1 pt-1.5 text-[11px] font-medium text-[#64748B]">
                  {group.label}
                </div>
                <div className="space-y-1">
                  {group.items.map((s) => {
                    const isActive = activeSessionId === s.id;
                    const isEditing = editingId === s.id;
                    const isConfirmingDelete = confirmDeleteId === s.id;
                    const isBusy = busyId === s.id;
                    const cleanTitle = formatSessionTitle(s.title);
                    const turns = Math.max(1, Math.ceil((s.message_count || 2) / 2));

                    return (
                      <div
                        key={s.id}
                        className={`group relative rounded-xl transition-[background-color,box-shadow] duration-150 ${
                          isActive
                            ? "surface-card bg-[#FFFFFF]"
                            : "hover:bg-[#E2E8F0]/75"
                        }`}
                      >
                        {/* Role-Aware Active Accent Indicator */}
                        {isActive && (
                          <span
                            aria-hidden="true"
                            className="role-accent-bg absolute inset-y-2.5 left-0 w-[2.5px] rounded-r-full"
                          />
                        )}

                        {isEditing ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              commitRename(s.id).catch(() => {});
                            }}
                            className="p-2.5"
                          >
                            <input
                              ref={editInputRef}
                              value={editDraft}
                              onChange={(e) => setEditDraft(e.target.value)}
                              disabled={isBusy}
                              maxLength={60}
                              className="h-8 w-full rounded-md border border-[rgba(15,23,42,0.2)] bg-[#FFFFFF] px-2.5 text-xs font-medium text-[#0F172A] outline-none focus:border-[var(--accent)]"
                              placeholder="输入对话标题"
                            />
                            <div className="mt-2 flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setEditingId(null)}
                                className="inline-flex h-6 items-center rounded px-2 text-[11px] text-[#475569] hover:bg-[#E2E8F0]"
                              >
                                取消
                              </button>
                              <button
                                type="submit"
                                disabled={isBusy || !editDraft.trim()}
                                className="role-accent-bg inline-flex h-6 items-center gap-1 rounded px-2 text-[11px] font-medium text-white disabled:opacity-50"
                              >
                                <Check className="h-3 w-3" strokeWidth={2} />
                                <span>保存</span>
                              </button>
                            </div>
                          </form>
                        ) : (
                          <div className="px-3 py-2.5">
                            <div className="flex items-start gap-2">
                              <button
                                type="button"
                                disabled={disabled || isBusy}
                                onClick={() => {
                                  setConfirmDeleteId(null);
                                  onSelectSession(s.id);
                                }}
                                className="min-w-0 flex-1 text-left outline-none disabled:opacity-60"
                              >
                                <div className="line-clamp-2 text-[13px] font-medium leading-[1.45] text-[#0F172A]">
                                  {cleanTitle}
                                </div>
                                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[#64748B] tabular-nums">
                                  <span>{formatRelativeTime(s.updated_at)}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{turns} 轮</span>
                                  {s.is_interrupted && (
                                    <span className="inline-flex items-center gap-1 rounded border border-[#B45309]/25 bg-[#FFFBEB] px-1.5 py-0.2 font-sans text-[10px] font-medium text-[#B45309]">
                                      <span className="h-1 w-1 rounded-full bg-[#B45309]" />
                                      待确认
                                    </span>
                                  )}
                                </div>
                              </button>

                              {/* Hover / Focus Inline Management Actions */}
                              {!isConfirmingDelete && (
                                <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity duration-150 focus-within:opacity-100 group-hover:opacity-100">
                                  <button
                                    type="button"
                                    disabled={disabled || isBusy}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      startRename(s);
                                    }}
                                    className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[#64748B] transition-colors duration-150 hover:bg-[#E2E8F0] hover:text-[#0F172A]"
                                    title="重命名对话"
                                    aria-label="重命名对话"
                                  >
                                    <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={disabled || isBusy}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setEditingId(null);
                                      setConfirmDeleteId(s.id);
                                    }}
                                    className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[#64748B] transition-colors duration-150 hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                                    title="删除对话"
                                    aria-label="删除对话"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* Inline Two-Step Safe Delete Confirmation (Zero browser window.confirm) */}
                            {isConfirmingDelete && (
                              <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-[#DC2626]/20 bg-[#FEF2F2] px-2.5 py-1.5 text-[11px]">
                                <span className="font-medium text-[#DC2626]">删除此条对话？</span>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="rounded px-2 py-0.5 text-[#475569] transition-colors duration-150 hover:bg-[#FFFFFF]"
                                  >
                                    取消
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => commitDelete(s.id).catch(() => {})}
                                    className="rounded bg-[#DC2626] px-2 py-0.5 font-medium text-white transition-colors duration-150 hover:bg-[#B91C1C] disabled:opacity-50"
                                  >
                                    {isBusy ? "删除中" : "确认删除"}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
};
