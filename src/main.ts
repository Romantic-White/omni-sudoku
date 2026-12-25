import './styles/main.css';
import { OmniSudokuApp } from './ui/app.ts';

const mount = document.getElementById('app');
if (mount) {
  new OmniSudokuApp(mount);
}
