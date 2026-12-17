import type { CockpitActionCard, CustomerRecord, MemoryEntry } from './db.js';

export interface AssistUiButton {
  label: string;
  actionType: CockpitActionCard['actionType'] | 'escalate';
  target: string;
  requiresConfirm: boolean;
}

export interface AssistUiCard {
  type: 'ag_ui_action_card';
  title: string;
  message: string;
  buttons: AssistUiButton[];
  needsHumanHelp: boolean;
}

const INTENT_RULES: Array<{
  intent: string;
  keywords: string[];
  actionIds: string[];
  title: string;
  message: (name: string) => string;
}> = [
  {
    intent: 'saetliste',
    keywords: ['sætliste', 'saetliste', 'sanggruppe', 'sang', 'kor', 'torsdag'],
    actionIds: ['saetlister', 'skriv-tekst'],
    title: 'Sætlister & Sanggruppe',
    message: (name) =>
      `Her er dine sætliste-genveje, ${name}. Tryk på den store grønne knap for at åbne mappen eller starte et nyt dokument.`,
  },
  {
    intent: 'noder',
    keywords: ['node', 'noder', 'nodepapir', 'klaver', 'musik', 'spille'],
    actionIds: ['noder', 'saetlister'],
    title: 'Noder & Musik',
    message: () => 'Jeg har fundet din mappe med noder og klaver-musik frem herunder.',
  },
  {
    intent: 'tv_billeder',
    keywords: ['tv', 'fjernsyn', 'pauseskærm', 'billed', 'foto', 'album', 'sommerhus'],
    actionIds: ['tv-pauseskaerm'],
    title: 'TV-Pauseskærm (Google Fotos)',
    message: () =>
      'Tryk på knappen herunder for at gå direkte ind i dit Google Fotos-album til fjernsynet uden at skulle lede.',
  },
  {
    intent: 'skriv_excel',
    keywords: ['word', 'tekst', 'skrive', 'brev', 'excel', 'regneark', 'tal'],
    actionIds: ['skriv-tekst', 'excel-ark'],
    title: 'Word & Excel',
    message: () =>
      'Her er dine skriveprogrammer. De er sat op til at gemme direkte i C:\\Mine Ting, så intet bliver væk.',
  },
  {
    intent: 'internet',
    keywords: ['internet', 'google', 'søg', 'browser', 'hjemmeside', 'net'],
    actionIds: ['internet'],
    title: 'Gå på internettet',
    message: () => 'Tryk her for at åbne Google i et rent browservindue.',
  },
];

export function routeDeterministicAssist(
  customer: CustomerRecord,
  prompt: string,
  _memories: MemoryEntry[]
): { intent: string; card: AssistUiCard } {
  const normalized = prompt.toLowerCase().trim();

  if (
    normalized.includes('hjælp') ||
    normalized.includes('rasmus') ||
    normalized.includes('virker ikke') ||
    normalized.includes('fejl') ||
    normalized.includes('driller')
  ) {
    return {
      intent: 'escalate',
      card: {
        type: 'ag_ui_action_card',
        title: 'Vil du have Rasmus med på skærmen?',
        message:
          'Hvis noget driller eller føles utrygt, kan du trykke på knappen herunder. Så får Rasmus besked og kan hjælpe dig.',
        buttons: [
          {
            label: 'Tilkald Rasmus (få hjælp nu)',
            actionType: 'escalate',
            target: 'escalate',
            requiresConfirm: true,
          },
        ],
        needsHumanHelp: true,
      },
    };
  }

  for (const rule of INTENT_RULES) {
    if (rule.keywords.some((kw) => normalized.includes(kw))) {
      const matchedActions = customer.actions.filter((a) => rule.actionIds.includes(a.id));
      return {
        intent: rule.intent,
        card: {
          type: 'ag_ui_action_card',
          title: rule.title,
          message: rule.message(customer.name.split(' ')[0] || customer.name),
          buttons: matchedActions.map((a) => ({
            label: a.title,
            actionType: a.actionType,
            target: a.target,
            requiresConfirm: customer.skin.confirmBeforeFileAction || a.requiresConfirm,
          })),
          needsHumanHelp: false,
        },
      };
    }
  }

  // Fallback: vis de 3 vigtigste faste opgaver + mulighed for Rasmus
  const topActions = customer.actions.slice(0, 3);
  return {
    intent: 'general_menu',
    card: {
      type: 'ag_ui_action_card',
      title: 'Her er dine faste opgaver',
      message: `Jeg er ikke helt sikker på, hvad du mener med "${prompt.slice(0, 80)}", men du kan vælge en af dine faste opgaver eller tilkalde Rasmus.`,
      buttons: [
        ...topActions.map((a) => ({
          label: a.title,
          actionType: a.actionType,
          target: a.target,
          requiresConfirm: customer.skin.confirmBeforeFileAction || a.requiresConfirm,
        })),
        {
          label: 'Tilkald Rasmus',
          actionType: 'escalate',
          target: 'escalate',
          requiresConfirm: true,
        },
      ],
      needsHumanHelp: false,
    },
  };
}
