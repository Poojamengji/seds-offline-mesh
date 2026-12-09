import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  MapPin,
  Mic,
  Plus,
  Send,
  Square,
  Trash2,
  UserPlus,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  AudioClip,
  EmergencyContact,
  LiveLocation,
  PersonProfile,
  PersonProfileId,
} from '../types/seds';
import { buildGoogleMapsLink } from '../utils/liveCapture';
import { ContactsByProfile } from '../utils/meshStorage';
import { SafeImage } from './SafeImage';

export interface AddPersonInput {
  name: string;
  situation: string;
  helpfulNote?: string;
  contactName: string;
  contactPhone: string;
  contactRelation?: string;
  silentMode: boolean;
}

interface LeftControlRailProps {
  profiles: PersonProfile[];
  selectedProfileId: PersonProfileId;
  onSelectProfile: (id: PersonProfileId) => void;
  onAddProfile: (input: AddPersonInput) => void;
  onDeleteProfile: (profileId: string) => void;
  activeProfile: PersonProfile;
  contactsByProfile: ContactsByProfile;
  contacts: EmergencyContact[];
  onAddContact: (contact: Omit<EmergencyContact, 'id'>) => void;
  onRemoveContact: (contactId: string) => void;
  isConnected: boolean;
  onToggleInternet: (connected: boolean) => void;
  silentMode: boolean;
  onToggleSilentMode: () => void;
  liveLocation: LiveLocation | null;
  isFetchingGps: boolean;
  onRefreshGps: () => void;
  onShareGpsToContact: (contact?: EmergencyContact) => void;
  autoRecordAudio: boolean;
  onToggleAutoRecordAudio: (next: boolean) => void;
  isRecordingNow: boolean;
  onStartManualRecord: () => void;
  onStopManualRecord: () => void;
  draftAudioClip: AudioClip | null;
}

export const LeftControlRail: React.FC<LeftControlRailProps> = ({
  profiles,
  selectedProfileId,
  onSelectProfile,
  onAddProfile,
  onDeleteProfile,
  activeProfile,
  contactsByProfile,
  contacts,
  onAddContact,
  onRemoveContact,
  isConnected,
  onToggleInternet,
  silentMode,
  onToggleSilentMode,
  liveLocation,
  isFetchingGps,
  onRefreshGps,
  onShareGpsToContact,
  autoRecordAudio,
  onToggleAutoRecordAudio,
  isRecordingNow,
  onStartManualRecord,
  onStopManualRecord,
  draftAudioClip,
}) => {
  const [showAddPerson, setShowAddPerson] = useState(false);
  const [personName, setPersonName] = useState('');
  const [personSituation, setPersonSituation] = useState('');
  const [personNote, setPersonNote] = useState('');
  const [firstContactName, setFirstContactName] = useState('');
  const [firstContactPhone, setFirstContactPhone] = useState('');
  const [personSilentDefault, setPersonSilentDefault] = useState(true);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [relation, setRelation] = useState('');

  const handlePersonSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!personName.trim() || !firstContactName.trim() || !firstContactPhone.trim()) {
      return;
    }
    onAddProfile({
      name: personName.trim(),
      situation: personSituation.trim() || 'Everyday Protection',
      helpfulNote: personNote.trim(),
      contactName: firstContactName.trim(),
      contactPhone: firstContactPhone.trim(),
      silentMode: personSilentDefault,
    });
    setPersonName('');
    setPersonSituation('');
    setPersonNote('');
    setFirstContactName('');
    setFirstContactPhone('');
    setPersonSilentDefault(true);
    setShowAddPerson(false);
  };

  const handleContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;
    onAddContact({
      name: name.trim(),
      phone: phone.trim(),
      relation: relation.trim() || 'Family / Friend',
    });
    setName('');
    setPhone('');
    setRelation('');
  };

  return (
    <aside
      id="setup"
      aria-label="Safety controls and emergency contacts"
      className="bg-[#0F172A] text-slate-100 rounded-xl border border-slate-800 divide-y divide-slate-800 flex flex-col shadow-sm"
    >
      {/* 1. Protected People (Starter + Unlimited Custom People) */}
      <div className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold tracking-wide text-slate-400">
            Protected People ({profiles.length})
          </span>
          <button
            type="button"
            onClick={() => setShowAddPerson((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-blue-300 bg-slate-900 border border-slate-700 rounded hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
          >
            <UserPlus className="w-3 h-3" aria-hidden="true" />
            {showAddPerson ? 'Close' : 'Add Person'}
          </button>
        </div>

        {showAddPerson && (
          <form
            onSubmit={handlePersonSubmit}
            className="p-3 rounded-lg bg-slate-900 border border-slate-700 space-y-2"
          >
            <div className="text-[11px] font-semibold text-slate-200">
              Add New Protected Person
            </div>
            <input
              type="text"
              required
              aria-label="Person name"
              value={personName}
              onChange={(e) => setPersonName(e.target.value)}
              placeholder="Name (e.g. Pooja or Dad)"
              className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <input
              type="text"
              aria-label="Situation or activity"
              value={personSituation}
              onChange={(e) => setPersonSituation(e.target.value)}
              placeholder="Situation (e.g. Night Commute)"
              className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <div className="grid grid-cols-12 gap-1.5">
              <input
                type="text"
                required
                aria-label="Emergency contact name"
                value={firstContactName}
                onChange={(e) => setFirstContactName(e.target.value)}
                placeholder="Contact name"
                className="col-span-6 px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="tel"
                required
                aria-label="Emergency contact phone"
                value={firstContactPhone}
                onChange={(e) => setFirstContactPhone(e.target.value)}
                placeholder="Phone"
                className="col-span-6 px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <input
              type="text"
              aria-label="Helpful medical or access note"
              value={personNote}
              onChange={(e) => setPersonNote(e.target.value)}
              placeholder="Helpful note (optional)"
              className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={personSilentDefault}
                onChange={(e) => setPersonSilentDefault(e.target.checked)}
                className="accent-blue-500 rounded"
              />
              <span>Keep alerts silent by default</span>
            </label>
            <button
              type="submit"
              className="w-full py-1.5 text-xs font-semibold text-white bg-blue-600 rounded hover:bg-blue-700 transition-colors cursor-pointer"
            >
              Save Protected Person
            </button>
          </form>
        )}

        <div className="space-y-1.5 max-h-[210px] overflow-y-auto pr-0.5">
          {profiles.map((profile) => {
            const isSelected = profile.id === selectedProfileId;
            const contactCount = (contactsByProfile[profile.id] ?? profile.defaultContacts).length;
            const initials = profile.shortName.slice(0, 2).toUpperCase();
            return (
              <div
                key={profile.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectProfile(profile.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectProfile(profile.id);
                  }
                }}
                aria-pressed={isSelected}
                className={`w-full text-left p-2 rounded-lg border transition-colors flex items-center gap-2.5 cursor-pointer ${
                  isSelected
                    ? 'bg-blue-600/20 border-blue-500 text-white'
                    : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:bg-slate-800/70 hover:text-white'
                }`}
              >
                {profile.avatarUrl ? (
                  <SafeImage
                    src={profile.avatarUrl}
                    alt={profile.displayName}
                    fallbackLabel={profile.shortName}
                    className="w-9 h-9 rounded-lg object-cover shrink-0 border border-slate-700"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-lg shrink-0 bg-blue-600/25 border border-blue-500/40 text-blue-200 flex items-center justify-center text-xs font-bold">
                    {initials}
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold truncate">
                    {profile.displayName}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {contactCount} emergency contact(s)
                  </div>
                </div>

                {profiles.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteProfile(profile.id);
                    }}
                    aria-label={`Remove ${profile.shortName}`}
                    className="p-1 text-slate-500 hover:text-red-400 transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Connection & Silent Mode Switches */}
      <div className="p-4 space-y-3">
        <div className="text-xs font-semibold tracking-wide text-slate-400">
          Safety Mode Switches
        </div>

        <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-200">
            <span>Internet</span>
            <span className={isConnected ? 'text-emerald-400' : 'text-amber-400'}>
              {isConnected ? 'Connected' : 'Offline'}
            </span>
          </div>
          <div
            role="group"
            aria-label="Internet connection"
            className="grid grid-cols-2 gap-1 p-1 bg-slate-950 rounded-md border border-slate-800"
          >
            <button
              type="button"
              onClick={() => onToggleInternet(true)}
              aria-pressed={isConnected}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                isConnected
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Wifi className="w-3.5 h-3.5" aria-hidden="true" />
              Connected
            </button>
            <button
              type="button"
              onClick={() => onToggleInternet(false)}
              aria-pressed={!isConnected}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                !isConnected
                  ? 'bg-amber-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
              Offline
            </button>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={silentMode}
          onClick={onToggleSilentMode}
          className={`w-full p-3 rounded-lg border text-left transition-colors cursor-pointer flex items-start justify-between gap-2.5 ${
            silentMode
              ? 'bg-blue-600 border-blue-500 text-white hover:bg-blue-700'
              : 'bg-slate-900/70 border-slate-800 text-slate-200 hover:bg-slate-800'
          }`}
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold flex items-center gap-1.5">
              {silentMode ? (
                <EyeOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>Silent Mode (No Sound or Flash)</span>
            </div>
            <p
              className={`text-[11px] mt-1 leading-snug ${
                silentMode ? 'text-blue-100' : 'text-slate-400'
              }`}
            >
              Keeps alerts quiet and discreet so you don&apos;t draw attention
            </p>
          </div>
          <span className="text-xs font-bold shrink-0">
            {silentMode ? 'ON' : 'OFF'}
          </span>
        </button>
      </div>

      {/* 3. Emergency Contacts for Selected Person */}
      <div className="p-4 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-400">
            Emergency Contacts ({activeProfile.shortName})
          </span>
          <span className="font-mono text-slate-400 tabular-nums">
            {contacts.length}
          </span>
        </div>

        <form onSubmit={handleContactSubmit} className="space-y-2">
          <input
            type="text"
            required
            aria-label="Contact name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Contact name (e.g. Sarah)"
            className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-md text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <div className="grid grid-cols-12 gap-2">
            <input
              type="tel"
              required
              aria-label="Contact phone number"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Phone number"
              className="col-span-7 px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-md text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <input
              type="text"
              aria-label="Relationship"
              value={relation}
              onChange={(e) => setRelation(e.target.value)}
              placeholder="Relation"
              className="col-span-5 px-2.5 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-md text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Add Emergency Contact
          </button>
        </form>

        <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg bg-slate-900/50 max-h-[140px] overflow-y-auto">
          {contacts.length === 0 ? (
            <div className="px-3 py-2 text-[11px] text-slate-400">
              Add a phone contact above so alerts know who to reach.
            </div>
          ) : (
            contacts.map((contact) => (
              <div
                key={contact.id}
                className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium text-slate-100 truncate">
                    {contact.name}{' '}
                    <span className="text-slate-400">· {contact.relation}</span>
                  </div>
                  <div className="font-mono text-[11px] text-slate-400 tabular-nums truncate">
                    {contact.phone}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onShareGpsToContact(contact)}
                    title={`Share live GPS with ${contact.name}`}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold text-emerald-300 bg-emerald-950/60 border border-emerald-700/60 rounded hover:bg-emerald-900/80 transition-colors cursor-pointer"
                  >
                    <Send className="w-2.5 h-2.5" aria-hidden="true" />
                    GPS
                  </button>
                  {contacts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onRemoveContact(contact.id)}
                      aria-label={`Remove ${contact.name}`}
                      className="p-1 text-slate-500 hover:text-red-400 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* 4. Live GPS & Voice Audio */}
      <div className="p-4 space-y-2.5">
        <div className="text-xs font-semibold tracking-wide text-slate-400">
          Live Location &amp; Voice Audio
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onRefreshGps}
            disabled={isFetchingGps}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-100 bg-slate-900 border border-slate-700 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5 text-blue-400 shrink-0" aria-hidden="true" />
            {isFetchingGps ? 'Locating...' : 'Share GPS'}
          </button>

          {isRecordingNow ? (
            <button
              type="button"
              onClick={onStopManualRecord}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-white bg-red-600 rounded-md hover:bg-red-700 transition-colors cursor-pointer"
            >
              <Square className="w-3 h-3 shrink-0" aria-hidden="true" />
              Stop Mic
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartManualRecord}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-100 bg-slate-900 border border-slate-700 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Mic className="w-3.5 h-3.5 text-red-400 shrink-0" aria-hidden="true" />
              {draftAudioClip ? 'Re-record' : 'Record Mic'}
            </button>
          )}
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-400 gap-2">
          <div className="min-w-0 truncate">
            {liveLocation ? (
              <a
                href={buildGoogleMapsLink(liveLocation)}
                target="_blank"
                rel="noopener noreferrer"
                className={`font-mono tabular-nums hover:underline ${
                  liveLocation.source === 'live_gps'
                    ? 'text-emerald-400'
                    : 'text-amber-300'
                }`}
              >
                {liveLocation.lat.toFixed(4)}, {liveLocation.lng.toFixed(4)}
              </a>
            ) : (
              <span>GPS ready on alert</span>
            )}
          </div>
          <button
            type="button"
            onClick={() => onToggleAutoRecordAudio(!autoRecordAudio)}
            className={`font-semibold shrink-0 cursor-pointer ${
              autoRecordAudio ? 'text-blue-400' : 'text-slate-500'
            }`}
          >
            Auto Mic: {autoRecordAudio ? 'ON' : 'OFF'}
          </button>
        </div>

        {liveLocation?.statusNote && (
          <p
            className={`text-[10px] leading-snug ${
              liveLocation.source === 'live_gps' ? 'text-emerald-400' : 'text-amber-300'
            }`}
          >
            {liveLocation.statusNote}
          </p>
        )}

        {draftAudioClip && !isRecordingNow && (
          <audio controls src={draftAudioClip.dataUrl} className="w-full h-8" />
        )}
      </div>
    </aside>
  );
};
