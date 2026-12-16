import './ui/styles.css';
import { Game } from './core/Game';
import { CAREER } from './track/DefaultTracks';

function boot() {
  const canvas = document.getElementById('gl') as HTMLCanvasElement;
  const ui = document.getElementById('ui') as HTMLElement;
  try {
    const game = new Game(canvas, ui);
    (window as any).__game = game; // handy for debugging & automated tests
    (window as any).__career = CAREER;
    game.start();
  } catch (err) {
    console.error(err);
    const l = document.getElementById('loading');
    if (l) l.textContent = 'This browser could not start WebGL. Try a recent Chrome, Edge or Firefox.';
    return;
  }
  document.getElementById('loading')?.remove();
}
boot();
