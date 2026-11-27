import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import { OpsBackendProvider } from './context/OpsBackendContext';

ReactDOM.createRoot(document.getElementById('root')!).render(
    <OpsBackendProvider>
        <App />
    </OpsBackendProvider>
);
