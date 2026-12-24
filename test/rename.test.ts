import { describe, it, expect } from 'vitest';
import { renameEdits, symbolAt } from '../src/language/rename';
import { Parser } from '../src/parser/parser';

/** Renames the symbol at the first `needle` (the cursor is where | stands). */
function rename(files: Record<string, string>, file: string, needle: string, newName: string, folder?: string) {
  const map = new Map(Object.entries(files));
  const offset = files[file].indexOf(needle.replace('|', '')) + needle.indexOf('|');
  const before = files[file].slice(0, offset).split('\n');
  const symbol = symbolAt(map, file, before.length - 1, before[before.length - 1].length);
  if (!symbol) return undefined;
  const lines = new Map([...map].map(([f, text]) => [f, text.split('\n')]));
  for (const e of renameEdits(map, symbol, newName, folder).sort((a, b) => b.line - a.line || b.column - a.column)) {
    const list = lines.get(e.file)!;
    list[e.line] = list[e.line].slice(0, e.column) + e.newText + list[e.line].slice(e.column + e.length);
  }
  return Object.fromEntries([...lines].map(([f, list]) => [f, list.join('\n')]));
}

describe('rename a variable', () => {
  const main = [
    '[iscript]', 'f.hp = 10; self.hp = 1; TYRANO.kag.stat.f.hp++;', 'if (a[0]) f.hp2 = f.hp;', '[endscript]',
    '[eval exp="f.hp += 1; f.hp2 = f.hp"]', '[if exp="f.hp > 5 && f.hp2"]', 'f.hp の話 [emb exp="f.hp"]',
    "[elsif exp='f.hp == 0']", '@ptext layer=0 text=&f.hp', '[endif]', '[edit name="f.hp"]', '[eval exp="sf.hp = f.hp金"]', '; f.hp',
  ].join('\n');
  it('changes every use and nothing else', () => {
    const expected = main
      .replace(/(^|[^.\w]|stat\.)f\.hp(?![\w金])/gm, '$1f.life')
      .replace('f.life の話', 'f.hp の話').replace('; f.life', '; f.hp');
    for (const needle of ['f.h|p = 10', '[if exp="f|.hp', 'text=&f.h|p', 'name="f.hp|"']) {
      expect(rename({ 'a.ks': main }, 'a.ks', needle, 'f.life')).toEqual({ 'a.ks': expected });
    }
    expect(rename({ 'a.ks': main }, 'a.ks', 'f.h|p = 10', 'life')).toEqual({ 'a.ks': expected });
  });
  it('refuses a name in use or not allowed', () => {
    expect(() => rename({ 'a.ks': main }, 'a.ks', 'f.h|p = 10', 'f.hp2')).toThrow('already used');
    expect(() => rename({ 'a.ks': main }, 'a.ks', 'f.h|p = 10', 'f.a b')).toThrow('cannot be used');
  });
});

describe('rename a label', () => {
  const files = {
    'a.ks': '*はじめ\n*start|表示\n*startあ\n[jump target="*はじめ"]\n[jump target=*start]\n[menu target=*start]\n*おわり\r\n[link target=start]a[endlink]',
    'b.ks': '*other\n[jump storage="a.ks" target="*start"]',
  };
  it('changes only that label, also with a Japanese name', () => {
    expect(rename(files, 'a.ks', '*は|じめ', '*begin')).toEqual({
      ...files, 'a.ks': files['a.ks'].replaceAll('はじめ', 'begin'),
    });
    expect(rename(files, 'b.ks', '*st|art', '最初')).toEqual({
      'a.ks': files['a.ks'].replace(/start(?!あ)/g, '最初'), 'b.ks': files['b.ks'].replace('start', '最初'),
    });
  });
  it('refuses a label that is in the file', () => {
    expect(() => rename(files, 'a.ks', '*st|art', 'おわり')).toThrow('already used');
  });
  it('the parser knows Japanese labels and macros', () => {
    const parsed = new Parser('a.ks').parse('*はじめ|題\n[macro name="跳ぶ"]\n[endmacro]\n[跳ぶ]');
    expect([...parsed.labels.keys()]).toEqual(['はじめ']);
    expect(parsed.nodes.some(n => n.type === 'tag' && n.name === '跳ぶ')).toBe(true);
  });
});

describe('rename a macro, a character and a file', () => {
  it('macro', () => {
    const a = '[macro name="hop"]\n[endmacro]\n[hop]\n@hop time=1\n[hop2]\nhop';
    expect(rename({ 'a.ks': a, 'b.ks': '[hop]' }, 'b.ks', '[h|op', '跳ぶ')).toEqual({
      'a.ks': a.replace(/hop(?!2)(?=["\] ])/g, '跳ぶ'), 'b.ks': '[跳ぶ]',
    });
    expect(rename({ 'a.ks': '[cm]' }, 'a.ks', '[c|m', 'x')).toBeUndefined();
  });
  it('character with its # lines', () => {
    const a = '[chara_new name="akane" storage="akane.png" jname="あかね"]\n#akane\nakane\n#akane:happy\n#\n#akane2\n[iscript]\n#akane\n[endscript]';
    expect(rename({ 'a.ks': a }, 'a.ks', '#ak|ane', 'yuki')).toEqual({
      'a.ks': a.replace('name="akane"', 'name="yuki"').replace('#akane\nakane', '#yuki\nakane').replace('#akane:', '#yuki:'),
    });
  });
  it('file: the same name in another folder is another file', () => {
    const a = '[bg storage="a.png"]\n[bg storage=a.png]\n[chara_new name="x" storage="a.png"]\n[mybg storage="a.png"]';
    expect(rename({ 'a.ks': a }, 'a.ks', '"a|.png', 'b.png', 'data/bgimage')).toEqual({
      'a.ks': '[bg storage="b.png"]\n[bg storage=b.png]\n[chara_new name="x" storage="a.png"]\n[mybg storage="b.png"]',
    });
    expect(() => rename({ 'a.ks': a }, 'a.ks', '"a|.png', 'b c.png')).toThrow('cannot be used');
  });
});
