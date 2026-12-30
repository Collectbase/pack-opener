import type {PackOpenerEvent} from '../src/core';

/**
 * What a host draws over the card fan, in its own type and colours: how many
 * cards there are, the hint under the pack, and the button that opens what is
 * left — here while closed cards lie on the table, gone with the last of them.
 */
export function createFanOverlay(parent: HTMLElement, openAll: () => void) {
  const root = document.createElement('div');
  root.className = 'fan-overlay';
  const counter = document.createElement('span');
  counter.className = 'fan-counter';
  const hint = document.createElement('span');
  hint.className = 'fan-hint';
  hint.textContent = 'Tap or swipe to open';
  const button = document.createElement('button');
  button.className = 'fan-open-all';
  button.textContent = 'Open All';
  button.addEventListener('click', openAll);
  root.append(counter, hint, button);
  parent.append(root);

  let closed = 0;
  let total = 0;
  const count = () => {
    counter.textContent = closed < total ? `${total - closed} / ${total}` : `${total} ${total === 1 ? 'Card' : 'Cards'}`;
  };
  const set = (name: string, on: boolean) => root.classList.toggle(name, on);

  return {
    show(on: boolean, cards: number) {
      closed = cards;
      total = cards;
      counter.textContent = `${cards} ${cards === 1 ? 'Card' : 'Cards'}`;
      set('on', on);
      set('sealed', true);
      set('dealt', false);
    },
    hear(event: PackOpenerEvent) {
      if (event.type === 'committed') set('sealed', false);
      if (event.type === 'phase' && event.name === 'table') set('dealt', closed > 1);
      if (event.type === 'cardRevealed') {
        closed -= 1;
        count();
      }
      if (event.type === 'allRevealed' || closed <= 0) set('dealt', false);
      if (event.type === 'allRevealed') set('sealed', false);
    },
  };
}
