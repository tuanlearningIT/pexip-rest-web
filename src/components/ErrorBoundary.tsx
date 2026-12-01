import { Component, type CSSProperties, type ErrorInfo, type ReactNode } from 'react';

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
            <div style={styles.wrap} role="alert">
                <div className="ops-panel" style={styles.card}>
                    <h2 style={styles.title}>
                        {this.props.fallbackTitle ?? 'Giao diện gặp sự cố hiển thị'}
                    </h2>
                    <p style={styles.desc}>{this.state.errorMessage}</p>
                    <div style={styles.actions}>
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

const styles: Record<string, CSSProperties> = {
    wrap: {
        minHeight: '100%',
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        backgroundColor: 'var(--bg-canvas)',
        color: 'var(--text-primary)',
    },
    card: {
        maxWidth: 460,
        width: '100%',
        padding: 20,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
    },
    title: {
        margin: 0,
        fontSize: 15,
        fontWeight: 700,
        color: 'var(--badge-red-text)',
    },
    desc: {
        margin: 0,
        fontSize: 12.5,
        color: 'var(--text-secondary)',
        wordBreak: 'break-word',
    },
    actions: {
        display: 'flex',
        gap: 8,
        marginTop: 6,
    },
};
