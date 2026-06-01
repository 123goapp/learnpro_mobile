import moment from 'moment';
const momentWithSuppress = moment as unknown as { suppressDeprecationWarnings?: boolean };
momentWithSuppress.suppressDeprecationWarnings = true;

import 'moment-timezone';

export function convertLocalDate(date: Date) {
  return moment(new Date(date)).toDate();
}

export function getDateDiff(startDate: Date, endDate: Date) {
  const start = moment(startDate, 'YYYY-MM-DD');
  const end = moment(endDate, 'YYYY-MM-DD');
  return moment.duration(end.diff(start)).asDays();
}

export function getDateString(date: Date | string) {
  return moment(date).format('YYYY-MM-DD');
}

export function isDate(str: string): boolean {
  const date = new Date(str);
  return date instanceof Date && !isNaN(date.getTime());
}

export function addDuration(date: Date, duration: string) {
  const groups = /([0-9]+)([hmsd]*)/.exec(duration.toLowerCase());
  const num = groups[1];
  const mappingUnit = {
    h: 'hours',
    m: 'minutes',
    s: 'seconds',
    d: 'days',
  };
  const unit = mappingUnit[groups[2] ?? 'h'];
  return moment(date).add(num, unit).toDate();
}

export function toUtcFromVietnam(date: string, isEnd = false): string {
  const m = moment(date).startOf('day');
  if (isEnd) m.endOf('day');
  return m.subtract(7, 'hours').toISOString();
}
