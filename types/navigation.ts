import { POI } from './poi';

export type RootStackParamList = {
  Home: undefined;
  WebcamLive: undefined;
  PoiEditor: { poiId?: string } | undefined;
  PoiDetail: { poiId: string; initialPoi?: POI };
  MemoryMap: undefined;
};

export type MainTabParamList = {
  Map: undefined;
  Explore: undefined;
  Weather: undefined;
  Scene: undefined;
  Profile: undefined;
};
