import { describe, it, expect } from 'vitest';
import { applicationData, savedBank, savedPersonal } from '../../test/application-data.js';
import { bankBody, bankProblems, bankValues } from './bank-form.js';
import { dateProblem, dateToParts, partsToDate, providedHint } from './form-parts.js';
import { NIGERIAN_STATES } from './nigerian-states.js';
import { personalBody, personalProblems, personalValues } from './personal-form.js';
import { hasDetails, pathAfter } from './sections.js';

const date = (day, month, year) => ({ day, month, year });

describe('the application form rules', () => {
  it('turn a date into three boxes and back, adding missing zeros', () => {
    expect(dateToParts('2030-02-05')).toEqual(date('05', '02', '2030'));
    expect(dateToParts(null)).toEqual(date('', '', ''));
    expect(partsToDate(date(' 5 ', '2', '2030'))).toBe('2030-02-05');
    expect(partsToDate(date('', '', ''))).toBe('');
  });

  it('accept an empty or real date and refuse every other one', () => {
    expect(dateProblem(date('', '', ''))).toBe('');
    expect(dateProblem(date('29', '2', '2028'))).toBe('');
    expect(dateProblem(date('5', '', '2030'))).toMatch(/day, the month and the year/);
    expect(dateProblem(date('5', 'May', '2030'))).toMatch(/in numbers/);
    expect(dateProblem(date('5', '5', '30'))).toMatch(/in numbers/);
    expect(dateProblem(date('30', '2', '2030'))).toMatch(/not a real date/);
    expect(dateProblem(date('1', '1', '1999'))).toMatch(/between 2000 and 2100/);
  });

  it('describe a protected value without inventing an ending', () => {
    expect(providedHint({ provided: false }, 'number')).toBe('');
    expect(providedHint({ provided: true, masked: '****4567' }, 'number')).toMatch(/^Provided, ending 4567\./);
    expect(providedHint({ provided: true, masked: '****' }, 'number')).toMatch(/^Provided\. Leave/);
  });

  it('send back every saved ordinary field, so an unchanged save clears nothing', () => {
    const application = applicationData({ personal: savedPersonal, bank: savedBank });
    expect(personalBody(personalValues(application))).toEqual({
      residentialAddress: savedPersonal.residentialAddress,
      idType: 'drivers_licence',
      idNumber: '',
      idExpiry: '2030-12-31',
    });
    expect(bankBody(bankValues(application))).toEqual({
      bankName: 'Test Bank',
      accountName: 'Ada Obi',
      accountNumber: '',
    });
  });

  it('accept unfinished sections and refuse only badly formed values', () => {
    const personal = personalValues(applicationData());
    const bank = bankValues(applicationData());
    expect(personalProblems(personal)).toEqual({});
    expect(bankProblems(bank)).toEqual({});
    expect(personalProblems({ ...personal, idNumber: 'a!' })).toHaveProperty('idNumber');
    expect(bankProblems({ ...bank, accountNumber: '123456789' })).toHaveProperty('accountNumber');
    expect(bankProblems({ ...bank, accountNumber: '0123 456 789' })).toEqual({});
    expect(bankBody({ ...bank, accountNumber: '0123 456 789' }).accountNumber).toBe('0123456789');
  });

  it('know whether a section holds anything, and which page comes next', () => {
    const empty = applicationData();
    for (const key of ['personal', 'business', 'bank', 'guarantors']) {
      expect(hasDetails(empty[key]), key).toBe(false);
    }
    expect(hasDetails({ ...empty.personal, residentialAddress: {} })).toBe(false);
    expect(hasDetails({ ...empty.bank, accountNumber: { provided: true } })).toBe(true);
    expect(pathAfter('personal')).toBe('/application/bank');
    expect(pathAfter('bank')).toBe('/application');
  });

  it('list the 36 states and the FCT once each', () => {
    expect(new Set(NIGERIAN_STATES).size).toBe(37);
    expect(NIGERIAN_STATES).toHaveLength(37);
  });
});
