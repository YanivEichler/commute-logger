export type TransitMode = 'bus' | 'tram';

export type PlaceType = 'home' | 'work';

export type WeatherKind = 'clear' | 'cloudy' | 'rain' | 'heavy_rain' | 'windy' | 'cold';

export type WaitIncidentKind = 'bus_full' | 'ghost_bus';

export type ActiveState = 'idle' | 'walking' | 'waiting' | 'riding' | 'paused' | 'completed';

export type CommuteEventType =
  | 'commute_start'
  | 'reached_stop'
  | 'boarded'
  | 'got_off'
  | 'started_walking'
  | 'wait_incident'
  | 'paused'
  | 'resumed'
  | 'commute_end';

export interface Stop {
  id: string;
  name: string;
  mode: TransitMode;
  usageCount: number;
  lastUsedAt?: string;
}

export interface TransitLine {
  id: string;
  name: string;
  mode: TransitMode;
  usageCount: number;
  lastUsedAt?: string;
}

export interface StopRef {
  id: string | null;
  name: string | null;
  mode: TransitMode | null;
}

export interface LineRef {
  id: string | null;
  name: string | null;
  mode: TransitMode | null;
}

export interface CommuteEvent {
  id: string;
  timestamp: string; // ISO 8601 UTC string
  type: CommuteEventType;
  batchId?: string; // links simultaneous paired events (e.g. 0s wait reached_stop + boarded)
  stopId?: string | null;
  stopName?: string | null;
  stopMode?: TransitMode | null;
  lineId?: string | null;
  lineName?: string | null;
  lineMode?: TransitMode | null;
  nextState?: 'walking' | 'waiting';
  incidentKind?: WaitIncidentKind;
  note?: string;
}

export interface Commute {
  id: string;
  origin: PlaceType;
  destination: PlaceType;
  startedAt: string;
  endedAt?: string;
  timezone: string;
  weather?: WeatherKind | null;
  tags: string[];
  note: string;
  status: 'active' | 'completed' | 'discarded';
  events: CommuteEvent[];
}

export interface DerivedState {
  state: ActiveState;
  currentStop: StopRef | null;
  currentLine: LineRef | null;
  currentLegStartedAt: string | null;
  currentLegEventId: string | null;
  pausedFromState: 'walking' | 'waiting' | null;
  pausedAtStop: StopRef | null;
  lastBoardedStop: StopRef | null;
  lastAlightedStop: StopRef | null;
  untaggedEventIds: string[];
  waitIncidentsInCurrentWait: CommuteEvent[];
}

export type LegType = 'walk' | 'wait' | 'ride' | 'pause';

export type WaitOutcome = 'boarded' | 'changed_plan' | 'paused' | 'ended' | 'active';

export interface CommuteLeg {
  commuteId: string;
  legSeq: number;
  legType: LegType;
  startIso: string;
  endIso: string;
  durationSec: number;
  fromStopName: string | null;
  fromStopMode: TransitMode | null;
  toStopName: string | null;
  toStopMode: TransitMode | null;
  mode: TransitMode | null;
  lineName: string | null;
  waitOutcome: WaitOutcome | null;
  zeroWait: boolean;
  waitIncidentsCount: number;
  waitIncidents: WaitIncidentKind[];
  note: string;
}

export interface CommuteSummary {
  totalElapsedSec: number;
  pauseDurationSec: number;
  netCommuteSec: number;
  totalWalkSec: number;
  totalWaitSec: number;
  totalRideSec: number;
  numRides: number;
  numTransfers: number;
  abandonedWaits: number;
  incidentsCount: number;
}

export interface BackupPayload {
  schemaVersion: 1;
  exportedAt: string;
  commutes: Commute[];
  stops: Stop[];
  lines: TransitLine[];
}
