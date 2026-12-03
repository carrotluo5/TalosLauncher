export interface ThemeTokens {
  accent: string;
  accentHover: string;
  accentPressed: string;
  accentFg: string;
  accentGlow: string;
  badgeText: string;
}

// Official Hypergryph Launcher palette tokens (from D:\Hypergryph Launcher CSS)
const ENDFIELD_THEME: ThemeTokens = {
  accent: '#FDFC00',
  accentHover: '#FEFD4D',
  accentPressed: '#E4E300',
  accentFg: '#000000',
  accentGlow: 'rgba(253, 252, 0, 0.34)',
  badgeText: '#FDFC00',
};

const ARKNIGHTS_THEME: ThemeTokens = {
  accent: '#22BBFF',
  accentHover: '#38C2FF',
  accentPressed: '#1FA8E5',
  accentFg: '#04131D',
  accentGlow: 'rgba(34, 187, 255, 0.34)',
  badgeText: '#6BD4FF',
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
  root.style.setProperty('--accent-pressed', tokens.accentPressed);
  root.style.setProperty('--accent-fg', tokens.accentFg);
  root.style.setProperty('--accent-glow', tokens.accentGlow);
}
