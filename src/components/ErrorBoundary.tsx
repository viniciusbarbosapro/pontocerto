import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Ocorreu um erro inesperado.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Erro capturado pelo ErrorBoundary:', error, info);
  }

  handleReload = (): void => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh flex items-center justify-center bg-[#F5F6F8] p-6">
          <div className="w-full max-w-md rounded-xl bg-white border border-[#E4E7EC] p-6 text-center">
            <h1 className="text-lg font-semibold text-[#111827]">
              Algo não saiu como esperado
            </h1>
            <p className="mt-2 text-sm text-[#475467]">
              Seus registros continuam salvos neste dispositivo. Recarregue a página para continuar.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-5 w-full min-h-[44px] rounded-lg bg-[#0F5156] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#0B3E42] transition-colors"
            >
              Recarregar aplicativo
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
