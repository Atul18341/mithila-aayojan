// src/app/guests/page.tsx
'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useLiveQuery } from 'dexie-react-hooks';
import { QRCodeSVG } from 'qrcode.react';
import {
  LayoutDashboard,
  Users,
  QrCode,
  Loader2,
  Settings,
  UserCheck,
  User,
  Crown,
  ChevronRight,
  Search,
  Edit3,
  Save,
  X,
  Menu,
  Sun,
  Moon,
  MessageSquareShare,
  FileDown,
  ChevronDown,
  Send,
  Share2,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { db } from '@/lib/db';
import SyncStatusBar from '@/components/SyncStatusBar';
import LogoutButton from '@/components/LogoutButton';

interface GuestRecord {
  id?: number | string;
  guestId?: string;
  qrToken?: string;
  qr_token?: string | null;
  name: string;
  phone?: string | null;
  email?: string | null;
  category: string;
  competitionTitle?: string | null;
  ageGroupLabel?: string | null;
  eventId: number | string;
  eventName?: string | null;
  isCheckedIn?: boolean;
  checkInTime?: number | null;
  syncStatus?: string;
  whatsappOptIn?: boolean;
  whatsappStatus?: 'unsent' | 'shared' | 'fallback_opened' | 'sent' | 'delivered' | 'read' | 'failed' | 'opted_out';
  whatsappSentAt?: string;
}

function toIndiaWaDigits(rawPhone?: string | null): string | undefined {
  if (!rawPhone) return undefined;
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits.length >= 11 ? digits : undefined;
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function svgToDataUrl(payload: string, size = 320): Promise<string> {
  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-9999px';
  host.style.top = '-9999px';
  document.body.appendChild(host);

  const root = createRoot(host);
  root.render(
    <QRCodeSVG
      value={payload}
      size={size}
      level="M"
      bgColor="#ffffff"
      fgColor="#0f172a"
    />
  );

  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

  const svg = host.querySelector('svg');
  if (!svg) {
    root.unmount();
    host.remove();
    throw new Error('Failed to render QRCodeSVG.');
  }

  const xml = new XMLSerializer().serializeToString(svg);
  root.unmount();
  host.remove();

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
}

async function renderGuestPassBlob(guest: GuestRecord): Promise<Blob> {
  const passCode = guest.qrToken || guest.qr_token || String(guest.guestId || guest.id || 'PASS');
  const qrPayload = JSON.stringify({
    passCode,
    eventId: guest.eventId,
    name: guest.name,
    category: guest.category,
  });

  const qrDataUrl = await svgToDataUrl(qrPayload, 320);

  const width = 800;
  const height = 1120;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is unavailable.');

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(36, 36, width - 72, height - 72);

  ctx.fillStyle = '#2563eb';
  ctx.fillRect(36, 36, width - 72, 176);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 42px sans-serif';
  ctx.fillText('MITHILA AAYOJAN', 76, 110);

  ctx.font = '600 24px sans-serif';
  ctx.fillStyle = '#dbeafe';
  ctx.fillText(String(guest.eventName || `Event #${guest.eventId}`).slice(0, 42), 76, 160);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 42px sans-serif';
  ctx.fillText(guest.name.slice(0, 28), 76, 295);

  ctx.fillStyle = '#475569';
  ctx.font = '600 26px sans-serif';
  ctx.fillText(`Category: ${guest.category || 'General'}`, 76, 350);
  if (guest.competitionTitle) {
    ctx.fillText(`Competition: ${guest.competitionTitle.slice(0, 28)}`, 76, 392);
  }
  ctx.fillText(`Phone: ${guest.phone || 'N/A'}`, 76, guest.competitionTitle ? 434 : 392);

  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(76, 480, width - 152, 82);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 28px monospace';
  ctx.fillText(`PASS: ${passCode}`, 104, 532);

  const img = new Image();
  img.src = qrDataUrl;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Failed to load QR SVG onto pass canvas.'));
  });
  const qrSize = 310;
  ctx.drawImage(img, (width - qrSize) / 2, 605, qrSize, qrSize);

  ctx.fillStyle = '#64748b';
  ctx.font = '500 22px sans-serif';
  ctx.fillText('Show this QR pass at entry & check-in desk', 76, 995);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error('Failed to encode pass PNG.'));
      else resolve(blob);
    }, 'image/png');
  });
}

export default function GuestManagementPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const eventIdParam = searchParams.get('eventId') || searchParams.get('id') || '';

  const [isDark, setIsDark] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [guests, setGuests] = useState<GuestRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);
  const [showReportDropdown, setShowReportDropdown] = useState<boolean>(false);

  // WhatsApp Individual & Bulk States
  const [sendingGuestKey, setSendingGuestKey] = useState<string | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [showBulkModal, setShowBulkModal] = useState<boolean>(false);
  const [bulkMode, setBulkMode] = useState<'api' | 'share'>('api');
  const [bulkConsentConfirmed, setBulkConsentConfirmed] = useState<boolean>(false);
  const [isBulkSending, setIsBulkSending] = useState<boolean>(false);
  const [bulkProgress, setBulkProgress] = useState<{
    done: number;
    total: number;
    sent: number;
    skipped: number;
    failed: number;
  } | null>(null);
  const [toastMessage, setToastMessage] = useState<{ type: 'ok' | 'warn'; text: string } | null>(null);

  // Search and Filter States
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedEventId, setSelectedEventId] = useState<string>(eventIdParam);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedCompetition, setSelectedCompetition] = useState<string>('ALL');
  const [selectedAgeGroup, setSelectedAgeGroup] = useState<string>('ALL');

  // Edit Modal/Inline State
  const [editingId, setEditingId] = useState<number | string | null>(null);
  const [editForm, setEditForm] = useState<Partial<GuestRecord>>({});

  // Manager Profile Session State
  const [managerSession, setManagerSession] = useState<{
    id?: number;
    name: string;
    email: string;
    role: string;
  }>({ name: 'Manager', email: '', role: 'manager' });

  const getGuestKey = (g: GuestRecord) => String(g.id ?? g.guestId ?? g.qrToken ?? g.qr_token ?? g.name);

  useEffect(() => {
    async function resolveActiveSession() {
      try {
        if (!db.isOpen()) await db.open();
        const loggedInUser = await db.users.toCollection().first();
        if (loggedInUser) {
          setManagerSession({
            id: loggedInUser.id,
            name: loggedInUser.name || 'Core Manager',
            email: loggedInUser.identifier || '',
            role: loggedInUser.role || 'manager',
          });
        }
      } catch (err) {
        console.error('❌ Failed to parse session identity indexes:', err);
      }
    }
    resolveActiveSession();
  }, []);

  useEffect(() => {
    async function fetchGuests() {
      try {
        setLoading(true);
        if (!db.isOpen()) await db.open();

        const allGuests = await db.guests.toArray();
        const normalizedGuests: GuestRecord[] = allGuests.map((g: any) => ({
          ...g,
          ageGroupLabel: g.ageGroupLabel || g.AgeGroupLabel || g.age_group_label || null,
          competitionTitle: g.competitionTitle || g.CompetitionTitle || g.competition_title || null,
          eventId: g.eventId || g.event_id,
          whatsappOptIn: Boolean(g.whatsappOptIn ?? g.whatsapp_opt_in ?? false),
          whatsappStatus: g.whatsappStatus || g.whatsapp_status || 'unsent',
        }));

        setGuests(normalizedGuests);
      } catch (err) {
        console.error('Failed to load guest list from local DB:', err);
      } finally {
        setLoading(false);
      }
    }

    fetchGuests();
  }, []);

  const selectedEvent = useLiveQuery(async () => {
    if (!selectedEventId) return null;
    const numId = Number(selectedEventId);
    if (!isNaN(numId)) {
      return await db.events.get(numId);
    }
    return await db.events.where('slug').equals(selectedEventId).first();
  }, [selectedEventId]);

  const isMultiCompEvent = Boolean(
    selectedEvent?.isMultiCompetition ||
      selectedEvent?.type === 'exam' ||
      (selectedEvent?.competitions && selectedEvent.competitions.length > 0)
  );

  const filterOptions = useMemo(() => {
    const events = new Set<string>();
    const categories = new Set<string>();
    const competitions = new Set<string>();
    const ageGroups = new Set<string>();

    guests.forEach((g) => {
      if (g.eventId) events.add(String(g.eventId));
      if (g.category) categories.add(g.category);
      if (g.competitionTitle) competitions.add(g.competitionTitle);
      if (g.ageGroupLabel) ageGroups.add(g.ageGroupLabel);
    });

    return {
      events: Array.from(events),
      categories: Array.from(categories),
      competitions: Array.from(competitions),
      ageGroups: Array.from(ageGroups),
    };
  }, [guests]);

  const filteredGuests = useMemo(() => {
    return guests.filter((g) => {
      if (selectedEventId && String(g.eventId) !== selectedEventId) return false;
      if (selectedCategory !== 'ALL' && g.category !== selectedCategory) return false;
      if (selectedCompetition !== 'ALL' && g.competitionTitle !== selectedCompetition) return false;
      if (selectedAgeGroup !== 'ALL' && g.ageGroupLabel !== selectedAgeGroup) return false;

      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const nameMatch = g.name?.toLowerCase().includes(query);
        const phoneMatch = g.phone?.toLowerCase().includes(query);
        const tokenMatch = (g.qrToken || g.qr_token)?.toLowerCase().includes(query);
        if (!nameMatch && !phoneMatch && !tokenMatch) return false;
      }
      return true;
    });
  }, [guests, selectedEventId, selectedCategory, selectedCompetition, selectedAgeGroup, searchQuery]);

  const allFilteredSelected =
    filteredGuests.length > 0 && filteredGuests.every((g) => selectedKeys.has(getGuestKey(g)));

  const toggleSelectAllFiltered = () => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        filteredGuests.forEach((g) => next.delete(getGuestKey(g)));
      } else {
        filteredGuests.forEach((g) => next.add(getGuestKey(g)));
      }
      return next;
    });
  };

  const toggleSelectGuest = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const persistGuestWhatsAppState = async (
    guest: GuestRecord,
    patch: Partial<GuestRecord>
  ) => {
    const key = getGuestKey(guest);
    setGuests((prev) =>
      prev.map((item) => (getGuestKey(item) === key ? { ...item, ...patch } : item))
    );

    try {
      if (!db.isOpen()) await db.open();
      if (typeof guest.id === 'number') {
        await (db.guests as any).update(guest.id, patch);
      }
    } catch {
      // Keep UI state even if local store schema differs
    }
  };

  // Individual WhatsApp Pass Dispatch (Zero-cost Web Share + wa.me fallback)
  const handleSendIndividualPassWhatsApp = async (guest: GuestRecord) => {
    const key = getGuestKey(guest);
    setSendingGuestKey(key);
    setToastMessage(null);

    try {
      const phoneDigits = toIndiaWaDigits(guest.phone);
      if (!phoneDigits) {
        setToastMessage({ type: 'warn', text: `Invalid or missing phone for ${guest.name}.` });
        return;
      }

      const passCode = guest.qrToken || guest.qr_token || String(guest.guestId || guest.id || 'PASS');
      const eventTitle = guest.eventName || `Event #${guest.eventId}`;
      const message = `Namaste ${guest.name}, here is your entry pass (${passCode}) for ${eventTitle}. Reply STOP to opt out.`;

      const blob = await renderGuestPassBlob(guest);
      const fileName = `pass-${passCode.replace(/[^a-zA-Z0-9_-]/g, '-')}.png`;
      const file = new File([blob], fileName, { type: 'image/png' });

      const canShareFile =
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] });

      const sentAt = new Date().toISOString();

      if (canShareFile) {
        try {
          await navigator.share({ files: [file], title: `${eventTitle} Pass`, text: message });
          await persistGuestWhatsAppState(guest, {
            whatsappStatus: 'shared',
            whatsappSentAt: sentAt,
            syncStatus: 'pending',
          });
          setToastMessage({ type: 'ok', text: `Shared pass for ${guest.name} via OS share sheet.` });
          return;
        } catch (err: any) {
          if (err?.name === 'AbortError') return;
        }
      }

      downloadBlob(blob, fileName);
      const waUrl = `https://wa.me/${phoneDigits}?text=${encodeURIComponent(message)}`;
      window.open(waUrl, '_blank', 'noopener,noreferrer');

      await persistGuestWhatsAppState(guest, {
        whatsappStatus: 'fallback_opened',
        whatsappSentAt: sentAt,
        syncStatus: 'pending',
      });
      setToastMessage({
        type: 'ok',
        text: `Downloaded pass for ${guest.name}; attach it in the opened WhatsApp chat.`,
      });
    } catch (err: any) {
      setToastMessage({ type: 'warn', text: err?.message || 'Could not prepare WhatsApp pass.' });
    } finally {
      setSendingGuestKey(null);
    }
  };

  // Bulk WhatsApp Pass Dispatch (without client-side opt-in gating)
  const targetBulkGuests = useMemo(() => {
    if (selectedKeys.size > 0) {
      return guests.filter((g) => selectedKeys.has(getGuestKey(g)));
    }
    return filteredGuests;
  }, [guests, filteredGuests, selectedKeys]);

  const handleExecuteBulkWhatsApp = async () => {
    if (!bulkConsentConfirmed || targetBulkGuests.length === 0) return;

    setIsBulkSending(true);
    setToastMessage(null);
    const total = targetBulkGuests.length;
    let sent = 0;
    let skipped = 0;
    let failed = 0;
    setBulkProgress({ done: 0, total, sent: 0, skipped: 0, failed: 0 });

    for (let i = 0; i < targetBulkGuests.length; i++) {
      const guest = targetBulkGuests[i];
      const phoneDigits = toIndiaWaDigits(guest.phone);

      if (!phoneDigits) {
        skipped++;
      } else if (bulkMode === 'api') {
        try {
          const passId = guest.qrToken || guest.qr_token || guest.guestId || guest.id;
          const res = await fetch('/api/whatsapp/send-pass', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              passId,
              eventId: Number(guest.eventId),
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && data?.success) {
            sent++;
            await persistGuestWhatsAppState(guest, {
              whatsappStatus: 'sent',
              whatsappSentAt: new Date().toISOString(),
            });
          } else {
            failed++;
            await persistGuestWhatsAppState(guest, { whatsappStatus: 'failed' });
          }
        } catch {
          failed++;
        }
      } else {
        try {
          const blob = await renderGuestPassBlob(guest);
          const passCode = guest.qrToken || guest.qr_token || String(guest.guestId || guest.id || i + 1);
          downloadBlob(blob, `pass-${passCode.replace(/[^a-zA-Z0-9_-]/g, '-')}.png`);
          await persistGuestWhatsAppState(guest, {
            whatsappStatus: 'fallback_opened',
            whatsappSentAt: new Date().toISOString(),
            syncStatus: 'pending',
          });
          sent++;
        } catch {
          failed++;
        }
      }

      setBulkProgress({ done: i + 1, total, sent, skipped, failed });
    }

    setIsBulkSending(false);
    setShowBulkModal(false);
    setBulkConsentConfirmed(false);
    setToastMessage({
      type: failed > 0 ? 'warn' : 'ok',
      text: `Bulk WhatsApp complete: ${sent} processed, ${skipped} skipped (missing phone), ${failed} failed.`,
    });
  };

  // WhatsApp Registration Metrics Dispatcher
  const handleSendRegistrationMetricsToWhatsApp = () => {
    const totalCount = guests.length;
    const currentDateTime = new Date().toLocaleString();
    const categoryCounts: Record<string, number> = {};
    const compAgeCounts: Record<string, Record<string, number>> = {};

    guests.forEach((g) => {
      const cat = g.category || 'Uncategorized';
      categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;

      const comp = g.competitionTitle || 'Other Category';
      const age = g.ageGroupLabel || 'N/A';

      if (!compAgeCounts[comp]) compAgeCounts[comp] = {};
      compAgeCounts[comp][age] = (compAgeCounts[comp][age] || 0) + 1;
    });

    let message = `📋 *Event Registration Metrics Report*\n`;
    message += `📅 *Report Date/Time:* ${currentDateTime}\n\n`;
    message += `• *Total Registrations (till now):* ${totalCount}\n\n`;
    message += `📊 *Breakdown by Category:*\n`;
    Object.entries(categoryCounts).forEach(([cat, count]) => {
      message += `  - ${cat}: ${count}\n`;
    });
    message += `\n🎯 *Breakdown by Competition & Age Groups:*\n`;
    Object.entries(compAgeCounts).forEach(([comp, ageGroups]) => {
      message += `• *${comp}:*\n`;
      Object.entries(ageGroups).forEach(([age, count]) => {
        message += `  - ${age}: ${count}\n`;
      });
    });
    message += `\n_*Generated via Mithila Aayojan Platform (Powered by LYSS Technology, Madhubani)*_`;

    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`, '_blank');
  };

  // PDF Export Handler
  const handleDownloadPdf = (reportType: 'all' | 'competition' | 'ageGroup', targetVal?: string) => {
    setShowReportDropdown(false);
    setIsGeneratingPdf(true);
    try {
      const printWindow = window.open('', '_blank');
      if (!printWindow) {
        alert('Please allow popups to download the PDF report.');
        setIsGeneratingPdf(false);
        return;
      }

      const reportGuests = guests.filter((g) => {
        if (selectedEventId && String(g.eventId) !== selectedEventId) return false;
        if (reportType === 'competition' && targetVal && g.competitionTitle !== targetVal) return false;
        if (reportType === 'ageGroup' && targetVal && g.ageGroupLabel !== targetVal) return false;
        return true;
      });

      let ageCategorySumsHtml = '';
      if (reportType === 'competition' && targetVal) {
        const ageSums: Record<string, number> = {};
        reportGuests.forEach((g) => {
          const ageLabel = g.ageGroupLabel || 'Unspecified';
          ageSums[ageLabel] = (ageSums[ageLabel] || 0) + 1;
        });

        ageCategorySumsHtml = `
          <div class="summary-box">
            <div class="summary-title">Summary Breakdown</div>
            <div class="summary-total">Total Registrations for this Competition: <strong>${reportGuests.length}</strong></div>
            <div class="age-pills">
              ${Object.entries(ageSums)
                .map(([age, count]) => `<span class="age-pill"><strong>${age}:</strong> ${count}</span>`)
                .join('')}
            </div>
          </div>
        `;
      }

      const reportTitle =
        reportType === 'competition'
          ? `Competition Report: ${targetVal}`
          : reportType === 'ageGroup'
          ? `Age Category Report: ${targetVal}`
          : `Complete Guest Directory Report`;

      const htmlContent = `
        <!DOCTYPE html>
        <html>
          <head>
            <title>${reportTitle} - Mithila Aayojan</title>
            <style>
              body { font-family: Helvetica, Arial, sans-serif; color: #1e293b; padding: 20px; margin: 0; }
              h1 { font-size: 18px; font-weight: 800; margin-bottom: 4px; text-transform: uppercase; color: #0f172a; }
              .subtitle { font-size: 12px; font-weight: 600; color: #2563eb; margin-bottom: 2px; }
              p { font-size: 11px; color: #64748b; margin-top: 0; margin-bottom: 15px; }
              .summary-box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px 16px; margin-bottom: 20px; }
              .summary-title { font-size: 11px; font-weight: 800; text-transform: uppercase; color: #334155; margin-bottom: 6px; }
              .summary-total { font-size: 12px; color: #0f172a; margin-bottom: 8px; }
              .age-pills { display: flex; flex-wrap: wrap; gap: 8px; }
              .age-pill { background: #e2e8f0; color: #1e293b; font-size: 10px; padding: 4px 8px; border-radius: 6px; border: 1px solid #cbd5e1; }
              table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 10px; }
              th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
              th { background-color: #f1f5f9; font-weight: 700; text-transform: uppercase; color: #334155; }
              tr:nth-child(even) { background-color: #f8fafc; }
              .footer { margin-top: 30px; font-size: 9px; color: #94a3b8; text-align: center; border-top: 1px solid #e2e8f0; padding-top: 10px; }
            </style>
          </head>
          <body>
            <h1>Mithila Aayojan - Report</h1>
            <div class="subtitle">${reportTitle}</div>
            <p>Generated on: ${new Date().toLocaleString()}${selectedEventId ? ` | Event ID: ${selectedEventId}` : ''}</p>
            ${ageCategorySumsHtml}
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Attendee Name</th>
                  <th>Mobile</th>
                  <th>Token / Event</th>
                  <th>Category / Competition</th>
                  <th>Age Group</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                ${reportGuests
                  .map(
                    (g, idx) => `
                  <tr>
                    <td>${idx + 1}</td>
                    <td><strong>${g.name}</strong></td>
                    <td>${g.phone || 'N/A'}</td>
                    <td>${g.qrToken || g.qr_token || 'N/A'}</td>
                    <td>${g.category || 'General'} ${g.competitionTitle ? `<br><span style="color:#64748b">${g.competitionTitle}</span>` : ''}</td>
                    <td>${g.ageGroupLabel || 'N/A'}</td>
                    <td>${g.isCheckedIn || g.checkInTime ? 'Checked-In' : 'Registered'}</td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
            <div class="footer">Powered by Lyss Technology Pvt Ltd | Mithila Aayojan Ecosystem</div>
            <script>
              window.onload = function() {
                window.print();
                window.setTimeout(function() { window.close(); }, 500);
              };
            </script>
          </body>
        </html>
      `;

      printWindow.document.write(htmlContent);
      printWindow.document.close();
    } catch (err) {
      console.error('PDF generation failed:', err);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleStartEdit = (guest: GuestRecord) => {
    const recordId = guest.id || guest.guestId;
    setEditingId(recordId || null);
    setEditForm({ ...guest });
  };

  const handleSaveEdit = async (id: number | string) => {
    try {
      if (!db.isOpen()) await db.open();
      const target = guests.find((g) => (g.id || g.guestId) === id);
      if (!target) return;

      const { id: _, guestId: __, ...fieldsToUpdate } = editForm;
      const updatedRecord = {
        ...target,
        ...fieldsToUpdate,
        syncStatus: 'pending',
      };

      if (target.id && typeof target.id === 'number') {
        await db.eventRegistrations.update(target.id, {
          ...fieldsToUpdate,
          syncStatus: 'pending',
        } as any);
      } else {
        await db.eventRegistrations.put(updatedRecord as any);
      }

      setGuests((prev) => prev.map((g) => ((g.id || g.guestId) === id ? updatedRecord : g)));
      setEditingId(null);
      setEditForm({});
    } catch (err) {
      console.error('Failed to update guest record:', err);
    }
  };

  const theme = {
    bg: isDark ? 'bg-[#020617] text-slate-100' : 'bg-slate-50 text-slate-900',
    sidebar: isDark ? 'bg-[#020617] border-white/5 text-slate-100' : 'bg-white border-slate-200 text-slate-900',
    card: isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-white border-slate-200 shadow-sm',
    inputBg: isDark
      ? 'bg-slate-950 border-slate-800 text-slate-200 placeholder-slate-500'
      : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400',
    tableBg: isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-xl',
    tableHead: isDark
      ? 'bg-slate-950 text-slate-400 border-slate-800'
      : 'bg-slate-100 text-slate-600 border-slate-200',
    tableRowHover: isDark ? 'hover:bg-slate-800/40 divide-slate-800/60' : 'hover:bg-slate-50 divide-slate-100',
    accentBg: 'bg-blue-600',
  };

  if (loading) {
    return (
      <div className={`h-screen w-full flex flex-col items-center justify-center ${theme.bg}`}>
        <Loader2 className="w-8 h-8 animate-spin text-blue-600 mb-2" />
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
          Loading Guest Directory...
        </p>
      </div>
    );
  }

  return (
    <div className={`flex h-screen w-screen ${theme.bg} transition-colors duration-500 overflow-hidden relative`}>
      {isSidebarOpen && (
        <div
          onClick={() => setIsSidebarOpen(false)}
          className="lg:hidden fixed inset-0 z-50 bg-black/60 backdrop-blur-sm transition-opacity"
        />
      )}

      <aside
        className={`
        fixed lg:static top-0 left-0 bottom-0 z-50 w-72 lg:w-64 border-r ${theme.sidebar} p-6 flex flex-col justify-between h-full shrink-0 transition-transform duration-300
        ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
      `}
      >
        <div className="space-y-6 overflow-y-auto custom-scrollbar">
          <div className="flex items-center justify-between px-2">
            <div className="flex items-center gap-3">
              <div className={`w-8 h-8 ${theme.accentBg} rounded-lg flex items-center justify-center font-black text-white`}>
                A
              </div>
              <span className="font-black tracking-tighter text-lg uppercase">
                Mithila <span className="text-blue-600 dark:text-blue-500">Aayojan</span>
              </span>
            </div>

            <button onClick={() => setIsSidebarOpen(false)} className="lg:hidden p-1.5 rounded-lg text-slate-400">
              <X size={20} />
            </button>
          </div>

          <Link
            href="/dashboard-eventManagers/profile"
            className={`p-3 rounded-2xl border transition-all flex items-center justify-between group ${
              isDark ? 'bg-white/5 border-white/10 hover:border-blue-500/50' : 'bg-slate-50 border-slate-200 hover:border-blue-400'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-blue-600 text-white font-black text-xs flex items-center justify-center shrink-0">
                {managerSession.name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 text-left">
                <div className="flex items-center gap-1">
                  <span className="text-xs font-bold truncate">{managerSession.name}</span>
                  <Crown size={12} className="text-amber-500 shrink-0" />
                </div>
                <p className="text-[10px] text-slate-500 truncate">{managerSession.email || 'Manager Workspace'}</p>
              </div>
            </div>
            <ChevronRight size={14} className="text-slate-400 shrink-0" />
          </Link>

          <nav className="space-y-1">
            {[
              { icon: LayoutDashboard, label: 'Overview', route: '/dashboard' },
              { icon: Users, label: 'Guest List', route: '/guests', active: true },
              { icon: UserCheck, label: 'Volunteers', route: '/dashboard' },
              { icon: QrCode, label: 'Check-in Desk', route: '/dashboard' },
              { icon: Settings, label: 'Event Settings', route: '/dashboard' },
              { icon: User, label: 'Manager Profile', route: '/dashboard-eventManagers/profile' },
            ].map((item) => (
              <button
                key={item.label}
                onClick={() => router.push(item.route)}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-bold transition-all ${
                  item.active
                    ? `${theme.accentBg} text-white shadow-lg`
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5'
                }`}
              >
                <item.icon size={18} /> {item.label}
              </button>
            ))}
          </nav>
        </div>

        <div className="pt-4 border-t border-inherit">
          <LogoutButton />
        </div>
      </aside>

      <main className="flex-1 flex flex-col space-y-6 p-4 sm:p-8 overflow-y-auto custom-scrollbar">
        <header className="flex items-center justify-between pb-4 border-b border-inherit gap-4">
          <div className="flex items-center gap-3">
            <button onClick={() => setIsSidebarOpen(!isSidebarOpen)} className={`lg:hidden p-2.5 rounded-xl border ${theme.inputBg}`}>
              <Menu size={18} />
            </button>
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
                <Users className="w-7 h-7 text-blue-600 dark:text-blue-500" />
                Guest List Management
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Filter, search, and send individual or bulk WhatsApp passes locally.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <SyncStatusBar />
            <button
              onClick={() => setIsDark(!isDark)}
              className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-all ${theme.inputBg}`}
              title="Toggle Theme"
            >
              {isDark ? <Sun size={18} className="text-blue-400" /> : <Moon size={18} className="text-amber-500" />}
            </button>
          </div>
        </header>

        {toastMessage && (
          <div
            className={`flex items-center justify-between px-4 py-2.5 rounded-xl border text-xs font-semibold ${
              toastMessage.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-amber-50 border-amber-200 text-amber-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {toastMessage.type === 'ok' ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
              <span>{toastMessage.text}</span>
            </div>
            <button onClick={() => setToastMessage(null)} className="opacity-70 hover:opacity-100">
              <X size={14} />
            </button>
          </div>
        )}

        {/* ACTION BAR: COUNT, REPORT, BULK WHATSAPP PASSES, METRICS */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-pulse" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Registered Guests
            </span>
            <span className="text-xs font-mono font-black text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-500/10 px-2.5 py-0.5 rounded-lg border border-blue-200 dark:border-blue-500/20">
              {filteredGuests.length} <span className="text-[10px] text-slate-400 font-normal">/ {guests.length} total</span>
            </span>
            {selectedKeys.size > 0 && (
              <span className="text-[11px] font-bold bg-emerald-500/10 text-emerald-600 px-2.5 py-0.5 rounded-lg border border-emerald-500/20">
                {selectedKeys.size} selected
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap justify-end">
            <button
              onClick={() => {
                setBulkConsentConfirmed(false);
                setBulkProgress(null);
                setShowBulkModal(true);
              }}
              disabled={targetBulkGuests.length === 0 || isBulkSending}
              className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all shadow-md shadow-indigo-600/20 disabled:opacity-50 cursor-pointer"
            >
              <Send size={14} />
              Bulk WhatsApp Passes ({targetBulkGuests.length})
            </button>

            <div className="relative">
              <button
                onClick={() => setShowReportDropdown(!showReportDropdown)}
                disabled={isGeneratingPdf || filteredGuests.length === 0}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all shadow-md shadow-blue-600/20 disabled:opacity-50 cursor-pointer"
              >
                {isGeneratingPdf ? <Loader2 size={15} className="animate-spin" /> : <FileDown size={15} />}
                Download Report
                <ChevronDown size={14} />
              </button>

              {showReportDropdown && (
                <div
                  className={`absolute right-0 mt-2 w-64 rounded-2xl shadow-2xl border z-50 overflow-hidden ${
                    isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
                  }`}
                >
                  <div className="p-2 border-b border-inherit">
                    <button
                      onClick={() => handleDownloadPdf('all')}
                      className="w-full text-left px-3 py-2 rounded-xl text-xs font-bold hover:bg-blue-600 hover:text-white transition cursor-pointer"
                    >
                      📄 Complete Guest List Report
                    </button>
                  </div>

                  {isMultiCompEvent && (
                    <div className="p-2 space-y-2 max-h-60 overflow-y-auto custom-scrollbar">
                      <div>
                        <div className="px-3 py-1 text-[10px] font-black uppercase tracking-widest text-slate-400">
                          Competition-wise (with Age Sums)
                        </div>
                        {filterOptions.competitions.map((comp) => (
                          <button
                            key={comp}
                            onClick={() => handleDownloadPdf('competition', comp)}
                            className="w-full text-left px-3 py-1.5 rounded-lg text-xs font-semibold hover:bg-blue-500/10 hover:text-blue-500 transition truncate cursor-pointer"
                          >
                            🎯 {comp}
                          </button>
                        ))}
                      </div>
                      <div className="pt-1 border-t border-inherit">
                        <div className="px-3 py-1 text-[10px] font-black uppercase tracking-widest text-slate-400">
                          Age Category-wise
                        </div>
                        {filterOptions.ageGroups.map((age) => (
                          <button
                            key={age}
                            onClick={() => handleDownloadPdf('ageGroup', age)}
                            className="w-full text-left px-3 py-1.5 rounded-lg text-xs font-semibold hover:bg-blue-500/10 hover:text-blue-500 transition truncate cursor-pointer"
                          >
                            👤 {age}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              onClick={handleSendRegistrationMetricsToWhatsApp}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all shadow-md shadow-emerald-600/20 cursor-pointer"
            >
              <MessageSquareShare size={15} />
              Metrics
            </button>
          </div>
        </div>

        {/* SEARCH & FILTERS PANEL */}
        <div className={`${theme.card} p-4 rounded-2xl shadow-lg grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3`}>
          <div className="relative lg:col-span-2">
            <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search by name, mobile, or token..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={`w-full border rounded-xl pl-9 pr-4 py-2 text-xs focus:outline-none focus:border-blue-500 ${theme.inputBg}`}
            />
          </div>

          <select
            value={selectedEventId}
            onChange={(e) => setSelectedEventId(e.target.value)}
            className={`w-full border rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-blue-500 ${theme.inputBg}`}
          >
            <option value="">All Events</option>
            {filterOptions.events.map((id) => (
              <option key={id} value={id}>
                Event ID: {id}
              </option>
            ))}
          </select>

          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className={`w-full border rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-blue-500 ${theme.inputBg}`}
          >
            <option value="ALL">All Categories</option>
            {filterOptions.categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            value={selectedCompetition}
            onChange={(e) => setSelectedCompetition(e.target.value)}
            className={`w-full border rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-blue-500 ${theme.inputBg}`}
          >
            <option value="ALL">All Competitions</option>
            {filterOptions.competitions.map((comp) => (
              <option key={comp} value={comp}>
                {comp}
              </option>
            ))}
          </select>
        </div>

        {/* GUEST TABLE */}
        <div className={`${theme.tableBg} rounded-2xl overflow-hidden flex-1`}>
          <div className="overflow-x-auto max-h-[60vh] custom-scrollbar">
            <table className="w-full text-left border-collapse text-xs">
              <thead className={`sticky top-0 uppercase tracking-wider border-b z-10 ${theme.tableHead}`}>
                <tr>
                  <th className="py-3 px-3 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={allFilteredSelected}
                      onChange={toggleSelectAllFiltered}
                      aria-label="Select all filtered guests"
                      className="rounded cursor-pointer"
                    />
                  </th>
                  <th className="py-3 px-3 font-semibold w-12 text-center">#</th>
                  <th className="py-3 px-3 font-semibold">Attendee Name</th>
                  <th className="py-3 px-3 font-semibold">Contact / Mobile</th>
                  <th className="py-3 px-3 font-semibold">Token & Event</th>
                  <th className="py-3 px-3 font-semibold">Category / Comp</th>
                  <th className="py-3 px-3 font-semibold text-center">Pass / WA Status</th>
                  <th className="py-3 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${theme.tableRowHover}`}>
                {filteredGuests.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center py-12 text-slate-500 font-semibold">
                      No matching guest records found.
                    </td>
                  </tr>
                ) : (
                  filteredGuests.map((guest, index) => {
                    const key = getGuestKey(guest);
                    const recordId = guest.id || guest.guestId;
                    const isEditing = editingId === recordId;
                    const isSendingThis = sendingGuestKey === key;

                    return (
                      <tr key={key} className="transition-colors">
                        <td className="py-3 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={selectedKeys.has(key)}
                            onChange={() => toggleSelectGuest(key)}
                            aria-label={`Select ${guest.name}`}
                            className="rounded cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-3 text-center font-mono text-slate-400 font-bold">{index + 1}</td>
                        <td className="py-3 px-3 font-medium">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editForm.name || ''}
                              onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                              className={`border rounded px-2 py-1 text-xs w-full ${theme.inputBg}`}
                            />
                          ) : (
                            guest.name
                          )}
                        </td>
                        <td className="py-3 px-3 text-slate-500 dark:text-slate-400">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editForm.phone || ''}
                              onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                              className={`border rounded px-2 py-1 text-xs w-full ${theme.inputBg}`}
                            />
                          ) : (
                            guest.phone || 'N/A'
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono">
                          <div className="text-blue-600 dark:text-blue-400 font-bold">
                            {guest.qrToken || guest.qr_token || 'No Token'}
                          </div>
                          <div className="text-[10px] text-slate-400">Event ID: {guest.eventId}</div>
                        </td>
                        <td className="py-3 px-3">
                          <span className="inline-block bg-blue-500/10 text-blue-600 dark:text-blue-400 px-2 py-0.5 rounded text-[10px] font-semibold">
                            {guest.category || 'General'}
                          </span>
                          {guest.competitionTitle && (
                            <div className="text-slate-500 dark:text-slate-300 mt-0.5 text-[11px]">
                              {guest.competitionTitle}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <div className="flex flex-col items-center gap-1">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                guest.isCheckedIn || guest.checkInTime
                                  ? 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/30'
                                  : 'bg-amber-500/10 text-amber-600 border border-amber-500/30'
                              }`}
                            >
                              {guest.isCheckedIn || guest.checkInTime ? 'Checked-In' : 'Registered'}
                            </span>
                            {guest.whatsappStatus && guest.whatsappStatus !== 'unsent' && (
                              <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                                WA: {guest.whatsappStatus}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleSendIndividualPassWhatsApp(guest)}
                              disabled={isSendingThis || !guest.phone}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-[11px] font-bold transition disabled:opacity-40 cursor-pointer"
                              title="Send pass on WhatsApp (Share / Download fallback)"
                            >
                              {isSendingThis ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Share2 className="w-3.5 h-3.5" />
                              )}
                              <span>Pass</span>
                            </button>

                            {isEditing ? (
                              <>
                                <button
                                  onClick={() => handleSaveEdit(recordId!)}
                                  className="p-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl transition cursor-pointer"
                                  title="Save"
                                >
                                  <Save className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => setEditingId(null)}
                                  className="p-1.5 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl transition cursor-pointer"
                                  title="Cancel"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : (
                              <button
                                onClick={() => handleStartEdit(guest)}
                                className="p-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-blue-600 hover:text-white text-slate-600 dark:text-slate-300 rounded-xl transition cursor-pointer"
                                title="Edit Record"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* BULK WHATSAPP MODAL */}
        {showBulkModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <div
              className={`w-full max-w-lg rounded-3xl border p-6 shadow-2xl space-y-4 ${
                isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold">Bulk WhatsApp Pass Delivery</h3>
                <button onClick={() => setShowBulkModal(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                  <X size={18} />
                </button>
              </div>

              <p className="text-xs text-slate-500">
                Target batch: <span className="font-bold text-slate-800 dark:text-slate-200">{targetBulkGuests.length}</span>{' '}
                {selectedKeys.size > 0 ? 'selected guests' : 'filtered guests'}.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <button
                  type="button"
                  onClick={() => setBulkMode('api')}
                  className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                    bulkMode === 'api'
                      ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="font-bold">Automated Send</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Send passes directly to guests on WhatsApp.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setBulkMode('share')}
                  className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                    bulkMode === 'share'
                      ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="font-bold">Download Passes</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Save PNG passes locally to share manually.
                  </div>
                </button>
              </div>

              <label className="flex items-start gap-2.5 text-xs cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={bulkConsentConfirmed}
                  onChange={(e) => setBulkConsentConfirmed(e.target.checked)}
                  className="mt-0.5 rounded"
                />
                <span>
                  Selected guests have given consent for sending messages on WhatsApp.
                </span>
              </label>

              {bulkProgress && (
                <div className="rounded-xl bg-slate-100 dark:bg-slate-950 p-3 text-xs font-mono">
                  Progress: {bulkProgress.done}/{bulkProgress.total} · Processed: {bulkProgress.sent} · Skipped:{' '}
                  {bulkProgress.skipped} · Failed: {bulkProgress.failed}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowBulkModal(false)}
                  disabled={isBulkSending}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleExecuteBulkWhatsApp}
                  disabled={!bulkConsentConfirmed || isBulkSending}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {isBulkSending && <Loader2 size={14} className="animate-spin" />}
                  {isBulkSending ? 'Processing...' : 'Start Bulk Dispatch'}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

