import { Component, type ReactNode } from 'react';
import { useRouteError } from 'react-router-dom';
import { TriangleAlert } from 'lucide-react';

function Fallback({ error }: { error: unknown }) {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    <div className="grid min-h-[70vh] place-items-center p-6">
      <div className="card max-w-md p-6 text-center">
        <TriangleAlert className="mx-auto mb-3 text-warning" />
        <div className="text-[16px] font-semibold">Something broke on this screen</div>
        <p className="mt-2 text-[13px] text-muted">Your data is safe — it lives in local storage and was not affected.</p>
        <pre className="mt-3 max-h-32 overflow-auto rounded bg-s2 p-2 text-left text-[11.5px] text-subtle">{msg}</pre>
        <div className="mt-4 flex justify-center gap-2">
          <button className="rounded-lg bg-s3 px-3 py-1.5 text-[13px]" onClick={() => (window.location.href = import.meta.env.BASE_URL)}>Go home</button>
          <button className="rounded-lg accent-gradient px-3 py-1.5 text-[13px] text-white" onClick={() => window.location.reload()}>Reload</button>
        </div>
      </div>
    </div>
  );
}

export function RouteError() {
  return <Fallback error={useRouteError()} />;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  render() {
    return this.state.error ? <Fallback error={this.state.error} /> : this.props.children;
  }
}
