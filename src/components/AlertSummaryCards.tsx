import React, { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  EyeOff,
  MapPin,
  Mic,
  Phone,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { PERSON_PROFILES } from '../data/beneficiaryProfiles';
import { SavedAlertRecord } from '../types/seds';
import { buildGoogleMapsLink } from '../utils/liveCapture';
import { SafeImage } from './SafeImage';

interface AlertSummaryCardsProps {
  alerts: SavedAlertRecord[];
  isConnected: boolean;
  onRefreshSummary: (alertId: string) => void;
}

export const AlertSummaryCards: React.FC<AlertSummaryCardsProps> = ({
  alerts,
  onRefreshSummary,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const latestAlert = alerts[0] ?? null;

  const handleCopyMessage = async (alert: SavedAlertRecord) => {
    const mapUrl = buildGoogleMapsLink(alert.liveLocation);
    const contactsText = alert.contactsNotified
      .map((c) => `${c.name} (${c.phone})`)
      .join(', ');
    const messageBody = [
      `SEDS ${alert.silentMode ? 'SILENT ' : ''}EMERGENCY ALERT for ${alert.profileName}`,
      `To: ${contactsText}`,
      `What happened: ${alert.summary?.whatHappened ?? alert.plainRiskReason}`,
      `Real-time location: ${alert.liveLocation.label} — ${mapUrl}`,
      alert.audioClip
        ? `Audio recording attached (${alert.audioClip.durationSec}s live mic clip).`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(messageBody);
      setCopiedId(alert.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore clipboard failures in restricted frames
    }
  };

  return (
    <section
      id="alert-cards"
      aria-labelledby="alerts-heading"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs flex flex-col h-full"
    >
      <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
        <div>
          <h2
            id="alerts-heading"
            className="text-base font-semibold text-slate-900 tracking-tight"
          >
            Message Sent to Family &amp; Responders
          </h2>
          <p className="text-xs text-slate-500">
            Includes live location link, voice clip &amp; plain-English guidance
          </p>
        </div>
        {latestAlert && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyMessage(latestAlert)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              {copiedId === latestAlert.id ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  Copy Message
                </>
              )}
            </button>
            <button
              type="button"
              disabled={latestAlert.isSummarizing}
              onClick={() => onRefreshSummary(latestAlert.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${latestAlert.isSummarizing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Refresh
            </button>
          </div>
        )}
      </div>

      {!latestAlert ? (
        <div className="p-8 flex-1 flex items-center justify-center text-center text-sm text-slate-500">
          Add an emergency contact above and click any situation to preview the message with real-time location and audio.
        </div>
      ) : (
        <div className="p-5 space-y-4 flex-1">
          {(() => {
            const summary = latestAlert.summary;
            const profile = PERSON_PROFILES[latestAlert.profileId];
            const isDelivered = latestAlert.deliveryStatus === 'DELIVERED';
            const mapUrl = buildGoogleMapsLink(latestAlert.liveLocation);

            if (latestAlert.isSummarizing && !summary) {
              return (
                <div className="space-y-3 py-4 animate-pulse">
                  <div className="h-5 bg-slate-200 rounded w-3/4" />
                  <div className="h-4 bg-slate-100 rounded w-full" />
                  <div className="h-4 bg-slate-100 rounded w-5/6" />
                </div>
              );
            }

            if (!summary) return null;

            return (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-semibold ${
                        isDelivered ? 'text-emerald-700' : 'text-amber-800'
                      }`}
                    >
                      {isDelivered
                        ? `Delivered to ${latestAlert.contactsNotified.length} Contact(s)`
                        : 'Saved Offline — Queued for Contacts'}
                    </span>
                    {latestAlert.silentMode && (
                      <>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-medium text-blue-700">
                          <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                          Silent Mode
                        </span>
                      </>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-1 text-slate-500">
                    {summary.source === 'gemini' ? (
                      <>
                        <Sparkles className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                        Gemini
                      </>
                    ) : (
                      'Instant Local'
                    )}
                  </span>
                </div>

                <h3 className="text-base font-semibold text-slate-900">
                  {summary.headline}
                </h3>

                {/* Recipients Block */}
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2.5">
                  <div className="flex items-center gap-3">
                    <SafeImage
                      src={profile.avatarUrl}
                      alt={profile.displayName}
                      fallbackLabel={profile.shortName}
                      className="w-10 h-10 rounded-lg object-cover shrink-0 border border-slate-200"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {latestAlert.profileName}
                      </div>
                      <div className="text-xs text-slate-500">
                        Recipients notified:
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 border-t border-slate-200/70">
                    {latestAlert.contactsNotified.map((c) => (
                      <div
                        key={c.id}
                        className="inline-flex items-center gap-1.5 text-xs text-slate-700"
                      >
                        <Phone className="w-3 h-3 text-blue-600 shrink-0" aria-hidden="true" />
                        <span className="font-medium">{c.name}:</span>
                        <span className="font-mono tabular-nums">{c.phone}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Real-time Location & Audio Recording */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 rounded-lg border border-slate-200 bg-white space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-700">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                        {latestAlert.liveLocation.source === 'live_gps'
                          ? 'Live GPS Location'
                          : 'Area Location'}
                      </span>
                      <a
                        href={mapUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                      >
                        Open Map
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    </div>
                    <div className="font-mono text-[11px] text-slate-600 tabular-nums">
                      {latestAlert.liveLocation.lat.toFixed(5)},{' '}
                      {latestAlert.liveLocation.lng.toFixed(5)}
                    </div>
                    <div className="text-xs text-slate-600 truncate">
                      {summary.whereTheyAre}
                    </div>
                  </div>

                  <div className="p-3 rounded-lg border border-slate-200 bg-white space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <Mic className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
                      <span>
                        {latestAlert.audioClip
                          ? `Voice Recording (${latestAlert.audioClip.durationSec}s)`
                          : 'Audio Recording'}
                      </span>
                    </div>
                    {latestAlert.audioClip ? (
                      <audio
                        controls
                        src={latestAlert.audioClip.dataUrl}
                        className="w-full h-8"
                      />
                    ) : (
                      <p className="text-xs text-slate-500">
                        Allow mic permission or tap Record Voice Clip above to attach live audio.
                      </p>
                    )}
                  </div>
                </div>

                {/* What Happened + What to Do Next */}
                <div className="space-y-2.5 text-sm">
                  <div>
                    <span className="text-xs font-semibold text-slate-500 block">
                      What Happened
                    </span>
                    <p className="text-slate-800 mt-0.5 leading-relaxed">
                      {summary.whatHappened}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-slate-500 block mb-1">
                      What to Do Next
                    </span>
                    <ol className="space-y-1 text-slate-800">
                      {summary.whatToDoNext.map((stepText, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="font-mono text-xs font-semibold text-blue-700 mt-0.5 tabular-nums">
                            0{idx + 1}.
                          </span>
                          <span>{stepText}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>
              </>
            );
          })()}
        </div>
      )}
    </section>
  );
};
