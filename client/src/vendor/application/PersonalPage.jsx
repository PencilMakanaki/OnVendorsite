import DateField from '../../components/DateField.jsx';
import SelectField from '../../components/SelectField.jsx';
import TextField from '../../components/TextField.jsx';
import SectionPage from './SectionPage.jsx';
import { providedHint } from './form-parts.js';
import { STATE_OPTIONS } from './nigerian-states.js';
import {
  ID_TYPE_OPTIONS,
  PERSONAL_FIELDS,
  needsExpiry,
  personalBody,
  personalProblems,
  personalValues,
} from './personal-form.js';

const FORM = {
  fields: PERSONAL_FIELDS,
  toValues: personalValues,
  problems: personalProblems,
  toBody: personalBody,
};

export default function PersonalPage({ api }) {
  return (
    <SectionPage api={api} section="personal" form={FORM}>
      {({ field, setValue, application }) => {
        const { idNumber } = application.personal;
        const { value: expiry, error: expiryError } = field('idExpiry');
        return (
          <>
            <h2>Your home address</h2>
            <TextField
              {...field('residentialAddress.line1')}
              label="Street address"
              autoComplete="address-line1"
              maxLength={200}
            />
            <TextField
              {...field('residentialAddress.city')}
              label="City or town"
              autoComplete="address-level2"
              maxLength={100}
            />
            <SelectField
              {...field('residentialAddress.state')}
              label="State"
              options={STATE_OPTIONS}
              autoComplete="address-level1"
            />
            <h2>Your ID</h2>
            <SelectField {...field('idType')} label="Type of ID" options={ID_TYPE_OPTIONS} />
            <TextField
              {...field('idNumber')}
              label="ID number"
              hint={providedHint(idNumber, 'number') || undefined}
              autoComplete="off"
              aria-required={idNumber.provided ? undefined : 'true'}
            />
            <DateField
              id="idExpiry"
              label="Expiry date of your ID"
              hint="For example 31 12 2030. Leave this empty if your voter's card or National ID has no expiry date."
              required={needsExpiry(field('idType').value)}
              value={expiry}
              error={expiryError}
              onChange={(value) => setValue('idExpiry', value)}
            />
          </>
        );
      }}
    </SectionPage>
  );
}
