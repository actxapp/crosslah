import { Component, lazy, type ComponentType, type ErrorInfo, type ReactNode } from 'react';

// Pages loaded on demand. React.lazy keeps a failed load for good, so a page that failed is made again
// (once the boundary below has caught it), and the next visit or Try again loads it afresh.
const pages: { failed: boolean; reset: () => void }[] = [];
export function lazyPage<P extends object>(load: () => Promise<{ default: ComponentType<P> }>): ComponentType<P> {
  const page = { failed: false, reset: () => {} };
  const safe = () => load().catch((e: unknown) => {
    page.failed = true;
    throw Object.assign(new Error(`page did not load: ${String(e)}`), { pageLoad: true });
  });
  let C = lazy(safe);
  page.reset = () => { C = lazy(safe); page.failed = false; };
  pages.push(page);
  return function Page(props: P) { return <C {...props} />; };
}
const resetFailed = () => { for (const p of pages) if (p.failed) p.reset(); };

type Props = { children: ReactNode; loadText: string; errorText: string; retry: string };
type State = { failed: boolean; load: boolean; tries: number };
/** A page that fails shows a message and Try again, not a blank app. Most often a file that did not load (offline at
 *  the checkpoint); any other error gets a plain "something went wrong". */
export class PageBoundary extends Component<Props, State> {
  state: State = { failed: false, load: false, tries: 0 };
  static getDerivedStateFromError(e: unknown): Partial<State> {
    return { failed: true, load: !!(e as { pageLoad?: boolean } | null)?.pageLoad };
  }
  componentDidCatch(e: unknown, info: ErrorInfo) {
    resetFailed(); // safe here: the message is showing, so nothing loads again until a visit or Try again
    if (!this.state.load) console.error(e, info.componentStack);
  }
  private retry = () => {
    // a browser that keeps a failed file for the whole session fails again even online: reload the app instead
    if (this.state.load && this.state.tries > 0 && navigator.onLine) { location.reload(); return; }
    this.setState((s) => ({ failed: false, load: false, tries: s.tries + 1 }));
  };
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="view page-fail">
        <p className="note warn" role="alert">{this.state.load ? this.props.loadText : this.props.errorText}</p>
        <button type="button" className="btn primary" onClick={this.retry}>{this.props.retry}</button>
      </div>
    );
  }
}
