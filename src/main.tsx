import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OpsBackendProvider } from './context/OpsBackendContext';

ReactDOM.createRoot(document.getElementById('root')!).render(
    <ErrorBoundary>
        <OpsBackendProvider>
            <App />
        </OpsBackendProvider>
    </ErrorBoundary>
);
