import { Component, type ReactNode } from 'react';
import { getState, setState } from '../../storage';
import { removeInvalidRules } from '../stateOps';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  handleRepair = async () => {
    const { profiles } = removeInvalidRules(await getState());
    await setState({ profiles });
    location.reload();
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="crash-screen" role="alert">
        <strong>HeaderPilot couldn't load your rules</strong>
        <span>
          Some saved data is damaged. Repairing removes only the unreadable rules and keeps the
          rest.
        </span>
        <code>{error.message}</code>
        <button type="button" className="add-rule-btn" onClick={this.handleRepair}>
          Repair and reload
        </button>
      </div>
    );
  }
}
