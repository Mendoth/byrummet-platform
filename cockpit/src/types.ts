export interface CockpitSkin {
  theme: 'high-contrast-warm' | 'standard-light';
  fontScale: 'large' | 'xlarge' | 'normal';
  buttonSize: 'large' | 'normal';
  confirmBeforeFileAction: boolean;
  accentColor: string;
}

export interface CockpitActionCard {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  actionType: 'open_folder' | 'open_url' | 'open_app' | 'open_template';
  target: string;
  requiresConfirm: boolean;
}

export interface CockpitConfig {
  customer: {
    id: string;
    slug: string;
    name: string;
    plan: string;
    activeConsent: boolean;
    consentUpdatedAt: string | null;
  };
  avatar: {
    name: string;
    greeting: string;
    imageUrl: string;
  };
  skin: CockpitSkin;
  actions: CockpitActionCard[];
}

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
