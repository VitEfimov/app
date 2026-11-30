import React, { createContext, useContext, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { themeFromSourceColor, argbFromHex, hexFromArgb } from '@material/material-color-utilities';
import { useColorScheme } from 'react-native';

const ThemeContext = createContext();

// Helper to convert hex to rgba with alpha
export const hexToRgba = (hex, alpha) => {
  if (!hex || typeof hex !== 'string') return `rgba(128, 128, 128, ${alpha})`;
  let cleanHex = hex.trim();
  if (cleanHex.startsWith('#')) cleanHex = cleanHex.slice(1);
  if (cleanHex.length === 3) {
    cleanHex = cleanHex.split('').map(c => c + c).join('');
  }
  if (cleanHex.length !== 6) return `rgba(128, 128, 128, ${alpha})`;
  const r = parseInt(cleanHex.slice(0, 2), 16);
  const g = parseInt(cleanHex.slice(2, 4), 16);
  const b = parseInt(cleanHex.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

// Helper to detect pure Monochrome theme selection (bypasses Material You HCT chroma injection)
export const MONOCHROME_ACCENT_HEX = '#52525B';

export const isMonochromeColor = (hex) => {
  if (!hex || typeof hex !== 'string') return false;
  const normalized = hex.trim().toLowerCase();
  if (
    normalized === 'monochrome' ||
    normalized === '#52525b' ||
    normalized === '#71717a' ||
    normalized === '#18181b' ||
    normalized === '#27272a' ||
    normalized === '#000000'
  ) {
    return true;
  }
  let clean = normalized.startsWith('#') ? normalized.slice(1) : normalized;
  if (clean.length === 3) {
    clean = clean.split('').map((c) => c + c).join('');
  }
  if (clean.length === 6 && /^[0-9a-f]{6}$/.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return r === g && g === b;
  }
  return false;
};

export const ThemeProvider = ({ children }) => {
  const sourceColor = useSelector((state) => state.themeReducer?.sourceColor);
  const themeMode = useSelector((state) => state.themeReducer?.themeMode);
  const systemColorScheme = useColorScheme();

  const theme = useMemo(() => {
    // Default fallback color if none provided
    const colorToUse = sourceColor || '#6750A4';
    const isMonochrome = isMonochromeColor(colorToUse);

    // Determine if we should use dark scheme
    let isDark = false;
    if (themeMode === 'system') {
      isDark = systemColorScheme === 'dark';
    } else {
      isDark = themeMode === 'dark' || themeMode === 'contrast';
    }

    // Monochrome mode explicitly bypasses Material You (themeFromSourceColor)
    // because Material You enforces a minimum chroma >= 48 that tints neutral grays.
    if (isMonochrome) {
      const monoPrimary = themeMode === 'contrast' ? '#FFFFFF' : (isDark ? '#E4E4E7' : '#18181B');
      const monoOnPrimary = isDark ? '#141419' : '#FFFFFF';
      const colors = {
        primary: monoPrimary,
        primaryContainer: isDark ? '#27272A' : '#E4E4E7',
        onPrimary: monoOnPrimary,
        onPrimaryContainer: isDark ? '#FAFAFA' : '#18181B',
        primaryLight: isDark ? 'rgba(228, 228, 231, 0.18)' : 'rgba(24, 24, 27, 0.10)',
        textInverse: monoOnPrimary,
        textTertiary: isDark ? '#A1A1AA' : '#52525B',
        secondary: isDark ? '#A1A1AA' : '#52525B',
        onSecondary: isDark ? '#18181B' : '#FFFFFF',
        secondaryContainer: isDark ? '#27272A' : '#E4E4E7',
        onSecondaryContainer: isDark ? '#E4E4E7' : '#18181B',
        tertiary: isDark ? '#D4D4D8' : '#3F3F46',
        onTertiary: isDark ? '#18181B' : '#FFFFFF',
        tertiaryContainer: isDark ? '#27272A' : '#E4E4E7',
        onTertiaryContainer: isDark ? '#F4F4F5' : '#18181B',
        surface: isDark ? '#18181B' : '#FFFFFF',
        onSurface: isDark ? '#FAFAFA' : '#18181B',
        onSurfaceVariant: isDark ? '#A1A1AA' : '#52525B',
        outline: '#71717A',
        outlineVariant: isDark ? '#3F3F46' : '#D4D4D8',
        bgMain: themeMode === 'contrast' ? '#000000' : (isDark ? '#121214' : '#FAFAFA'),
        bgSidebar: themeMode === 'contrast' ? '#0a0a0a' : (isDark ? '#18181B' : '#F4F4F5'),
        bgCard: themeMode === 'contrast' ? '#121212' : (isDark ? '#1C1C1F' : '#FFFFFF'),
        bgHeader: themeMode === 'contrast' ? '#0a0a0a' : (isDark ? '#121214' : '#FAFAFA'),
        surfaceContainer: themeMode === 'contrast' ? '#121212' : (isDark ? '#222225' : '#F4F4F5'),
        surfaceContainerHigh: themeMode === 'contrast' ? '#202020' : (isDark ? '#27272A' : '#E4E4E7'),
        surfaceContainerHighest: themeMode === 'contrast' ? '#2a2a2a' : (isDark ? '#303036' : '#D4D4D8'),
        cardBg: themeMode === 'contrast' ? '#121212' : (isDark ? '#1C1C1F' : '#FFFFFF'),
        cardBorder: themeMode === 'contrast' ? '#FFFFFF' : (isDark ? '#78768A' : '#757586'),
        textPrimary: isDark ? '#FFFFFF' : '#18181B',
        textSecondary: themeMode === 'contrast' ? '#dddddd' : (isDark ? '#9E9EB2' : '#5C5C6E'),
        borderColor: themeMode === 'contrast' ? '#FFFFFF' : (isDark ? '#78768A' : '#757586'),
        danger: isDark ? '#F87171' : '#DC2626',
        errorContainer: isDark ? '#3B0D0D' : '#FEE2E2',
        onErrorContainer: isDark ? '#FCA5A5' : '#7F1D1D',
      };
      colors.background = colors.bgMain;
      return {
        colors,
        isDark,
        isMonochrome: true,
        mode: themeMode,
      };
    }

    const matTheme = themeFromSourceColor(argbFromHex(colorToUse));
    const scheme = isDark ? matTheme.schemes.dark : matTheme.schemes.light;

    const primaryHex = hexFromArgb(scheme.primary);

    // Build our custom color mapping matching the new modern design aesthetic
    const colors = {
      primary: primaryHex,
      primaryContainer: hexFromArgb(scheme.primaryContainer),
      onPrimary: hexFromArgb(scheme.onPrimary),
      onPrimaryContainer: hexFromArgb(scheme.onPrimaryContainer),
      primaryLight: isDark ? hexToRgba(primaryHex, 0.22) : hexToRgba(primaryHex, 0.12),
      textInverse: hexFromArgb(scheme.onPrimary),
      textTertiary: hexFromArgb(scheme.onSurfaceVariant),
      secondary: hexFromArgb(scheme.secondary),
      onSecondary: hexFromArgb(scheme.onSecondary),
      secondaryContainer: hexFromArgb(scheme.secondaryContainer),
      onSecondaryContainer: hexFromArgb(scheme.onSecondaryContainer),
      tertiary: hexFromArgb(scheme.tertiary),
      onTertiary: hexFromArgb(scheme.onTertiary),
      tertiaryContainer: hexFromArgb(scheme.tertiaryContainer),
      onTertiaryContainer: hexFromArgb(scheme.onTertiaryContainer),
      surface: hexFromArgb(scheme.surface),
      onSurface: hexFromArgb(scheme.onSurface),
      onSurfaceVariant: hexFromArgb(scheme.onSurfaceVariant),
      outline: hexFromArgb(scheme.outline),
      outlineVariant: hexFromArgb(scheme.outlineVariant),
    };

    if (themeMode === 'contrast') {
      colors.bgMain = '#000000';
      colors.bgSidebar = '#0a0a0a';
      colors.bgCard = '#121212';
      colors.bgHeader = '#0a0a0a';
      colors.surfaceContainer = '#121212';
      colors.surfaceContainerHigh = '#202020';
      colors.surfaceContainerHighest = '#2a2a2a';
      colors.cardBg = '#121212';
      colors.cardBorder = primaryHex;
      colors.textPrimary = '#ffffff';
      colors.textSecondary = '#dddddd';
      colors.borderColor = primaryHex;
      colors.danger = '#ff3333';
      colors.errorContainer = '#3b0d0d';
      colors.onErrorContainer = '#ff9999';
    } else {
      colors.bgMain = isDark ? '#141419' : '#FAF9F6';
      colors.bgSidebar = isDark ? '#1C1B24' : '#F0EEF8';
      colors.bgCard = isDark ? '#1F1E26' : '#FFFFFF';
      colors.bgHeader = isDark ? '#141419' : '#FAF9F6';
      colors.surfaceContainer = isDark ? '#23222E' : '#F4F3F8';
      colors.surfaceContainerHigh = isDark ? '#2B2A38' : '#EEEEF4';
      colors.surfaceContainerHighest = isDark ? '#333242' : '#E8E8EE';
      colors.cardBg = isDark ? '#1F1E26' : '#FFFFFF';
      colors.cardBorder = isDark ? '#78768A' : '#757586';
      colors.textPrimary = isDark ? '#FFFFFF' : '#1A1A24';
      colors.textSecondary = isDark ? '#9E9EB2' : '#5C5C6E';
      colors.borderColor = isDark ? '#78768A' : '#757586';
      colors.danger = hexFromArgb(scheme.error);
      colors.errorContainer = hexFromArgb(scheme.errorContainer);
      colors.onErrorContainer = hexFromArgb(scheme.onErrorContainer);
    }

    colors.background = colors.bgMain;

    return {
      colors,
      isDark,
      isMonochrome: false,
      mode: themeMode
    };
  }, [sourceColor, themeMode, systemColorScheme]);

  return (
    <ThemeContext.Provider value={theme}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
