import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_SCENARIO_FLOWS,
  detectMacroZoneFromCoord,
} from '../constants/scenarios';
import { loadScenarioFlows, saveScenarioFlow } from '../data/scenarios';
import { MacroZone, ScenarioFlowConfig, UserRecurrence } from '../types/scenario';

const STORAGE_KEY = '@tavolaramap/scenario_state_v1';

interface StoredScenarioState {
  recurrence: UserRecurrence;
  manualZone: MacroZone | null;
  isSimulating: boolean;
}

interface ScenarioContextValue {
  macroZone: MacroZone;
  recurrence: UserRecurrence;
  autoDetectedZone: MacroZone;
  isSimulating: boolean;
  flows: ScenarioFlowConfig[];
  flowsFromDb: boolean;
  activeFlow: ScenarioFlowConfig;
  setUserRecurrence: (next: UserRecurrence) => void;
  setManualZone: (zone: MacroZone | null) => void;
  setSimulatedScenario: (zone: MacroZone, recurrence: UserRecurrence) => void;
  resetSimulation: () => void;
  reportGpsPosition: (coord: { latitude: number; longitude: number } | null) => void;
  updateScenarioFlow: (config: ScenarioFlowConfig, persistToDb: boolean) => Promise<void>;
}

const ScenarioContext = createContext<ScenarioContextValue | undefined>(undefined);

export function ScenarioProvider({ children }: { children: React.ReactNode }) {
  const [autoDetectedZone, setAutoDetectedZone] = useState<MacroZone>('far');
  const [manualZone, setManualZoneState] = useState<MacroZone | null>(null);
  const [recurrence, setRecurrenceState] = useState<UserRecurrence>('first_time');
  const [isSimulating, setIsSimulating] = useState(false);
  const [flows, setFlows] = useState<ScenarioFlowConfig[]>(DEFAULT_SCENARIO_FLOWS);
  const [flowsFromDb, setFlowsFromDb] = useState(false);

  useEffect(() => {
    let active = true;

    void AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!active || !raw) return;
        const parsed = JSON.parse(raw) as Partial<StoredScenarioState>;
        if (
          parsed.recurrence === 'first_time' ||
          parsed.recurrence === 'returning' ||
          parsed.recurrence === 'past_memories'
        ) {
          setRecurrenceState(parsed.recurrence);
        }
        if (
          parsed.manualZone === 'far' ||
          parsed.manualZone === 'sardinia' ||
          parsed.manualZone === 'island'
        ) {
          setManualZoneState(parsed.manualZone);
        }
        if (typeof parsed.isSimulating === 'boolean') {
          setIsSimulating(parsed.isSimulating);
        }
      })
      .catch(() => {
        // Ignora errori storage locale.
      });

    void loadScenarioFlows().then((result) => {
      if (!active) return;
      setFlows(result.flows);
      setFlowsFromDb(result.fromDatabase);
    });

    return () => {
      active = false;
    };
  }, []);

  const persistLocalState = useCallback(
    (next: StoredScenarioState) => {
      void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {
        // Ignora errori storage locale.
      });
    },
    []
  );

  const setUserRecurrence = useCallback(
    (next: UserRecurrence) => {
      setRecurrenceState(next);
      persistLocalState({ recurrence: next, manualZone, isSimulating });
    },
    [isSimulating, manualZone, persistLocalState]
  );

  const setManualZone = useCallback(
    (zone: MacroZone | null) => {
      setManualZoneState(zone);
      const nextSim = zone !== null ? isSimulating : false;
      setIsSimulating(nextSim);
      persistLocalState({ recurrence, manualZone: zone, isSimulating: nextSim });
    },
    [isSimulating, persistLocalState, recurrence]
  );

  const setSimulatedScenario = useCallback(
    (zone: MacroZone, nextRecurrence: UserRecurrence) => {
      setManualZoneState(zone);
      setRecurrenceState(nextRecurrence);
      setIsSimulating(true);
      persistLocalState({
        recurrence: nextRecurrence,
        manualZone: zone,
        isSimulating: true,
      });
    },
    [persistLocalState]
  );

  const resetSimulation = useCallback(() => {
    setManualZoneState(null);
    setIsSimulating(false);
    persistLocalState({
      recurrence,
      manualZone: null,
      isSimulating: false,
    });
  }, [persistLocalState, recurrence]);

  const reportGpsPosition = useCallback(
    (coord: { latitude: number; longitude: number } | null) => {
      const detected = detectMacroZoneFromCoord(coord);
      setAutoDetectedZone((prev) => (prev === detected ? prev : detected));
    },
    []
  );

  const updateScenarioFlow = useCallback(
    async (config: ScenarioFlowConfig, persistToDb: boolean) => {
      let saved = config;
      if (persistToDb) {
        saved = await saveScenarioFlow(config);
        setFlowsFromDb(true);
      }
      setFlows((current) =>
        current.map((item) =>
          item.macro_zone === saved.macro_zone && item.recurrence === saved.recurrence
            ? saved
            : item
        )
      );
    },
    []
  );

  const macroZone: MacroZone = manualZone ?? autoDetectedZone;

  const activeFlow = useMemo(() => {
    return (
      flows.find((f) => f.macro_zone === macroZone && f.recurrence === recurrence) ??
      DEFAULT_SCENARIO_FLOWS.find(
        (f) => f.macro_zone === macroZone && f.recurrence === recurrence
      ) ??
      DEFAULT_SCENARIO_FLOWS[0]
    );
  }, [flows, macroZone, recurrence]);

  const value = useMemo<ScenarioContextValue>(
    () => ({
      macroZone,
      recurrence,
      autoDetectedZone,
      isSimulating,
      flows,
      flowsFromDb,
      activeFlow,
      setUserRecurrence,
      setManualZone,
      setSimulatedScenario,
      resetSimulation,
      reportGpsPosition,
      updateScenarioFlow,
    }),
    [
      activeFlow,
      autoDetectedZone,
      flows,
      flowsFromDb,
      isSimulating,
      macroZone,
      recurrence,
      reportGpsPosition,
      resetSimulation,
      setManualZone,
      setSimulatedScenario,
      setUserRecurrence,
      updateScenarioFlow,
    ]
  );

  return <ScenarioContext.Provider value={value}>{children}</ScenarioContext.Provider>;
}

export function useScenario() {
  const ctx = useContext(ScenarioContext);
  if (!ctx) {
    throw new Error('useScenario deve essere usato dentro ScenarioProvider');
  }
  return ctx;
}
