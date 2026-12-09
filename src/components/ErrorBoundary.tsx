import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
    children: ReactNode;
    fallbackTitle?: string;
}

interface ErrorBoundaryState {
    hasError: boolean;
    errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
    state: ErrorBoundaryState = { hasError: false, errorMessage: '' };

    static getDerivedStateFromError(error: Error): ErrorBoundaryState {
        return {
            hasError: true,
            errorMessage: error?.message || 'Đã xảy ra lỗi không mong muốn trên giao diện.',
        };
    }

    componentDidCatch(error: Error, info: ErrorInfo): void {
        console.error('[ErrorBoundary]', error, info.componentStack);
    }

    private handleReload = () => {
        window.location.reload();
    };

    private handleReset = () => {
        this.setState({ hasError: false, errorMessage: '' });
    };

    render() {
        if (!this.state.hasError) {
            return this.props.children;
        }

        return (
            <div
                className="min-h-full w-full flex items-center justify-center p-6 bg-[var(--bg-canvas)] text-[var(--text-primary)]"
                role="alert"
            >
                <div className="ops-panel max-w-[460px] w-full p-5 flex flex-col gap-2.5">
                    <h2 className="m-0 text-[15px] font-bold text-[var(--badge-red-text)]">
                        {this.props.fallbackTitle ?? 'Giao diện gặp sự cố hiển thị'}
                    </h2>
                    <p className="m-0 text-[12.5px] text-[var(--text-secondary)] break-words">
                        {this.state.errorMessage}
                    </p>
                    <div className="flex gap-2 mt-1.5">
                        <button type="button" className="ops-btn ops-btn--primary" onClick={this.handleReload}>
                            Tải lại trang
                        </button>
                        <button type="button" className="ops-btn" onClick={this.handleReset}>
                            Thử khôi phục
                        </button>
                    </div>
                </div>
            </div>
        );
    }
}
