import { CadastralCollection } from '../data/cadastral';
import { POICategory } from './poi';

export type MapCoordinate = {
  latitude: number;
  longitude: number;
};

export type MapPoi = {
  id: string;
  name: string;
  description: string;
  category: POICategory;
  latitude: number;
  longitude: number;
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
};
