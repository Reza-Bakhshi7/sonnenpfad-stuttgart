const DAY = 86_400_000;
const atNoon = (day) => new Date(`${day}T12:00:00Z`);
const format = (options) => {
  const formatter = new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', ...options });
  return (day) => formatter.format(atNoon(day));
};
const shortDate = format({ day: 'numeric', month: 'numeric' });
const longDate = format({ weekday: 'long', day: 'numeric', month: 'long' });
const month = format({ month: 'short' });
const longMonth = format({ month: 'long', year: 'numeric' });

export function listDays(from, to) {
  const days = [];
  for (let time = atNoon(from).getTime(); time <= atNoon(to).getTime(); time += DAY)
    days.push(new Date(time).toISOString().slice(0, 10));
  return days;
}

const mondayOf = (day) => {
  const date = atNoon(day);
  return new Date(date.getTime() - ((date.getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
};

// One month is shown by days, half a year by weeks, everything longer by months.
export function groupDays(days) {
  if (days.length <= 31)
    return days.map((day) => ({ label: shortDate(day), title: longDate(day), days: [day] }));
  const byWeek = days.length <= 183;
  const groups = Object.groupBy(days, (day) => (byWeek ? mondayOf(day) : day.slice(0, 7)));
  return Object.values(groups).map((group) => ({
    label: byWeek ? shortDate(group[0]) : month(group[0]),
    title: byWeek ? `${shortDate(group[0])} bis ${shortDate(group.at(-1))}` : longMonth(group[0]),
    days: group,
  }));
}
