import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as sinon from 'sinon';
import * as vscode from 'vscode';
import { OpenFile } from '../../src/actions/commands/file';
import { VimError } from '../../src/error';
import { VimState } from '../../src/state/vimState';

suite('OpenFile.getExistingFilePath', () => {
  let tmpDir: string;
  let rootA: string;
  let rootB: string;
  let openFile: OpenFile;
  let sandbox: sinon.SinonSandbox;

  const makeVimState = (docPath: string): VimState =>
    ({
      document: {
        uri: vscode.Uri.file(docPath),
      },
    }) as unknown as VimState;

  const makeWorkspaceFolder = (
    name: string,
    fsPath: string,
    index: number,
  ): vscode.WorkspaceFolder => ({
    uri: vscode.Uri.file(fsPath),
    name,
    index,
  });

  setup(() => {
    sandbox = sinon.createSandbox();
    openFile = new OpenFile();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vscode-vim-openfile-'));
    rootA = path.join(tmpDir, 'rootA');
    rootB = path.join(tmpDir, 'rootB');
    fs.mkdirSync(rootA);
    fs.mkdirSync(rootB);
  });

  teardown(() => {
    sandbox.restore();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test('finds file in another configured workspace root', async () => {
    const targetFile = path.join(rootB, 'shared.txt');
    fs.writeFileSync(targetFile, 'hello');

    const folderA = makeWorkspaceFolder('rootA', rootA, 0);
    const folderB = makeWorkspaceFolder('rootB', rootB, 1);
    sandbox.stub(vscode.workspace, 'getWorkspaceFolder').returns(folderA);
    sandbox.stub(vscode.workspace, 'workspaceFolders').value([folderA, folderB]);

    const result = await openFile.getExistingFilePath(
      ['shared.txt', 'shared.txt', ''],
      makeVimState(path.join(rootA, 'current.txt')),
    );
    assert.strictEqual(result, targetFile);
  });

  test("prefers current document's workspace root over other roots", async () => {
    const fileInA = path.join(rootA, 'same.txt');
    const fileInB = path.join(rootB, 'same.txt');
    fs.writeFileSync(fileInA, 'from A');
    fs.writeFileSync(fileInB, 'from B');

    const folderA = makeWorkspaceFolder('rootA', rootA, 0);
    const folderB = makeWorkspaceFolder('rootB', rootB, 1);
    sandbox.stub(vscode.workspace, 'getWorkspaceFolder').returns(folderB);
    sandbox.stub(vscode.workspace, 'workspaceFolders').value([folderA, folderB]);

    const result = await openFile.getExistingFilePath(
      ['same.txt', 'same.txt', ''],
      makeVimState(path.join(rootB, 'sub', 'current.txt')),
    );
    assert.strictEqual(result, fileInB);
  });

  test('finds file in configured workspace root when document is outside any workspace folder', async () => {
    const targetFile = path.join(rootB, 'other.txt');
    fs.writeFileSync(targetFile, 'hello');

    const folderA = makeWorkspaceFolder('rootA', rootA, 0);
    const folderB = makeWorkspaceFolder('rootB', rootB, 1);
    sandbox.stub(vscode.workspace, 'getWorkspaceFolder').returns(undefined);
    sandbox.stub(vscode.workspace, 'workspaceFolders').value([folderA, folderB]);

    const result = await openFile.getExistingFilePath(
      ['other.txt', 'other.txt', ''],
      makeVimState(path.join(tmpDir, 'external.txt')),
    );
    assert.strictEqual(result, targetFile);
  });

  test('throws CantFindFileInPath when file does not exist in any workspace root', async () => {
    const folderA = makeWorkspaceFolder('rootA', rootA, 0);
    const folderB = makeWorkspaceFolder('rootB', rootB, 1);
    sandbox.stub(vscode.workspace, 'getWorkspaceFolder').returns(folderA);
    sandbox.stub(vscode.workspace, 'workspaceFolders').value([folderA, folderB]);

    await assert.rejects(
      () =>
        openFile.getExistingFilePath(
          ['missing.txt', 'missing.txt', ''],
          makeVimState(path.join(rootA, 'current.txt')),
        ),
      (err: unknown) =>
        err instanceof VimError &&
        err.message === VimError.CantFindFileInPath('missing.txt').message,
    );
  });
});
