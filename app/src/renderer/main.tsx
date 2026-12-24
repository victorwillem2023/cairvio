import '@fontsource-variable/inter';
import { createRoot } from 'react-dom/client';
import type { Api } from '../shared/types';
import { App } from './App';
import { keepOffStrays } from './twice';
import './styles.css';

declare global { interface Window { cairvio: Api } }

keepOffStrays(window);
createRoot(document.getElementById('root')!).render(<App />);
