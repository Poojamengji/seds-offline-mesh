import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  EyeOff,
  FileDown,
  Fingerprint,
  Mail,
  MapPin,
  MessageSquare,
  Mic,
  Phone,
  Play,
  RefreshCw,
  Share2,
  Sparkles,
} from 'lucide-react';
import {
  PersonProfile,
  RELAY_NODE_SEQUENCE,
  SavedAlertRecord,
} from '../types/seds';
import {
  buildEmailLink,
  buildGoogleMapsLink,
  buildSmsLink,
  buildWhatsAppLink,
  formatAlertShareText,
  hasValidLiveLocation,
} from '../utils/liveCapture';
import { resolveProfileFromList } from '../utils/meshStorage';
import { downloadIncidentReport } from '../utils/incidentReport';
import { shortHash, verifyAlertChain } from '../utils/evidenceChain';
import { SafeImage } from './SafeImage';

interface RightOutputFeedProps {
  profiles: PersonProfile[];
  alerts: SavedAlertRecord[];
  selectedAlertId: string | null;
  onSelectAlert: (id: string) => void;
  isConnected: boolean;
  wsSynced: boolean;
  connectedDevices: number;
  isAutoReplaying: boolean;
  onPassToNextNode: (id: string) => void;
  onPassAllOffline: () => void;
  onAutoReplayP2P: () => void;
  onRefreshSummary: (alertId: string) => void;
}

export const RightOutputFeed: React.FC<RightOutputFeedProps> = ({
  profiles,
  alerts,
  selectedAlertId,
  onSelectAlert,
  isConnected,
  wsSynced,
  connectedDevices,
  isAutoReplaying,
  onPassToNextNode,
  onPassAllOffline,
  onAutoReplayP2P,
  onRefreshSummary,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [chainStatus, setChainStatus] = useState<'idle' | 'checking' | 'ok' | 'broken'>('idle');

  const handleVerifyChain = async () => {
    setChainStatus('checking');
    const result = await verifyAlertChain(alerts);
    setChainStatus(result.ok ? 'ok' : 'broken');
  };

  const activeAlert =
    alerts.find((a) => a.id === selectedAlertId) ?? alerts[0] ?? null;

  const waitingCount = alerts.filter((a) => a.deliveryStatus !== 'DELIVERED').length;

  const handleCopyMessage = async (alert: SavedAlertRecord) => {
    const messageBody = formatAlertShareText(alert);

    try {
      await navigator.clipboard.writeText(messageBody);
      setCopiedId(alert.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleNativeShare = async (alert: SavedAlertRecord) => {
    const text = formatAlertShareText(alert);
    const url = hasValidLiveLocation(alert.liveLocation)
      ? buildGoogleMapsLink(alert.liveLocation)
      : '';

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `SEDS Alert - ${alert.profileName}`,
          text,
          ...(url ? { url } : {}),
        });
        return;
      } catch {
        // Fall back to copy if share dismissed or unsupported
      }
    }
    await handleCopyMessage(alert);
  };

  return (
    <div className="space-y-5 flex flex-col">
      {/* 1. Alert Message Sent to Contacts */}
      <section
        id="alert-cards"
        aria-labelledby="alerts-heading"
        className="glass-panel rounded-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-teal-100 flex items-center justify-between gap-2">
          <div>
            <h2
              id="alerts-heading"
              className="text-sm font-semibold text-slate-900"
            >
              Message Sent to Contacts
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Live GPS link, voice clip &amp; next steps
            </p>
          </div>
          {activeAlert && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleNativeShare(activeAlert)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-700 bg-teal-500/15 border border-teal-500/30 rounded-lg hover:bg-teal-500/25 cursor-pointer"
              >
                <Share2 className="w-3 h-3" aria-hidden="true" />
                Share
              </button>
              <button
                type="button"
                onClick={() => void handleCopyMessage(activeAlert)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white/75 border border-white/70 rounded-lg hover:border-slate-500 cursor-pointer"
              >
                {copiedId === activeAlert.id ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    Copy
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleVerifyChain()}
                title="Verify the tamper-evident SHA-256 evidence chain"
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border rounded-lg cursor-pointer ${
                  chainStatus === 'ok'
                    ? 'text-emerald-800 bg-emerald-100/80 border-emerald-300'
                    : chainStatus === 'broken'
                      ? 'text-red-800 bg-red-100/80 border-red-300'
                      : 'text-slate-700 bg-white/75 border-white/70 hover:border-teal-400'
                }`}
              >
                <Fingerprint className={`w-3 h-3 ${chainStatus === 'checking' ? 'animate-pulse' : ''}`} aria-hidden="true" />
                {chainStatus === 'ok'
                  ? 'Chain verified'
                  : chainStatus === 'broken'
                    ? 'Chain broken'
                    : chainStatus === 'checking'
                      ? 'Verifying…'
                      : 'Verify chain'}
              </button>
              <button
                type="button"
                onClick={() => downloadIncidentReport(activeAlert)}
                title="Download a text incident report"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white/75 border border-white/70 rounded-lg hover:border-teal-400 cursor-pointer"
              >
                <FileDown className="w-3 h-3" aria-hidden="true" />
                Report
              </button>
              <button
                type="button"
                disabled={activeAlert.isSummarizing}
                onClick={() => onRefreshSummary(activeAlert.id)}
                aria-label="Refresh summary"
                className="p-1.5 text-slate-700 bg-white/75 border border-white/70 rounded-lg hover:border-slate-500 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${activeAlert.isSummarizing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
              </button>
            </div>
          )}
        </div>

        {!activeAlert ? (
          <div className="p-6 text-center text-xs text-slate-500 leading-relaxed">
            Trigger <strong className="text-slate-700">Send Real SOS Now</strong> or pick any situation in the middle panel to view the live alert message synced to contacts.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {(() => {
              const summary = activeAlert.summary ?? {
                headline: activeAlert.scenarioTitle || 'SOS alert',
                urgencyLabel: 'Urgent Care Needed',
                whatHappened: activeAlert.plainRiskReason || '',
                whereTheyAre: '',
                whatToDoNext: [],
                source: 'local_fallback' as const,
                generatedAt: activeAlert.createdAt || new Date().toISOString(),
              };
              const profile = resolveProfileFromList(profiles, activeAlert.profileId);
              const isDelivered = activeAlert.deliveryStatus === 'DELIVERED';
              const hasLocation = hasValidLiveLocation(activeAlert.liveLocation);
              const mapUrl = hasLocation
                ? buildGoogleMapsLink(activeAlert.liveLocation)
                : '';

              if (activeAlert.isSummarizing && !summary) {
                return (
                  <div className="p-5 space-y-2.5 animate-pulse">
                    <div className="h-4 bg-slate-800 rounded w-3/4" />
                    <div className="h-3 bg-slate-800/70 rounded w-full" />
                    <div className="h-3 bg-slate-800/70 rounded w-5/6" />
                  </div>
                );
              }

              if (!summary) return null;

              return (
                <>
                  <div className="p-5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-semibold ${
                            isDelivered ? 'text-emerald-400' : 'text-amber-400'
                          }`}
                        >
                          {isDelivered ? 'Delivered to Contacts' : 'Queued Offline'}
                        </span>
                        {activeAlert.silentMode && (
                          <>
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-medium text-teal-600">
                              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                              Silent
                            </span>
                          </>
                        )}
                        {activeAlert.chainHash && (
                          <>
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span
                              className="inline-flex items-center gap-1 font-medium text-teal-700"
                              title={`SHA-256 evidence chain: ${activeAlert.chainHash}`}
                            >
                              <Fingerprint className="w-3.5 h-3.5" aria-hidden="true" />
                              Chain {shortHash(activeAlert.chainHash)}
                            </span>
                          </>
                        )}
                        {activeAlert.covert && (
                          <span className="rounded-full bg-red-600 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                            Covert duress
                          </span>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        {summary.source === 'gemini' ? (
                          <>
                            <Sparkles className="w-3 h-3 text-teal-600" aria-hidden="true" />
                            Gemini
                          </>
                        ) : (
                          'Local'
                        )}
                      </span>
                    </div>

                    <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                      {summary.headline}
                    </h3>
                  </div>

                  {/* Recipients */}
                  <div className="p-5 space-y-3">
                    <div className="flex items-center gap-3">
                      {profile.avatarUrl ? (
                        <SafeImage
                          src={profile.avatarUrl}
                          alt={profile.displayName}
                          fallbackLabel={profile.shortName}
                          className="w-9 h-9 rounded-lg object-cover shrink-0 border border-slate-300"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-lg shrink-0 bg-teal-500/20 border border-teal-400/40 text-teal-700 flex items-center justify-center text-xs font-bold">
                          {profile.shortName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {activeAlert.profileName}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          Sent to {(activeAlert.contactsNotified ?? []).length} contact(s)
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {(activeAlert.contactsNotified ?? []).map((c) => {
                        const shareText = formatAlertShareText(activeAlert);
                        return (
                          <div
                            key={c.id}
                            className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700"
                          >
                            <div className="min-w-0">
                              <span className="inline-flex items-center gap-1.5 font-medium text-slate-900 truncate">
                                <Phone className="w-3 h-3 text-teal-600 shrink-0" aria-hidden="true" />
                                {c.name}
                              </span>
                              <span className="font-mono text-[11px] tabular-nums text-slate-500 ml-1.5">
                                {c.phone}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <a
                                href={`tel:${c.phone}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-500/15 border border-emerald-500/35 rounded-md hover:bg-emerald-500/25"
                              >
                                <Phone className="w-3 h-3" aria-hidden="true" />
                                Call
                              </a>
                              {c.email ? (
                                <a
                                  href={buildEmailLink(c.email, shareText)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-teal-700 bg-teal-500/15 border border-teal-500/35 rounded-md hover:bg-teal-500/25"
                                >
                                  <Mail className="w-3 h-3" aria-hidden="true" />
                                  Email
                                </a>
                              ) : null}
                              <a
                                href={buildSmsLink(c.phone, shareText)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white/75 border border-white/70 rounded-md hover:border-slate-500"
                              >
                                <MessageSquare className="w-3 h-3" aria-hidden="true" />
                                SMS
                              </a>
                              <a
                                href={buildWhatsAppLink(c.phone, shareText)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 bg-emerald-500/15 border border-emerald-500/35 rounded-md hover:bg-emerald-500/25"
                              >
                                WhatsApp
                                <ExternalLink className="w-3 h-3" aria-hidden="true" />
                              </a>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Live Map Link */}
                  <div className="p-5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-900">
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-teal-600" aria-hidden="true" />
                        {hasLocation ? 'Live Device GPS' : 'No real-time location'}
                      </span>
                      {hasLocation ? (
                        <a
                          href={mapUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-teal-600 hover:text-teal-700 hover:underline"
                        >
                          Open Map
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      ) : null}
                    </div>
                    {hasLocation ? (
                      <>
                        <div className="font-mono text-xs text-slate-700 tabular-nums">
                          {activeAlert.liveLocation.lat.toFixed(5)},{' '}
                          {activeAlert.liveLocation.lng.toFixed(5)}
                          {activeAlert.liveLocation.accuracyM !== undefined &&
                            ` (±${activeAlert.liveLocation.accuracyM}m)`}
                        </div>
                        <div className="text-xs text-slate-500">
                          {summary.whereTheyAre}
                        </div>
                        {activeAlert.liveLocation.statusNote && (
                          <div className="text-[11px] text-emerald-400">
                            {activeAlert.liveLocation.statusNote}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="text-xs text-slate-500">
                        No real-time location was captured; no location link was invented.
                      </div>
                    )}
                  </div>
                  {/* Playable Audio */}
                  <div className="p-5 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                      <Mic className="w-3.5 h-3.5 text-red-400" aria-hidden="true" />
                      <span>
                        {activeAlert.audioClip
                          ? `Voice Recording (${activeAlert.audioClip.durationSec}s)`
                          : 'Voice Recording'}
                      </span>
                    </div>
                    {activeAlert.audioClip ? (
                      <audio
                        controls
                        src={activeAlert.audioClip.dataUrl}
                        className="w-full h-8"
                      />
                    ) : (
                      <p className="text-xs text-slate-500">
                        Use Record Mic on the left or allow microphone access to attach voice audio.
                      </p>
                    )}
                  </div>

                  {/* Scene snapshot (optional camera evidence) */}
                  {activeAlert.photo && (
                    <div className="p-5 space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                        <span aria-hidden="true">📷</span>
                        <span>
                          Scene Snapshot ({activeAlert.photo.width}×{activeAlert.photo.height})
                        </span>
                      </div>
                      <img
                        src={activeAlert.photo.dataUrl}
                        alt="Camera snapshot captured with the alert"
                        className="w-full rounded-xl border border-white/60 object-cover max-h-72"
                      />
                    </div>
                  )}

                  {/* What Happened & Next Steps */}
                  <div className="p-5 space-y-2.5 text-xs">
                    <p className="text-slate-700 leading-relaxed">
                      {summary.whatHappened}
                    </p>
                    <ol className="space-y-1.5 text-slate-700 pt-1">
                      {summary.whatToDoNext.map((stepText, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="font-mono font-semibold text-teal-600 tabular-nums">
                            0{idx + 1}.
                          </span>
                          <span>{stepText}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                </>
              );
            })()}
          </div>
        )}
      </section>

      {/* 2. Real-Time Peer-to-Peer Offline Mesh */}
      <section
        id="offline-safety"
        aria-labelledby="offline-heading"
        className="glass-panel rounded-2xl overflow-hidden flex-1 flex flex-col"
      >
        <div className="px-5 py-4 border-b border-teal-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              id="offline-heading"
              className="text-sm font-semibold text-slate-900"
            >
              Real-Time &amp; Offline Mesh
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {isConnected && wsSynced
                ? `${connectedDevices} live device(s) connected`
                : 'Offline — queued safely on this device'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onAutoReplayP2P}
              disabled={waitingCount === 0 || isAutoReplaying}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-gradient-to-r from-[#0F766E] via-[#14B8A6] to-[#5EEAD4] rounded-lg hover:opacity-95 disabled:opacity-40 cursor-pointer"
            >
              <Play className="w-3 h-3" aria-hidden="true" />
              {isAutoReplaying ? 'Relaying...' : 'Auto-Replay'}
            </button>
            <button
              type="button"
              onClick={onPassAllOffline}
              disabled={waitingCount === 0 || isAutoReplaying}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-700 bg-teal-500/15 border border-teal-500/30 rounded-lg hover:bg-teal-500/25 disabled:opacity-40 cursor-pointer"
            >
              <Share2 className="w-3 h-3" aria-hidden="true" />
              Hop
            </button>
          </div>
        </div>

        <div className="p-4 border-b border-teal-100 bg-[#f0fdfa] grid grid-cols-2 gap-2.5">
          {RELAY_NODE_SEQUENCE.map((node, idx) => {
            const reached = activeAlert ? idx <= activeAlert.hopIndex : false;
            const isCurrent = activeAlert ? idx === activeAlert.hopIndex : false;
            const isDelivered =
              node === 'Rescue Desk' && activeAlert?.deliveryStatus === 'DELIVERED';

            return (
              <div
                key={node}
                className={`px-3 py-2.5 border rounded-xl text-xs transition-colors ${
                  isDelivered
                    ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-200'
                    : isCurrent
                      ? 'bg-teal-500/15 border-teal-400/50 text-teal-700'
                      : reached
                        ? 'bg-[#f0fdfa] border-slate-300 text-slate-900'
                        : 'bg-[#f0fdfa] border-slate-800 text-slate-500'
                }`}
              >
                <div className="flex items-center justify-between gap-1 font-semibold">
                  <span className="truncate">{node}</span>
                  {isDelivered ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                  ) : reached ? (
                    <ArrowRight className="w-3.5 h-3.5 text-teal-600 shrink-0" aria-hidden="true" />
                  ) : (
                    <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex-1 divide-y divide-slate-800/80 max-h-[190px] overflow-y-auto">
          {alerts.length === 0 ? (
            <div className="p-5 text-center text-xs text-slate-500">
              Open a second browser window to watch alerts sync live, or switch to <strong className="text-slate-700">Offline</strong> to queue &amp; relay locally.
            </div>
          ) : (
            alerts.map((alert) => {
              const isSelected = activeAlert?.id === alert.id;
              const isDelivered = alert.deliveryStatus === 'DELIVERED';
              const atRescueWait =
                !isDelivered &&
                alert.hopPath[alert.hopPath.length - 1] === 'Rescue Desk' &&
                !isConnected;

              return (
                <div
                  key={alert.id}
                  onClick={() => onSelectAlert(alert.id)}
                  className={`px-5 py-3 flex items-center justify-between gap-2 cursor-pointer text-xs transition-colors ${
                    isSelected ? 'bg-teal-500/10' : 'hover:bg-[#f0fdfa]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">
                      {alert.scenarioTitle} · {alert.profileName.split('—')[0].trim()}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 truncate">
                      {alert.hopPath.join(' â†’ ')}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`font-semibold ${
                        isDelivered ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {isDelivered ? 'Synced' : 'Offline'}
                    </span>
                    {!isDelivered && !atRescueWait && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPassToNextNode(alert.id);
                        }}
                        className="px-2 py-0.5 text-[11px] font-medium text-teal-700 bg-white/75 border border-white/70 rounded-md hover:border-teal-400/60 cursor-pointer"
                      >
                        Next
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
};




