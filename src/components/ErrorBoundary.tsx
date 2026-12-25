import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Talaqqā boundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[#F9F8F5] px-4 text-center text-[#171916]">
          <h1 className="font-display text-3xl font-bold">Something went wrong</h1>
          <p className="mt-2 max-w-md text-sm text-[#5A5D56]">
            Your saved memorization progress is safe. Reload the page to continue practicing.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 min-h-[44px] rounded-xl border-b-[4px] border-[#155B3A] bg-[#1D7A4E] px-6 py-2 text-sm font-bold text-white cursor-pointer hover:bg-[#16643F]"
          >
            Reload Talaqqā
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
