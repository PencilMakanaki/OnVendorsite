import { Link } from 'react-router';
import { SECTIONS, sectionPath } from './sections.js';

// The server's name for a field is its id on the page, except for these. A repeated file has
// no single field, so that link opens the page at its heading.
const FIELD_IDS = { gps: 'gps.latitude', duplicate: undefined };
const fieldId = (field) => (field in FIELD_IDS ? FIELD_IDS[field] : field);

export default function ProblemList({ problems }) {
  return SECTIONS.map(({ key, title }) => {
    const found = problems.filter(({ section }) => section === key);
    if (found.length === 0) return null;
    return (
      <section key={key} aria-labelledby={`${key}-problems`}>
        <h3 id={`${key}-problems`}>{title}</h3>
        <ul className="section-list">
          {found.map(({ code, field, message }) => (
            <li key={`${code}-${field}`}>
              <Link to={sectionPath(key)} state={{ field: fieldId(field) }}>
                {message}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    );
  });
}
