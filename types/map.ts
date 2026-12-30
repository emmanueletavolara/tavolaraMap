import { CadastralCollection } from '../data/cadastral';
import { MarineSnapshot } from '../data/marine';
import { AisVessel } from './ais';
import { PoiAreaGeometry, POICategory, PoiIdentity, PoiStatus } from './poi';

export type MapCoordinate = {
  latitude: number;
  longitude: number;
};

export type MapPoi = {
  id: string;
  name: string;
  description: string;
  category: POICategory;
  status?: PoiStatus;
  latitude: number;
  longitude: number;
  identities?: PoiIdentity[];
  area_geojson?: PoiAreaGeometry | null;
  area_m2?: number | null;
};

export type TavolaraMapProps = {
  pois: MapPoi[];
  userLocation: MapCoordinate | null;
  showUserLocation: boolean;
  route: MapCoordinate[];
  onSelectPoi: (poi: MapPoi) => void;
  /** Altezza in pixel del riquadro. Sul web serve un valore esplicito; sul nativo non è usata. */
  viewportHeight?: number;
  cadastral?: CadastralCollection | null;
  showCadastral?: boolean;
  vessels?: AisVessel[];
  showAis?: boolean;
  onSelectVessel?: (vessel: AisVessel) => void;
  showBathymetry?: boolean;
  showCurrents?: boolean;
  marine?: MarineSnapshot | null;
};

export type PoiEditorMode = 'point' | 'area';

export type PoiAreaEditorMapProps = {
  mode: PoiEditorMode;
  point: MapCoordinate | null;
  vertices: MapCoordinate[];
  accentColor: string;
  existingPois?: MapPoi[];
  editingPoiId?: string | null;
  cadastral?: CadastralCollection | null;
  showCadastral?: boolean;
  viewportHeight?: number;
  onSetPoint: (coord: MapCoordinate) => void;
  onAddVertex: (coord: MapCoordinate) => void;
  onMoveVertex: (index: number, coord: MapCoordinate) => void;
};
