import { useEffect, useRef, useState } from 'react';
import Button from '../../components/Button.jsx';
import TextField from '../../components/TextField.jsx';
import {
  OPTION_LIMITS,
  choiceId,
  choiceProblem,
  combinationsOf,
  nameId,
  newOption,
  tidy,
} from './product-options.js';

const choicesId = (option) => `option-${option.key}-choices`;

function countText(options) {
  const combinations = combinationsOf(options);
  if (combinations[0].choices.length === 0) return 'The product has one price.';
  return combinations.length === 1
    ? 'There is 1 combination.'
    : `There are ${combinations.length} combinations.`;
}

// The options of a product, for example size and colour. "onChange" gets the new options.
// "onTyped" gets them when only a text changed, so no prices have to be worked out again.
export default function OptionFields({ options, errors, onChange, onTyped }) {
  const [message, setMessage] = useState('');
  // A problem with adding a choice, shown before the whole form is checked.
  const [refused, setRefused] = useState({ id: '', text: '' });
  const focusNext = useRef('');

  useEffect(() => {
    if (!focusNext.current) return;
    document.getElementById(focusNext.current)?.focus();
    focusNext.current = '';
  }, [options]);

  const replace = (option, changes) =>
    options.map((item) => (item === option ? { ...item, ...changes } : item));

  function update(next, text, focusId = '') {
    focusNext.current = focusId;
    setRefused({ id: '', text: '' });
    setMessage(`${text} ${countText(next)}`);
    onChange(next);
  }

  function addOption() {
    const option = newOption();
    focusNext.current = nameId(option);
    setMessage('');
    onChange([...options, option]);
  }

  function addChoice(option) {
    const text = choiceProblem(options, option);
    if (text) {
      setMessage('');
      setRefused({ id: choiceId(option), text });
      document.getElementById(choiceId(option))?.focus();
      return;
    }
    const choice = tidy(option.typed);
    // Focus goes back to the box, ready for the next choice.
    update(
      replace(option, { values: [...option.values, choice], typed: '' }),
      `${choice} is added.`,
      choiceId(option)
    );
  }

  return (
    <>
      <h2 id="options" tabIndex={-1} aria-describedby={errors.options ? 'options-error' : undefined}>
        Options
      </h2>
      {errors.options && (
        <p id="options-error" className="field__error">
          <span className="visually-hidden">Error:</span> {errors.options}
        </p>
      )}
      <p>
        Use options when customers must choose, for example a size or a colour. Leave this out when
        there is only one kind. You can have up to {OPTION_LIMITS.options} options, with up to{' '}
        {OPTION_LIMITS.choices} choices each and {OPTION_LIMITS.combinations} combinations in all.
      </p>
      {options.map((option, index) => {
        const name = tidy(option.name) || `option ${index + 1}`;
        const boxId = choiceId(option);
        return (
          <fieldset key={option.key} className="field-group">
            <legend className="field__label">Option {index + 1}</legend>
            <TextField
              id={nameId(option)}
              label="Option name"
              hint="For example Size."
              error={errors[nameId(option)]}
              value={option.name}
              onChange={(event) => onTyped(replace(option, { name: event.target.value }))}
              autoComplete="off"
            />
            <p id={choicesId(option)} tabIndex={-1}>
              {option.values.length === 0
                ? 'No choices yet.'
                : `Choices for ${name}: ${option.values.length}`}
            </p>
            {option.values.length > 0 && (
              <ul className="choice-list">
                {option.values.map((value) => (
                  <li key={value}>
                    <span>{value}</span>{' '}
                    <Button
                      variant="secondary"
                      onClick={() =>
                        update(
                          replace(option, { values: option.values.filter((item) => item !== value) }),
                          `${value} is removed.`,
                          choicesId(option)
                        )
                      }
                    >
                      Remove <span className="visually-hidden">{value}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <TextField
              id={boxId}
              label={`New choice for ${name}`}
              error={(refused.id === boxId && refused.text) || errors[boxId]}
              value={option.typed}
              onChange={(event) => {
                setRefused({ id: '', text: '' });
                onTyped(replace(option, { typed: event.target.value }));
              }}
              // Enter would otherwise save the whole product.
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                addChoice(option);
              }}
              autoComplete="off"
              aria-required={undefined}
            />
            <div className="form-actions">
              <Button variant="secondary" onClick={() => addChoice(option)}>
                Add choice <span className="visually-hidden">to {name}</span>
              </Button>
              <Button
                variant="secondary"
                onClick={() =>
                  update(
                    options.filter((item) => item !== option),
                    `${name[0].toUpperCase()}${name.slice(1)} is removed.`,
                    'options'
                  )
                }
              >
                Remove option <span className="visually-hidden">{name}</span>
              </Button>
            </div>
          </fieldset>
        );
      })}
      {/* Two parts, so a refusal is heard at once even though focus is already in the box. */}
      <p role="status">{refused.text || message}</p>
      {options.length < OPTION_LIMITS.options && (
        <div className="form-actions">
          <Button variant="secondary" onClick={addOption}>
            {options.length === 0 ? 'Add an option' : 'Add another option'}
          </Button>
        </div>
      )}
    </>
  );
}
