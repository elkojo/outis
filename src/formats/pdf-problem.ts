import type { OpenProblem } from './source';

/** Why the engine could not open a file, in the words of our interface. */
export function openProblem(error: unknown): OpenProblem {
  const code = (error as { code?: string }).code;
  return code === 'encrypted' ? 'pdf-locked' : code === 'too-large' ? 'too-large' : 'pdf-damaged';
}
