import { Component, type ReactNode } from 'react';

/** One part that breaks takes only itself along: the rest of the window stays, and there is a way out. `at`: what is shown, so going somewhere else tries again. */
export class Boundary extends Component<{ at: string; children: ReactNode; onBack: () => void }, { broken: boolean; at: string }> {
  override state = { broken: false, at: this.props.at };
  static getDerivedStateFromError() { return { broken: true }; }
  static getDerivedStateFromProps({ at }: { at: string }, was: { at: string }) { return at === was.at ? null : { broken: false, at }; }
  override render() {
    if (!this.state.broken) return this.props.children;
    return (
      <main className="main"><div className="broken" role="alert">
        <strong>This part could not be shown</strong>
        <button className="button" onClick={this.props.onBack}>Back to What’s next</button>
      </div></main>
    );
  }
}
