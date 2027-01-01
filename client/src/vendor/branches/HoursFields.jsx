import { Fragment, useState } from 'react';
import Button from '../../components/Button.jsx';
import SelectField from '../../components/SelectField.jsx';
import { DAYS, KIND_OPTIONS, OPEN_OPTIONS, closeOptions } from './hours.js';

// Every label names its day, so each list makes sense when it is reached on its own.
export default function HoursFields({ field, values, onCopyMonday }) {
  const [copied, setCopied] = useState({ count: 0, text: '' });

  function copy() {
    const chosen = values['hours.monday.kind'] !== '';
    if (chosen) onCopyMonday();
    setCopied(({ count }) => ({
      count: count + 1,
      text: chosen ? 'Monday was copied to Tuesday to Friday.' : 'Choose the hours for Monday first.',
    }));
  }

  return (
    <>
      <h2>Opening hours</h2>
      <p>
        Choose what happens on each day, in Nigerian time. A closing time after midnight counts as the
        next day.
      </p>
      {DAYS.map(({ key, label }) => (
        <Fragment key={key}>
          <SelectField {...field(`hours.${key}.kind`)} label={label} options={KIND_OPTIONS} />
          {values[`hours.${key}.kind`] === 'hours' && (
            <div className="hours-pair">
              <SelectField
                {...field(`hours.${key}.open`)}
                label={`${label} opens at`}
                options={OPEN_OPTIONS}
              />
              <SelectField
                {...field(`hours.${key}.close`)}
                label={`${label} closes at`}
                options={closeOptions(values[`hours.${key}.open`])}
              />
            </div>
          )}
          {key === 'monday' && (
            <div className="field">
              <Button variant="secondary" onClick={copy}>
                Copy Monday to Tuesday, Wednesday, Thursday and Friday
              </Button>
              <div role="status">
                {copied.text && <p key={copied.count}>{copied.text}</p>}
              </div>
            </div>
          )}
        </Fragment>
      ))}
    </>
  );
}
