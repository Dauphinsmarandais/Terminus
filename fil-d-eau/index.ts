import { registerRootComponent } from 'expo';
import { preparer } from './src/demarrage';

// Sur le web, Skia doit être chargé avant d'importer l'application.
preparer().then(() => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const App = require('./App').default;
  registerRootComponent(App);
});
