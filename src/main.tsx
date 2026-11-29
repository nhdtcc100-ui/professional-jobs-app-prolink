import {createRoot} from 'react-dom/client';
import '@fontsource-variable/noto-kufi-arabic';
import '@fontsource/aref-ruqaa/400.css';
import '@fontsource/aref-ruqaa/700.css';
import App from './App.tsx';
import './index.css';
import { AppProvider } from './contexts/AppContext';

createRoot(document.getElementById('root')!).render(
  <AppProvider>
    <App />
  </AppProvider>
);
