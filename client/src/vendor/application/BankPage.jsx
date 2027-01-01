import TextField from '../../components/TextField.jsx';
import SectionPage from './SectionPage.jsx';
import { BANK_FIELDS, bankBody, bankProblems, bankValues } from './bank-form.js';
import { providedHint } from './form-parts.js';

const FORM = {
  fields: BANK_FIELDS,
  toValues: bankValues,
  problems: bankProblems,
  toBody: bankBody,
};

export default function BankPage({ api }) {
  return (
    <SectionPage api={api} section="bank" form={FORM}>
      {({ field, application }) => {
        const { accountNumber } = application.bank;
        return (
          <>
            <TextField {...field('bankName')} label="Bank name" autoComplete="off" maxLength={100} />
            <TextField
              {...field('accountName')}
              label="Account name"
              hint="The name on the bank account."
              autoComplete="off"
              maxLength={150}
            />
            <TextField
              {...field('accountNumber')}
              label="Account number"
              hint={providedHint(accountNumber, 'number') || 'The 10-digit account number.'}
              inputMode="numeric"
              autoComplete="off"
              aria-required={accountNumber.provided ? undefined : 'true'}
            />
          </>
        );
      }}
    </SectionPage>
  );
}
