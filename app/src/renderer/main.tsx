import '@fontsource-variable/inter';
import { createRoot } from 'react-dom/client';
import type { Api } from '../shared/types';
import { App } from './App';
import './styles.css';

declare global { interface Window { cairvio: Api } }

createRoot(document.getElementById('root')!).render(<App />);
