import { describe, expect, it } from 'vitest';
import { formatTimestamp, parseTimestamp } from './timestamp';

describe('parseTimestamp', () => {
  it.each([
    ['0', 0],
    ['1', 1],
    ['90', 90],
    ['00090', 90],
    ['3600', 3600],
    ['2147483647', 2147483647],
  ])('parses seconds (%s)', (input, expected) => {
    expect(parseTimestamp(input)).toBe(expected);
  });

  it.each([
    ['0:00', 0],
    ['00:00', 0],
    ['0:01', 1],
    ['1:30', 90],
    ['01:30', 90],
    ['59:59', 3599],
    ['60:00', 3600],
    ['90:00', 5400],
    ['1:00:00', 3600],
    ['01:02:03', 3723],
    ['12:34:56', 45296],
    ['100:00:00', 360000],
  ])('parses clock timestamps (%s)', (input, expected) => {
    expect(parseTimestamp(input)).toBe(expected);
  });

  it.each([
    ['0s', 0],
    ['90s', 90],
    ['1m', 60],
    ['90m', 5400],
    ['1h', 3600],
    ['1m30s', 90],
    ['1h30m', 5400],
    ['1h30s', 3630],
    ['1h2m3s', 3723],
    ['1H2M3S', 3723],
    ['2h0m0s', 7200],
  ])('parses unit timestamps (%s)', (input, expected) => {
    expect(parseTimestamp(input)).toBe(expected);
  });

  it.each([
    [' 90 ', 90],
    [' 01:30 ', 90],
    ['\n1m30s\n', 90],
  ])('trims surrounding whitespace (%s)', (input, expected) => {
    expect(parseTimestamp(input)).toBe(expected);
  });

  it.each([
    '',
    ' ',
    '-1',
    '+1',
    '1.5',
    '1e3',
    'Infinity',
    'NaN',
    'abc',
    ':',
    '1:',
    ':30',
    '1:2',
    '1:60',
    '1:99',
    '1:60:00',
    '1:00:60',
    '1:2:3:4',
    '1m 30s',
    '1s30m',
    '1h2h',
    '1.5h',
    '90seconds',
    '2147483648',
    '999999999999999999999',
    '999999999h',
    '999999999:00:00',
  ])('rejects invalid timestamps (%s)', (input) => {
    expect(parseTimestamp(input)).toBeNull();
  });
});

describe('formatTimestamp', () => {
  it.each([
    [0, '00:00'],
    [1, '00:01'],
    [9, '00:09'],
    [10, '00:10'],
    [59, '00:59'],
    [60, '01:00'],
    [90, '01:30'],
    [599, '09:59'],
    [600, '10:00'],
    [3599, '59:59'],
    [3600, '1:00:00'],
    [3723, '1:02:03'],
    [45296, '12:34:56'],
    [360000, '100:00:00'],
  ])('formats %i seconds as %s', (seconds, expected) => {
    expect(formatTimestamp(seconds)).toBe(expected);
  });

  it.each([-1, 1.5, NaN, Infinity, -Infinity, 2147483648])(
    'rejects invalid seconds (%s)',
    (seconds) => {
      expect(() => formatTimestamp(seconds)).toThrow(RangeError);
    },
  );

  it.each([0, 1, 59, 60, 90, 3599, 3600, 3723, 86400, 2147483647])(
    'preserves %i seconds through a formatting round trip',
    (seconds) => {
      expect(parseTimestamp(formatTimestamp(seconds))).toBe(seconds);
    },
  );
});
