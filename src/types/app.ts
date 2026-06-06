// AUTOMATICALLY GENERATED TYPES - DO NOT EDIT

export type LookupValue = { key: string; label: string };
export type GeoLocation = { lat: number; long: number; info?: string };

export type AttachmentType = 'file' | 'note' | 'url' | 'json';
export interface Attachment {
  id: string;
  type: AttachmentType;
  label: string | null;
  value: string | null;
  active: boolean;
  createdat?: string | null;
  updatedat?: string | null;
}

export interface AttachmentInput {
  type: AttachmentType;
  label?: string;
  value: string;
  active?: boolean;
}

export interface Fragen {
  record_id: string;
  createdat: string;
  updatedat: string | null;
  fields: {
    titel?: string;
    fragetyp?: LookupValue;
    aktiv?: boolean;
    session?: string;
    option_text?: string;
  };
}

export interface Antworten {
  record_id: string;
  createdat: string;
  updatedat: string | null;
  fields: {
    auswahl?: string;
    freitext?: string;
    eingabe_zeitpunkt?: string; // Format: YYYY-MM-DD oder ISO String
    frage_id?: string; // applookup -> URL zu 'Fragen' Record
    ja_nein?: LookupValue;
  };
}

export const APP_IDS = {
  FRAGEN: '6a247bc313156f7fe854989d',
  ANTWORTEN: '6a247bc56751017742e1383c',
} as const;


export const LOOKUP_OPTIONS: Record<string, Record<string, {key: string, label: string}[]>> = {
  'fragen': {
    fragetyp: [{ key: "single_choice", label: "Single Choice" }, { key: "multiple_choice", label: "Multiple Choice" }, { key: "freitext_wortwolke", label: "Freitext (Wortwolke)" }],
  },
  'antworten': {
    ja_nein: [{ key: "nein", label: "Nein" }, { key: "ja", label: "Ja" }],
  },
};

export const FIELD_TYPES: Record<string, Record<string, string>> = {
  'fragen': {
    'titel': 'string/text',
    'fragetyp': 'lookup/radio',
    'aktiv': 'bool',
    'session': 'string/text',
    'option_text': 'string/text',
  },
  'antworten': {
    'auswahl': 'multipleapplookup/select',
    'freitext': 'string/textarea',
    'eingabe_zeitpunkt': 'date/datetimeminute',
    'frage_id': 'applookup/select',
    'ja_nein': 'lookup/radio',
  },
};

type StripLookup<T> = {
  [K in keyof T]: T[K] extends LookupValue | undefined ? string | LookupValue | undefined
    : T[K] extends LookupValue[] | undefined ? string[] | LookupValue[] | undefined
    : T[K];
};

// Helper Types for creating new records (lookup fields as plain strings for API)
export type CreateFragen = StripLookup<Fragen['fields']>;
export type CreateAntworten = StripLookup<Antworten['fields']>;