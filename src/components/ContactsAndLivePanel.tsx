import React, { useState } from 'react';
import {
  MapPin,
  Mic,
  Plus,
  Square,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { AudioClip, EmergencyContact, LiveLocation } from '../types/seds';

interface ContactsAndLivePanelProps {
  personName: string;
  contacts: EmergencyContact[];
  onAddContact: (contact: Omit<EmergencyContact, 'id'>) => void;
  onRemoveContact: (contactId: string) => void;
  liveLocation: LiveLocation | null;
  isFetchingGps: boolean;
  onRefreshGps: () => void;
  autoRecordAudio: boolean;
  onToggleAutoRecordAudio: (next: boolean) => void;
  isRecordingNow: boolean;
  onStartManualRecord: () => void;
  onStopManualRecord: () => void;
  draftAudioClip: AudioClip | null;
}

export const ContactsAndLivePanel: React.FC<ContactsAndLivePanelProps> = ({
  personName,
  contacts,
  onAddContact,
  onRemoveContact,
  liveLocation,
  isFetchingGps,
  onRefreshGps,
  autoRecordAudio,
  onToggleAutoRecordAudio,
  isRecordingNow,
  onStartManualRecord,
  onStopManualRecord,
  draftAudioClip,
}) => {
  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [relation, setRelation] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;
    onAddContact({
      name: name.trim(),
      phone: phone.trim(),
      relation: relation.trim() || 'Emergency Contact',
    });
    setName('');
    setPhone('');
    setRelation('');
    setShowAddForm(false);
  };

  return (
    <section
      id="contacts"
      aria-labelledby="contacts-heading"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs"
    >
      <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="contacts-heading"
            className="text-base font-semibold text-slate-900 tracking-tight"
          >
            Emergency Contacts &amp; Live Evidence
          </h2>
          <p className="text-xs text-slate-500">
            Contacts receive the alert message with real-time GPS location &amp; recorded audio
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddForm((prev) => !prev)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 transition-colors cursor-pointer whitespace-nowrap"
        >
          <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
          {showAddForm ? 'Close' : 'Add Emergency Contact'}
        </button>
      </div>

      {/* Add Contact Inline Form */}
      {showAddForm && (
        <form
          onSubmit={handleSubmit}
          className="px-5 py-4 border-b border-slate-200 bg-blue-50/40 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
        >
          <label className="block text-xs font-medium text-slate-700">
            Contact Name
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Sarah"
              className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Phone Number
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g. +1 415 555 0188"
              className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Relation
            <input
              type="text"
              value={relation}
              onChange={(e) => setRelation(e.target.value)}
              placeholder="e.g. Neighbor, Sister"
              className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </label>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors cursor-pointer h-[38px]"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Save Contact
          </button>
        </form>
      )}

      <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Saved Contacts List */}
        <div className="lg:col-span-6 space-y-2.5">
          <div className="text-xs font-semibold text-slate-500">
            Notifying for {personName} ({contacts.length})
          </div>
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-slate-50/40">
            {contacts.map((contact) => (
              <div
                key={contact.id}
                className="px-3.5 py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 truncate">
                    {contact.name}{' '}
                    <span className="font-normal text-xs text-slate-500">
                      · {contact.relation}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-slate-600 tabular-nums">
                    {contact.phone}
                  </div>
                </div>
                {contacts.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onRemoveContact(contact.id)}
                    aria-label={`Remove ${contact.name}`}
                    className="p-1.5 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Live Location & Audio Recording Controls */}
        <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Live GPS Box */}
          <div className="p-3.5 border border-slate-200 rounded-lg bg-slate-50/50 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" aria-hidden="true" />
                <span>Real-Time Location</span>
              </div>
              {liveLocation ? (
                <div className="mt-1.5 space-y-0.5">
                  <div className="text-xs font-medium text-emerald-700">
                    {liveLocation.source === 'live_gps'
                      ? `Live GPS locked (±${liveLocation.accuracyM ?? 20}m)`
                      : 'Area coordinates ready'}
                  </div>
                  <div className="font-mono text-[11px] text-slate-600 tabular-nums">
                    {liveLocation.lat.toFixed(4)}, {liveLocation.lng.toFixed(4)}
                  </div>
                </div>
              ) : (
                <p className="mt-1 text-xs text-slate-500">
                  Tap below to lock your laptop&apos;s live GPS before alerting.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onRefreshGps}
              disabled={isFetchingGps}
              className="w-full px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {isFetchingGps ? 'Locating...' : liveLocation ? 'Update Live GPS' : 'Enable Live GPS'}
            </button>
          </div>

          {/* Audio Recording Box */}
          <div className="p-3.5 border border-slate-200 rounded-lg bg-slate-50/50 flex flex-col justify-between gap-2.5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <Mic className="w-3.5 h-3.5 text-red-600 shrink-0" aria-hidden="true" />
                  <span>Audio Recording</span>
                </span>
                <button
                  type="button"
                  onClick={() => onToggleAutoRecordAudio(!autoRecordAudio)}
                  className={`text-[11px] font-semibold cursor-pointer ${
                    autoRecordAudio ? 'text-blue-700' : 'text-slate-500'
                  }`}
                >
                  Auto: {autoRecordAudio ? 'ON' : 'OFF'}
                </button>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {isRecordingNow
                  ? 'Recording mic audio now...'
                  : draftAudioClip
                    ? `Clip ready (${draftAudioClip.durationSec}s) — attaches to alert.`
                    : 'Records a 4s voice clip when an alert triggers.'}
              </p>
            </div>

            {draftAudioClip && !isRecordingNow && (
              <audio
                controls
                src={draftAudioClip.dataUrl}
                className="w-full h-8"
              />
            )}

            {isRecordingNow ? (
              <button
                type="button"
                onClick={onStopManualRecord}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-red-600 rounded-md hover:bg-red-700 transition-colors cursor-pointer"
              >
                <Square className="w-3 h-3" aria-hidden="true" />
                Stop Recording
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartManualRecord}
                className="w-full px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
              >
                {draftAudioClip ? 'Re-record Voice Clip' : 'Record Voice Clip'}
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
