const berlin = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function berlinTime(date = new Date()) {
  const part = Object.fromEntries(berlin.formatToParts(date).map(({ type, value }) => [type, value]));
  return {
    date: `${part.year}-${part.month}-${part.day}`,
    minutes: Number(part.hour) * 60 + Number(part.minute),
  };
}

// Wall-clock time in Stuttgart to an instant. The offset (CET/CEST) depends on the
// result, so correct the first guess until it reads back as the requested time.
export function berlinToDate(date, minutes) {
  const target = Date.parse(`${date}T00:00:00Z`) + minutes * 60_000;
  let instant = target;
  for (let i = 0; i < 3; i++) {
    const shown = berlinTime(new Date(instant));
    const error = target - (Date.parse(`${shown.date}T00:00:00Z`) + shown.minutes * 60_000);
    if (!error) break;
    instant += error;
  }
  return new Date(instant);
}

export const formatClock = (minutes) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

// Deciduous trees cast full shade from April to October, bare ones none.
export const hasLeaves = (date) => {
  const month = Number(date.slice(5, 7));
  return month >= 4 && month <= 10;
};

export const isDate = (text) => /^\d{4}-\d\d-\d\d$/.test(text ?? '') && !Number.isNaN(Date.parse(text));
