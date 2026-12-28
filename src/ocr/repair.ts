/** Abbreviations that are never followed by a comma, but whose full stop is often read as one. */
const STOP = /(?<=(?<![\p{L}\d])(?:r|č|čp|čj|parc|nar|tel|ul|nám|odd|vl|sp|zn|k|ú|Ing|Mgr|Bc|JUDr|MUDr|PhDr|RNDr|PaedDr|Mr|Mrs|Ms|Dr|No|Nr|Tel|Abs|Str|Sr|Sra|Srta|Dra|Av|núm|Lic|Mag)),(?= )/gu;
/** "$ 2079 a násl." is a section sign. */
const SECTION = /\$(?= ?\d+[a-z]? (?:a násl|odst|ods\.|písm|až|zák|obč))/gu;

/** Inside an e-mail address: "example,cz", and a copyright sign for the at sign. */
const DOT = /(?<=@[\w-]+(?:\.[\w-]+)*),(?=[a-z]{2,}(?![\p{L}\d]))/gu;
const AT = /(?<=[\w.-]{2,})©(?=[\w-]+(?:[.,][\w-]+)*[.,][a-z]{2,}(?![\p{L}\d]))/gu;

/** Corrects slips of the reader where only one reading makes sense. The length stays, so every position stays valid. */
export const repair = (text: string) => text.replace(STOP, '.').replace(SECTION, '§').replace(AT, '@').replace(DOT, '.');
