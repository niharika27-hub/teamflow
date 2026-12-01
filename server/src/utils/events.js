import { EventEmitter } from 'events';

// Internal event bus for non-critical side effects (e.g. sending emails).
export const appEvents = new EventEmitter();
