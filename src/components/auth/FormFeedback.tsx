export function FormFeedback({ state }: { state: { error?: string; message?: string } }) {
  if (state.error) {
    return (
      <p role="alert" className="rounded-md bg-bad-soft px-3 py-2 text-bad">
        {state.error}
      </p>
    );
  }
  if (state.message) {
    return (
      <p role="status" className="rounded-md bg-ok-soft px-3 py-2 text-ok">
        {state.message}
      </p>
    );
  }
  return null;
}
