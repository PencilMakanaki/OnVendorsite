import { describe, it, expect } from 'vitest';
import { branchData } from '../../test/application-data.js';
import { branchBody, branchProblems, branchValues, copyMonday } from './branch-form.js';
import { closeOptions, describeHours, timeLabel } from './hours.js';

const good = (overrides = {}) => ({ ...branchValues(branchData()), ...overrides });

describe('opening hours in words', () => {
  it('joins days that are the same, and says when closing is the next day', () => {
    expect(describeHours(branchData().hours)).toEqual([
      { days: 'Monday to Thursday', text: '9:00 am to 6:00 pm' },
      { days: 'Friday', text: '6:00 pm to 2:00 am the next day' },
      { days: 'Saturday', text: 'Open all day and night' },
      { days: 'Sunday', text: 'Closed' },
    ]);
  });

  it('names times plainly and marks closing times on the next day', () => {
    expect(['00:00', '00:30', '12:00', '12:30', '23:30'].map(timeLabel)).toEqual([
      '12:00 midnight',
      '12:30 am',
      '12:00 noon',
      '12:30 pm',
      '11:30 pm',
    ]);
    const label = (open, value) => closeOptions(open).find((option) => option.value === value).label;
    expect(label('09:00', '00:00')).toBe('12:00 midnight (next day)');
    expect(label('09:00', '18:00')).toBe('6:00 pm');
    expect(label('', '00:00')).toBe('12:00 midnight');
  });
});

describe('the branch form', () => {
  it('sends a saved branch back unchanged', () => {
    const { id, status, main, checkStatus, ...details } = branchData();
    expect(branchProblems(good())).toEqual({});
    expect(branchBody(good())).toEqual(details);
  });

  it('asks for everything except the email in an empty form', () => {
    const problems = branchProblems(branchValues(null));
    expect(Object.keys(problems)).toHaveLength(7 + 7);
    expect(problems.email).toBeUndefined();
    expect(problems['hours.sunday.kind']).toBe('Choose whether you are open on Sunday');
  });

  it.each([
    [{ 'location.latitude': '3.35' }, 'location.latitude', /not in Nigeria/],
    [{ 'location.longitude': '6,5' }, 'location.longitude', /full stop/],
    [{ phone: '123' }, 'phone', /Nigerian number/],
    [{ email: 'nope' }, 'email', /right format/],
    [{ 'hours.monday.open': '' }, 'hours.monday.open', /when you open on Monday/],
    [{ 'hours.monday.close': '' }, 'hours.monday.close', /when you close on Monday/],
    [{ 'hours.monday.close': '09:00' }, 'hours.monday.close', /same time/],
    [{ 'hours.monday.open': '20:00', 'hours.monday.close': '09:30' }, 'hours.monday.close', /after Tuesday/],
  ])('explains the problem with %o', (overrides, field, message) => {
    const problems = branchProblems(good(overrides));
    expect(Object.keys(problems)).toEqual([field]);
    expect(problems[field]).toMatch(message);
  });

  it('copies Monday to the other weekdays only', () => {
    const copied = copyMonday(good({ 'hours.monday.open': '08:00' }));
    expect(copied['hours.friday.open']).toBe('08:00');
    expect(copied['hours.friday.close']).toBe('18:00');
    expect(copied['hours.saturday.kind']).toBe('all_day');
  });
});
