/** What the window beside a filmed zone says. The states are those of `Say`, in Rust. */
export type FilmState = 'filming' | 'encoding' | 'copied' | 'ready' | 'failed';

export function filmWords(state: FilmState, seconds = 0, max = 0): string {
  switch (state) {
    case 'filming':
      return `Cliché filme · ${seconds} s / ${max} s`;
    case 'encoding':
      return 'Fabrication du GIF…';
    case 'copied':
      return 'GIF prêt · Ctrl+V pour le coller';
    case 'ready':
      return 'GIF prêt · il est dans le bac de session';
    case 'failed':
      return 'Le GIF n’a pas pu être enregistré';
  }
}
