import SelectField from '../../components/SelectField.jsx';
import TextField from '../../components/TextField.jsx';
import LocationButton from './LocationButton.jsx';
import SectionPage from './SectionPage.jsx';
import {
  BUSINESS_FIELDS,
  REGISTRATION_TYPE_OPTIONS,
  businessBody,
  businessProblems,
  businessValues,
} from './business-form.js';
import { STATE_OPTIONS } from './nigerian-states.js';

const FORM = {
  fields: BUSINESS_FIELDS,
  toValues: businessValues,
  problems: businessProblems,
  toBody: businessBody,
  loadExtra: (api) => api.get('/public/categories', { authenticated: false }),
};

export default function BusinessPage({ api }) {
  return (
    <SectionPage api={api} section="business" form={FORM}>
      {({ field, setValue, application, extra }) => (
        <>
          <h2>Your business</h2>
          <TextField
            {...field('businessName')}
            label="Business name"
            autoComplete="organization"
            maxLength={150}
          />
          <SelectField
            {...field('registrationType')}
            label="Registration type"
            options={REGISTRATION_TYPE_OPTIONS}
          />
          <TextField {...field('cacNumber')} label="CAC registration number" autoComplete="off" />
          <TextField
            {...field('tin')}
            label="Tax Identification Number (TIN)"
            autoComplete="off"
            optional
          />
          <SelectField
            {...field('categorySlug')}
            label="Business category"
            options={extra.categories.map(({ slug, name }) => ({ value: slug, label: name }))}
            unknownLabel={`${application.business.categoryName ?? 'Saved category'} (no longer available)`}
          />
          <h2>Business address</h2>
          <TextField
            {...field('businessAddress.line1')}
            label="Street address"
            autoComplete="off"
            maxLength={200}
          />
          <TextField
            {...field('businessAddress.city')}
            label="City or town"
            autoComplete="off"
            maxLength={100}
          />
          <SelectField {...field('businessAddress.state')} label="State" options={STATE_OPTIONS} />
          <h2>Business location</h2>
          <p>Two numbers that mark the exact place on a map. Many map apps show them.</p>
          <LocationButton
            onLocation={(latitude, longitude) => {
              setValue('gps.latitude', latitude);
              setValue('gps.longitude', longitude);
            }}
          />
          <TextField
            {...field('gps.latitude')}
            label="Latitude"
            hint="For example 6.5."
            inputMode="decimal"
            autoComplete="off"
          />
          <TextField
            {...field('gps.longitude')}
            label="Longitude"
            hint="For example 3.4."
            inputMode="decimal"
            autoComplete="off"
          />
        </>
      )}
    </SectionPage>
  );
}
