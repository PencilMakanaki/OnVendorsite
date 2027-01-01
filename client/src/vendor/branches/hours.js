// Opening hours as the API holds them: each day is closed, all_day, or hours with an opening and
// a closing time in Nigerian time. A closing time before the opening time is on the next day.
export const DAYS = [
  { key: 'monday', label: 'Monday' },
  { key: 'tuesday', label: 'Tuesday' },
  { key: 'wednesday', label: 'Wednesday' },
  { key: 'thursday', label: 'Thursday' },
  { key: 'friday', label: 'Friday' },
  { key: 'saturday', label: 'Saturday' },
  { key: 'sunday', label: 'Sunday' },
];

export const KIND_OPTIONS = [
  { value: 'hours', label: 'Open at set times' },
  { value: 'all_day', label: 'Open all day and night' },
  { value: 'closed', label: 'Closed' },
];

export function timeLabel(time) {
  if (time === '00:00') return '12:00 midnight';
  if (time === '12:00') return '12:00 noon';
  const [hour, minutes] = time.split(':');
  const number = Number(hour);
  return `${number % 12 || 12}:${minutes} ${number < 12 ? 'am' : 'pm'}`;
}

const TIMES = Array.from({ length: 48 }, (_, index) => {
  const hour = String(Math.floor(index / 2)).padStart(2, '0');
  return `${hour}:${index % 2 ? '30' : '00'}`;
});
const closesNextDay = (open, close) => Boolean(open) && close < open;

export const OPEN_OPTIONS = TIMES.map((time) => ({ value: time, label: timeLabel(time) }));
export const closeOptions = (open) =>
  TIMES.map((time) => ({
    value: time,
    label: `${timeLabel(time)}${closesNextDay(open, time) ? ' (next day)' : ''}`,
  }));

function describeDay({ kind, open, close }) {
  if (kind === 'closed') return 'Closed';
  if (kind === 'all_day') return 'Open all day and night';
  return `${timeLabel(open)} to ${timeLabel(close)}${closesNextDay(open, close) ? ' the next day' : ''}`;
}

// One line for each run of days that are the same: { days: 'Monday to Friday', text }.
export function describeHours(hours) {
  const runs = [];
  for (const { key, label } of DAYS) {
    const text = describeDay(hours[key]);
    const last = runs.at(-1);
    if (last?.text === text) last.to = label;
    else runs.push({ from: label, to: label, text });
  }
  return runs.map(({ from, to, text }) => ({
    days: from === to ? from : `${from} to ${to}`,
    text,
  }));
}
