import { build } from 'vite';
import { runFrontendTests } from '../../shared/launcher-kit/ui/scripts/run-frontend-tests.mjs';

await runFrontendTests({ build, tempPrefix: '.talos-tests-' });
