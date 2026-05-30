import { describe, test, expect } from 'bun:test';
import { formatDuration, formatDistance } from './format';

describe('formatDuration', () => {
  test('0 seconds returns 0 min', () => {
    expect(formatDuration(0)).toBe('0 min');
  });

  test('30 seconds rounds up to 1 min', () => {
    expect(formatDuration(30)).toBe('1 min');
  });

  test('60 seconds is 1 min', () => {
    expect(formatDuration(60)).toBe('1 min');
  });

  test('3600 seconds is 1 h 0 min', () => {
    expect(formatDuration(3600)).toBe('1 h 0 min');
  });

  test('3660 seconds is 1 h 1 min', () => {
    expect(formatDuration(3660)).toBe('1 h 1 min');
  });

  test('5400 seconds is 1 h 30 min', () => {
    expect(formatDuration(5400)).toBe('1 h 30 min');
  });

  test('7200 seconds is 2 h 0 min', () => {
    expect(formatDuration(7200)).toBe('2 h 0 min');
  });
});

describe('formatDistance', () => {
  test('0 meters returns 0 m', () => {
    expect(formatDistance(0)).toBe('0 m');
  });

  test('500 meters', () => {
    expect(formatDistance(500)).toBe('500 m');
  });

  test('999 meters stays in meters', () => {
    expect(formatDistance(999)).toBe('999 m');
  });

  test('1000 meters converts to 1.0 km', () => {
    expect(formatDistance(1000)).toBe('1.0 km');
  });

  test('1500 meters is 1.5 km', () => {
    expect(formatDistance(1500)).toBe('1.5 km');
  });

  test('10000 meters is 10.0 km', () => {
    expect(formatDistance(10000)).toBe('10.0 km');
  });
});
