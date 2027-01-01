import Alert from '../../components/Alert.jsx';
import { sectionTitle } from './sections.js';

// Shown on the page a person lands on after saving a section.
export default function SavedNote({ section }) {
  const title = sectionTitle(section);
  return title ? <Alert variant="success">{title} saved.</Alert> : null;
}
