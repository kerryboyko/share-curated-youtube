import { globSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

const write = process.argv.includes('--write');
const mockCall = /^vi\.(mock|doMock|unmock|doUnmock|importActual|importMock)$/;

for (const file of globSync('{src,tests}/**/*.{ts,tsx}')) {
  const source = readFileSync(file, 'utf8');
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const edits = [];

  function visit(node) {
    if (ts.isStringLiteral(node) && node.text.startsWith('../')) {
      const parent = node.parent;

      const isModule =
        ((ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent)) &&
          parent.moduleSpecifier === node) ||
        (ts.isCallExpression(parent) &&
          parent.arguments[0] === node &&
          (parent.expression.kind === ts.SyntaxKind.ImportKeyword ||
            mockCall.test(parent.expression.getText(tree))));

      if (isModule) {
        const target = resolve(dirname(file), node.text);
        const path = relative(process.cwd(), target).split(sep).join('/');

        if (/^(src|tests)\//.test(path)) {
          const alias = path.replace(/^src\//, '@/').replace(/^tests\//, '@tests/');

          edits.push({
            start: node.getStart(tree) + 1,
            end: node.end - 1,
            alias,
          });

          process.stdout.write(`${file}: ${node.text} -> ${alias}\n`);
        }
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(tree);

  if (write && edits.length > 0) {
    let output = source;

    for (const { start, end, alias } of edits.toReversed()) {
      output = output.slice(0, start) + alias + output.slice(end);
    }

    writeFileSync(file, output);
  }
}
