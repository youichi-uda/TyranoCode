/**
 * Rename provider for TyranoScript .ks files.
 *
 * Free: label and macro renaming across the project.
 * Pro:  variable, character, and storage/file renaming.
 */

import * as vscode from 'vscode';
import { TAG_DATABASE } from './tag-database';
import { localize } from './i18n';
import { RenameError, RenameSymbol, renameEdits, storageFolders, symbolAt } from './rename';
import type { LicenseManager } from '../license/license-manager';

interface FileRename {
  folder: string;
  from: vscode.Uri;
  to: vscode.Uri;
  newName: string;
}

export class TyranoRenameProvider implements vscode.RenameProvider {
  constructor(private licenseManager?: LicenseManager) {}

  async prepareRename(
    document: vscode.TextDocument,
    position: vscode.Position,
    _token: vscode.CancellationToken,
  ): Promise<{ range: vscode.Range; placeholder: string }> {
    const symbol = this.symbolAt(await this.readScenarios(document), document, position);
    return {
      range: new vscode.Range(symbol.line, symbol.column, symbol.line, symbol.column + symbol.length),
      placeholder: symbol.name,
    };
  }

  async provideRenameEdits(
    document: vscode.TextDocument,
    position: vscode.Position,
    input: string,
    _token: vscode.CancellationToken,
  ): Promise<vscode.WorkspaceEdit | undefined> {
    const files = await this.readScenarios(document);
    const symbol = this.symbolAt(files, document, position);

    // Pro gate for variable, character, storage
    if (symbol.kind === 'variable' || symbol.kind === 'character' || symbol.kind === 'storage') {
      if (this.licenseManager && !(await this.licenseManager.requirePro('refactoring'))) {
        return undefined;
      }
    }
    if (symbol.kind === 'macro' && TAG_DATABASE.has(input.trim().toLowerCase())) {
      throw new Error(localize(
        `[${input.trim()}] is a tag of TyranoScript.`,
        `[${input.trim()}] は TyranoScript のタグです。`,
      ));
    }

    const file = symbol.kind === 'storage' ? await this.fileRename(symbol, input.trim()) : undefined;
    const edit = new vscode.WorkspaceEdit();
    try {
      for (const e of renameEdits(files, symbol, file?.newName ?? input, file?.folder)) {
        const range = new vscode.Range(e.line, e.column, e.line, e.column + e.length);
        edit.replace(vscode.Uri.parse(e.file), range, e.newText);
      }
    } catch (error) {
      if (error instanceof RenameError) throw new Error(localize(error.en, error.ja));
      throw error;
    }
    // After the text: the file can be one of the scenarios
    if (file) edit.renameFile(file.from, file.to);
    return edit;
  }

  private symbolAt(
    files: Map<string, string>,
    document: vscode.TextDocument,
    position: vscode.Position,
  ): RenameSymbol {
    const symbol = symbolAt(files, document.uri.toString(), position.line, position.character);
    if (!symbol) {
      throw new Error(localize('Cannot rename this element.', 'この要素の名前は変更できません。'));
    }
    return symbol;
  }

  /** All scenarios as they are now, with unsaved changes. */
  private async readScenarios(document: vscode.TextDocument): Promise<Map<string, string>> {
    const files = new Map([[document.uri.toString(), document.getText()]]);
    for (const uri of await vscode.workspace.findFiles('**/*.ks', '**/node_modules/**')) {
      if (files.has(uri.toString())) continue;
      files.set(uri.toString(), (await vscode.workspace.openTextDocument(uri)).getText());
    }
    return files;
  }

  /** The file that a storage name stands for, when it is in the project. */
  private async fileRename(symbol: RenameSymbol, input: string): Promise<FileRename | undefined> {
    const root = vscode.workspace.workspaceFolders?.[0]?.uri;
    if (!root) return undefined;

    // The extension can be left out
    const extension = /\.[^./]+$/.exec(symbol.name)?.[0] ?? '';
    const newName = /\.[^./]+$/.test(input) ? input : input + extension;
    for (const folder of storageFolders(symbol.tag)) {
      const from = vscode.Uri.joinPath(root, folder, symbol.name);
      if (!(await exists(from))) continue;
      const to = vscode.Uri.joinPath(root, folder, newName);
      if (newName.toLowerCase() !== symbol.name.toLowerCase() && (await exists(to))) {
        throw new Error(localize(
          `${folder}/${newName} already exists.`,
          `${folder}/${newName} はすでにあります。`,
        ));
      }
      return { folder, from, to, newName };
    }
    return undefined;
  }
}

async function exists(uri: vscode.Uri): Promise<boolean> {
  try {
    await vscode.workspace.fs.stat(uri);
    return true;
  } catch {
    return false;
  }
}
