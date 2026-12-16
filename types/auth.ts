export type TravelPreferences = {
  pets: boolean;
  family: boolean;
  accessibility: boolean;
};

export const DEFAULT_TRAVEL_PREFERENCES: TravelPreferences = {
  pets: false,
  family: false,
  accessibility: false,
};

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  avatar_url: string | null;
  travel_preferences: TravelPreferences;
  created_at: string;
}

export function parseTravelPreferences(value: unknown): TravelPreferences {
  if (!value || typeof value !== 'object') {
    return DEFAULT_TRAVEL_PREFERENCES;
  }

  const record = value as Record<string, unknown>;
  return {
    pets: record.pets === true,
    family: record.family === true,
    accessibility: record.accessibility === true,
  };
}
