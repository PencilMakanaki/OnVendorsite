export const BANK_FIELDS = ['bankName', 'accountName', 'accountNumber'];

const withoutSpaces = (value) => value.replace(/\s/g, '');

export function bankValues({ bank }) {
  return {
    bankName: bank.bankName ?? '',
    accountName: bank.accountName ?? '',
    accountNumber: '',
  };
}

export function bankProblems(values) {
  const accountNumber = withoutSpaces(values.accountNumber);
  return accountNumber && !/^\d{10}$/.test(accountNumber)
    ? { accountNumber: 'A bank account number is exactly 10 digits' }
    : {};
}

// A blank account number leaves the saved one alone (decision 104).
export function bankBody(values) {
  return {
    bankName: values.bankName.trim(),
    accountName: values.accountName.trim(),
    accountNumber: withoutSpaces(values.accountNumber),
  };
}
