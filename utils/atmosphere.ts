import { OcchioSnapshot, seaLabel, skyLabel, windCardinal } from '../data/occhio';
import { WIND_NAME_BY_CODE } from '../constants/poiRich';
import { WindDirection } from '../types/poi';
import { UserRecurrence } from '../types/scenario';
import { AstronomySnapshot } from './astronomy';

export type DayPeriod = 'dawn' | 'day' | 'sunset' | 'night';

export interface TavolaraAtmosphere {
  period: DayPeriod;
  periodLabel: string;
  heroBg: string;
  heroBorder: string;
  heroText: string;
  heroMuted: string;
  accent: string;
  accentSoft: string;
  pageBg: string;
  cardBg: string;
  cardBorder: string;
  isDarkHero: boolean;
}

export interface CrossingVerdict {
  level: 'go' | 'caution' | 'hold' | 'unknown';
  title: string;
  subtitle: string;
  windSummary: string;
  seaSummary: string;
  color: string;
  bg: string;
}

export interface SeasonalInvite {
  isSummerWindow: boolean;
  badge: string;
  title: string;
  body: string;
}

export function getTavolaraAtmosphere(
  astro: AstronomySnapshot,
  recurrence: UserRecurrence
): TavolaraAtmosphere {
  const sunEl = astro.sun.el;
  const hourRome = Number(
    astro.date.toLocaleTimeString('en-GB', {
      hour: '2-digit',
      hour12: false,
      timeZone: 'Europe/Rome',
    })
  );

  let period: DayPeriod = 'day';
  if (sunEl < -4) {
    period = 'night';
  } else if (sunEl < 8) {
    period = hourRome < 12 ? 'dawn' : 'sunset';
  }

  if (recurrence === 'past_memories') {
    if (period === 'night') {
      return {
        period,
        periodLabel: 'Sera dei ricordi',
        heroBg: '#2c1e16',
        heroBorder: '#92400e',
        heroText: '#fef3c7',
        heroMuted: '#fde68a',
        accent: '#d97706',
        accentSoft: '#fef3c7',
        pageBg: '#faf6ef',
        cardBg: '#ffffff',
        cardBorder: '#eadcc5',
        isDarkHero: true,
      };
    }
    return {
      period,
      periodLabel: period === 'sunset' ? 'Ora d’oro · Ricordi' : 'Album di Tavolara',
      heroBg: '#5c2d16',
      heroBorder: '#b45309',
      heroText: '#fffbeb',
      heroMuted: '#fde68a',
      accent: '#b45309',
      accentSoft: '#fef3c7',
      pageBg: '#faf6ef',
      cardBg: '#ffffff',
      cardBorder: '#eadcc5',
      isDarkHero: true,
    };
  }

  if (period === 'night') {
    return {
      period,
      periodLabel: 'Notte su Tavolara',
      heroBg: '#0b172a',
      heroBorder: '#1e3a5f',
      heroText: '#f8fafc',
      heroMuted: '#cbd5e1',
      accent: '#38bdf8',
      accentSoft: '#e0f2fe',
      pageBg: '#f1f5f9',
      cardBg: '#ffffff',
      cardBorder: '#e2e8f0',
      isDarkHero: true,
    };
  }

  if (period === 'dawn') {
    return {
      period,
      periodLabel: 'Alba sul mare',
      heroBg: '#1e3a5f',
      heroBorder: '#c26a4a',
      heroText: '#fff7ed',
      heroMuted: '#fed7aa',
      accent: '#c26a4a',
      accentSoft: '#ffedd5',
      pageBg: '#f8fafc',
      cardBg: '#ffffff',
      cardBorder: '#e2e8f0',
      isDarkHero: true,
    };
  }

  if (period === 'sunset') {
    return {
      period,
      periodLabel: 'Tramonto e ora d’oro',
      heroBg: '#3b1f3a',
      heroBorder: '#d97706',
      heroText: '#fffbeb',
      heroMuted: '#fde68a',
      accent: '#d97706',
      accentSoft: '#fef3c7',
      pageBg: '#faf8f5',
      cardBg: '#ffffff',
      cardBorder: '#e7e5e4',
      isDarkHero: true,
    };
  }

  return {
    period,
    periodLabel: 'Giorno sul Mediterraneo',
    heroBg: '#0b4f6c',
    heroBorder: '#0ea5e9',
    heroText: '#ffffff',
    heroMuted: '#dbeafe',
    accent: '#0284c7',
    accentSoft: '#e0f2fe',
    pageBg: '#f4f7fa',
    cardBg: '#ffffff',
    cardBorder: '#e2e8f0',
    isDarkHero: true,
  };
}

export function evaluateCrossingVerdict(snapshot: OcchioSnapshot | null): CrossingVerdict {
  if (!snapshot) {
    return {
      level: 'unknown',
      title: 'Controlla webcam e mare prima di partire',
      subtitle: 'Dati dal vivo in aggiornamento: apri la webcam di Cala Tramontana per vedere il mare adesso.',
      windSummary: 'Vento n.d.',
      seaSummary: 'Mare n.d.',
      color: '#1e40af',
      bg: '#eff6ff',
    };
  }

  const st = snapshot.state;
  const windKn = st.wind_speed_kn;
  const gustKn = st.wind_gust_kn;
  const cardinal = windCardinal(st.wind_dir_deg) as WindDirection | '';
  const windName = cardinal ? WIND_NAME_BY_CODE[cardinal] ?? cardinal : '';
  const windSummary =
    windKn != null
      ? `${windName ? `${windName} ` : ''}${windKn.toLocaleString('it-IT', { maximumFractionDigits: 1 })} nodi`
      : 'Vento n.d.';
  const seaSummary = `Mare ${seaLabel(st.sea_state)}`;

  const hasSevereAlert = snapshot.alerts.some((a) => a.level === 'warning' || a.level === 'danger');
  const roughSea = st.sea_state === 'rough' || st.thunder === true;
  const strongWind = (windKn != null && windKn >= 20) || (gustKn != null && gustKn >= 26);

  if (roughSea || strongWind || hasSevereAlert) {
    return {
      level: 'hold',
      title: 'Condizioni impegnative: valuta di rimandare',
      subtitle: `${windSummary}, ${seaSummary}. Verifica sempre con gli operatori dei traghetti da Porto San Paolo.`,
      windSummary,
      seaSummary,
      color: '#991b1b',
      bg: '#fef2f2',
    };
  }

  const moderateWind = (windKn != null && windKn >= 12) || st.sea_state === 'choppy' || st.rain === true;
  if (moderateWind) {
    return {
      level: 'caution',
      title: 'Si può andare, scegli il versante riparato',
      subtitle: `${windSummary} (${seaSummary}). Punta sulle cale riparate dal ${windName || 'vento di oggi'}.`,
      windSummary,
      seaSummary,
      color: '#92400e',
      bg: '#fffbeb',
    };
  }

  return {
    level: 'go',
    title: 'Ottima giornata per la traversata',
    subtitle: `${windSummary}, ${seaSummary}, cielo ${skyLabel(st.sky_class)}. Condizioni favorevoli da Porto San Paolo.`,
    windSummary,
    seaSummary,
    color: '#166534',
    bg: '#ecfdf5',
  };
}

export function buildSeasonalInvite(
  date: Date,
  snapshot: OcchioSnapshot | null
): SeasonalInvite {
  const month = date.getMonth() + 1; // 1..12
  const isSummer = month >= 5 && month <= 10;

  if (isSummer) {
    return {
      isSummerWindow: true,
      badge: 'Stagione estiva e mite',
      title: 'Pianifica 2 o 3 giorni tra mare e sentieri',
      body: 'Con i traghetti attivi da Porto San Paolo puoi combinare le cale dello Spalmatore, un tramonto in riva al mare e i percorsi panoramici.',
    };
  }

  const st = snapshot?.state;
  const calmOrRippled = st?.sea_state === 'calm' || st?.sea_state === 'rippled';
  const lightWind = st?.wind_speed_kn != null && st.wind_speed_kn < 12;
  const clearSky = st?.sky_class === 'clear' || st?.sky_class === 'partly';
  const noRain = st?.rain !== true && st?.thunder !== true;
  const exceptionalWinterDay = Boolean(st && calmOrRippled && lightWind && clearSky && noRain);

  if (exceptionalWinterDay) {
    return {
      isSummerWindow: false,
      badge: 'Finestra rara fuori stagione',
      title: 'Meteo eccezionale su Tavolara oggi',
      body: 'Luce limpida, poco vento e mare tranquillo: sono le giornate invernali perfette per un weekend breve in Gallura, verificando i collegamenti marittimi attivi.',
    };
  }

  return {
    isSummerWindow: false,
    badge: 'Fuori stagione · Sogna il viaggio',
    title: 'Esplora oggi da casa, parti con la bella stagione',
    body: 'I mesi migliori vanno da maggio a ottobre; in inverno vale la pena organizzare un weekend solo nelle finestre di alta pressione con mare calmo e traghetti attivi.',
  };
}
