import { useEffect, useState } from 'react';
import {
  FolderOpen,
  FileText,
  Globe,
  Headphones,
  Image as ImageIcon,
  Laptop,
  Mail,
  Music,
  Pause,
  Play,
  RefreshCw,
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

// Steder Mini-Rasmus roligt vandrer imellem og titter frem bag kortene
type BuddySpot = 'card-row' | 'assist-peek' | 'header-edge' | 'corner-wave';
const BUDDY_SPOTS: BuddySpot[] = ['corner-wave', 'card-row', 'assist-peek', 'header-edge'];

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

export default function App() {
  const [config, setConfig] = useState<CockpitConfig>(OFFLINE_FALLBACK);
  const [now, setNow] = useState<Date>(() => new Date());
  const [wallpapers, setWallpapers] = useState<string[]>([]);
  const [wallpaperIdx, setWallpaperIdx] = useState(0);
  const [prevPhoto, setPrevPhoto] = useState<string | null>(null);
  const [photoFade, setPhotoFade] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [helperUrl, setHelperUrl] = useState<string | null>(null);
  const [buddySpotIdx, setBuddySpotIdx] = useState(0);
  const [buddyOpen, setBuddyOpen] = useState(false);
  const [buddyRoam, setBuddyRoam] = useState(true);
  const [prompt, setPrompt] = useState('');
  const [assistCard, setAssistCard] = useState<AssistUiCard | null>(null);
  const [assistBusy, setAssistBusy] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    actionType: CockpitActionCard['actionType'] | 'escalate';
    target: string;
  } | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Opdatér ur hvert 15. sekund
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(t);
  }, []);

  // Hent Eriks lokale billeder + avatarer fra C:\ertbasis\Baggrund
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
        setHelperUrl(res.data);
      }
    });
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

  // Lad Mini-Rasmus vandre roligt mellem sine 4 pladser (pauser når vinduet er skjult eller pop-up er åben)
  useEffect(() => {
    if (!buddyRoam || buddyOpen) return;
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mq?.matches) return;
    const t = window.setInterval(() => {
      if (document.hidden) return;
      setBuddySpotIdx((prev) => (prev + 1) % BUDDY_SPOTS.length);
    }, 11000);
    return () => window.clearInterval(t);
  }, [buddyRoam, buddyOpen]);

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
    if (card.requiresConfirm || config.skin.confirmBeforeFileAction) {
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
  const buddySpot: BuddySpot = BUDDY_SPOTS[buddySpotIdx] ?? 'corner-wave';
  const showBuddyImg = helperUrl;

  return (
    <div
      className="cockpit-shell"
      data-font-scale={config.skin.fontScale}
      data-theme={config.skin.theme}
    >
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
        {/* Mini-Rasmus support-hjælper: vandrer roligt og titter frem bagved kortene */}
        <div
          className={`buddy-layer spot-${buddySpot} ${buddyOpen ? 'is-open' : ''}`}
          aria-live="polite"
        >
          <button
            type="button"
            className="buddy-btn"
            onClick={() => setBuddyOpen((v) => !v)}
            aria-label="Spørg Rasmus om hjælp"
            title="Klik for hjælp fra Rasmus"
          >
            {showBuddyImg ? (
              <img src={showBuddyImg} alt="Rasmus hjælper" className="buddy-sprite" />
            ) : (
              <div className="buddy-fallback" aria-hidden="true">
                R
              </div>
            )}
            <span className="buddy-tag">Rasmus</span>
          </button>

          {buddyOpen && (
            <div className="buddy-bubble" role="dialog" aria-label="Hjælp fra Rasmus">
              <div className="buddy-bubble-head">
                <strong>Hej Erik!</strong>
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
                Skal jeg hjælpe dig videre, eller vil du åbne en mappe?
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
                  onClick={() =>
                    handleCardClick(ERIK_ACTIONS[0])
                  }
                >
                  <Music size={16} />
                  Åbn SyngSammen
                </button>
                <button
                  type="button"
                  className="buddy-action-ghost"
                  onClick={() => setBuddyRoam((v) => !v)}
                >
                  {buddyRoam ? <Pause size={14} /> : <Play size={14} />}
                  {buddyRoam ? 'Lad mig stå stille' : 'Lad mig vandre igen'}
                </button>
              </div>
            </div>
          )}
        </div>

        <header className={`cockpit-header ${activePhoto ? 'has-photo' : ''}`}>
          {prevPhoto && photoFade && (
            <div
              className="header-photo-layer is-prev"
              style={{ backgroundImage: `url(${prevPhoto})` }}
              aria-hidden="true"
            />
          )}
          {activePhoto && (
            <div
              key={wallpaperIdx}
              className="header-photo-layer is-active"
              style={{ backgroundImage: `url(${activePhoto})` }}
              aria-hidden="true"
            />
          )}
          {activePhoto && <div className="header-scrim" aria-hidden="true" />}

          <div className="avatar-row">
            <div className="avatar-badge" aria-hidden="true">
              {avatarUrl ? (
                <img src={avatarUrl} alt="" className="avatar-img" />
              ) : (
                firstName.slice(0, 1)
              )}
            </div>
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

          <div className="header-actions">
            {wallpapers.length > 1 && (
              <button
                type="button"
                className="photo-cycle-btn"
                onClick={cycleWallpaper}
                title="Vis næste billede"
              >
                <RefreshCw size={17} />
                Skift billede ({wallpaperIdx + 1}/{wallpapers.length})
              </button>
            )}
            <button
              type="button"
              className="help-btn"
              onClick={() =>
                handleCardClick({
                  title: 'Få hjælp af Rasmus',
                  actionType: 'escalate',
                  target: 'escalate',
                  requiresConfirm: true,
                })
              }
            >
              <Headphones size={20} />
              Få hjælp af Rasmus
            </button>
          </div>
        </header>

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
