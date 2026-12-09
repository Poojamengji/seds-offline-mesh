import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  RotateCcw,
  Share2,
} from 'lucide-react';
import { RELAY_NODE_SEQUENCE, SavedAlertRecord } from '../types/seds';

interface OfflineSafetyNetProps {
  alerts: SavedAlertRecord[];
  selectedAlertId: string | null;
  onSelectAlert: (id: string) => void;
  isConnected: boolean;
  onPassToNextNode: (id: string) => void;
  onPassAllOffline: () => void;
  onResetDemo: () => void;
}

export const OfflineSafetyNet: React.FC<OfflineSafetyNetProps> = ({
  alerts,
  selectedAlertId,
  onSelectAlert,
  isConnected,
  onPassToNextNode,
  onPassAllOffline,
  onResetDemo,
}) => {
  const activeAlert =
    alerts.find((a) => a.id === selectedAlertId) ?? alerts[0] ?? null;

  const waitingCount = alerts.filter((a) => a.deliveryStatus !== 'DELIVERED').length;

  return (
    <section
      id="offline-safety"
      aria-labelledby="offline-heading"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs flex flex-col h-full"
    >
      <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="offline-heading"
            className="text-base font-semibold text-slate-900 tracking-tight"
          >
            Offline Safety Net
          </h2>
          <p className="text-xs text-slate-500">
            Saved on device &amp; relayed across nearby nodes when internet is off
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onPassAllOffline}
            disabled={waitingCount === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
          >
            <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
            Pass to Next Node
          </button>
          <button
            type="button"
            onClick={onResetDemo}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset
          </button>
        </div>
      </div>

      {/* 3-Node Visual Hop Chain */}
      <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/50">
        <div className="grid grid-cols-3 gap-2.5">
          {RELAY_NODE_SEQUENCE.map((node, idx) => {
            const reached = activeAlert ? idx <= activeAlert.hopIndex : false;
            const isCurrent = activeAlert ? idx === activeAlert.hopIndex : false;
            const isDelivered =
              node === 'Rescue Desk' && activeAlert?.deliveryStatus === 'DELIVERED';

            return (
              <div
                key={node}
                className={`p-3 border rounded-lg transition-colors ${
                  isDelivered
                    ? 'bg-emerald-50 border-emerald-300'
                    : isCurrent
                      ? 'bg-blue-50 border-blue-300'
                      : reached
                        ? 'bg-white border-slate-300'
                        : 'bg-slate-100/70 border-slate-200 text-slate-400'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                    {node}
                  </span>
                  {isDelivered ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                  ) : reached ? (
                    <ArrowRight className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
                  ) : (
                    <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  )}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {isDelivered ? 'Delivered' : isCurrent ? 'Holding alert' : reached ? 'Relayed' : 'Waiting'}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Saved Alerts Queue */}
      <div className="flex-1">
        {alerts.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500">
            Switch <strong>Internet</strong> to <strong>Offline</strong> and click any alert scenario to test offline relay.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {alerts.map((alert) => {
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
                  className={`px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 cursor-pointer transition-colors ${
                    isSelected ? 'bg-blue-50/40' : 'hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {alert.scenarioTitle}
                    </div>
                    <div className="text-xs text-slate-500">
                      {alert.hopPath.join(' -> ')}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span
                      className={`text-xs font-semibold ${
                        isDelivered
                          ? 'text-emerald-700'
                          : alert.deliveryStatus === 'PASSED_ALONG'
                            ? 'text-blue-700'
                            : 'text-amber-800'
                      }`}
                    >
                      {isDelivered
                        ? 'Delivered to Responders'
                        : alert.deliveryStatus === 'PASSED_ALONG'
                          ? 'Passed Along'
                          : 'Saved Offline'}
                    </span>

                    {!isDelivered && !atRescueWait && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPassToNextNode(alert.id);
                        }}
                        className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-white border border-blue-200 rounded hover:bg-blue-50 cursor-pointer"
                      >
                        Next Node
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
