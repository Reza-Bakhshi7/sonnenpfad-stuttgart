export const DAY = 24 * 60 * 60_000;

const berlin = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Berlin',
  dateStyle: 'short',
});
const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Berlin',
  hour: '2-digit',
  hourCycle: 'h23',
});

// Calendar day in Stuttgart, "2026-07-15"
export const berlinDay = (time = Date.now()) => berlin.format(time);
export const berlinHour = (time = Date.now()) => Number(clock.format(time));

export const addDays = (day, days) =>
  new Date(Date.parse(`${day}T12:00:00Z`) + days * DAY).toISOString().slice(0, 10);

// 0 is Monday
export const weekday = (day) => (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
