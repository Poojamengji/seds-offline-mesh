import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  EyeOff,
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
  buildGoogleMapsLink,
  buildSmsLink,
  buildWhatsAppLink,
  formatAlertShareText,
} from '../utils/liveCapture';
import { resolveProfileFromList } from '../utils/meshStorage';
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
    const url = buildGoogleMapsLink(alert.liveLocation);

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `SEDS Alert — ${alert.profileName}`,
          text,
          url,
        });
        return;
      } catch {
        // Fall back to copy if share dismissed or unsupported
      }
    }
    await handleCopyMessage(alert);
  };

  return (
    <div className="space-y-4 flex flex-col">
      {/* 1. Alert Message Sent to Contacts */}
      <section
        id="alert-cards"
        aria-labelledby="alerts-heading"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs"
      >
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
          <div>
            <h2
              id="alerts-heading"
              className="text-sm font-semibold text-slate-900"
            >
              Message Sent to Contacts
            </h2>
            <p className="text-[11px] text-slate-500">
              Live GPS link, voice clip &amp; next steps
            </p>
          </div>
          {activeAlert && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleNativeShare(activeAlert)}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 cursor-pointer"
              >
                <Share2 className="w-3 h-3" aria-hidden="true" />
                Share
              </button>
              <button
                type="button"
                onClick={() => void handleCopyMessage(activeAlert)}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded hover:bg-slate-100 cursor-pointer"
              >
                {copiedId === activeAlert.id ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-700" aria-hidden="true" />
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
                disabled={activeAlert.isSummarizing}
                onClick={() => onRefreshSummary(activeAlert.id)}
                aria-label="Refresh summary"
                className="p-1.5 text-slate-600 bg-slate-50 border border-slate-200 rounded hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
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
            Trigger <strong>Send Real SOS Now</strong> or pick any situation in the middle column to view the live alert message synced to contacts.
          </div>
        ) : (
          <div className="p-4 space-y-3.5">
            {(() => {
              const summary = activeAlert.summary;
              const profile = resolveProfileFromList(profiles, activeAlert.profileId);
              const isDelivered = activeAlert.deliveryStatus === 'DELIVERED';
              const mapUrl = buildGoogleMapsLink(activeAlert.liveLocation);

              if (activeAlert.isSummarizing && !summary) {
                return (
                  <div className="space-y-2.5 py-3 animate-pulse">
                    <div className="h-4 bg-slate-200 rounded w-3/4" />
                    <div className="h-3 bg-slate-100 rounded w-full" />
                    <div className="h-3 bg-slate-100 rounded w-5/6" />
                  </div>
                );
              }

              if (!summary) return null;

              return (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`font-semibold ${
                          isDelivered ? 'text-emerald-700' : 'text-amber-800'
                        }`}
                      >
                        {isDelivered ? 'Delivered to Contacts' : 'Queued Offline'}
                      </span>
                      {activeAlert.silentMode && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-medium text-blue-700">
                            <EyeOff className="w-3 h-3" aria-hidden="true" />
                            Silent
                          </span>
                        </>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      {summary.source === 'gemini' ? (
                        <>
                          <Sparkles className="w-3 h-3 text-blue-600" aria-hidden="true" />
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

                  {/* Recipients */}
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2">
                    <div className="flex items-center gap-2.5">
                      {profile.avatarUrl ? (
                        <SafeImage
                          src={profile.avatarUrl}
                          alt={profile.displayName}
                          fallbackLabel={profile.shortName}
                          className="w-9 h-9 rounded-md object-cover shrink-0 border border-slate-200"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-md shrink-0 bg-blue-50 border border-blue-200 text-blue-800 flex items-center justify-center text-xs font-bold">
                          {profile.shortName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {activeAlert.profileName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Sent to {activeAlert.contactsNotified.length} contact(s)
                        </div>
                      </div>
                    </div>
                    <div className="space-y-1.5 pt-1.5 border-t border-slate-200/70">
                      {activeAlert.contactsNotified.map((c) => {
                        const shareText = formatAlertShareText(activeAlert);
                        return (
                          <div
                            key={c.id}
                            className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-700"
                          >
                            <div className="min-w-0">
                              <span className="inline-flex items-center gap-1 font-medium truncate">
                                <Phone className="w-3 h-3 text-blue-600 shrink-0" aria-hidden="true" />
                                {c.name}
                              </span>
                              <span className="font-mono tabular-nums text-slate-500 ml-1.5">
                                {c.phone}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <a
                                href={buildSmsLink(c.phone, shareText)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100"
                              >
                                <MessageSquare className="w-2.5 h-2.5" aria-hidden="true" />
                                SMS
                              </a>
                              <a
                                href={buildWhatsAppLink(c.phone, shareText)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100"
                              >
                                WhatsApp
                                <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                              </a>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Live Map Link */}
                  <div className="p-3 rounded-lg border border-slate-200 bg-white space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-800">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                        {activeAlert.liveLocation.source === 'live_gps'
                          ? 'Live Device GPS'
                          : 'Area Estimate GPS'}
                      </span>
                      <a
                        href={mapUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-blue-700 hover:underline"
                      >
                        Open Map
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    </div>
                    <div className="font-mono text-[11px] text-slate-600 tabular-nums">
                      {activeAlert.liveLocation.lat.toFixed(5)},{' '}
                      {activeAlert.liveLocation.lng.toFixed(5)}
                      {activeAlert.liveLocation.accuracyM !== undefined &&
                        ` (±${activeAlert.liveLocation.accuracyM}m)`}
                    </div>
                    <div className="text-xs text-slate-600">
                      {summary.whereTheyAre}
                    </div>
                    {activeAlert.liveLocation.statusNote && (
                      <div
                        className={`text-[10px] ${
                          activeAlert.liveLocation.source === 'live_gps'
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {activeAlert.liveLocation.statusNote}
                      </div>
                    )}
                  </div>

                  {/* Playable Audio */}
                  <div className="p-3 rounded-lg border border-slate-200 bg-white space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                      <Mic className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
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
                      <p className="text-[11px] text-slate-500">
                        Use Record Mic on the left or allow mic access to attach a voice clip.
                      </p>
                    )}
                  </div>

                  {/* What Happened & Next Steps */}
                  <div className="space-y-2 text-xs">
                    <p className="text-slate-700 leading-relaxed">
                      {summary.whatHappened}
                    </p>
                    <ol className="space-y-1 text-slate-800 pt-1 border-t border-slate-100">
                      {summary.whatToDoNext.map((stepText, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <span className="font-mono font-semibold text-blue-700 tabular-nums">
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
        className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs flex-1 flex flex-col"
      >
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              id="offline-heading"
              className="text-sm font-semibold text-slate-900"
            >
              Real-Time &amp; Offline Mesh
            </h2>
            <p className="text-[11px] text-slate-500">
              {isConnected && wsSynced
                ? `${connectedDevices} live device(s) connected right now`
                : 'Offline — queued safely on this device'}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onAutoReplayP2P}
              disabled={waitingCount === 0 || isAutoReplaying}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-600 rounded hover:bg-blue-700 disabled:opacity-40 cursor-pointer"
            >
              <Play className="w-3 h-3" aria-hidden="true" />
              {isAutoReplaying ? 'Relaying...' : 'Auto-Replay'}
            </button>
            <button
              type="button"
              onClick={onPassAllOffline}
              disabled={waitingCount === 0 || isAutoReplaying}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 disabled:opacity-40 cursor-pointer"
            >
              <Share2 className="w-3 h-3" aria-hidden="true" />
              Hop
            </button>
          </div>
        </div>

        <div className="p-3.5 border-b border-slate-200 bg-slate-50/50 grid grid-cols-2 gap-2">
          {RELAY_NODE_SEQUENCE.map((node, idx) => {
            const reached = activeAlert ? idx <= activeAlert.hopIndex : false;
            const isCurrent = activeAlert ? idx === activeAlert.hopIndex : false;
            const isDelivered =
              node === 'Rescue Desk' && activeAlert?.deliveryStatus === 'DELIVERED';

            return (
              <div
                key={node}
                className={`p-2.5 border rounded-lg text-xs transition-colors ${
                  isDelivered
                    ? 'bg-emerald-50 border-emerald-300'
                    : isCurrent
                      ? 'bg-blue-50 border-blue-300'
                      : reached
                        ? 'bg-white border-slate-300'
                        : 'bg-slate-100/70 border-slate-200 text-slate-400'
                }`}
              >
                <div className="flex items-center justify-between gap-1 font-semibold text-slate-900">
                  <span className="truncate">{node}</span>
                  {isDelivered ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                  ) : reached ? (
                    <ArrowRight className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
                  ) : (
                    <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex-1 divide-y divide-slate-200 max-h-[190px] overflow-y-auto">
          {alerts.length === 0 ? (
            <div className="p-4 text-center text-xs text-slate-500">
              Open a second browser window to watch alerts sync in real time, or switch to <strong>Offline</strong> to queue &amp; relay alerts locally.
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
                  className={`px-4 py-2.5 flex items-center justify-between gap-2 cursor-pointer text-xs ${
                    isSelected ? 'bg-blue-50/40' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">
                      {alert.scenarioTitle} · {alert.profileName.split('—')[0].trim()}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 truncate">
                      {alert.hopPath.join(' -> ')}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`font-semibold ${
                        isDelivered ? 'text-emerald-700' : 'text-amber-800'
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
                        className="px-2 py-0.5 text-[11px] font-medium text-blue-700 bg-white border border-blue-200 rounded hover:bg-blue-50 cursor-pointer"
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
