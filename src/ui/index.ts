import { loadModel } from '../detect/model-client';

const app = document.querySelector<HTMLElement>('#app')!;
app.dataset.state = 'loading';
loadModel().then(
  () => (app.dataset.state = 'ready'),
  (error: Error) => {
    app.dataset.state = 'failed';
    app.textContent = error.message;
  },
);
