import TextField from '../../components/TextField.jsx';
import SectionPage from './SectionPage.jsx';
import { providedHint } from './form-parts.js';
import {
  GUARANTORS,
  GUARANTOR_FIELDS,
  guarantorsBody,
  guarantorsProblems,
  guarantorsValues,
} from './guarantors-form.js';

const FORM = {
  fields: GUARANTOR_FIELDS,
  toValues: guarantorsValues,
  problems: guarantorsProblems,
  toBody: guarantorsBody,
};

export default function GuarantorsPage({ api }) {
  return (
    <SectionPage api={api} section="guarantors" form={FORM}>
      {({ field, application }) => (
        <>
          <p>
            Give two different people. Neither can be you, and each needs their own phone number.
          </p>
          {GUARANTORS.map(({ slot, title }) => {
            const { phone, address } = application.guarantors[slot];
            return (
              <fieldset key={slot} className="field-group">
                <legend>
                  <h2>{title}</h2>
                </legend>
                <TextField
                  {...field(`${slot}.name`)}
                  label="Full name"
                  autoComplete="off"
                  maxLength={150}
                />
                <TextField
                  {...field(`${slot}.phone`)}
                  label="Phone number"
                  type="tel"
                  hint={providedHint(phone, 'phone number') || 'For example 08031234567.'}
                  autoComplete="off"
                  maxLength={30}
                  aria-required={phone.provided ? undefined : 'true'}
                />
                <TextField
                  {...field(`${slot}.address`)}
                  label="Full address"
                  hint={providedHint(address, 'address') || 'Street, city or town, and state.'}
                  autoComplete="off"
                  maxLength={300}
                  aria-required={address.provided ? undefined : 'true'}
                />
              </fieldset>
            );
          })}
        </>
      )}
    </SectionPage>
  );
}
