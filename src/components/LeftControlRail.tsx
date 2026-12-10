import React, { useState } from 'react';
import {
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
  contactEmail?: string;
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
  onRequestLocation: () => void;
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
  onRequestLocation,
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
  const [firstContactEmail, setFirstContactEmail] = useState('');
  const [personSilentDefault, setPersonSilentDefault] = useState(true);

  const [showAddContact, setShowAddContact] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [relation, setRelation] = useState('');

  const handlePersonSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!personName.trim() || !firstContactName.trim() || !firstContactPhone.trim()) {
      return;
    }
    onAddProfile({
      name: personName.trim(),
      situation: personSituation.trim(),
      helpfulNote: personNote.trim(),
      contactName: firstContactName.trim(),
      contactPhone: firstContactPhone.trim(),
      contactEmail: firstContactEmail.trim(),
      silentMode: personSilentDefault,
    });
    setPersonName('');
    setPersonSituation('');
    setPersonNote('');
    setFirstContactName('');
    setFirstContactPhone('');
    setFirstContactEmail('');
    setPersonSilentDefault(true);
    setShowAddPerson(false);
  };

  const handleContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;
    onAddContact({
      name: name.trim(),
      phone: phone.trim(),
      email: email.trim(),
      relation: relation.trim(),
    });
    setName('');
    setPhone('');
    setEmail('');
    setRelation('');
    setShowAddContact(false);
  };

  return (
    <aside
      id="setup"
      aria-label="Safety controls and emergency contacts"
      className="bg-[#f0fdfa]/95 backdrop-blur-md text-slate-900 rounded-2xl border border-teal-100 divide-y divide-teal-100/80 flex flex-col shadow-[0_14px_34px_-20px_rgba(17,94,89,0.22)]"
    >
      {/* 1. Protected People */}
      <div className="p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-700">
            Protected People ({profiles.length})
          </span>
          <button
            type="button"
            onClick={() => setShowAddPerson((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-700 bg-white border border-slate-300 rounded-md hover:border-teal-400/60 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
            {showAddPerson ? 'Close' : 'Add'}
          </button>
        </div>

        {showAddPerson && (
          <form
            onSubmit={handlePersonSubmit}
            className="p-3 rounded-xl bg-[#f0fdfa] border border-slate-200 space-y-2.5"
          >
            <div className="text-xs font-semibold text-slate-900">
              Add Protected Person
            </div>
            <input
              type="text"
              required
              aria-label="Person name"
              value={personName}
              onChange={(e) => setPersonName(e.target.value)}
              placeholder="Name"
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-400"
            />
            <input
              type="text"
              aria-label="Situation or activity"
              value={personSituation}
              onChange={(e) => setPersonSituation(e.target.value)}
              placeholder="Situation"
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-400"
            />
            <div className="grid grid-cols-12 gap-2">
              <input
                type="text"
                required
                aria-label="Emergency contact name"
                value={firstContactName}
                onChange={(e) => setFirstContactName(e.target.value)}
                placeholder="Contact name"
                className="col-span-6 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-400"
              />
              <input
                type="tel"
                required
                aria-label="Emergency contact phone"
                value={firstContactPhone}
                onChange={(e) => setFirstContactPhone(e.target.value)}
                placeholder="Phone"
                className="col-span-6 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-400"
              />
            </div>
            <input
              type="email"
              aria-label="Emergency contact email"
              value={firstContactEmail}
              onChange={(e) => setFirstContactEmail(e.target.value)}
              placeholder="Contact email for automatic SOS (optional)"
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-400"
            />
            <input
              type="text"
              aria-label="Helpful medical or access note"
              value={personNote}
              onChange={(e) => setPersonNote(e.target.value)}
              placeholder="Helpful note (optional)"
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-400"
            />
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={personSilentDefault}
                onChange={(e) => setPersonSilentDefault(e.target.checked)}
                className="accent-teal-500 rounded"
              />
              <span>Keep alerts silent by default</span>
            </label>
            <button
              type="submit"
              className="w-full py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#0F766E] via-[#14B8A6] to-[#5EEAD4] rounded-lg hover:opacity-95 transition-opacity cursor-pointer"
            >
              Save Person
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
                className={`w-full text-left p-2.5 rounded-xl border transition-colors flex items-center gap-3 cursor-pointer ${
                  isSelected
                    ? 'bg-teal-100 border-teal-300 text-teal-800'
                    : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-teal-50 hover:text-slate-900'
                }`}
              >
                {profile.avatarUrl ? (
                  <SafeImage
                    src={profile.avatarUrl}
                    alt={profile.displayName}
                    fallbackLabel={profile.shortName}
                    className="w-9 h-9 rounded-lg object-cover shrink-0 border border-slate-300"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-lg shrink-0 bg-teal-500/20 border border-teal-400/40 text-teal-700 flex items-center justify-center text-xs font-bold">
                    {initials}
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold truncate">
                    {profile.displayName}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate tabular-nums">
                    {contactCount} contact(s)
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

      {/* 2. Network & Silent Mode */}
      <div className="p-4 sm:p-5 space-y-3.5">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700">Network Mode</span>
            <span className={isConnected ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
              {isConnected ? 'Online Sync' : 'Offline Mesh'}
            </span>
          </div>

          <div
            role="group"
            aria-label="Internet connection"
            className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200"
          >
            <button
              type="button"
              onClick={() => onToggleInternet(true)}
              aria-pressed={isConnected}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                isConnected
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Wifi className="w-3.5 h-3.5" aria-hidden="true" />
              Connected
            </button>
            <button
              type="button"
              onClick={() => onToggleInternet(false)}
              aria-pressed={!isConnected}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                !isConnected
                  ? 'bg-amber-600 text-white'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
              Offline
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900">Silent Mode</div>
            <div className="text-[11px] text-slate-500 truncate">
              Discreet alerts with no sound or flash
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={silentMode}
            aria-label="Toggle Silent Mode"
            onClick={onToggleSilentMode}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
              silentMode
                ? 'bg-teal-500 border-teal-400'
                : 'bg-slate-700 border-slate-600'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                silentMode ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>

      {/* 3. Emergency Contacts */}
      <div className="p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-700 truncate">
            Contacts for {activeProfile.shortName} ({contacts.length})
          </span>
          <button
            type="button"
            onClick={() => setShowAddContact((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-700 bg-white border border-slate-300 rounded-md hover:border-teal-400/60 hover:text-slate-900 transition-colors cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            {showAddContact ? 'Close' : 'Add'}
          </button>
        </div>

        {showAddContact && (
          <form
            onSubmit={handleContactSubmit}
            className="p-3 rounded-xl bg-[#f0fdfa] border border-slate-200 space-y-2"
          >
            <input
              type="text"
              required
              aria-label="Contact name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contact name"
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-400"
            />
            <input
              type="email"
              aria-label="Contact email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Contact email (optional)"
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-400"
            />
            <div className="grid grid-cols-12 gap-2">
              <input
                type="tel"
                required
                aria-label="Contact phone number"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Phone number"
                className="col-span-7 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-400"
              />
              <input
                type="text"
                aria-label="Relationship"
                value={relation}
                onChange={(e) => setRelation(e.target.value)}
                placeholder="Relation"
                className="col-span-5 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-400"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#0F766E] via-[#14B8A6] to-[#5EEAD4] rounded-lg hover:opacity-95 transition-opacity cursor-pointer"
            >
              Save Contact
            </button>
          </form>
        )}

        <div className="divide-y divide-slate-800/80 max-h-[170px] overflow-y-auto">
          {contacts.length === 0 ? (
            <div className="py-2 text-xs text-slate-500">
              No contacts yet — click Add above so alerts know who to reach.
            </div>
          ) : (
            contacts.map((contact) => (
              <div
                key={contact.id}
                className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 truncate">
                    {contact.name}{' '}
                    <span className="text-slate-500">· {contact.relation}</span>
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 tabular-nums truncate">
                    {contact.phone}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onShareGpsToContact(contact)}
                    title={`Share live GPS with ${contact.name}`}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-300 bg-emerald-500/15 border border-emerald-500/40 rounded-md hover:bg-emerald-500/25 transition-colors cursor-pointer"
                  >
                    <Send className="w-3 h-3" aria-hidden="true" />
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
      <div className="p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-700">Location &amp; Audio</span>
          <button
            type="button"
            onClick={() => onToggleAutoRecordAudio(!autoRecordAudio)}
            className={`text-[11px] font-medium cursor-pointer ${
              autoRecordAudio ? 'text-teal-600' : 'text-slate-500'
            }`}
          >
            Auto Mic: {autoRecordAudio ? 'ON' : 'OFF'}
          </button>
        </div>

        <button
          type="button"
          onClick={onRequestLocation}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-teal-600 border border-teal-500 rounded-lg hover:bg-teal-700 transition-colors cursor-pointer"
        >
          <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Allow / Enable Live Location
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onRefreshGps}
            disabled={isFetchingGps}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:border-teal-400/60 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5 text-teal-600 shrink-0" aria-hidden="true" />
            {isFetchingGps ? 'Locating...' : 'Share GPS'}
          </button>

          {isRecordingNow ? (
            <button
              type="button"
              onClick={onStopManualRecord}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 transition-colors cursor-pointer"
            >
              <Square className="w-3 h-3 shrink-0" aria-hidden="true" />
              Stop Mic
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartManualRecord}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:border-red-400/60 transition-colors cursor-pointer"
            >
              <Mic className="w-3.5 h-3.5 text-red-400 shrink-0" aria-hidden="true" />
              {draftAudioClip ? 'Re-record' : 'Record Mic'}
            </button>
          )}
        </div>

        {liveLocation && (
          <div className="text-[11px] space-y-0.5">
            <a
              href={buildGoogleMapsLink(liveLocation)}
              target="_blank"
              rel="noopener noreferrer"
              className={`font-mono tabular-nums hover:underline block truncate ${
                liveLocation.source === 'live_gps'
                  ? 'text-emerald-400'
                  : 'text-amber-300'
              }`}
            >
              {liveLocation.lat.toFixed(4)}, {liveLocation.lng.toFixed(4)}
            </a>
            {liveLocation.statusNote && (
              <p className="text-[10px] text-slate-500 leading-snug">
                {liveLocation.statusNote}
              </p>
            )}
          </div>
        )}

        {draftAudioClip && !isRecordingNow && (
          <audio controls src={draftAudioClip.dataUrl} className="w-full h-8" />
        )}
      </div>
    </aside>
  );
};

