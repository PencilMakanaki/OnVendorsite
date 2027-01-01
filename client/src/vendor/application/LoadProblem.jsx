import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';

export default function LoadProblem({ failure, loading, onRetry, children }) {
  if (failure === null) return null;
  return (
    <>
      {/* A new key makes a repeated failure be announced again. */}
      <Alert key={failure} variant="error">
        {children}
      </Alert>
      <Button busy={loading} onClick={onRetry}>
        Try again
      </Button>
    </>
  );
}
