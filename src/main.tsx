import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import '@fontsource-variable/bodoni-moda/standard.css';
import '@fontsource-variable/bodoni-moda/standard-italic.css';
import '@fontsource-variable/jost/wght.css';
import '@fontsource/tiro-devanagari-hindi/devanagari-400.css';
import App from './App';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
