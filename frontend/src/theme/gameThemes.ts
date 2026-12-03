export interface ThemeTokens {
  accent: string;
  accentHover: string;
  accentFg: string;
  accentGlow: string;
  badgeText: string;
}

const ENDFIELD_THEME: ThemeTokens = {
  accent: '#FFE600',
  accentHover: '#FFF04D',
  accentFg: '#0A0C10',
  accentGlow: 'rgba(255, 230, 0, 0.28)',
  badgeText: '#FFE600',
};

const ARKNIGHTS_THEME: ThemeTokens = {
  accent: '#38BDF8',
  accentHover: '#7DD3FC',
  accentFg: '#06131D',
  accentGlow: 'rgba(56, 189, 248, 0.28)',
  badgeText: '#7DD3FC',
};

export function resolveThemeTokens(
  accentMode: 'game' | 'endfield' | 'arknights' | undefined,
  family: string | undefined,
): ThemeTokens {
  if (accentMode === 'endfield') return ENDFIELD_THEME;
  if (accentMode === 'arknights') return ARKNIGHTS_THEME;
  return family === 'Arknights' ? ARKNIGHTS_THEME : ENDFIELD_THEME;
}

export function applyThemeCssVars(tokens: ThemeTokens): void {
  const root = document.documentElement;
  root.style.setProperty('--accent', tokens.accent);
  root.style.setProperty('--accent-hover', tokens.accentHover);
  root.style.setProperty('--accent-fg', tokens.accentFg);
  root.style.setProperty('--accent-glow', tokens.accentGlow);
}
