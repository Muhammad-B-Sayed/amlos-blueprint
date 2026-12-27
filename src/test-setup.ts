// Vitest setup: bind the real assistant (replay in Node) the way src/main.tsx does in the browser.
import { services } from './services';
import { bindAssistant } from './state';

bindAssistant(services);
