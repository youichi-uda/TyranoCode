/**
 * Rename for .ks scenarios, without VS Code so that it can be tested alone.
 *
 * Works on the text of all scenarios as it is now. Every place is taken from
 * that text, so an edit can never land on something else.
 */

import { Scanner } from '../parser/scanner';
import { CHARA_NAME_TAGS, LABEL_REF_TAGS } from '../parser/types';

export type RenameKind = 'label' | 'macro' | 'variable' | 'character' | 'storage';

export interface Place {
  line: number;
  column: number;
  length: number;
}

export interface RenameSymbol extends Place {
  kind: RenameKind;
  name: string;
  /** Tag the symbol stands in; a storage name depends on it. */
  tag?: string;
}

export interface RenameEdit extends Place {
  file: string;
  newText: string;
}

/** [English, Japanese] */
export class RenameError extends Error {
  constructor(readonly en: string, readonly ja: string) {
    super(en);
  }
}

/** Folders that the storage of a tag is read from. */
const STORAGE_FOLDERS: ReadonlyMap<string, readonly string[]> = new Map([
  ['jump', ['data/scenario']],
  ['call', ['data/scenario']],
  ['link', ['data/scenario']],
  ['button', ['data/scenario']],
  ['glink', ['data/scenario']],
  ['clickable', ['data/scenario']],
  ['bg', ['data/bgimage']],
  ['image', ['data/image', 'data/fgimage']],
  ['chara_new', ['data/fgimage']],
  ['chara_face', ['data/fgimage']],
  ['chara_mod', ['data/fgimage']],
  ['chara_show', ['data/fgimage']],
  ['playbgm', ['data/bgm']],
  ['fadeinbgm', ['data/bgm']],
  ['xchgbgm', ['data/bgm']],
  ['playse', ['data/sound']],
  ['fadeinse', ['data/sound']],
  ['movie', ['data/video']],
  ['bgmovie', ['data/video']],
  ['loadjs', ['data/others']],
  ['loadcss', ['data/others']],
]);

export function storageFolders(tag: string | undefined): readonly string[] {
  return STORAGE_FOLDERS.get(tag ?? '') ?? [];
}

const EXPRESSION_ATTRS = new Set(['exp', 'cond', 'preexp']);
const VARIABLE = /(?<=\b(?:stat|variable)\.|(?<![\p{L}\p{N}_$.]))(f|sf|tf)\.([\p{L}_$][\p{L}\p{N}_$]*)/gu;

/** All symbols in a scenario that can be renamed. */
export function findSymbols(source: string): RenameSymbol[] {
  const symbols: RenameSymbol[] = [];
  const lines = source.split(/\r\n|\n/);
  const add = (kind: RenameKind, name: string, line: number, column: number, tag?: string) => {
    if (name) symbols.push({ kind, name, line, column, length: name.length, tag });
  };
  const variables = (text: string, line: number, column: number) => {
    for (const m of text.matchAll(VARIABLE)) add('variable', m[0], line, column + m.index!);
  };

  // Lines of [iscript] and [html] are not tags and text
  const raw = new Set<number>();
  let block: string | undefined;
  lines.forEach((text, line) => {
    if (block) {
      if (new RegExp(`[\\[@]\\s*end${block}\\b`, 'i').test(text)) {
        block = undefined;
        return;
      }
      raw.add(line);
      if (block === 'script') variables(text, line, 0);
      return;
    }
    if (text.startsWith(';')) return;
    const open = /[[@]\s*(iscript|html)\b/i.exec(text);
    if (open) block = open[1].toLowerCase() === 'html' ? 'html' : 'script';
    const speaker = /^(\s*#)([^\s:]+)/.exec(text);
    if (speaker) add('character', speaker[2], line, speaker[1].length, '#');
  });

  let tag = '';
  let attr = '';
  for (const token of new Scanner(source).scan()) {
    if (raw.has(token.line)) continue;
    switch (token.type) {
      case 'LABEL':
        add('label', token.value, token.line, token.column + 1);
        break;
      case 'TAG_NAME':
        tag = token.value;
        attr = '';
        add('macro', tag, token.line, token.column, tag);
        break;
      case 'ATTR_NAME':
        attr = token.value;
        break;
      case 'ATTR_VALUE': {
        const { value, line, column } = token;
        const lowTag = tag.toLowerCase();
        if (value.startsWith('&') || EXPRESSION_ATTRS.has(attr) || new RegExp(`^(?:${VARIABLE.source})$`, 'u').test(value)) {
          variables(value, line, column);
        } else if (value.startsWith('%')) {
          // Parameter of a macro
        } else if ((lowTag === 'macro' || lowTag === 'erasemacro') && attr === 'name') {
          add('macro', value, line, column, lowTag);
        } else if (attr === 'target' && (value.startsWith('*') || LABEL_REF_TAGS.has(lowTag))) {
          const star = value.startsWith('*') ? 1 : 0;
          add('label', value.slice(star), line, column + star);
        } else if (attr === 'name' && CHARA_NAME_TAGS.has(lowTag)) {
          add('character', value, line, column, lowTag);
        } else if (attr === 'storage' || attr === 'file') {
          add('storage', value, line, column, lowTag);
        }
        break;
      }
    }
  }
  return symbols;
}

/** The symbol at a position, or undefined when there is nothing to rename. */
export function symbolAt(
  files: ReadonlyMap<string, string>,
  file: string,
  line: number,
  column: number,
): RenameSymbol | undefined {
  const symbol = findSymbols(files.get(file) ?? '').find(
    s => s.line === line && column >= s.column && column <= s.column + s.length,
  );
  if (!symbol) return undefined;
  const exists = (test: (s: RenameSymbol) => boolean) =>
    [...files.values()].some(text => findSymbols(text).some(s => s.kind === symbol.kind && s.name === symbol.name && test(s)));
  // Every tag name was read as a macro, and every # line as a character
  if (symbol.kind === 'macro' && !exists(s => s.tag === 'macro')) return undefined;
  if (symbol.kind === 'character' && !exists(s => s.tag !== '#')) return undefined;
  return symbol;
}

const NAME = /^[\p{L}\p{N}_\-.]+$/u;

/** All edits for the new name. `folder` is where the file of a storage was found. */
export function renameEdits(
  files: ReadonlyMap<string, string>,
  symbol: RenameSymbol,
  input: string,
  folder?: string,
): RenameEdit[] {
  let newName = input.trim();
  if (symbol.kind === 'label') newName = newName.replace(/^\*/, '');
  if (symbol.kind === 'variable') {
    if (!/^(?:f|sf|tf)\./.test(newName)) newName = symbol.name.replace(/\..*$/, '.') + newName;
    if (!/^(?:f|sf|tf)\.[\p{L}_$][\p{L}\p{N}_$]*$/u.test(newName)) throw badName(input);
  } else if (symbol.kind === 'storage') {
    if (!newName || /["'\r\n\]]|^[&%]/.test(newName)) throw badName(input);
  } else if (!NAME.test(newName)) {
    throw badName(input);
  }
  if (newName === symbol.name) return [];

  const edits: RenameEdit[] = [];
  for (const [file, source] of files) {
    const symbols = findSymbols(source).filter(s => s.kind === symbol.kind);
    const own = symbols.filter(s => isSame(symbol, s, folder));
    if (symbol.kind !== 'storage' && isTaken(symbol, symbols, newName, own.length > 0)) {
      throw new RenameError(`"${newName}" is already used in ${baseName(file)}.`, `「${newName}」は ${baseName(file)} ですでに使われています。`);
    }
    const lines = source.split(/\r\n|\n/);
    for (const s of own) {
      if (/\s/.test(newName) && !/["']/.test(lines[s.line][s.column - 1] ?? '')) throw badName(input);
      edits.push({ file, line: s.line, column: s.column, length: s.length, newText: newName });
    }
  }
  return edits;
}

function baseName(file: string): string {
  return decodeURIComponent(file.replace(/^.*\//, ''));
}

function badName(name: string): RenameError {
  return new RenameError(`"${name}" cannot be used as a name here.`, `「${name}」はここの名前に使えません。`);
}

function isSame(symbol: RenameSymbol, other: RenameSymbol, folder: string | undefined): boolean {
  if (symbol.kind !== 'storage') return other.name === symbol.name;
  if (other.name.toLowerCase() !== symbol.name.toLowerCase()) return false;
  // The same file name in another folder is another file
  const folders = storageFolders(other.tag);
  const wanted = folder ? [folder] : storageFolders(symbol.tag);
  return folders.length === 0 || wanted.length === 0 || folders.some(f => wanted.includes(f));
}

function isTaken(symbol: RenameSymbol, symbols: RenameSymbol[], newName: string, usedHere: boolean): boolean {
  const same = symbols.filter(s => s.name === newName);
  // Labels belong to their file; the other names count everywhere.
  if (symbol.kind === 'label') return usedHere && same.length > 0;
  if (symbol.kind === 'character') return same.some(s => s.tag !== '#');
  return same.length > 0;
}
