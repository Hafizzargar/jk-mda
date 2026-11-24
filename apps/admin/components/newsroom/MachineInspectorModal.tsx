'use client';

import React, { useState } from 'react';

export interface AIDraftInspectorItem {
  id: string;
  source_name?: string | null;
  source_title: string;
  source_url?: string | null;
  summary?: string | null;
  category?: string | null;
  district?: string | null;
  status: 'pending' | 'ready' | 'approved' | 'rejected';
  claims?: any;
  created_at?: string;
  updated_at?: string;
}

interface MachineInspectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  autoApprovalEnabled: boolean;
  autoFetchInterval: number;
  drafts: AIDraftInspectorItem[];
  counts: {
    pending: number;
    ready: number;
    approved: number;
    rejected: number;
  };
  onSyncNow: () => Promise<void>;
  syncing: boolean;
}

export function MachineInspectorModal({
  isOpen,
  onClose,
  autoApprovalEnabled,
  autoFetchInterval,
  drafts,
  counts,
  onSyncNow,
  syncing,
}: MachineInspectorModalProps) {
  const [activeView, setActiveView] = useState<'graph' | 'telemetry'>('graph');

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-md transition-all">
      <div className="relative w-full max-w-5xl max-h-[90vh] rounded-3xl border border-slate-800 bg-slate-950 shadow-2xl flex flex-col overflow-hidden text-slate-200">
        
        {/* Top Header */}
        <div className="px-6 py-5 border-b border-slate-800/80 bg-slate-900/60 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-mono text-lg font-bold shadow-inner">
              ⚙️
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
                  Inside the Machine
                </h2>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold font-mono uppercase bg-emerald-950/80 text-emerald-400 border border-emerald-800/50">
                  <span className="relative flex h-1.5 w-1.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500"></span>
                  </span>
                  100% Live Pipeline
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Visual backend flow graph, Gemini synthesis pipeline & consolidated batch notifications
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* View Switcher */}
            <div className="flex items-center rounded-xl border border-slate-800 bg-slate-900 p-1 text-xs">
              <button
                type="button"
                onClick={() => setActiveView('graph')}
                className={`rounded-lg px-3 py-1 font-semibold transition cursor-pointer ${
                  activeView === 'graph'
                    ? 'bg-emerald-500 text-slate-950 font-bold shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                📊 Flow Architecture
              </button>
              <button
                type="button"
                onClick={() => setActiveView('telemetry')}
                className={`rounded-lg px-3 py-1 font-semibold transition cursor-pointer ${
                  activeView === 'telemetry'
                    ? 'bg-emerald-500 text-slate-950 font-bold shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                📡 Live Activity Logs ({drafts.length})
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-800 bg-slate-900/80 p-2 text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              title="Close Inspector"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Live System Specs Bar */}
        <div className="px-6 py-2.5 bg-slate-900/30 border-b border-slate-800/50 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500">Cadence:</span>
              <span className="font-mono font-semibold text-cyan-400">
                {autoFetchInterval === 0 ? 'Manual / Off' : `Every ${autoFetchInterval >= 60 ? `${autoFetchInterval / 60}h` : `${autoFetchInterval}m`}`}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500">Auto-Approve:</span>
              <span className={`font-mono font-semibold ${autoApprovalEnabled ? 'text-emerald-400' : 'text-amber-400'}`}>
                {autoApprovalEnabled ? '⚡ Autonomous Live' : '🛡️ Manual Review'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500">Email Alerts:</span>
              <span className="font-mono font-semibold text-purple-400">
                1 Mail / Batch Digest
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-slate-400">
              <span>Recipient:</span>
              <span className="font-mono text-slate-300">hafezzargar987@gmail.com</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onSyncNow}
            disabled={syncing}
            className="flex items-center gap-1.5 rounded-lg border border-cyan-800/60 bg-cyan-950/40 hover:bg-cyan-900/50 text-cyan-300 px-3 py-1 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
          >
            <span>{syncing ? '⏳' : '⚡'}</span>
            <span>{syncing ? 'Scanning Wire...' : 'Run Diagnostics & Sync Wire'}</span>
          </button>
        </div>

        {/* Scrollable Modal Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">

          {/* TAB 1: ARCHITECTURE FLOW GRAPH */}
          {activeView === 'graph' && (
            <div className="space-y-6">
              
              {/* Highlight Note: 1 Consolidated Email */}
              <div className="rounded-2xl border border-purple-800/40 bg-gradient-to-r from-purple-950/30 via-slate-900/40 to-slate-950 p-4 flex items-start gap-3.5">
                <div className="text-xl shrink-0 p-2 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-400">
                  📬
                </div>
                <div className="text-xs space-y-1">
                  <div className="font-bold text-purple-200">
                    Consolidated 1-Email Notification Guarantee
                  </div>
                  <p className="text-slate-300 leading-relaxed">
                    When the autonomous engine ingests and approves multiple news stories at once (e.g., 4 or 5 stories in a single scan cycle), it groups them into <strong>ONLY 1 single digest email</strong> instead of spamming 5 separate emails. You stay 100% updated while your inbox remains completely quiet.
                  </p>
                </div>
              </div>

              {/* Connected Visual Pipeline Graph */}
              <div className="space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400 font-mono flex items-center justify-between">
                  <span>Autonomous Pipeline Architecture</span>
                  <span className="text-[11px] text-slate-500">5 Interconnected Stages</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-5 gap-3 relative">
                  
                  {/* Node 1 */}
                  <div className="relative rounded-2xl border border-cyan-800/50 bg-slate-900/80 p-4 space-y-2.5 flex flex-col justify-between shadow-lg">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10px] font-bold text-cyan-400">STAGE 1</span>
                        <span className="flex h-2 w-2 relative">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500"></span>
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                        <span>🌐</span> Wire Ingest
                      </h4>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        Surveillance across Reuters, PTI, Excelsior, rural Facebook posts & gazettes.
                      </p>
                    </div>
                    <div className="pt-2 border-t border-slate-800 text-[10px] font-mono text-cyan-300/80 flex items-center justify-between">
                      <span>Queue: {counts.pending} items</span>
                      <span>🟢 Active</span>
                    </div>
                  </div>

                  {/* Node 2 */}
                  <div className="relative rounded-2xl border border-indigo-800/50 bg-slate-900/80 p-4 space-y-2.5 flex flex-col justify-between shadow-lg">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10px] font-bold text-indigo-400">STAGE 2</span>
                        <span className="flex h-2 w-2 relative">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-500"></span>
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                        <span>🧠</span> Gemini AI Synthesis
                      </h4>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        Deep comprehension, simple original vocabulary, and strict 3+ paragraph depth (250–400 words).
                      </p>
                    </div>
                    <div className="pt-2 border-t border-slate-800 text-[10px] font-mono text-indigo-300/80 flex items-center justify-between">
                      <span>Stripped Bylines</span>
                      <span>🔵 Free Tier</span>
                    </div>
                  </div>

                  {/* Node 3 */}
                  <div className="relative rounded-2xl border border-emerald-800/50 bg-slate-900/80 p-4 space-y-2.5 flex flex-col justify-between shadow-lg">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10px] font-bold text-emerald-400">STAGE 3</span>
                        <span className="flex h-2 w-2 relative">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                        <span>🛡️</span> 3-Tier AI Checks
                      </h4>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        100% Quality, zero competitor theft, and trigram deduplication against site & Facebook.
                      </p>
                    </div>
                    <div className="pt-2 border-t border-slate-800 text-[10px] font-mono text-emerald-300/80 flex items-center justify-between">
                      <span>Triple Shield</span>
                      <span>🟢 Guarded</span>
                    </div>
                  </div>

                  {/* Node 4 */}
                  <div className="relative rounded-2xl border border-amber-800/50 bg-slate-900/80 p-4 space-y-2.5 flex flex-col justify-between shadow-lg">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10px] font-bold text-amber-400">STAGE 4</span>
                        <span className="flex h-2 w-2 relative">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                        <span>⚡</span> Decision Engine
                      </h4>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        Clean stories auto-schedule (5m grace). Flagged stories route to Ready for Approval.
                      </p>
                    </div>
                    <div className="pt-2 border-t border-slate-800 text-[10px] font-mono text-amber-300/80 flex items-center justify-between">
                      <span>Ready: {counts.ready}</span>
                      <span>🟡 Dual-Track</span>
                    </div>
                  </div>

                  {/* Node 5 */}
                  <div className="relative rounded-2xl border border-purple-800/50 bg-slate-900/80 p-4 space-y-2.5 flex flex-col justify-between shadow-lg">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10px] font-bold text-purple-400">STAGE 5</span>
                        <span className="flex h-2 w-2 relative">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-purple-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-purple-500"></span>
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                        <span>🚀</span> Publish & Digest
                      </h4>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        Live on website broadsheet + batches 4–5 articles into 1 single email digest.
                      </p>
                    </div>
                    <div className="pt-2 border-t border-slate-800 text-[10px] font-mono text-purple-300/80 flex items-center justify-between">
                      <span>Live: {counts.approved}</span>
                      <span>📬 1 Mail</span>
                    </div>
                  </div>

                </div>
              </div>

              {/* Visual Flow Logic Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4 space-y-2">
                  <div className="font-bold text-white flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                    How News is Comprehended & Expanded
                  </div>
                  <ul className="text-slate-400 space-y-1.5 leading-relaxed list-disc list-inside">
                    <li>Reads raw wire facts and digests them thoroughly in context.</li>
                    <li>Rewrites from ground up in our authentic, distinctive journalistic voice.</li>
                    <li>Always structures into 3+ rich paragraphs with authoritative datelines.</li>
                    <li>Removes wire author names (e.g. &ldquo;, writes Frank Gardner.&rdquo;) completely.</li>
                  </ul>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4 space-y-2">
                  <div className="font-bold text-white flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-purple-400" />
                    How Batched Email Notifications Work
                  </div>
                  <ul className="text-slate-400 space-y-1.5 leading-relaxed list-disc list-inside">
                    <li>If 1 story is published, you receive 1 standard notification.</li>
                    <li>If 4, 5, or more stories are published in a cycle, all are grouped into <strong>1 single email</strong>.</li>
                    <li>Email contains direct headlines, category tags, summaries, and review buttons.</li>
                    <li>Dispatches directly via authenticated SMTP to <code className="text-purple-300 font-mono">hafezzargar987@gmail.com</code>.</li>
                  </ul>
                </div>
              </div>

            </div>
          )}

          {/* TAB 2: LIVE ACTIVITY LOGS */}
          {activeView === 'telemetry' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Recent Backend Intelligence Activity Feed</span>
                <span className="font-mono text-emerald-400">● Live Status Tracking</span>
              </div>

              {drafts.length === 0 ? (
                <div className="py-16 text-center text-slate-500 text-xs rounded-2xl border border-slate-800 bg-slate-900/20">
                  No active dispatches found in the radar buffer. Click &ldquo;Run Diagnostics &amp; Sync Wire&rdquo; above.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {drafts.slice(0, 15).map((draft, idx) => {
                    const isApproved = draft.status === 'approved';
                    const isReady = draft.status === 'ready';
                    const isRejected = draft.status === 'rejected';

                    return (
                      <div
                        key={draft.id}
                        className="rounded-2xl border border-slate-800/80 bg-slate-900/50 p-4 space-y-2 hover:border-slate-700 transition text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] text-slate-500 font-bold">#{idx + 1}</span>
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold font-mono uppercase ${
                              isApproved
                                ? 'bg-emerald-950/80 text-emerald-400 border border-emerald-800/60'
                                : isReady
                                ? 'bg-amber-950/80 text-amber-400 border border-amber-800/60'
                                : isRejected
                                ? 'bg-rose-950/80 text-rose-400 border border-rose-800/60'
                                : 'bg-cyan-950/80 text-cyan-400 border border-cyan-800/60'
                            }`}>
                              <span className={`h-1.5 w-1.5 rounded-full ${
                                isApproved ? 'bg-emerald-400' : isReady ? 'bg-amber-400' : isRejected ? 'bg-rose-400' : 'bg-cyan-400'
                              }`} />
                              {draft.status}
                            </span>
                            <span className="font-mono text-[11px] text-slate-400">
                              {draft.category || 'General'}
                            </span>
                            {draft.district && (
                              <span className="font-mono text-[11px] text-cyan-400">
                                • {draft.district}
                              </span>
                            )}
                          </div>

                          <div className="text-[11px] text-slate-500 font-mono">
                            {draft.updated_at ? new Date(draft.updated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Live'}
                          </div>
                        </div>

                        {/* Headline */}
                        <div className="font-bold text-slate-100 leading-snug">
                          {draft.source_title}
                        </div>

                        {/* Machine Execution Steps */}
                        <div className="pt-2 border-t border-slate-800/60 grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                          <div className="flex items-center gap-1.5 text-slate-400">
                            <span className="text-cyan-400 font-bold">📍 Source:</span>
                            <span className="truncate">{draft.source_name || 'Ground Wire Desk'}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-slate-400">
                            <span className="text-indigo-400 font-bold">🧠 Action:</span>
                            <span>Gemini Rewritten • 3+ Paras</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-slate-400">
                            <span className="text-purple-400 font-bold">📬 Alert:</span>
                            <span>{isApproved ? 'Grouped in 1 Digest Email' : 'Awaiting Publication'}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-800/80 bg-slate-900/60 flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <span>KJCPL Autonomous Editorial Engine</span>
            <span>&bull;</span>
            <span className="text-emerald-400 font-mono">Safe Dual-Track Routing Active</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-800 bg-slate-800 hover:bg-slate-700 text-white font-semibold px-4 py-2 text-xs transition cursor-pointer"
          >
            Close Inspector
          </button>
        </div>

      </div>
    </div>
  );
}
