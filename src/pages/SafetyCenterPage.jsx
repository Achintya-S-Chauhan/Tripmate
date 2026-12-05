import React, { useState } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  HeartPulse,
  PhoneCall,
  MapPin,
  AlertOctagon,
  Sparkles,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Copy,
  Lock,
  Radio,
  Clock,
  UserCheck,
  FileText,
  AlertTriangle,
  Info,
  Plus,
  Trash2,
  Edit3,
  CheckCircle2,
  StopCircle,
  UserPlus,
  Shield,
  X,
  Share2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import Modal from '../components/common/Modal';
import {
  SAFETY_ICE_VAULT,
  INDIA_EMERGENCY_DIRECTORY,
  INTERNATIONAL_CONSULAR_DIRECTORY,
  TRAVEL_ADVISORIES,
  SAFETY_CHECKLISTS,
} from '../data/mockData';

export default function SafetyCenterPage() {
  const {
    user,
    openSosConfirmation,
    startEmergencySession,
    endEmergencySession,
    emergencySession,
    trustedContacts,
    addTrustedContact,
    editTrustedContact,
    removeTrustedContact,
    sendSafetyCheckInPing,
    checkInLogs,
    sosLogs,
    activeJourney,
    addToast,
    isDemoMode,
  } = useApp();

  const [expandedChecklist, setExpandedChecklist] = useState(0);
  const [embassySearch, setEmbassySearch] = useState('');
  const [customPingNote, setCustomPingNote] = useState('');

  // Trusted Contact Modal States
  const [isAddContactModalOpen, setIsAddContactModalOpen] = useState(false);
  const [editingContact, setEditingContact] = useState(null);
  const [deletingContact, setDeletingContact] = useState(null);

  // Form states for Add / Edit contact
  const [contactForm, setContactForm] = useState({
    name: '',
    relation: 'Family / Emergency Contact',
    phone: '',
    email: '',
    notifyOnSos: true,
  });

  const [formError, setFormError] = useState('');

  const isEmergency = emergencySession?.isActive;

  const copyToClipboard = (text, label) => {
    navigator.clipboard?.writeText(text);
    addToast('Copied to Clipboard', `${label}: ${text}`, 'info');
  };

  const formatElapsed = (sec = 0) => {
    const mins = Math.floor(sec / 60)
      .toString()
      .padStart(2, '0');
    const secs = (sec % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  };

  const filteredInternationalMissions = INTERNATIONAL_CONSULAR_DIRECTORY.filter((e) => {
    const q = embassySearch.trim().toLowerCase();
    if (!q) return false;
    return (
      e.country.toLowerCase().includes(q) ||
      e.countryCode.toLowerCase().includes(q) ||
      e.missionName.toLowerCase().includes(q)
    );
  });

  // Contact form submission
  const handleContactSubmit = (e) => {
    e.preventDefault();
    setFormError('');

    if (!contactForm.name.trim()) {
      setFormError('Please enter a contact name.');
      return;
    }
    if (!contactForm.phone.trim() || contactForm.phone.trim().length < 7) {
      setFormError('Please provide a valid international or local phone number (e.g. +1 415 555-0192).');
      return;
    }

    if (editingContact) {
      editTrustedContact(editingContact.id, contactForm);
      setEditingContact(null);
    } else {
      addTrustedContact(contactForm);
      setIsAddContactModalOpen(false);
    }

    setContactForm({
      name: '',
      relation: 'Family / Emergency Contact',
      phone: '',
      email: '',
      notifyOnSos: true,
    });
  };

  const openEditModal = (contact) => {
    setEditingContact(contact);
    setContactForm({
      name: contact.name,
      relation: contact.relation || '',
      phone: contact.phone,
      email: contact.email || '',
      notifyOnSos: contact.notifyOnSos !== false,
    });
    setFormError('');
  };

  return (
    <div className="space-y-6">
      {/* Top Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-travel-primary tracking-tight flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-travel-success" />
            Safety & Emergency Center
          </h1>
          <p className="text-xs sm:text-sm text-travel-secondary mt-1">
            {isDemoMode
              ? 'Simulated emergency distress beacon, trusted contacts, and demo ICE disclosures.'
              : 'Emergency readiness console, verified trusted contacts, and local SOS alert logs.'}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {isEmergency ? (
            <span className="px-3.5 py-1.5 rounded-xl bg-rose-600 text-white tabular-nums-clean text-xs font-bold flex items-center gap-2 shadow-travel-card">
              <span className="w-2 h-2 rounded-full bg-white" />
              {isDemoMode ? 'SIMULATED SESSION ACTIVE' : 'SOS SESSION ACTIVE'}: {formatElapsed(emergencySession.elapsedSeconds)}
            </span>
          ) : (
            <span className="px-3 py-1.5 rounded-xl bg-travel-success-soft border border-travel text-xs font-semibold flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[var(--color-success)]" />
              Standby Guard Active
            </span>
          )}
        </div>
      </div>

      {/* 1. EMERGENCY SESSION ACTIVE CONSOLE */}
      {isEmergency && (
        <div className="bg-travel-card rounded-2xl border-2 border-[var(--color-error)] p-6 shadow-travel-card space-y-5 animate-fade-in">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-travel pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-travel-error-soft border border-travel flex items-center justify-center shrink-0">
                <AlertOctagon className="w-5 h-5 text-travel-error" />
              </div>
              <div>
                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-travel-error-soft border border-travel text-[10px] font-bold uppercase tracking-wider">
                  <Radio className="w-3 h-3" />
                  {isDemoMode ? 'Simulated Session Active' : 'Emergency Session Active'}
                </div>
                <h2 className="text-lg font-bold text-travel-primary mt-0.5">
                  {isDemoMode ? 'Distress Telemetry & Mock Alert Broadcast' : 'Distress Telemetry & Local Alert Log'}
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={endEmergencySession}
              className="px-4 py-2 rounded-xl btn-travel-emergency font-bold text-xs transition flex items-center gap-1.5 shrink-0"
            >
              <StopCircle className="w-4 h-4" />
              <span>End Emergency Session</span>
            </button>
          </div>

          {/* Session Stats Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="bg-travel-subtle p-4 rounded-xl border border-travel space-y-1">
              <span className="text-[10px] text-travel-muted uppercase font-bold tracking-wider flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-travel-accent" /> Elapsed Time
              </span>
              <div className="text-2xl tabular-nums-clean font-bold text-travel-primary tracking-tight">
                {formatElapsed(emergencySession.elapsedSeconds)}
              </div>
              <div className="text-[10px] text-travel-muted tabular-nums-clean">
                Started at {emergencySession.startedAt}
              </div>
            </div>

            <div className="bg-travel-subtle p-4 rounded-xl border border-travel space-y-1 sm:col-span-2">
              <span className="text-[10px] text-travel-muted uppercase font-bold tracking-wider flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-travel-accent" /> {isDemoMode ? 'Sample Telemetry Location' : 'Location Telemetry'}
                </span>
                <span className="tabular-nums-clean text-travel-success font-semibold text-[10px]">
                  {emergencySession.sampleLocation?.accuracy}
                </span>
              </span>
              <div className="text-travel-primary font-bold text-sm truncate">
                {emergencySession.sampleLocation?.name}
              </div>
              <div className="text-travel-secondary text-[11px] truncate">
                {emergencySession.sampleLocation?.address}
              </div>
              <div className="text-[10px] text-travel-muted font-mono">
                {emergencySession.sampleLocation?.coords
                  ? `Coords: ${emergencySession.sampleLocation.coords.join(', ')}`
                  : 'Coords: Not acquired (Enable Live GPS on map)'}
              </div>
            </div>
          </div>

          {/* Alert Delivery Status Breakdown */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-travel-primary uppercase tracking-wider flex items-center gap-2">
                <Share2 className="w-3.5 h-3.5 text-travel-accent" />
                Emergency Alert Delivery Status ({emergencySession.mockAlertDeliveries?.length || 0} Contacts)
              </h4>
              <span className="text-[10px] text-travel-muted font-mono">
                {isDemoMode ? 'Client simulated dispatches' : 'Local alert logs • External gateway unavailable'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {emergencySession.mockAlertDeliveries?.map((delivery, idx) => (
                <div
                  key={idx}
                  className="bg-travel-subtle rounded-xl p-3.5 border border-travel space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-travel-primary text-xs">{delivery.name}</span>
                    <span
                      className={`text-[9px] px-2 py-0.5 rounded-full font-mono font-bold border ${
                        delivery.status.includes('Not sent')
                          ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                          : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                      }`}
                    >
                      {delivery.status}
                    </span>
                  </div>

                  <div className="text-[11px] text-travel-secondary font-mono">
                    {delivery.channel} • {delivery.phone}
                  </div>

                  <div className="bg-travel-card p-2.5 rounded-lg border border-travel text-[11px] text-travel-secondary font-mono line-clamp-2 leading-relaxed">
                    "{delivery.payloadPreview}"
                  </div>

                  <div className="flex items-center justify-between text-[10px] text-travel-muted pt-1">
                    <span>{delivery.relation || 'Emergency Contact'}</span>
                    <span className="font-mono text-[10px] text-travel-muted">
                      {delivery.status.includes('Not sent') ? 'Local Log Only' : 'Simulated'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2. EMERGENCY SOS CONTROL PANEL (Idle State) */}
      {!isEmergency && (
        <div className="bg-travel-card rounded-2xl border border-travel p-6 shadow-sm">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="space-y-2 max-w-xl">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 text-[10px] font-bold uppercase tracking-wider">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Emergency Safety Console
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-travel-subtle text-travel-muted border border-travel text-[10px] font-mono">
                  {isDemoMode ? 'Sandbox Simulator' : 'Local Alert Log Only'}
                </span>
              </div>

              <h3 className="text-lg font-bold text-travel-primary tracking-tight">
                {isDemoMode ? 'Simulated Emergency SOS Routine' : 'Emergency SOS Alert Console'}
              </h3>

              <p className="text-xs text-travel-secondary leading-relaxed">
                {isDemoMode
                  ? 'Test and verify emergency broadcast workflows, distress telemetry dispatches, and medical ICE disclosure logs. Accidental triggers are protected by a confirmation step.'
                  : 'Trigger a manual SOS alert log with a confirmation guard and cancelable 5-second countdown. Use India helpline 112 below for live first-responder dispatch.'}
              </p>

              <p className="text-[11px] text-travel-muted">
                {isDemoMode ? (
                  <><strong>Demonstration Sandbox Notice:</strong> Real emergency services (112 / 911 / 110) and live telecom SMS dispatches are not contacted.</>
                ) : (
                  <><strong>Service Notice:</strong> Notification service unavailable (no external SMS/telephony gateway configured). Real emergency services (112 / 911) are not dialed automatically.</>
                )}
              </p>
            </div>

            {/* Appropriately Sized, Restrained Emergency Button */}
            <div className="flex flex-col items-start md:items-end gap-1.5 shrink-0">
              <button
                type="button"
                onClick={openSosConfirmation}
                className="btn-travel-emergency px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 shadow-sm"
              >
                <Radio className="w-4 h-4" />
                <span>Test Emergency SOS</span>
              </button>
              <span className="text-[10px] text-travel-muted font-mono">
                Requires confirmation
              </span>
            </div>
          </div>
        </div>
      )}

      {/* 2B. INDIA EMERGENCY HELPLINES & CRISIS RESPONSE SERVICES */}
      <div className="bg-travel-card rounded-2xl p-6 border border-travel shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-travel pb-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-travel-primary flex items-center gap-2">
                <PhoneCall className="w-5 h-5 text-rose-500" />
                India Emergency Helplines & First Response Services
              </h3>
              <span className="text-[10px] font-mono font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 px-2 py-0.5 rounded-full">
                Nationwide 24/7
              </span>
            </div>
            <p className="text-xs text-travel-secondary mt-0.5">
              Official Indian government emergency services and crisis dispatch hotlines. Tap to copy dial codes immediately.
            </p>
          </div>
          <span className="text-[11px] font-mono text-travel-muted">
            Standard: Bureau of Police Research & Development (BPR&D)
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {[
            {
              code: '112',
              title: 'National Emergency (ERSS)',
              desc: 'Unified Emergency Response Support System (Police, Medical, Fire & Rescue).',
              tag: 'Primary All-In-One',
              highlight: true,
            },
            {
              code: '1091',
              title: 'Women Helpline in Distress',
              desc: 'Dedicated 24/7 crisis intervention, transit safety, and women rescue response.',
              tag: 'Women Safety',
            },
            {
              code: '100',
              title: 'Police Assistance Control',
              desc: 'State and city police quick dispatch control rooms.',
              tag: 'Law Enforcement',
            },
            {
              code: '108',
              title: 'Emergency Medical & Ambulance',
              desc: 'Toll-free emergency medical transit, trauma care, and hospital triage (or dial 102).',
              tag: 'Medical Relief',
            },
            {
              code: '101',
              title: 'Fire & Rescue Services',
              desc: 'Emergency fire stations, structural rescue, and hazmat response.',
              tag: 'Fire Rescue',
            },
            {
              code: '1078',
              title: 'National Disaster Response (NDRF)',
              desc: 'Specialized response for severe flood, cyclonic hazard, earthquake, or landslide crisis.',
              tag: 'Disaster Relief',
            },
            {
              code: '139',
              title: 'RailMadad & IRCTC Security',
              desc: '24/7 Indian Railways security assistance, medical relief on trains, and passenger inquiry.',
              tag: 'Rail Security',
            },
          ].map((helpline) => (
            <div
              key={helpline.code}
              className={`p-4 rounded-xl border flex flex-col justify-between gap-2.5 transition ${
                helpline.highlight
                  ? 'bg-rose-500/5 border-rose-500/30 ring-1 ring-rose-500/20'
                  : 'bg-travel-subtle border-travel hover:bg-travel-card'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xl font-mono font-black text-rose-500">
                    {helpline.code}
                  </span>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-travel-card text-travel-secondary border border-travel">
                    {helpline.tag}
                  </span>
                </div>
                <h4 className="text-xs font-bold text-travel-primary mt-1">{helpline.title}</h4>
                <p className="text-[11px] text-travel-secondary leading-relaxed mt-1">
                  {helpline.desc}
                </p>
              </div>

              <div className="pt-2 border-t border-travel flex items-center justify-between">
                <a
                  href={`tel:${helpline.code}`}
                  className="text-[11px] font-bold text-travel-accent hover:underline flex items-center gap-1"
                >
                  <PhoneCall className="w-3 h-3" />
                  <span>Call {helpline.code}</span>
                </a>
                <button
                  type="button"
                  onClick={() => copyToClipboard(helpline.code, helpline.title)}
                  className="px-2.5 py-1 rounded-lg bg-travel-card hover:bg-travel-accent-soft text-travel-secondary hover:text-travel-accent border border-travel text-[11px] font-semibold transition flex items-center gap-1 active:scale-95"
                >
                  <Copy className="w-3 h-3" />
                  <span>Copy</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 3. TRUSTED CONTACTS MANAGEMENT (Full CRUD: Add, Edit, Remove) */}
      <div className="bg-travel-card rounded-2xl p-6 border border-travel shadow-xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-travel pb-4">
          <div>
            <h3 className="text-base font-bold text-travel-primary flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-travel-accent" />
              Trusted Emergency Contacts Management
            </h3>
            <p className="text-xs text-travel-muted mt-0.5">
              Manage verified family, traveling companions, and concierges who receive simulated distress alerts.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingContact(null);
              setContactForm({
                name: '',
                relation: 'Family / Emergency Contact',
                phone: '',
                email: '',
                notifyOnSos: true,
              });
              setFormError('');
              setIsAddContactModalOpen(true);
            }}
            className="px-4 py-2 rounded-xl btn-travel-primary font-bold text-xs transition flex items-center gap-1.5 shadow-lg shadow-sm shrink-0 self-start sm:self-center"
          >
            <UserPlus className="w-4 h-4" />
            Add Trusted Contact
          </button>
        </div>

        {/* Contacts List Grid */}
        {trustedContacts.length === 0 ? (
          <div className="text-center py-8 bg-travel-subtle/40 rounded-xl border border-travel/80 p-6 space-y-2">
            <UserCheck className="w-8 h-8 text-travel-accent/50 mx-auto" />
            <h4 className="text-sm font-bold text-travel-primary">No Emergency Contacts Registered</h4>
            <p className="text-xs text-travel-muted max-w-sm mx-auto">
              Add trusted friends, family, or travel partners to receive simulated distress telemetry if you trigger an SOS.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {trustedContacts.map((contact) => (
              <div
                key={contact.id || contact._id}
                className="bg-travel-subtle/40 rounded-xl p-4 border border-travel/60 hover:border-slate-600 transition flex flex-col justify-between space-y-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-sm font-extrabold text-travel-primary truncate" title={contact.name}>
                      {contact.name}
                    </h4>
                    <span
                      className={`text-[9px] px-2 py-0.5 rounded-full font-bold shrink-0 ${
                        contact.notifyOnSos !== false
                          ? 'bg-travel-error-soft border border-travel'
                          : 'bg-travel-subtle text-travel-secondary border border-travel'
                      }`}
                    >
                      {contact.notifyOnSos !== false ? 'SOS Alert Recipient' : 'Excluded from SOS'}
                    </span>
                  </div>

                  <div className="text-xs text-travel-muted font-medium">
                    {contact.relation || 'Emergency Contact'}
                  </div>

                  <div className="font-mono text-travel-accent text-xs font-semibold pt-1">
                    {contact.phone}
                  </div>

                  {contact.email && (
                    <div className="text-[11px] text-travel-muted truncate font-mono">
                      {contact.email}
                    </div>
                  )}
                </div>

                {/* Card Footer: Action Controls */}
                <div className="pt-2 border-t border-travel/80 flex items-center justify-between gap-2">
                  <span className="text-[10px] text-travel-muted font-mono">
                    {isDemoMode ? 'Channel: Simulated SMS' : 'Channel: SMS Relay (Unavailable)'}
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(contact)}
                      className="p-1.5 rounded-lg text-travel-muted hover:text-travel-primary hover:bg-travel-subtle transition"
                      title="Edit Contact"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeletingContact(contact)}
                      aria-label="Remove Contact"
                      className="p-1.5 rounded-lg text-travel-muted hover:text-travel-error hover:bg-travel-subtle transition"
                      title="Remove Contact"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4. DIGITAL ICE SAFETY VAULT & "I'M SAFE" CHECK-IN */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 2 Cols: Digital Medical & Identity ICE Vault */}
        {isDemoMode ? (
        <div className="lg:col-span-2 bg-travel-card rounded-2xl p-6 border border-travel shadow-travel-card space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-travel pb-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-travel-primary flex items-center gap-2">
                  <HeartPulse className="w-4 h-4 text-travel-error" />
                  Digital ICE Safety Vault (In Case of Emergency)
                </h2>
                <span className="text-[10px] bg-travel-warning-soft px-2 py-0.5 rounded-full font-bold border border-travel">
                  DEMONSTRATION SAMPLE RECORD
                </span>
              </div>
              <p className="text-xs text-travel-secondary mt-1">
                Emergency identity, blood type, and insurance telemetry disclosures prepared for first responders.
              </p>
            </div>
            <span className="flex items-center gap-1 text-[11px] text-travel-accent bg-travel-accent-soft px-2 py-0.5 rounded border border-travel self-start sm:self-center font-medium">
              <Lock className="w-3 h-3" />
              Client Encrypted
            </span>
          </div>

          {/* Demonstration Notice */}
          <div className="p-3 rounded-xl bg-travel-warning-soft/50 border border-travel text-[11px] text-travel-primary leading-relaxed flex items-start gap-2">
            <Info className="w-4 h-4 text-travel-warning shrink-0 mt-0.5" />
            <span>
              <strong>Sample Data Notice:</strong> All displayed identity details, blood groups, allergies, and policy numbers are synthetic demonstration test records. Real user identity is never transmitted without explicit authorization.
            </span>
          </div>

          {/* Medical Specs Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="bg-travel-subtle p-3 rounded-xl border border-travel">
              <span className="text-[10px] text-travel-secondary uppercase font-semibold block">Cardholder</span>
              <span className="font-bold text-travel-primary text-xs block mt-0.5">{user?.name || SAFETY_ICE_VAULT.cardHolder}</span>
              <span className="text-[10px] text-travel-muted tabular-nums-clean">DOB: {SAFETY_ICE_VAULT.dob}</span>
            </div>

            <div className="bg-travel-subtle p-3 rounded-xl border border-travel">
              <span className="text-[10px] text-travel-secondary uppercase font-semibold block">Blood Group</span>
              <span className="font-bold text-travel-error text-base block mt-0.5">
                {SAFETY_ICE_VAULT.bloodType}
              </span>
              <span className="text-[10px] text-travel-success font-semibold">Organ Donor: Yes</span>
            </div>

            <div className="bg-travel-subtle p-3 rounded-xl border border-travel">
              <span className="text-[10px] text-travel-secondary uppercase font-semibold block">Known Allergies</span>
              <div className="font-bold text-travel-warning text-xs mt-0.5">
                {SAFETY_ICE_VAULT.allergies.join(', ')}
              </div>
            </div>

            <div className="bg-travel-subtle p-3 rounded-xl border border-travel/50">
              <span className="text-[10px] text-travel-muted uppercase font-semibold block">Passport Backup</span>
              <span className="font-mono text-travel-secondary text-xs block mt-0.5">
                {SAFETY_ICE_VAULT.passportNumberMasked}
              </span>
              <span className="text-[10px] text-travel-accent font-mono">Exp: {SAFETY_ICE_VAULT.passportExpiry}</span>
            </div>
          </div>

          {/* Insurance Policy Banner */}
          <div className="bg-travel-subtle/20 border border-travel rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-travel-primary">{SAFETY_ICE_VAULT.insuranceProvider}</span>
                <span className="text-[10px] bg-travel-accent-soft text-travel-accent px-2 py-0.2 rounded font-mono font-semibold">
                  Policy: {SAFETY_ICE_VAULT.insurancePolicyNumber}
                </span>
              </div>
              <div className="text-travel-muted text-[11px] mt-1">
                24/7 Global Medical Hotline: {SAFETY_ICE_VAULT.insuranceHotline}
              </div>
            </div>

            <button
              onClick={() => copyToClipboard(SAFETY_ICE_VAULT.insurancePolicyNumber, 'Policy Number')}
              className="px-3 py-1.5 rounded-lg btn-travel-secondary font-semibold text-xs transition flex items-center gap-1.5 self-start sm:self-center"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy Policy #
            </button>
          </div>
        </div>
        ) : (
        <div className="lg:col-span-2 bg-travel-card rounded-2xl p-6 border border-travel shadow-travel-card space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-travel pb-3">
            <div>
              <h2 className="text-base font-bold text-travel-primary flex items-center gap-2">
                <HeartPulse className="w-4 h-4 text-travel-error" />
                Account Emergency Readiness Summary
              </h2>
              <p className="text-xs text-travel-secondary mt-1">
                Verified profile identity and safety telemetry limitations for {user?.name || 'your account'}.
              </p>
            </div>
            <span className="flex items-center gap-1 text-[11px] text-travel-accent bg-travel-accent-soft px-2 py-0.5 rounded border border-travel self-start sm:self-center font-medium">
              <Lock className="w-3 h-3" />
              Account Isolated
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="bg-travel-subtle p-3.5 rounded-xl border border-travel space-y-1">
              <span className="text-[10px] text-travel-secondary uppercase font-semibold block">Account Holder</span>
              <span className="font-bold text-travel-primary text-sm block">{user?.name || 'Traveler'}</span>
              <span className="text-[11px] text-travel-muted block">{user?.homeCity || 'Vidisha'}, {user?.homeCountry || 'India'}</span>
            </div>

            <div className="bg-travel-subtle p-3.5 rounded-xl border border-travel space-y-1">
              <span className="text-[10px] text-travel-secondary uppercase font-semibold block">External Dispatch Status</span>
              <span className="font-bold text-travel-warning text-xs block">Notification service unavailable</span>
              <span className="text-[11px] text-travel-muted block">No SMS or automated 112 gateway connected. Keep emergency numbers handy.</span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-travel-warning-soft/50 border border-travel text-[11px] text-travel-primary leading-relaxed flex items-start gap-2">
            <Info className="w-4 h-4 text-travel-warning shrink-0 mt-0.5" />
            <span>
              <strong>Tracking Limitation:</strong> Geofence breach monitoring and SOS location telemetry run only while this browser tab is open in the foreground with Live GPS enabled. Closing or suspending the tab pauses location updates.
            </span>
          </div>
        </div>
        )}

        {/* 1 Col: Simulated "I'm Safe" Check-In Ping Tool & Past Logs */}
        <div className="bg-travel-card rounded-2xl p-6 border border-travel shadow-xl space-y-4 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="border-b border-travel pb-3">
              <h3 className="text-base font-bold text-travel-primary flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-travel-accent" />
                "I'm Safe" Check-In Ping
              </h3>
              <p className="text-xs text-travel-muted mt-0.5">
                Simulate a one-tap safety reassurance check-in to your family and cloud itinerary.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-travel-secondary mb-1">
                Optional Status Note
              </label>
              <input
                type="text"
                value={customPingNote}
                onChange={(e) => setCustomPingNote(e.target.value)}
                placeholder="e.g. Arrived safely at hotel, battery 90%..."
                className="w-full bg-travel-subtle border border-travel rounded-xl px-3 py-2 text-xs text-travel-primary placeholder:text-travel-muted focus:outline-none focus:border-travel-accent"
              />
            </div>

            <button
              onClick={() => {
                sendSafetyCheckInPing(customPingNote);
                setCustomPingNote('');
              }}
              className="w-full py-2.5 px-4 rounded-xl btn-travel-primary font-bold text-xs transition flex items-center justify-center gap-2 shadow-lg shadow-sm active:scale-95"
            >
              <CheckCircle2 className="w-4 h-4" />
              Send Safe Ping Now
            </button>
          </div>

          {/* Past Check-ins Log */}
          <div className="space-y-2 pt-2 border-t border-travel">
            <span className="text-[11px] font-bold text-travel-muted uppercase tracking-wider block">
              Recent Ping Log
            </span>

            <div className="space-y-2 max-h-48 overflow-y-auto custom-scrollbar">
              {checkInLogs.length === 0 ? (
                <p className="text-travel-muted text-xs italic py-2">No safety pings broadcast yet. Use the button above to test a ping.</p>
              ) : (
                checkInLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-2.5 rounded-xl bg-travel-subtle/40 border border-travel/40 text-xs space-y-0.5"
                  >
                    <div className="flex items-center justify-between text-travel-secondary font-semibold">
                      <span className="truncate">{log.location}</span>
                      <span className="text-[10px] text-travel-accent font-mono">{log.timestamp}</span>
                    </div>
                    <p className="text-[11px] text-travel-muted italic">"{log.note}"</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 5. PRIVACY & SAFETY ARCHITECTURE EXPLANATION */}
      <div className="bg-travel-card rounded-2xl p-6 border border-travel shadow-xl space-y-4">
        <div className="flex items-center gap-2.5 border-b border-travel pb-3">
          <Shield className="w-5 h-5 text-travel-accent" />
          <div>
            <h3 className="text-base font-bold text-travel-primary">
              TripMate Safety & Privacy Architecture
            </h3>
            <p className="text-xs text-travel-muted mt-0.5">
              Transparent safeguards designed to prevent false alarms, protect user privacy, and ensure local data control.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div className="bg-travel-subtle/40 p-4 rounded-xl border border-travel/60 space-y-1.5">
            <div className="font-extrabold text-travel-accent text-xs">Zero Real Dispatch</div>
            <p className="text-travel-secondary text-[11px] leading-relaxed">
              Real-world 911/112/110 emergency services are <strong>never contacted</strong>. Simulated broadcasts operate strictly inside your browser sandbox to verify payload readiness safely.
            </p>
          </div>

          <div className="bg-travel-subtle/40 p-4 rounded-xl border border-travel/60 space-y-1.5">
            <div className="font-extrabold text-travel-accent text-xs">Zero SMS Charges</div>
            <p className="text-travel-secondary text-[11px] leading-relaxed">
              Emergency contacts will not receive unexpected carrier SMS messages or tolls. All dispatch cards show simulated payload previews.
            </p>
          </div>

          <div className="bg-travel-subtle/40 p-4 rounded-xl border border-travel/60 space-y-1.5">
            <div className="font-extrabold text-travel-accent text-xs">No Background Tracking</div>
            <p className="text-travel-secondary text-[11px] leading-relaxed">
              TripMate does <strong>not run continuous background GPS tracking</strong>. Mock location coordinates are strictly simulated demo records.
            </p>
          </div>

          <div className="bg-travel-subtle/40 p-4 rounded-xl border border-travel/60 space-y-1.5">
            <div className="font-extrabold text-travel-accent text-xs">Local Browser Storage</div>
            <p className="text-travel-secondary text-[11px] leading-relaxed">
              Your ICE vault disclosures, trusted contacts, and safe zones remain inside your private local storage. No unencrypted server transmission.
            </p>
          </div>
        </div>
      </div>

      {/* 6. INDIA-FIRST OFFICIAL EMERGENCY DIRECTORY + CONDITIONAL INTERNATIONAL GUIDANCE */}
      <div className="bg-travel-card rounded-2xl p-6 border border-travel shadow-xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-travel pb-3">
          <div>
            <h3 className="text-base font-bold text-travel-primary flex items-center gap-2">
              <PhoneCall className="w-4 h-4 text-travel-accent" />
              India Official Emergency Numbers
            </h3>
            <p className="text-xs text-travel-muted mt-0.5">
              Verified statutory Indian emergency helplines bundled offline with official sources and coverage notes.
            </p>
          </div>

          <div className="w-full sm:w-72">
            <input
              type="text"
              value={embassySearch}
              onChange={(e) => setEmbassySearch(e.target.value)}
              placeholder="Traveling abroad? Search country (e.g. UAE, UK, Japan)..."
              className="w-full bg-travel-subtle border border-travel rounded-xl px-3 py-1.5 text-xs text-travel-primary placeholder:text-travel-muted focus:outline-none focus:border-travel-accent"
            />
          </div>
        </div>

        {/* Official India Helplines Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {INDIA_EMERGENCY_DIRECTORY.map((svc) => (
            <div
              key={svc.code}
              className={`rounded-xl p-4 border space-y-2.5 ${
                svc.highlight
                  ? 'bg-travel-accent-soft border-travel-accent'
                  : 'bg-travel-subtle/50 border-travel'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-lg font-extrabold font-mono text-travel-accent">
                      {svc.code}
                    </span>
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-travel-card border border-travel text-travel-secondary">
                      {svc.tag}
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-travel-primary">{svc.title}</h4>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <a
                    href={`tel:${svc.code}`}
                    className="btn-travel-primary px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1"
                  >
                    <PhoneCall className="w-3 h-3" /> Call
                  </a>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(svc.code, svc.title)}
                    className="p-1.5 rounded-lg bg-travel-card border border-travel text-travel-secondary hover:text-travel-primary transition"
                    aria-label={`Copy ${svc.code}`}
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                </div>
              </div>

              <p className="text-xs text-travel-secondary leading-relaxed">{svc.desc}</p>

              <div className="text-[11px] text-travel-muted space-y-0.5 pt-2 border-t border-travel">
                <div>
                  <strong className="text-travel-secondary">Coverage:</strong> {svc.availability}
                </div>
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                  <span className="truncate">Source: {svc.source}</span>
                  <span className="shrink-0 text-travel-success">{svc.verifiedDate}</span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Conditional International Consular Guidance (Hidden unless user searches foreign country) */}
        <div className="pt-3 border-t border-travel space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-travel-secondary">
              International Destination Guidance (Shown Only When Queried):
            </span>
            <div className="flex flex-wrap gap-1.5">
              {['UAE', 'Singapore', 'UK', 'USA', 'Thailand', 'Japan'].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setEmbassySearch(c === 'UAE' ? 'Emirates' : c === 'UK' ? 'United Kingdom' : c === 'USA' ? 'United States' : c)}
                  className="px-2.5 py-0.5 rounded-full text-[11px] bg-travel-subtle border border-travel text-travel-secondary hover:text-travel-primary"
                >
                  {c}
                </button>
              ))}
              {embassySearch && (
                <button
                  type="button"
                  onClick={() => setEmbassySearch('')}
                  className="px-2.5 py-0.5 rounded-full text-[11px] bg-travel-card border border-travel text-travel-accent font-semibold"
                >
                  Clear Filter
                </button>
              )}
            </div>
          </div>

          {embassySearch.trim().length > 0 && (
            filteredInternationalMissions.length === 0 ? (
              <p className="text-xs text-travel-muted italic py-2">
                No international mission entry matched "{embassySearch}". Verify official Indian Embassy contacts via MEA Madad portal (madad.gov.in).
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredInternationalMissions.map((emb) => (
                  <div key={emb.countryCode} className="bg-travel-subtle rounded-xl p-4 border border-travel space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-travel-accent">
                        {emb.country}
                      </span>
                      <span className="font-mono text-[11px] font-bold text-travel-primary">
                        {emb.localEmergency}
                      </span>
                    </div>
                    <h4 className="font-bold text-travel-primary">{emb.missionName}</h4>
                    <p className="text-travel-secondary">{emb.address}</p>
                    <p className="text-[11px] text-travel-muted italic">{emb.guidanceNote}</p>
                  </div>
                ))}
              </div>
            )
          )}
        </div>
      </div>

      {/* 7. INDIA OFFLINE TRAVEL SURVIVAL GUIDES (10 Accordion Guides — Works Offline) */}
      <div className="bg-travel-card rounded-2xl p-6 border border-travel shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-travel pb-3">
          <div>
            <h3 className="text-base font-bold text-travel-primary flex items-center gap-2">
              <FileText className="w-4 h-4 text-travel-accent" />
              India Offline Travel Survival Guides ({SAFETY_CHECKLISTS.length})
            </h3>
            <p className="text-xs text-travel-muted mt-0.5">
              Bundled locally for zero-connectivity access during rail delays, highway accidents, monsoon floods, or lost documents.
            </p>
          </div>
          <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-travel-success-soft text-travel-success border border-travel self-start">
            Available Offline
          </span>
        </div>

        <div className="space-y-2.5">
          {SAFETY_CHECKLISTS.map((guide, idx) => {
            const isExpanded = expandedChecklist === idx;
            return (
              <div
                key={guide.id || idx}
                className="bg-travel-subtle/40 rounded-xl border border-travel/60 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedChecklist(isExpanded ? null : idx)}
                  aria-expanded={isExpanded}
                  className="w-full p-4 flex items-center justify-between gap-3 text-left text-xs font-bold text-travel-primary hover:bg-travel-subtle transition"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-travel-warning shrink-0" />
                    <span className="truncate">{guide.category}</span>
                    {guide.tag && (
                      <span className="hidden sm:inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full bg-travel-card border border-travel text-travel-secondary">
                        {guide.tag}
                      </span>
                    )}
                  </span>
                  {isExpanded ? (
                    <ChevronUp className="w-4 h-4 text-travel-muted shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-travel-muted shrink-0" />
                  )}
                </button>

                {isExpanded && (
                  <div className="p-4 pt-2 border-t border-travel text-xs text-travel-secondary space-y-2 bg-travel-subtle/60">
                    <ol className="list-decimal list-inside space-y-2 leading-relaxed">
                      {guide.tips.map((tip, tIdx) => (
                        <li key={tIdx} className="text-travel-secondary">
                          {tip}
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* MODAL: ADD / EDIT TRUSTED CONTACT */}
      {(isAddContactModalOpen || editingContact) && (
        <Modal
          isOpen={true}
          onClose={() => {
            setIsAddContactModalOpen(false);
            setEditingContact(null);
          }}
          title={editingContact ? 'Edit Trusted Emergency Contact' : 'Add New Emergency Contact'}
          subtitle="Designate a contact who receives simulated distress alerts during emergency sessions."
        >
          <form onSubmit={handleContactSubmit} className="space-y-4">
            {formError && (
              <div className="p-2.5 rounded-xl bg-travel-error-soft border border-travel text-xs font-medium">
                {formError}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-travel-secondary mb-1">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={contactForm.name}
                onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                placeholder="e.g. Morgan Sterling"
                className="w-full bg-travel-subtle border border-travel rounded-xl px-3.5 py-2 text-xs text-travel-primary focus:outline-none focus:border-travel-accent"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-travel-secondary mb-1">
                  Relationship *
                </label>
                <input
                  type="text"
                  required
                  value={contactForm.relation}
                  onChange={(e) => setContactForm({ ...contactForm, relation: e.target.value })}
                  placeholder="e.g. Spouse / Brother / Friend"
                  className="w-full bg-travel-subtle border border-travel rounded-xl px-3.5 py-2 text-xs text-travel-primary focus:outline-none focus:border-travel-accent"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-travel-secondary mb-1">
                  Mobile Phone Number *
                </label>
                <input
                  type="tel"
                  required
                  value={contactForm.phone}
                  onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
                  placeholder="+91 98260 12345"
                  className="w-full bg-travel-subtle border border-travel rounded-xl px-3.5 py-2 text-xs text-travel-primary font-mono focus:outline-none focus:border-travel-accent"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-travel-secondary mb-1">
                Email Address (Optional)
              </label>
              <input
                type="email"
                value={contactForm.email}
                onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                placeholder="contact@example.com"
                className="w-full bg-travel-subtle border border-travel rounded-xl px-3.5 py-2 text-xs text-travel-primary focus:outline-none focus:border-travel-accent"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="notifyOnSosCheckbox"
                checked={contactForm.notifyOnSos}
                onChange={(e) => setContactForm({ ...contactForm, notifyOnSos: e.target.checked })}
                className="rounded border-travel text-travel-accent focus:ring-[var(--accent-primary)] bg-travel-subtle w-4 h-4"
              />
              <label htmlFor="notifyOnSosCheckbox" className="text-xs text-travel-secondary font-medium cursor-pointer">
                Include in Simulated Emergency SOS Broadcasts
              </label>
            </div>

            <div className="pt-3 flex items-center justify-end gap-2 border-t border-travel">
              <button
                type="button"
                onClick={() => {
                  setIsAddContactModalOpen(false);
                  setEditingContact(null);
                }}
                className="px-4 py-2 rounded-xl text-xs text-travel-muted hover:text-travel-primary"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl btn-travel-primary font-bold text-xs transition"
              >
                {editingContact ? 'Save Changes' : 'Add Contact'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: DELETE CONTACT CONFIRMATION */}
      {deletingContact && (
        <Modal
          isOpen={true}
          onClose={() => setDeletingContact(null)}
          title="Remove Trusted Contact"
          subtitle="Accidental removal protection."
        >
          <div className="space-y-4">
            <p className="text-xs text-travel-secondary leading-relaxed">
              Are you sure you want to remove <strong className="text-travel-primary">{deletingContact.name}</strong> ({deletingContact.phone}) from your emergency contacts? They will no longer receive simulated distress alerts.
            </p>

            <div className="pt-2 flex items-center justify-end gap-2 border-t border-travel">
              <button
                type="button"
                onClick={() => setDeletingContact(null)}
                className="px-4 py-2 rounded-xl text-xs text-travel-muted hover:text-travel-primary"
              >
                Keep Contact
              </button>
              <button
                type="button"
                onClick={() => {
                  removeTrustedContact(deletingContact.id);
                  setDeletingContact(null);
                }}
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs transition"
              >
                Yes, Remove Contact
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}