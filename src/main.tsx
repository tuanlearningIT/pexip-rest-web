import ReactDOM from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import './index.css';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OpsBackendProvider } from './context/OpsBackendContext';
import { i18nReady } from './i18n';
import { queryClient } from './queries/queryClient';

void i18nReady.finally(() => {
    ReactDOM.createRoot(document.getElementById('root')!).render(
        <ErrorBoundary>
            <QueryClientProvider client={queryClient}>
                <OpsBackendProvider>
                    <App />
                </OpsBackendProvider>
            </QueryClientProvider>
        </ErrorBoundary>
    );
});
