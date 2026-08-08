import { describe, test, expect, mock } from 'bun:test';
import { encode } from '@mapbox/polyline';
import type { DirectionStep } from './types';
import type { WeatherData } from './types';

const mockWeather: WeatherData = {
  temperature: 20,
  condition: { text: 'Sunny', icon: '//cdn.icon', code: 1000 },
  time: '12:00',
  date: '2024-01-01',
  hour: 12,
};

mock.module('../api', () => ({
  getWeather: mock(() => Promise.resolve(mockWeather)),
}));

const { extractWaypoints, extractWeatherWaypoints } = await import('./extract-waypoints');

const makeStep = (
  coords: [number, number][],
  duration: number
): DirectionStep => ({
  geometry: encode(coords, 6),
  distance: duration * 10,
  duration,
});

describe('extractWaypoints', () => {
  test('empty steps returns empty array', () => {
    expect(extractWaypoints([])).toEqual([]);
  });

  test('step with only one coord is skipped', () => {
    const step = makeStep([[0, 0]], 1800);
    expect(extractWaypoints([step])).toEqual([]);
  });

  test('step with zero duration is skipped', () => {
    const step: DirectionStep = {
      geometry: encode([[0, 0], [0, 1]], 6),
      distance: 1000,
      duration: 0,
    };
    expect(extractWaypoints([step])).toEqual([]);
  });

  test('route shorter than 15 min produces no waypoints', () => {
    const step = makeStep([[0, 0], [0, 1]], 800);
    expect(extractWaypoints([step])).toEqual([]);
  });

  test('30-min route produces 2 waypoints at 15 and 30 min', () => {
    const step = makeStep([[0, 0], [0, 1]], 1800);
    const result = extractWaypoints([step]);

    expect(result).toHaveLength(2);
    expect(result[0].timeOffsetSec).toBe(900);
    expect(result[1].timeOffsetSec).toBe(1800);
  });

  test('waypoint coordinates are correctly interpolated at midpoint', () => {
    // Two coords: [0,0] → [0,1], 30-min route. First waypoint is at 15 min (50%).
    const step = makeStep([[0, 0], [0, 1]], 1800);
    const result = extractWaypoints([step]);

    expect(result[0].lat).toBeCloseTo(0, 5);
    expect(result[0].lon).toBeCloseTo(0.5, 4);
  });

  test('waypoint count is capped at 20 for long routes', () => {
    // 25 intervals of 15 min = 375 min total
    const step = makeStep([[0, 0], [1, 1]], 25 * 900);
    const result = extractWaypoints([step]);

    expect(result).toHaveLength(20);
  });
});

describe('extractWaypoints with estimatedSpeedKmh', () => {
  test('overrides step.duration with distance / speed', () => {
    // 15km at 30km/h = 1800s, regardless of the (wrong) duration field.
    const step: DirectionStep = {
      geometry: encode([[0, 0], [0, 1]], 6),
      distance: 15000,
      duration: 100,
    };
    const result = extractWaypoints([step], 30);

    expect(result).toHaveLength(2);
    expect(result[0].timeOffsetSec).toBe(900);
    expect(result[1].timeOffsetSec).toBe(1800);
  });

  test('step with zero distance is skipped even with a real duration', () => {
    const step: DirectionStep = {
      geometry: encode([[0, 0], [0, 1]], 6),
      distance: 0,
      duration: 1800,
    };
    expect(extractWaypoints([step], 30)).toEqual([]);
  });

  test('omitted speed falls back to step.duration', () => {
    const step = makeStep([[0, 0], [0, 1]], 1800);
    expect(extractWaypoints([step])).toEqual(extractWaypoints([step], undefined));
  });
});

describe('extractWeatherWaypoints', () => {
  test('attaches weather data to each waypoint', async () => {
    const step = makeStep([[0, 0], [0, 1]], 1800);
    const departAt = new Date('2024-01-01T12:00:00Z');

    const result = await extractWeatherWaypoints(departAt, [step]);

    expect(result).toHaveLength(2);
    expect(result[0].weather).toEqual(mockWeather);
    expect(result[1].weather).toEqual(mockWeather);
  });
});
