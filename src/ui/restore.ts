import { start } from './dom';
import { RestoreState, restoreScreen } from './restore-screen';

const state = new RestoreState();
for (const type of ['dragover', 'dragleave', 'drop'] as const) {
  document.addEventListener(type, (event) => {
    event.preventDefault();
    document.querySelector('.hand-in')?.classList.toggle('over', type === 'dragover');
    const files = type === 'drop' ? [...(event.dataTransfer?.files ?? [])] : [];
    if (files.length) void state.take(files);
  });
}

start((root, texts, language) => {
  document.title = `${texts.ui.toRestore} | Outis`;
  root.append(restoreScreen(state, texts, language));
});
