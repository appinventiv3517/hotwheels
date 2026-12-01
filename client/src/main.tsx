import { createRoot } from 'react-dom/client';
import './styles/index.css';
import App from './App';
import { initRapier } from './game/physics/rapier';

initRapier().finally(() => {
  createRoot(document.getElementById('root')!).render(<App />);
});
