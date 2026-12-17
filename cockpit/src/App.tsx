import { useEffect, useState } from 'react';
import {
  FileMusic,
  FileText,
  Globe,
  Headphones,
  Image as ImageIcon,
  Music,
  ShieldAlert,
  Table,
} from 'lucide-react';
import type { AssistUiButton, AssistUiCard, CockpitActionCard, CockpitConfig } from './types';

const API_BASE = import.meta.env.VITE_BYRUMMET_API_URL ?? 'https://api.byrummet.dk';
const DEVICE_TOKEN = import.meta.env.VITE_CUSTOMER_TOKEN ?? 'dev-erik-token-change-me';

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
    name: 'Maja',
    greeting: 'Hej Erik! Hvad vil du gerne i gang med i dag?',
    imageUrl: '',
  },
  skin: {
    theme: 'high-contrast-warm',
    fontScale: 'xlarge',
    buttonSize: 'large',
    confirmBeforeFileAction: true,
    accentColor: '#2D5A27',
  },
  actions: [
    {
      id: 'saetlister',
      title: 'Sætlister & Sanggruppe',
      subtitle: 'Åbn dine sætlister og sangtekster',
      icon: 'music',
      actionType: 'open_folder',
      target: 'C:\\Mine Ting\\Sanggruppe',
      requiresConfirm: false,
    },
    {
      id: 'noder',
      title: 'Noder & Musik',
      subtitle: 'Find nodepapir og klaver-filer',
      icon: 'file-music',
      actionType: 'open_folder',
      target: 'C:\\Mine Ting\\Musik & Noder',
      requiresConfirm: false,
    },
    {
      id: 'tv-pauseskaerm',
      title: 'TV-Pauseskærm (Google Fotos)',
      subtitle: 'Tilføj billeder direkte til dit TV-album',
      icon: 'image',
      actionType: 'open_url',
      target: 'https://photos.google.com',
      requiresConfirm: false,
    },
    {
      id: 'skriv-tekst',
      title: 'Skriv tekst (Word)',
      subtitle: 'Åbner Word med gem i C:\\Mine Ting',
      icon: 'file-text',
      actionType: 'open_app',
      target: 'winword.exe',
      requiresConfirm: true,
    },
    {
      id: 'excel-ark',
      title: 'Regneark (Excel)',
      subtitle: 'Åbner Excel med gem i C:\\Mine Ting',
      icon: 'table',
      actionType: 'open_app',
      target: 'excel.exe',
      requiresConfirm: true,
    },
    {
      id: 'internet',
      title: 'Gå på internettet',
      subtitle: 'Åbn Google i din browser',
      icon: 'globe',
      actionType: 'open_url',
      target: 'https://www.google.dk',
      requiresConfirm: false,
    },
  ],
};

async function invokeTauri(cmd: string, args: Record<string, string>): Promise<boolean> {
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke(cmd, args);
    return true;
  } catch {
    return false;
  }
}

function renderIcon(name: string) {
  switch (name) {
    case 'music':
      return <Music size={28} />;
    case 'file-music':
      return <FileMusic size={28} />;
    case 'image':
      return <ImageIcon size={28} />;
    case 'file-text':
      return <FileText size={28} />;
    case 'table':
      return <Table size={28} />;
    default:
      return <Globe size={28} />;
  }
}

export default function App() {
  const [config, setConfig] = useState<CockpitConfig>(OFFLINE_FALLBACK);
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
    fetch(`${API_BASE}/v1/cockpit/config`, {
      headers: { Authorization: `Bearer ${DEVICE_TOKEN}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: CockpitConfig | null) => {
        if (data?.customer) setConfig(data);
      })
      .catch(() => {
        // Offline fallback bevares automatisk
      });
  }, []);

  async function executeAction(actionType: CockpitActionCard['actionType'] | 'escalate', target: string) {
    if (actionType === 'escalate') {
      await triggerHelp();
      return;
    }
    if (actionType === 'open_url') {
      const handled = await invokeTauri('open_url', { url: target });
      if (!handled) window.open(target, '_blank', 'noopener,noreferrer');
      setStatusNotice('Åbner siden i din browser...');
      return;
    }
    if (actionType === 'open_folder') {
      const handled = await invokeTauri('open_folder', { path: target });
      setStatusNotice(
        handled
          ? `Åbner mappen ${target}`
          : `Klar til Windows: ville åbne mappen ${target}`
      );
      return;
    }
    if (actionType === 'open_app' || actionType === 'open_template') {
      const handled = await invokeTauri('open_app', { app: target });
      setStatusNotice(
        handled
          ? `Åbner ${target}...`
          : `Klar til Windows: ville åbne ${target}`
      );
    }
  }

  function handleCardClick(card: {
    title: string;
    actionType: CockpitActionCard['actionType'] | 'escalate';
    target: string;
    requiresConfirm: boolean;
  }) {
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
      setStatusNotice('Kunne ikke nå hjælperen lige nu — brug knapperne nedenfor.');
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

  return (
    <div
      className="cockpit-shell"
      data-font-scale={config.skin.fontScale}
      data-theme={config.skin.theme}
    >
      {config.customer.activeConsent && (
        <div className="consent-banner" role="alert">
          <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <ShieldAlert size={26} />
            Rasmus har adgang til at hjælpe på din skærm nu
          </span>
          <button type="button" className="consent-stop-btn" onClick={stopConsent}>
            Afbryd adgang
          </button>
        </div>
      )}

      <main className="cockpit-container">
        <header className="cockpit-header">
          <div className="avatar-row">
            <div className="avatar-badge" aria-hidden="true">
              {config.avatar.name.slice(0, 1)}
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: '1.35em' }}>{config.avatar.greeting}</h1>
              <p style={{ margin: '4px 0 0', color: 'var(--ink-muted)' }}>
                {config.customer.name} · Din hjælper: {config.avatar.name}
              </p>
            </div>
          </div>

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
            <Headphones size={24} />
            Få hjælp af Rasmus
          </button>
        </header>

        {statusNotice && (
          <div
            role="status"
            style={{
              background: '#E8F0E6',
              border: '2px solid #2D5A27',
              borderRadius: 12,
              padding: '14px 18px',
              fontWeight: 700,
            }}
          >
            {statusNotice}
          </div>
        )}

        <section className="assist-box" aria-label="Spørg din hjælper">
          <label htmlFor="assist-input" style={{ fontWeight: 800, fontSize: '1.05em' }}>
            Skriv eller indtal (Win + H), hvad du vil lave:
          </label>
          <form className="assist-form" onSubmit={handleAssistSubmit}>
            <input
              id="assist-input"
              className="assist-input"
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="F.eks. Jeg skal lave sætliste til torsdag..."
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

        <section aria-label="Dine faste opgaver">
          <div className="action-grid">
            {config.actions.map((action) => (
              <button
                key={action.id}
                type="button"
                className="action-card"
                onClick={() => handleCardClick(action)}
              >
                <div className="action-icon">{renderIcon(action.icon)}</div>
                <div>
                  <h2 className="action-title">{action.title}</h2>
                  <p className="action-subtitle">{action.subtitle}</p>
                </div>
              </button>
            ))}
          </div>
        </section>
      </main>

      {pendingConfirm && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <h2 style={{ margin: 0 }}>Vil du åbne "{pendingConfirm.title}"?</h2>
            <p style={{ margin: 0, color: 'var(--ink-muted)' }}>
              {pendingConfirm.actionType === 'escalate'
                ? 'Rasmus får besked og får midlertidig adgang til at hjælpe på din skærm.'
                : `Handling: ${pendingConfirm.target}`}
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
                Ja, gør det nu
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
