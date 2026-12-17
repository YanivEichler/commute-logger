import type { Stop, TransitLine, WeatherKind } from './types';

export const SEED_STOPS: Stop[] = [
  { id: 'stop_mount_argus_mill_bus', name: 'Mount Argus Mill', mode: 'bus', usageCount: 0 },
  { id: 'stop_kevin_street_bus', name: 'Kevin Street', mode: 'bus', usageCount: 0 },
  { id: 'stop_st_patricks_bus', name: "St Patrick's", mode: 'bus', usageCount: 0 },
  { id: 'stop_spencer_place_bus', name: 'Spencer Place', mode: 'bus', usageCount: 0 },
  { id: 'stop_spencer_place_tram', name: 'Spencer Place', mode: 'tram', usageCount: 0 },
  { id: 'stop_abbey_street_tram', name: 'Abbey Street', mode: 'tram', usageCount: 0 },
  { id: 'stop_oconnell_street_bus', name: "O'Connell Street", mode: 'bus', usageCount: 0 },
  { id: 'stop_marlborough_tram', name: 'Marlborough', mode: 'tram', usageCount: 0 },
  { id: 'stop_st_stephens_green_tram', name: "St Stephen's Green", mode: 'tram', usageCount: 0 },
  { id: 'stop_st_stephens_green_bus', name: "St Stephen's Green", mode: 'bus', usageCount: 0 },
  { id: 'stop_aungier_street_bus', name: 'Aungier Street', mode: 'bus', usageCount: 0 },
  { id: 'stop_cuffe_street_bus', name: 'Cuffe Street', mode: 'bus', usageCount: 0 },
];

export const SEED_LINES: TransitLine[] = [
  { id: 'line_f1_bus', name: 'F1', mode: 'bus', usageCount: 0 },
  { id: 'line_f2_bus', name: 'F2', mode: 'bus', usageCount: 0 },
  { id: 'line_f3_bus', name: 'F3', mode: 'bus', usageCount: 0 },
  { id: 'line_151_bus', name: '151', mode: 'bus', usageCount: 0 },
  { id: 'line_16_bus', name: '16', mode: 'bus', usageCount: 0 },
  { id: 'line_red_tram', name: 'Red Line', mode: 'tram', usageCount: 0 },
  { id: 'line_green_tram', name: 'Green Line', mode: 'tram', usageCount: 0 },
];

export const PAUSE_PRESET_NOTES = ['Coffee', 'Shop', 'Errand', 'Lunch', 'Gym'] as const;

export const COMMUTE_QUICK_TAGS = [
  'Raining',
  'Heavy Traffic',
  'Crowded',
  'Delayed',
  'Roadworks',
  'Errand',
] as const;

export const WEATHER_OPTIONS: { value: WeatherKind; label: string; emoji: string }[] = [
  { value: 'clear', label: 'Clear', emoji: '☀️' },
  { value: 'cloudy', label: 'Cloudy', emoji: '☁️' },
  { value: 'rain', label: 'Rain', emoji: '🌧️' },
  { value: 'heavy_rain', label: 'Heavy Rain', emoji: '⛈️' },
  { value: 'windy', label: 'Windy', emoji: '💨' },
  { value: 'cold', label: 'Cold', emoji: '🥶' },
];
