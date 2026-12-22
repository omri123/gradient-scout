import { render } from 'preact';
import { countVisit } from './app/visits';
import { COUNTER_ACCOUNT } from './config';
import { App } from './ui/App';
import './ui/style.css';

const root = document.getElementById('app');
if (root) render(<App />, root);
countVisit(COUNTER_ACCOUNT);
