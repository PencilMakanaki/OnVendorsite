import { Link } from 'react-router';
import Page from '../../components/Page.jsx';
import { ABOUT } from '../../content/about-content.js';

export default function AboutPage() {
  return (
    <Page title={ABOUT.title} documentTitle="About Us">
      <p className="tagline">{ABOUT.tagline}</p>
      {ABOUT.intro.map((text) => (
        <p key={text}>{text}</p>
      ))}

      <h2>Our Mission</h2>
      <p>{ABOUT.mission}</p>

      <h2>Our Vision</h2>
      <p>{ABOUT.vision}</p>

      <h2>What We Do</h2>
      {ABOUT.audiences.map(({ heading, text }) => (
        <div key={heading}>
          <h3>{heading}</h3>
          <p>{text}</p>
        </div>
      ))}

      <h2>Our Values</h2>
      <dl className="about-values">
        {ABOUT.values.map(({ term, text }) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>

      <h2>Our Commitment</h2>
      {ABOUT.commitment.map((text) => (
        <p key={text}>{text}</p>
      ))}

      <div className="about-closing">
        <p>
          <strong>{ABOUT.closing.name}</strong>
        </p>
        <p>
          <strong>{ABOUT.closing.slogan}</strong>
        </p>
        <p>{ABOUT.closing.invitation}</p>
      </div>

      <p>
        Please also read our <Link to="/terms">Terms and Conditions</Link> and{' '}
        <Link to="/privacy">Privacy Policy</Link>.
      </p>
    </Page>
  );
}