import { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  FolderOpen,
  FileText,
  Globe,
  Headphones,
  Image as ImageIcon,
  Laptop,
  Mail,
  Music,
  ShieldAlert,
  Table,
  X,
} from 'lucide-react';
import type { AssistUiButton, AssistUiCard, CockpitActionCard, CockpitConfig } from './types';

const API_BASE = import.meta.env.VITE_BYRUMMET_API_URL ?? 'https://api.byrummet.dk';
const DEVICE_TOKEN = import.meta.env.VITE_CUSTOMER_TOKEN ?? 'dev-erik-token-change-me';

const ERIK_ACTIONS: CockpitActionCard[] = [
  {
    id: 'syngsammen',
    title: 'SyngSammen & Sangblade',
    subtitle: 'Dine sangblade og sætlister',
    icon: 'music',
    actionType: 'open_folder',
    target: 'C:\\ertbasis\\personligt ert\\syngsammen',
    requiresConfirm: false,
  },
  {
    id: 'dokumenter',
    title: 'Mine dokumenter',
    subtitle: 'Sundhed, økonomi og breve',
    icon: 'file-text',
    actionType: 'open_folder',
    target: 'C:\\ertbasis\\dokumenter ert',
    requiresConfirm: false,
  },
  {
    id: 'it-ting',
    title: 'Mine IT-ting',
    subtitle: 'Logbog og vejledninger',
    icon: 'laptop',
    actionType: 'open_folder',
    target: 'C:\\ertbasis\\IT ert',
    requiresConfirm: false,
  },
  {
    id: 'ertbasis',
    title: 'Hele min mappe (ertbasis)',
    subtitle: 'Åbn alt samlet ét sted',
    icon: 'folder',
    actionType: 'open_folder',
    target: 'C:\\ertbasis',
    requiresConfirm: false,
  },
  {
    id: 'tv-pauseskaerm',
    title: 'Google Fotos',
    subtitle: 'Billeder og TV-pauseskærm',
    icon: 'image',
    actionType: 'open_url',
    target: 'https://photos.google.com',
    requiresConfirm: false,
  },
  {
    id: 'gmail',
    title: 'Gmail',
    subtitle: 'Læs og skriv e-mails',
    icon: 'mail',
    actionType: 'open_url',
    target: 'https://mail.google.com',
    requiresConfirm: false,
  },
];

const OFFLINE_FALLBACK: CockpitConfig = {
  customer: {
    id: 'cust_erik_thomsen',
    slug: 'erik-thomsen',
    name: 'Erik Thomsen',
    plan: 'tryghed',
    activeConsent: false,
    consentUpdatedAt: null,
  },
  avatar: {
    name: 'Rasmus',
    greeting: 'Hej Erik!',
    imageUrl: '',
  },
  skin: {
    theme: 'high-contrast-warm',
    fontScale: 'xlarge',
    buttonSize: 'large',
    confirmBeforeFileAction: true,
    accentColor: '#2D5A27',
  },
  actions: ERIK_ACTIONS,
};

function getDanishGreeting(now: Date): string {
  const h = now.getHours();
  if (h < 10) return 'Godmorgen';
  if (h < 12) return 'God formiddag';
  if (h < 18) return 'God eftermiddag';
  return 'Godaften';
}

function formatDanishDate(now: Date): string {
  const text = now.toLocaleDateString('da-DK', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function formatDanishTime(now: Date): string {
  return now.toLocaleTimeString('da-DK', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

async function invokeTauri<T = unknown>(
  cmd: string,
  args?: Record<string, string>
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const data = (await invoke(cmd, args)) as T;
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

function renderIcon(name: string) {
  switch (name) {
    case 'music':
      return <Music size={26} strokeWidth={2.1} />;
    case 'folder':
      return <FolderOpen size={26} strokeWidth={2.1} />;
    case 'image':
      return <ImageIcon size={26} strokeWidth={2.1} />;
    case 'file-text':
      return <FileText size={26} strokeWidth={2.1} />;
    case 'laptop':
      return <Laptop size={26} strokeWidth={2.1} />;
    case 'mail':
      return <Mail size={26} strokeWidth={2.1} />;
    case 'table':
      return <Table size={26} strokeWidth={2.1} />;
    default:
      return <Globe size={26} strokeWidth={2.1} />;
  }
}

interface CalendarEvent {
  title: string;
  start: Date;
  allDay: boolean;
}

function parseIcsDate(raw: string): { date: Date; allDay: boolean } | null {
  const clean = raw.trim();
  // Heldags: YYYYMMDD
  if (/^\d{8}$/.test(clean)) {
    const y = Number(clean.slice(0, 4));
    const m = Number(clean.slice(4, 6)) - 1;
    const d = Number(clean.slice(6, 8));
    return { date: new Date(y, m, d, 0, 0, 0), allDay: true };
  }
  // Tidspunkt: YYYYMMDDTHHMMSS(Z)
  const m = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
  if (!m) return null;
  const [, yy, mo, dd, hh, mi, ss, z] = m;
  if (z === 'Z') {
    return {
      date: new Date(Date.UTC(Number(yy), Number(mo) - 1, Number(dd), Number(hh), Number(mi), Number(ss))),
      allDay: false,
    };
  }
  return {
    date: new Date(Number(yy), Number(mo) - 1, Number(dd), Number(hh), Number(mi), Number(ss)),
    allDay: false,
  };
}

function parseUpcomingIcs(icsText: string, limit = 3): CalendarEvent[] {
  // Folded lines i iCal: fjern \r\n efterfulgt af mellemrum/tab
  const unfolded = icsText.replace(/\r?\n[ \t]/g, '');
  const blocks = unfolded.split('BEGIN:VEVENT').slice(1);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const events: CalendarEvent[] = [];

  for (const block of blocks) {
    const endIdx = block.indexOf('END:VEVENT');
    const body = endIdx >= 0 ? block.slice(0, endIdx) : block;
    let summary = '';
    let dtStartRaw = '';
    for (const line of body.split(/\r?\n/)) {
      if (line.startsWith('SUMMARY')) {
        const sep = line.indexOf(':');
        if (sep >= 0) summary = line.slice(sep + 1).replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\n/g, ' ').trim();
      } else if (line.startsWith('DTSTART')) {
        const sep = line.indexOf(':');
        if (sep >= 0) dtStartRaw = line.slice(sep + 1).trim();
      }
    }
    if (!summary || !dtStartRaw) continue;
    const parsed = parseIcsDate(dtStartRaw);
    if (!parsed) continue;
    const cutoff = parsed.allDay ? startOfToday : now.getTime() - 15 * 60 * 1000;
    if (parsed.date.getTime() >= cutoff) {
      events.push({ title: summary, start: parsed.date, allDay: parsed.allDay });
    }
  }
  events.sort((a, b) => a.start.getTime() - b.start.getTime());
  return events.slice(0, limit);
}

function formatEventWhen(ev: CalendarEvent): string {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const evDay = new Date(ev.start.getFullYear(), ev.start.getMonth(), ev.start.getDate());
  const diffDays = Math.round((evDay.getTime() - today.getTime()) / 86400000);
  const dayLabel =
    diffDays === 0
      ? 'I dag'
      : diffDays === 1
        ? 'I morgen'
        : ev.start.toLocaleDateString('da-DK', { weekday: 'short', day: 'numeric', month: 'short' });
  if (ev.allDay) return dayLabel;
  const timeStr = ev.start.toLocaleTimeString('da-DK', { hour: '2-digit', minute: '2-digit' });
  return `${dayLabel} · ${timeStr}`;
}

export default function App() {
  const [config, setConfig] = useState<CockpitConfig>(OFFLINE_FALLBACK);
  const [now, setNow] = useState<Date>(() => new Date());
  const [wallpapers, setWallpapers] = useState<string[]>([]);
  const [wallpaperIdx, setWallpaperIdx] = useState(0);
  const [prevPhoto, setPrevPhoto] = useState<string | null>(null);
  const [photoFade, setPhotoFade] = useState(false);

  // Rasmus' animerede Flow-avatar inde i cirklen (statisk fallback hvis video ikke findes)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [idleVideoUrl, setIdleVideoUrl] = useState<string | null>(null);
  const [activeVideoUrl, setActiveVideoUrl] = useState<string | null>(null);
  const [avatarActive, setAvatarActive] = useState(false);
  const [buddyOpen, setBuddyOpen] = useState(false);
  const [calEvents, setCalEvents] = useState<CalendarEvent[] | null>(null);
  const activeVideoRef = useRef<HTMLVideoElement | null>(null);
  const activeTimerRef = useRef<number | null>(null);

  const [prompt, setPrompt] = useState('');
  const [assistCard, setAssistCard] = useState<AssistUiCard | null>(null);
  const [assistBusy, setAssistBusy] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    actionType: CockpitActionCard['actionType'] | 'escalate';
    target: string;
  } | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(t);
  }, []);

  // Hent Eriks header-billeder + Rasmus' avatar & Flow-videoer lokalt fra C:\ertbasis\Baggrund
  useEffect(() => {
    invokeTauri<string[]>('list_wallpapers').then((res) => {
      if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
        setWallpapers(res.data);
      }
    });
    invokeTauri<string | null>('get_avatar').then((res) => {
      if (res.ok && typeof res.data === 'string' && res.data.startsWith('data:image/')) {
        setAvatarUrl(res.data);
      }
    });
    invokeTauri<string | null>('get_helper_avatar').then((res) => {
      if (res.ok && typeof res.data === 'string' && res.data.startsWith('data:image/')) {
        setAvatarUrl((prev) => prev ?? res.data);
      }
    });
    invokeTauri<string | null>('get_avatar_video', { mode: 'idle' }).then((res) => {
      if (res.ok && typeof res.data === 'string' && res.data.startsWith('data:video/')) {
        setIdleVideoUrl(res.data);
      }
    });
    invokeTauri<string | null>('get_avatar_video', { mode: 'active' }).then((res) => {
      if (res.ok && typeof res.data === 'string' && res.data.startsWith('data:video/')) {
        setActiveVideoUrl(res.data);
      }
    });
    const loadCalendar = () => {
      invokeTauri<string | null>('get_calendar_ics').then((res) => {
        if (res.ok && typeof res.data === 'string' && res.data.includes('BEGIN:VCALENDAR')) {
          setCalEvents(parseUpcomingIcs(res.data, 3));
        }
      });
    };
    loadCalendar();
    const calTimer = window.setInterval(loadCalendar, 10 * 60 * 1000);
    return () => window.clearInterval(calTimer);
  }, []);

  // Skift roligt header-billede hvert 30. sekund med blød crossfade
  useEffect(() => {
    if (wallpapers.length <= 1) return;
    const t = window.setInterval(() => {
      cycleWallpaper();
    }, 30000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallpapers.length, wallpaperIdx]);

  useEffect(() => {
    fetch(`${API_BASE}/v1/cockpit/config`, {
      headers: { Authorization: `Bearer ${DEVICE_TOKEN}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: CockpitConfig | null) => {
        if (data?.customer) {
          setConfig({ ...data, actions: ERIK_ACTIONS });
        }
      })
      .catch(() => {
        // Offline fallback bevares automatisk
      });
  }, []);

  function cycleWallpaper() {
    if (wallpapers.length <= 1) return;
    setPrevPhoto(wallpapers[wallpaperIdx] ?? null);
    setPhotoFade(true);
    setWallpaperIdx((prev) => (prev + 1) % wallpapers.length);
    window.setTimeout(() => {
      setPhotoFade(false);
    }, 700);
  }

  function handleAvatarClick() {
    setBuddyOpen((v) => !v);
    setAvatarActive(true);
    if (activeVideoRef.current) {
      activeVideoRef.current.currentTime = 0;
      void activeVideoRef.current.play().catch(() => {});
    }
    if (activeTimerRef.current) {
      window.clearTimeout(activeTimerRef.current);
    }
    activeTimerRef.current = window.setTimeout(() => {
      setAvatarActive(false);
    }, 4500);
  }

  async function executeAction(actionType: CockpitActionCard['actionType'] | 'escalate', target: string) {
    if (actionType === 'escalate') {
      await triggerHelp();
      return;
    }
    if (actionType === 'open_url') {
      const res = await invokeTauri('open_url', { url: target });
      if (!res.ok) window.open(target, '_blank', 'noopener,noreferrer');
      setStatusNotice('Åbner siden i din browser...');
      return;
    }
    if (actionType === 'open_folder') {
      const res = await invokeTauri('open_folder', { path: target });
      setStatusNotice(
        res.ok ? `Åbner mappen ${target}` : `Kunne ikke åbne mappen: ${res.error}`
      );
      return;
    }
    if (actionType === 'open_app' || actionType === 'open_template') {
      const res = await invokeTauri('open_app', { app: target });
      setStatusNotice(
        res.ok ? `Åbner ${target}...` : `Kunne ikke åbne programmet: ${res.error}`
      );
    }
  }

  function handleCardClick(card: {
    title: string;
    actionType: CockpitActionCard['actionType'] | 'escalate';
    target: string;
    requiresConfirm: boolean;
  }) {
    setBuddyOpen(false);
    // Kræv kun bekræftelse ved skærmdeling ('escalate') eller handlinger, der eksplicit beder om det
    const needsConfirm = card.actionType === 'escalate' || card.requiresConfirm;
    if (needsConfirm) {
      setPendingConfirm({
        title: card.title,
        actionType: card.actionType,
        target: card.target,
      });
      return;
    }
    void executeAction(card.actionType, card.target);
  }

  async function handleAssistSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim()) return;
    setAssistBusy(true);
    try {
      const res = await fetch(`${API_BASE}/v1/cockpit/assist`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${DEVICE_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ prompt: prompt.trim() }),
      });
      if (res.ok) {
        const data = (await res.json()) as { card: AssistUiCard };
        setAssistCard(data.card);
      }
    } catch {
      setStatusNotice('Kunne ikke nå hjælperen lige nu — brug knapperne herover.');
    } finally {
      setAssistBusy(false);
    }
  }

  async function triggerHelp() {
    try {
      const res = await fetch(`${API_BASE}/v1/cockpit/escalate`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${DEVICE_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ message: prompt.trim() }),
      });
      if (res.ok) {
        setConfig((prev) => ({
          ...prev,
          customer: { ...prev.customer, activeConsent: true },
        }));
        setStatusNotice('Rasmus har fået besked og kan nu hjælpe dig.');
      }
    } catch {
      setStatusNotice('Ingen internetforbindelse — ring evt. direkte til Rasmus.');
    }
  }

  async function stopConsent() {
    try {
      await fetch(`${API_BASE}/v1/cockpit/consent`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${DEVICE_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ active: false }),
      });
    } finally {
      setConfig((prev) => ({
        ...prev,
        customer: { ...prev.customer, activeConsent: false },
      }));
      setStatusNotice('Skærmdeling er afbrudt.');
    }
  }

  const activePhoto = wallpapers[wallpaperIdx] ?? null;
  const firstName = config.customer.name.split(' ')[0] || 'Erik';

  return (
    <div
      className="cockpit-shell"
      data-font-scale={config.skin.fontScale}
      data-theme={config.skin.theme}
    >
      {/* Fuldskærms skarpt foto-baggrund/watermark med blød crossfade (100 % lokalt fra C:\ertbasis\Baggrund) */}
      <div className="page-photo-wrap" aria-hidden="true">
        {prevPhoto && photoFade && (
          <div
            className="page-photo-layer is-prev"
            style={{ backgroundImage: `url(${prevPhoto})` }}
          />
        )}
        {activePhoto && (
          <div
            key={wallpaperIdx}
            className="page-photo-layer is-active"
            style={{ backgroundImage: `url(${activePhoto})` }}
          />
        )}
        {activePhoto && <div className="page-photo-veil" />}
      </div>

      {config.customer.activeConsent && (
        <div className="consent-banner" role="alert">
          <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <ShieldAlert size={24} />
            Rasmus har adgang til at hjælpe på din skærm nu
          </span>
          <button type="button" className="consent-stop-btn" onClick={stopConsent}>
            Afbryd adgang
          </button>
        </div>
      )}

      <main className="cockpit-container">
        <div className="header-wrap">
          <header className="cockpit-header">
            <div className="avatar-row">
              <button
                type="button"
                className={`avatar-badge ${avatarActive ? 'is-active' : 'is-idle'}`}
                onClick={handleAvatarClick}
                aria-label="Klik på Rasmus for hjælp"
                title="Klik på Rasmus for hjælp"
              >
                {avatarUrl && !idleVideoUrl && !activeVideoUrl && (
                  <img src={avatarUrl} alt="Rasmus" className="avatar-media" />
                )}

                {idleVideoUrl && (
                  <video
                    src={idleVideoUrl}
                    poster={avatarUrl ?? undefined}
                    className={`avatar-media ${avatarActive && activeVideoUrl ? 'is-hidden' : ''}`}
                    autoPlay
                    muted
                    loop
                    playsInline
                  />
                )}

                {activeVideoUrl && (
                  <video
                    ref={activeVideoRef}
                    src={activeVideoUrl}
                    poster={avatarUrl ?? undefined}
                    className={`avatar-media ${avatarActive ? 'is-front' : 'is-hidden'}`}
                    muted
                    playsInline
                    onEnded={() => setAvatarActive(false)}
                  />
                )}

                {!avatarUrl && !idleVideoUrl && !activeVideoUrl && <span>R</span>}
              </button>

              <div>
                <h1 className="greeting-title">
                  {getDanishGreeting(now)}, {firstName}
                </h1>
                <p className="greeting-meta">
                  {formatDanishDate(now)} ·{' '}
                  <strong className="clock-time">{formatDanishTime(now)}</strong>
                </p>
              </div>
            </div>

            <div className="header-calendar" aria-label="Næste 3 aftaler">
              {calEvents && calEvents.length > 0 ? (
                <button
                  type="button"
                  className="cal-card"
                  onClick={() => void executeAction('open_url', 'https://calendar.google.com')}
                  title="Åbn Google Kalender"
                >
                  <span className="cal-list">
                    {calEvents.map((ev, i) => (
                      <span key={`${ev.title}-${i}`} className="cal-row">
                        <span className="cal-when">{formatEventWhen(ev)}</span>
                        <span className="cal-title">{ev.title}</span>
                      </span>
                    ))}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  className="cal-empty-btn"
                  onClick={() => void executeAction('open_url', 'https://calendar.google.com')}
                  title="Åbn Google Kalender"
                >
                  <Calendar size={18} />
                  Åbn Google Kalender
                </button>
              )}
            </div>
          </header>

          {buddyOpen && (
            <div className="avatar-bubble" role="dialog" aria-label="Hjælp fra Rasmus">
              <div className="buddy-bubble-head">
                <strong>Hej Erik! Det er Rasmus</strong>
                <button
                  type="button"
                  className="buddy-close"
                  onClick={() => setBuddyOpen(false)}
                  aria-label="Luk boble"
                >
                  <X size={16} />
                </button>
              </div>
              <p className="buddy-bubble-text">
                Klik herunder hvis noget driller, eller du vil direkte ind i en mappe:
              </p>
              <div className="buddy-bubble-actions">
                <button
                  type="button"
                  className="buddy-action-primary"
                  onClick={() =>
                    handleCardClick({
                      title: 'Få hjælp af Rasmus',
                      actionType: 'escalate',
                      target: 'escalate',
                      requiresConfirm: true,
                    })
                  }
                >
                  <Headphones size={16} />
                  Tilkald Rasmus nu
                </button>
                <button
                  type="button"
                  className="buddy-action-secondary"
                  onClick={() => handleCardClick(ERIK_ACTIONS[0])}
                >
                  <Music size={16} />
                  Åbn SyngSammen
                </button>
              </div>
            </div>
          )}
        </div>

        {statusNotice && (
          <div role="status" className="status-pill">
            {statusNotice}
          </div>
        )}

        <section aria-label="Dine faste opgaver" className="cards-section">
          <div className="action-grid">
            {config.actions.map((action, idx) => (
              <button
                key={action.id}
                type="button"
                className="action-card"
                style={{ '--stagger': `${idx * 35}ms` } as React.CSSProperties}
                onClick={() => handleCardClick(action)}
              >
                <span className="action-card-inner">
                  <span className="action-icon" data-icon={action.icon}>
                    {renderIcon(action.icon)}
                  </span>
                  <span className="action-copy">
                    <span className="action-title">{action.title}</span>
                    <span className="action-subtitle">{action.subtitle}</span>
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="assist-box" aria-label="Spørg din hjælper">
          <label htmlFor="assist-input" className="assist-label">
            Skriv eller indtal (<strong>Win + H</strong>), hvad du leder efter:
          </label>
          <form className="assist-form" onSubmit={handleAssistSubmit}>
            <input
              id="assist-input"
              className="assist-input"
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="F.eks. Hvor ligger mine sangblade..."
            />
            <button type="submit" className="assist-submit" disabled={assistBusy}>
              {assistBusy ? 'Finder frem...' : 'Hjælp mig'}
            </button>
          </form>
        </section>

        {assistCard && (
          <section className="ag-ui-card" aria-live="polite">
            <h2 style={{ margin: 0 }}>{assistCard.title}</h2>
            <p style={{ margin: 0 }}>{assistCard.message}</p>
            <div className="ag-ui-buttons">
              {assistCard.buttons.map((btn: AssistUiButton, idx: number) => (
                <button
                  key={`${btn.target}-${idx}`}
                  type="button"
                  className="btn-primary-lg"
                  onClick={() =>
                    handleCardClick({
                      title: btn.label,
                      actionType: btn.actionType,
                      target: btn.target,
                      requiresConfirm: btn.requiresConfirm,
                    })
                  }
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </section>
        )}

        <footer className="cockpit-footer">
          <span>
            {activePhoto
              ? `Viser dine egne billeder lokalt (${wallpaperIdx + 1}/${wallpapers.length})`
              : 'Tip: Læg favoritbilleder i C:\\ertbasis\\Baggrund for at se dem i headeren'}
          </span>
        </footer>
      </main>

      {pendingConfirm && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <h2 style={{ margin: 0 }}>Vil du åbne "{pendingConfirm.title}"?</h2>
            <p style={{ margin: 0, color: 'var(--ink-muted)' }}>
              {pendingConfirm.actionType === 'escalate'
                ? 'Rasmus får besked og får midlertidig adgang til at hjælpe på din skærm.'
                : `Åbner: ${pendingConfirm.target}`}
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn-primary-lg"
                onClick={() => {
                  const chosen = pendingConfirm;
                  setPendingConfirm(null);
                  void executeAction(chosen.actionType, chosen.target);
                }}
              >
                Ja, åbn den
              </button>
              <button
                type="button"
                className="btn-secondary-lg"
                onClick={() => setPendingConfirm(null)}
              >
                Nej, gå tilbage
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
