import type { Antworten } from './app';

export type EnrichedAntworten = Antworten & {
  auswahlName: string;
  frage_idName: string;
};
