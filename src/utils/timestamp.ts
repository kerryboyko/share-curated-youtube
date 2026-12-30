/* The seemingly arbitrary 2_147_483_647 is the maximum value of a PostgreSQL signed integer, which we're using for our timestamp columns. */

const MAX_TIMESTAMP_SECONDS = 2_147_483_647;

function validSeconds(seconds: number): number | null {
  return Number.isSafeInteger(seconds) && seconds >= 0 && seconds <= MAX_TIMESTAMP_SECONDS
    ? seconds
    : null;
}

function parseClockTimestamp(value: string): number | null {
  const match = /^(?:(\d+):)?(\d+):([0-5]\d)$/.exec(value);

  if (match === null) {
    return null;
  }

  const [, hours, minutes, seconds] = match;

  if (hours !== undefined && Number(minutes) >= 60) {
    return null;
  }

  return validSeconds(Number(hours ?? 0) * 3600 + Number(minutes) * 60 + Number(seconds));
}

function parseUnitTimestamp(value: string): number | null {
  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i.exec(value);

  if (match === null) {
    return null;
  }

  const [, hours, minutes, seconds] = match;

  return validSeconds(Number(hours ?? 0) * 3600 + Number(minutes ?? 0) * 60 + Number(seconds ?? 0));
}

export function parseTimestamp(input: string): number | null {
  const value = input.trim();

  if (value === '') {
    return null;
  }

  if (/^\d+$/.test(value)) {
    return validSeconds(Number(value));
  }

  if (value.includes(':')) {
    return parseClockTimestamp(value);
  }

  return parseUnitTimestamp(value);
}

export function formatTimestamp(seconds: number): string {
  if (validSeconds(seconds) === null) {
    throw new RangeError('Timestamp must be a non-negative integer within the supported range.');
  }

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;

  const formattedMinutes = String(minutes).padStart(2, '0');
  const formattedSeconds = String(remainder).padStart(2, '0');

  if (hours > 0) {
    return `${hours}:${formattedMinutes}:${formattedSeconds}`;
  }

  return `${formattedMinutes}:${formattedSeconds}`;
}
