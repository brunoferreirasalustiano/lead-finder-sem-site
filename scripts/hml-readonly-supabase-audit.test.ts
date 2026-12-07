import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import {
  classifyExpectedHmlProject,
  matchesExpectedHmlProject,
  collectionJobsPoliciesMatchContract,
  collectionJobsRuntimePrivilegesMatchContract,
  diagnosticConstraintDefinitionMatches,
  evaluateDatabaseContract,
  isAuditContractSuccessful,
  isSafeDatabaseSession,
  publicCollectionJobsExposureIsAbsent,
  runtimeRoleAttributesMatchContract,
  safeFailureResult,
  summarizeMigrationRegistries,
} from './hml-readonly-supabase-audit.js';

const workflowPath = fileURLToPath(
  new URL('../.github/workflows/hml-readonly-database-audit.yml', import.meta.url),
);

type ConnectionTaggedSql = Readonly<{
  tag: string;
  query: string;
  interpolations: readonly string[];
}>;

function connectionTaggedSql(source: string): ReadonlyArray<ConnectionTaggedSql> {
  const sourceFile = ts.createSourceFile(
    'hml-readonly-supabase-audit.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const statements: ConnectionTaggedSql[] = [];

  const getTagName = (tag: ts.Expression): string => {
    if (ts.isIdentifier(tag)) return tag.text;
    return ts.SyntaxKind[tag.kind];
  };

  const visit = (node: ts.Node): void => {
    if (ts.isTaggedTemplateExpression(node)) {
      const query = ts.isNoSubstitutionTemplateLiteral(node.template)
        ? node.template.text
        : ts.isTemplateExpression(node.template)
          ? [
              node.template.head.text,
              ...node.template.templateSpans.map((span) => span.literal.text),
            ].join(' __PARAM__ ')
          : '';
      const interpolations = ts.isTemplateExpression(node.template)
        ? node.template.templateSpans.map((span) => span.expression.getText(sourceFile))
        : [];
      statements.push({ tag: getTagName(node.tag), query, interpolations });
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return statements;
}

function postgresImportBindings(source: string): string[] {
  const sourceFile = ts.createSourceFile(
    'hml-readonly-supabase-audit.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const bindings: string[] = [];

  for (const statement of sourceFile.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      statement.moduleSpecifier.text !== 'postgres' ||
      !statement.importClause
    ) {
      continue;
    }
    const clause = statement.importClause;
    if (clause.name) bindings.push(`default:${clause.name.text}`);
    if (clause.namedBindings && ts.isNamespaceImport(clause.namedBindings)) {
      bindings.push(`namespace:${clause.namedBindings.name.text}`);
    } else if (clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
      for (const specifier of clause.namedBindings.elements) {
        const imported = specifier.propertyName?.text ?? specifier.name.text;
        bindings.push(
          `${specifier.isTypeOnly ? 'type' : 'value'}:${imported}:${specifier.name.text}`,
        );
      }
    }
  }

  return bindings;
}

function dynamicExecutionEscapes(source: string): string[] {
  const sourceFile = ts.createSourceFile(
    'hml-readonly-supabase-audit.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const loaders: string[] = [];
  const vmExecutionMethods = new Set(['runInContext', 'runInNewContext', 'runInThisContext']);
  const runtimeGlobalAliases = new Set(['globalThis', 'module', 'process']);
  const runtimeGlobalProperties = new Set(['globalThis', 'module', 'process']);
  const definitelyUndefinedAliases = new Set<string>();
  const possiblyUndefinedAliases = new Set<string>();
  const dynamicCodeProperties = new Set(['eval', 'Function', 'AsyncFunction']);
  const dynamicCodeDestructuringSources: string[] = [];
  const typeAliases = new Map<string, ts.TypeAliasDeclaration>();
  const typeParameterNames = new Set<string>();
  const aliasEdges: Array<{ alias: string; source: string }> = [];
  const defaultAliasEdges: Array<{
    alias: string;
    candidate: ts.Expression;
    fallback: ts.Expression;
    activated: boolean;
  }> = [];
  const propertyAliasEdges: Array<{
    alias: string;
    sourceObject: string;
    propertyName: string;
  }> = [];
  const dynamicGlobalDestructuringSources: string[] = [];
  const staticPropertyName = (node: ts.Expression): string | undefined =>
    ts.isStringLiteral(node) ||
    ts.isNoSubstitutionTemplateLiteral(node) ||
    ts.isNumericLiteral(node)
      ? node.text
      : undefined;
  const unwrapExpression = (expression: ts.Expression): ts.Expression => {
    if (
      ts.isParenthesizedExpression(expression) ||
      ts.isAsExpression(expression) ||
      ts.isTypeAssertionExpression(expression) ||
      ts.isNonNullExpression(expression) ||
      ts.isAwaitExpression(expression) ||
      ts.isSatisfiesExpression(expression)
    ) {
      return unwrapExpression(expression.expression);
    }
    return expression;
  };
  const directIdentifier = (expression: ts.Expression): string | undefined => {
    const unwrapped = unwrapExpression(expression);
    return ts.isIdentifier(unwrapped) ? unwrapped.text : undefined;
  };
  const staticAccessName = (expression: ts.Expression): string | undefined => {
    if (ts.isPropertyAccessExpression(expression)) return expression.name.text;
    if (ts.isElementAccessExpression(expression) && expression.argumentExpression) {
      return staticPropertyName(expression.argumentExpression);
    }
    return undefined;
  };
  const runtimeGlobalSource = (expression: ts.Expression): string | undefined => {
    const direct = directIdentifier(expression);
    if (direct) return direct;
    if (ts.isPropertyAccessExpression(expression) || ts.isElementAccessExpression(expression)) {
      const sourceObject = directIdentifier(expression.expression);
      const propertyName = staticAccessName(expression);
      if (sourceObject && propertyName && runtimeGlobalProperties.has(propertyName)) {
        return sourceObject;
      }
    }
    return undefined;
  };
  const rootIdentifier = (expression: ts.Expression): string | undefined => {
    const direct = directIdentifier(expression);
    if (direct) return direct;
    if (ts.isPropertyAccessExpression(expression) || ts.isElementAccessExpression(expression)) {
      return rootIdentifier(expression.expression);
    }
    return undefined;
  };
  const isDefinitelyUndefined = (expression: ts.Expression): boolean => {
    const unwrapped = unwrapExpression(expression);
    return (
      (ts.isIdentifier(unwrapped) &&
        (unwrapped.text === 'undefined' || definitelyUndefinedAliases.has(unwrapped.text))) ||
      ts.isVoidExpression(unwrapped)
    );
  };
  const mayBeUndefined = (expression: ts.Expression): boolean => {
    const unwrapped = unwrapExpression(expression);
    return (
      isDefinitelyUndefined(unwrapped) ||
      (ts.isIdentifier(unwrapped) && possiblyUndefinedAliases.has(unwrapped.text))
    );
  };
  const typeMayBeUndefined = (
    type: ts.TypeNode | undefined,
    substitutions = new Map<string, ts.TypeNode>(),
    visitedAliases = new Set<string>(),
  ): boolean => {
    if (!type) return false;
    if (ts.isParenthesizedTypeNode(type)) {
      return typeMayBeUndefined(type.type, substitutions, visitedAliases);
    }
    if (ts.isUnionTypeNode(type)) {
      return type.types.some((member) => typeMayBeUndefined(member, substitutions, visitedAliases));
    }
    if (type.kind === ts.SyntaxKind.UndefinedKeyword) return true;
    if (ts.isLiteralTypeNode(type) && type.literal.kind === ts.SyntaxKind.UndefinedKeyword) {
      return true;
    }
    if (ts.isTypeReferenceNode(type) && ts.isIdentifier(type.typeName)) {
      const name = type.typeName.text;
      if (name === 'undefined') return true;
      const substitution = substitutions.get(name);
      if (substitution) return typeMayBeUndefined(substitution, substitutions, visitedAliases);
      if (typeParameterNames.has(name)) return true;
      const alias = typeAliases.get(name);
      if (!alias || visitedAliases.has(name)) return false;
      const nextSubstitutions = new Map(substitutions);
      alias.typeParameters?.forEach((parameter, index) => {
        const argument = type.typeArguments?.[index];
        if (argument && ts.isIdentifier(parameter.name)) {
          const priorSubstitution =
            ts.isTypeReferenceNode(argument) && ts.isIdentifier(argument.typeName)
              ? substitutions.get(argument.typeName.text)
              : undefined;
          nextSubstitutions.set(parameter.name.text, priorSubstitution ?? argument);
        }
      });
      const nextVisitedAliases = new Set(visitedAliases);
      nextVisitedAliases.add(name);
      return typeMayBeUndefined(alias.type, nextSubstitutions, nextVisitedAliases);
    }
    return false;
  };
  const trackAlias = (alias: string, expression: ts.Expression): void => {
    if (isDefinitelyUndefined(expression)) {
      definitelyUndefinedAliases.add(alias);
      possiblyUndefinedAliases.add(alias);
      return;
    }
    const source = directIdentifier(expression);
    if (source) {
      aliasEdges.push({ alias, source });
      if (possiblyUndefinedAliases.has(source)) possiblyUndefinedAliases.add(alias);
      return;
    }
    if (!ts.isPropertyAccessExpression(expression) && !ts.isElementAccessExpression(expression)) {
      return;
    }
    const sourceObject = directIdentifier(expression.expression);
    const propertyName = staticAccessName(expression);
    if (sourceObject && propertyName && runtimeGlobalProperties.has(propertyName)) {
      propertyAliasEdges.push({ alias, sourceObject, propertyName });
    }
  };
  const arrayGlobalSources = (array: ts.ArrayLiteralExpression): string[] => {
    const sources: string[] = [];
    for (const element of array.elements) {
      if (ts.isOmittedExpression(element)) continue;
      const expression = ts.isSpreadElement(element) ? element.expression : element;
      const source = runtimeGlobalSource(expression);
      if (source) {
        sources.push(source);
        continue;
      }
      const unwrapped = unwrapExpression(expression);
      if (ts.isArrayLiteralExpression(unwrapped)) {
        sources.push(...arrayGlobalSources(unwrapped));
      }
    }
    return sources;
  };

  const collectAliases = (node: ts.Node): void => {
    if (
      ts.isParameter(node) &&
      ts.isIdentifier(node.name) &&
      !node.initializer &&
      (node.questionToken || typeMayBeUndefined(node.type))
    ) {
      possiblyUndefinedAliases.add(node.name.text);
    }
    if (ts.isArrayLiteralExpression(node)) {
      dynamicGlobalDestructuringSources.push(...arrayGlobalSources(node));
    }
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      if (node.initializer) {
        trackAlias(node.name.text, node.initializer);
      } else {
        possiblyUndefinedAliases.add(node.name.text);
      }
    }
    if (
      ts.isVariableDeclaration(node) &&
      ts.isObjectBindingPattern(node.name) &&
      node.initializer
    ) {
      const sourceObject = directIdentifier(node.initializer);
      const sourceRoot = runtimeGlobalSource(node.initializer);
      for (const element of node.name.elements) {
        if (element.dotDotDotToken) {
          const source = sourceObject ?? sourceRoot;
          if (source) dynamicGlobalDestructuringSources.push(source);
          continue;
        }
        if (!ts.isIdentifier(element.name)) continue;
        const property = element.propertyName ?? element.name;
        const propertyName = ts.isComputedPropertyName(property)
          ? staticPropertyName(property.expression)
          : ts.isIdentifier(property) || ts.isStringLiteral(property)
            ? property.text
            : undefined;
        if (sourceObject && propertyName && runtimeGlobalProperties.has(propertyName)) {
          propertyAliasEdges.push({ alias: element.name.text, sourceObject, propertyName });
        } else if (sourceObject && propertyName && dynamicCodeProperties.has(propertyName)) {
          dynamicCodeDestructuringSources.push(sourceObject);
        } else if (ts.isComputedPropertyName(property) && !propertyName && sourceRoot) {
          dynamicGlobalDestructuringSources.push(sourceRoot);
        }
      }
    }
    if (
      ts.isVariableDeclaration(node) &&
      ts.isArrayBindingPattern(node.name) &&
      ts.isArrayLiteralExpression(unwrapExpression(node.initializer))
    ) {
      const initializer = unwrapExpression(node.initializer) as ts.ArrayLiteralExpression;
      node.name.elements.forEach((element, index) => {
        const value = initializer.elements[index];
        if (!ts.isBindingElement(element) || !ts.isIdentifier(element.name)) return;
        if (element.dotDotDotToken) {
          for (const item of initializer.elements) {
            if (ts.isOmittedExpression(item) || ts.isSpreadElement(item)) continue;
            const source = runtimeGlobalSource(item);
            if (source) dynamicGlobalDestructuringSources.push(source);
          }
          return;
        }
        if (value && !ts.isOmittedExpression(value) && !ts.isSpreadElement(value)) {
          if (element.initializer) {
            defaultAliasEdges.push({
              alias: element.name.text,
              candidate: value,
              fallback: element.initializer,
              activated: false,
            });
          }
          trackAlias(element.name.text, value);
        } else if (element.initializer) {
          trackAlias(element.name.text, element.initializer);
        }
      });
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const target = unwrapExpression(node.left);
      if (ts.isIdentifier(target)) {
        trackAlias(target.text, node.right);
      } else if (
        ts.isArrayLiteralExpression(target) &&
        ts.isArrayLiteralExpression(unwrapExpression(node.right))
      ) {
        const values = unwrapExpression(node.right) as ts.ArrayLiteralExpression;
        target.elements.forEach((element, index) => {
          const value = values.elements[index];
          if (ts.isSpreadElement(element)) {
            for (const item of values.elements) {
              if (ts.isOmittedExpression(item) || ts.isSpreadElement(item)) continue;
              const source = runtimeGlobalSource(item);
              if (source) dynamicGlobalDestructuringSources.push(source);
            }
            return;
          }
          const defaultValue =
            ts.isBinaryExpression(element) &&
            element.operatorToken.kind === ts.SyntaxKind.EqualsToken
              ? element.right
              : undefined;
          const binding = defaultValue ? element.left : element;
          if (!ts.isIdentifier(binding)) return;
          if (value && !ts.isOmittedExpression(value) && !ts.isSpreadElement(value)) {
            if (defaultValue) {
              defaultAliasEdges.push({
                alias: binding.text,
                candidate: value,
                fallback: defaultValue,
                activated: false,
              });
            }
            trackAlias(binding.text, value);
          } else if (defaultValue) {
            trackAlias(binding.text, defaultValue);
          }
        });
      } else if (ts.isObjectLiteralExpression(target)) {
        const sourceObject = directIdentifier(node.right);
        const sourceRoot = runtimeGlobalSource(node.right);
        for (const property of target.properties) {
          if (ts.isPropertyAssignment(property)) {
            const propertyName = ts.isComputedPropertyName(property.name)
              ? staticPropertyName(property.name.expression)
              : ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)
                ? property.name.text
                : undefined;
            const initializer = unwrapExpression(property.initializer);
            const alias =
              directIdentifier(initializer) ??
              (ts.isBinaryExpression(initializer) &&
              initializer.operatorToken.kind === ts.SyntaxKind.EqualsToken
                ? directIdentifier(initializer.left)
                : undefined);
            if (
              sourceObject &&
              alias &&
              propertyName &&
              runtimeGlobalProperties.has(propertyName)
            ) {
              propertyAliasEdges.push({ alias, sourceObject, propertyName });
            } else if (sourceObject && propertyName && dynamicCodeProperties.has(propertyName)) {
              dynamicCodeDestructuringSources.push(sourceObject);
            } else if (ts.isComputedPropertyName(property.name) && !propertyName && sourceRoot) {
              dynamicGlobalDestructuringSources.push(sourceRoot);
            }
          } else if (ts.isShorthandPropertyAssignment(property)) {
            const propertyName = property.name.text;
            if (sourceObject && runtimeGlobalProperties.has(propertyName)) {
              propertyAliasEdges.push({
                alias: propertyName,
                sourceObject,
                propertyName,
              });
            }
          } else if (ts.isSpreadAssignment(property) && sourceRoot) {
            dynamicGlobalDestructuringSources.push(sourceRoot);
          }
        }
      }
    }
    ts.forEachChild(node, collectAliases);
  };
  const collectTypeAliases = (node: ts.Node): void => {
    if (ts.isTypeAliasDeclaration(node)) typeAliases.set(node.name.text, node);
    if (ts.isTypeParameterDeclaration(node) && ts.isIdentifier(node.name)) {
      typeParameterNames.add(node.name.text);
    }
    ts.forEachChild(node, collectTypeAliases);
  };
  collectTypeAliases(sourceFile);
  collectAliases(sourceFile);
  let addedAlias = true;
  while (addedAlias) {
    addedAlias = false;
    for (const edge of aliasEdges) {
      if (runtimeGlobalAliases.has(edge.source) && !runtimeGlobalAliases.has(edge.alias)) {
        runtimeGlobalAliases.add(edge.alias);
        addedAlias = true;
      }
      if (
        definitelyUndefinedAliases.has(edge.source) &&
        !definitelyUndefinedAliases.has(edge.alias)
      ) {
        definitelyUndefinedAliases.add(edge.alias);
        addedAlias = true;
      }
      if (possiblyUndefinedAliases.has(edge.source) && !possiblyUndefinedAliases.has(edge.alias)) {
        possiblyUndefinedAliases.add(edge.alias);
        addedAlias = true;
      }
    }
    for (const edge of propertyAliasEdges) {
      if (
        runtimeGlobalAliases.has(edge.sourceObject) &&
        runtimeGlobalProperties.has(edge.propertyName) &&
        !runtimeGlobalAliases.has(edge.alias)
      ) {
        runtimeGlobalAliases.add(edge.alias);
        addedAlias = true;
      }
    }
    for (const edge of defaultAliasEdges) {
      if (!edge.activated && mayBeUndefined(edge.candidate)) {
        edge.activated = true;
        trackAlias(edge.alias, edge.fallback);
        addedAlias = true;
      }
    }
  }
  if (dynamicGlobalDestructuringSources.some((source) => runtimeGlobalAliases.has(source))) {
    loaders.push('dynamic-global-access');
  }
  if (dynamicCodeDestructuringSources.some((source) => runtimeGlobalAliases.has(source))) {
    loaders.push('dynamic-code-execution');
  }

  const visit = (node: ts.Node): void => {
    // This audit intentionally has one static database-driver import. Reject runtime loaders
    // conservatively instead of trying to prove package identity through arbitrary aliases.
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      loaders.push('dynamic-import');
    }
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      (node.moduleSpecifier.text === 'vm' || node.moduleSpecifier.text === 'node:vm')
    ) {
      loaders.push('node-vm');
    }
    if (ts.isIdentifier(node) && ['eval', 'Function', 'AsyncFunction'].includes(node.text)) {
      loaders.push('dynamic-code-execution');
    }
    const propertyName = ts.isPropertyAccessExpression(node)
      ? node.name.text
      : ts.isElementAccessExpression(node) && node.argumentExpression
        ? staticPropertyName(node.argumentExpression)
        : undefined;
    if (propertyName === 'getBuiltinModule') {
      loaders.push('node-vm');
    } else if (
      propertyName &&
      (vmExecutionMethods.has(propertyName) ||
        propertyName === 'constructor' ||
        ['eval', 'Function', 'AsyncFunction'].includes(propertyName))
    ) {
      loaders.push(
        vmExecutionMethods.has(propertyName) ? 'vm-execution' : 'dynamic-code-execution',
      );
    }
    if (ts.isIdentifier(node) && node.text === 'getBuiltinModule') {
      loaders.push('node-vm');
    }
    if (
      ts.isElementAccessExpression(node) &&
      node.argumentExpression &&
      staticPropertyName(node.argumentExpression) === undefined &&
      runtimeGlobalAliases.has(rootIdentifier(node.expression) ?? '')
    ) {
      loaders.push('dynamic-global-access');
    }
    if (
      (ts.isCallExpression(node) || ts.isNewExpression(node)) &&
      ts.isIdentifier(node.expression) &&
      (node.expression.text === 'eval' || node.expression.text === 'Function')
    ) {
      loaders.push('dynamic-code-execution');
    }
    if (
      (ts.isCallExpression(node) || ts.isNewExpression(node)) &&
      ts.isPropertyAccessExpression(node.expression) &&
      (node.expression.name.text === 'eval' || node.expression.name.text === 'Function')
    ) {
      loaders.push('dynamic-code-execution');
    }
    if (
      (ts.isCallExpression(node) || ts.isNewExpression(node)) &&
      ts.isElementAccessExpression(node.expression) &&
      node.expression.argumentExpression &&
      ['eval', 'Function', 'AsyncFunction'].includes(
        staticPropertyName(node.expression.argumentExpression) ?? '',
      )
    ) {
      loaders.push('dynamic-code-execution');
    }
    if (ts.isIdentifier(node) && node.text === 'require') {
      const parent = node.parent;
      const isPropertyName = ts.isPropertyAccessExpression(parent) && parent.name === node;
      if (!isPropertyName) loaders.push('require');
    }
    if (
      ts.isPropertyAccessExpression(node) &&
      (node.name.text === 'require' || node.name.text === 'createRequire')
    ) {
      loaders.push(node.name.text === 'require' ? 'module-require' : 'createRequire');
    }
    if (
      ts.isElementAccessExpression(node) &&
      node.argumentExpression &&
      ['require', 'createRequire'].includes(staticPropertyName(node.argumentExpression) ?? '')
    ) {
      loaders.push(
        staticPropertyName(node.argumentExpression) === 'require'
          ? 'module-require'
          : 'createRequire',
      );
    }
    if (ts.isIdentifier(node) && node.text === 'createRequire') {
      const parent = node.parent;
      if (!(ts.isPropertyAccessExpression(parent) && parent.name === node)) {
        loaders.push('createRequire');
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return [...new Set(loaders)];
}

function workflowTriggerKeys(source: string): string[] {
  const lines = source.split(/\r?\n/);
  const onIndex = lines.findIndex((line) => line === 'on:');
  const triggerKeys: string[] = [];
  const triggerKey = /^  (?:([a-z][a-z0-9_-]*)|'([a-z][a-z0-9_-]*)'|"([a-z][a-z0-9_-]*)"):\s*$/;

  if (onIndex < 0) return triggerKeys;

  for (let index = onIndex + 1; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    if (!line.trim() || line.trimStart().startsWith('#')) continue;

    const trigger = triggerKey.exec(line);
    if (trigger) {
      triggerKeys.push(trigger[1] ?? trigger[2] ?? trigger[3] ?? '');
      continue;
    }

    if (/^    /.test(line)) continue;
    if (/^\S/.test(line)) break;
    if (/^  \S/.test(line)) triggerKeys.push('<unsupported-trigger-key>');
  }

  return triggerKeys;
}

function sqlClientPropertyAccesses(source: string): string[] {
  const sourceFile = ts.createSourceFile(
    'hml-readonly-supabase-audit.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const accesses: string[] = [];
  const rootIdentifier = (expression: ts.Expression): string | undefined => {
    if (ts.isIdentifier(expression)) return expression.text;
    if (ts.isPropertyAccessExpression(expression)) return rootIdentifier(expression.expression);
    if (ts.isElementAccessExpression(expression)) return rootIdentifier(expression.expression);
    return undefined;
  };

  const visit = (node: ts.Node): void => {
    if (ts.isPropertyAccessExpression(node)) {
      const root = rootIdentifier(node.expression);
      if (root === 'connection' || root === 'sql') {
        accesses.push(`${root}.${node.name.text}`);
      }
    }
    if (ts.isElementAccessExpression(node) && node.argumentExpression) {
      const root = rootIdentifier(node.expression);
      if (root === 'connection' || root === 'sql') {
        const propertyName = ts.isStringLiteral(node.argumentExpression)
          ? node.argumentExpression.text
          : '<computed>';
        accesses.push(`${root}.${propertyName}`);
      }
    }
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      (node.expression.text === 'connection' || node.expression.text === 'sql')
    ) {
      accesses.push(`${node.expression.text}()`);
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return accesses;
}

function sqlClientAliases(source: string): string[] {
  const sourceFile = ts.createSourceFile(
    'hml-readonly-supabase-audit.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const aliases: string[] = [];
  const aliasEdges: Array<{ alias: string; source: string }> = [];
  const unwrap = (expression: ts.Expression): ts.Expression => {
    if (
      ts.isParenthesizedExpression(expression) ||
      ts.isAsExpression(expression) ||
      ts.isNonNullExpression(expression)
    ) {
      return unwrap(expression.expression);
    }
    return expression;
  };

  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && node.initializer) {
      const initializer = unwrap(node.initializer);
      if (ts.isIdentifier(initializer)) {
        aliasEdges.push({ alias: node.name.getText(sourceFile), source: initializer.text });
      }
    }
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isIdentifier(node.left) &&
      ts.isIdentifier(unwrap(node.right))
    ) {
      aliasEdges.push({
        alias: node.left.text,
        source: (unwrap(node.right) as ts.Identifier).text,
      });
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);

  const clientNames = new Set(['connection', 'sql']);
  let addedAlias = true;
  while (addedAlias) {
    addedAlias = false;
    for (const edge of aliasEdges) {
      if (clientNames.has(edge.source) && !clientNames.has(edge.alias)) {
        clientNames.add(edge.alias);
        aliases.push(`${edge.alias}=${edge.source}`);
        addedAlias = true;
      }
    }
  }

  return aliases;
}

function sqlClientCopies(source: string): string[] {
  const sourceFile = ts.createSourceFile(
    'hml-readonly-supabase-audit.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const copies: string[] = [];
  const rootIdentifier = (expression: ts.Expression): string | undefined => {
    if (ts.isIdentifier(expression)) return expression.text;
    if (ts.isPropertyAccessExpression(expression)) return rootIdentifier(expression.expression);
    if (ts.isElementAccessExpression(expression)) return rootIdentifier(expression.expression);
    return undefined;
  };

  const visit = (node: ts.Node): void => {
    if (ts.isSpreadAssignment(node) || ts.isSpreadElement(node)) {
      const root = rootIdentifier(node.expression);
      if (root === 'connection' || root === 'sql') copies.push(`spread:${root}`);
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === 'assign' &&
      node.arguments.some((argument) => {
        const root = rootIdentifier(argument);
        return root === 'connection' || root === 'sql';
      })
    ) {
      copies.push('Object.assign');
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return copies;
}

function sqlClientContainerEmbeddings(source: string): string[] {
  const sourceFile = ts.createSourceFile(
    'hml-readonly-supabase-audit.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const embeddings: string[] = [];
  const clientIdentifiers = new Set(
    [
      ...postgresClientFactoryAssignments(source),
      ...postgresReserveAssignments(source),
      ...sqlClientAliases(source),
    ].map((assignment) => assignment.split('=', 1)[0] ?? ''),
  );
  const containsClientIdentifier = (node: ts.Node): string | undefined => {
    let found: string | undefined;
    const visit = (current: ts.Node): void => {
      if (found) return;
      const parent = current.parent;
      const isPropertyName =
        (ts.isPropertyAssignment(parent) && parent.name === current) ||
        (ts.isPropertyAccessExpression(parent) && parent.name === current) ||
        (ts.isMethodDeclaration(parent) && parent.name === current) ||
        (ts.isPropertyDeclaration(parent) && parent.name === current);
      if (ts.isIdentifier(current) && !isPropertyName && clientIdentifiers.has(current.text)) {
        found = current.text;
      }
      ts.forEachChild(current, visit);
    };
    visit(node);
    return found;
  };

  const visit = (node: ts.Node): void => {
    if (ts.isObjectLiteralExpression(node) || ts.isArrayLiteralExpression(node)) {
      const client = containsClientIdentifier(node);
      if (client)
        embeddings.push(`${ts.isObjectLiteralExpression(node) ? 'object' : 'array'}:${client}`);
    }
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      (ts.isPropertyAccessExpression(node.left) || ts.isElementAccessExpression(node.left))
    ) {
      const client = containsClientIdentifier(node.right);
      if (client) embeddings.push(`member-assignment:${client}`);
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return embeddings;
}

function sqlClientMetaProgramming(source: string): string[] {
  const sourceFile = ts.createSourceFile(
    'hml-readonly-supabase-audit.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const blocked = new Set(['Proxy', 'Reflect']);
  const objectInspectionMethods = new Set([
    'assign',
    'create',
    'defineProperties',
    'defineProperty',
    'entries',
    'getOwnPropertyDescriptor',
    'getOwnPropertyDescriptors',
    'getOwnPropertyNames',
    'getOwnPropertySymbols',
    'keys',
    'values',
  ]);
  const constructs: string[] = [];
  const clientIdentifiers = new Set(
    [
      ...postgresClientFactoryAssignments(source),
      ...postgresReserveAssignments(source),
      ...sqlClientAliases(source),
    ].map((assignment) => assignment.split('=', 1)[0] ?? ''),
  );
  const rootIdentifier = (expression: ts.Expression): string | undefined => {
    if (ts.isIdentifier(expression)) return expression.text;
    if (ts.isPropertyAccessExpression(expression)) return rootIdentifier(expression.expression);
    if (ts.isElementAccessExpression(expression)) return rootIdentifier(expression.expression);
    return undefined;
  };

  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && blocked.has(node.text)) constructs.push(node.text);
    if (ts.isCallExpression(node)) {
      const expression = node.expression;
      const methodName = ts.isPropertyAccessExpression(expression)
        ? expression.name.text
        : ts.isElementAccessExpression(expression) &&
            expression.argumentExpression &&
            ts.isStringLiteral(expression.argumentExpression)
          ? expression.argumentExpression.text
          : undefined;
      if (
        methodName &&
        objectInspectionMethods.has(methodName) &&
        node.arguments.some((argument) => clientIdentifiers.has(rootIdentifier(argument) ?? ''))
      ) {
        constructs.push(`Object.${methodName}`);
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return constructs;
}

function variableAssignmentForExpression(node: ts.Expression): string {
  let current: ts.Node = node;
  while (current.parent) {
    const parent = current.parent;
    if (
      (ts.isParenthesizedExpression(parent) ||
        ts.isAsExpression(parent) ||
        ts.isNonNullExpression(parent) ||
        ts.isAwaitExpression(parent)) &&
      parent.expression === current
    ) {
      current = parent;
      continue;
    }
    if (ts.isVariableDeclaration(parent) && parent.initializer === current) {
      return parent.name.getText();
    }
    if (
      ts.isBinaryExpression(parent) &&
      parent.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      parent.right === current &&
      ts.isIdentifier(parent.left)
    ) {
      return parent.left.text;
    }
    break;
  }
  return '<not-assigned-to-variable>';
}

function postgresClientFactoryAssignments(source: string): string[] {
  const sourceFile = ts.createSourceFile(
    'hml-readonly-supabase-audit.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const postgresImport = sourceFile.statements.find(
    (statement): statement is ts.ImportDeclaration =>
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === 'postgres',
  );
  const factoryName =
    postgresImport && postgresImport.importClause && postgresImport.importClause.name?.text;
  const assignments: string[] = [];
  const factoryAliases = new Set(factoryName ? [factoryName] : []);
  const aliasEdges: Array<{ alias: string; source: string }> = [];

  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const initializer = unwrapFactoryExpression(node.initializer);
      if (ts.isIdentifier(initializer)) {
        aliasEdges.push({ alias: node.name.text, source: initializer.text });
      }
    }
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isIdentifier(node.left) &&
      ts.isIdentifier(unwrapFactoryExpression(node.right))
    ) {
      aliasEdges.push({
        alias: node.left.text,
        source: (unwrapFactoryExpression(node.right) as ts.Identifier).text,
      });
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);

  let addedAlias = true;
  while (addedAlias) {
    addedAlias = false;
    for (const edge of aliasEdges) {
      if (factoryAliases.has(edge.source) && !factoryAliases.has(edge.alias)) {
        factoryAliases.add(edge.alias);
        assignments.push(`${edge.alias}=${edge.source}`);
        addedAlias = true;
      }
    }
  }

  const visitFactoryCalls = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      factoryAliases.has(node.expression.text)
    ) {
      assignments.push(`${variableAssignmentForExpression(node)}=${node.expression.text}`);
    }
    ts.forEachChild(node, visitFactoryCalls);
  };
  visitFactoryCalls(sourceFile);

  return assignments;
}

function unwrapFactoryExpression(expression: ts.Expression): ts.Expression {
  if (
    ts.isParenthesizedExpression(expression) ||
    ts.isAsExpression(expression) ||
    ts.isNonNullExpression(expression)
  ) {
    return unwrapFactoryExpression(expression.expression);
  }
  return expression;
}

function postgresFactoryAliases(source: string): string[] {
  const sourceFile = ts.createSourceFile(
    'hml-readonly-supabase-audit.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const postgresImport = sourceFile.statements.find(
    (statement): statement is ts.ImportDeclaration =>
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === 'postgres',
  );
  const factoryName =
    postgresImport && postgresImport.importClause && postgresImport.importClause.name?.text;
  const aliases: string[] = [];
  const aliasEdges: Array<{ alias: string; source: string }> = [];

  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const initializer = unwrapFactoryExpression(node.initializer);
      if (ts.isIdentifier(initializer)) {
        aliasEdges.push({ alias: node.name.text, source: initializer.text });
      }
    }
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isIdentifier(node.left) &&
      ts.isIdentifier(unwrapFactoryExpression(node.right))
    ) {
      aliasEdges.push({
        alias: node.left.text,
        source: (unwrapFactoryExpression(node.right) as ts.Identifier).text,
      });
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);

  const factoryAliases = new Set(factoryName ? [factoryName] : []);
  let addedAlias = true;
  while (addedAlias) {
    addedAlias = false;
    for (const edge of aliasEdges) {
      if (factoryAliases.has(edge.source) && !factoryAliases.has(edge.alias)) {
        factoryAliases.add(edge.alias);
        aliases.push(`${edge.alias}=${edge.source}`);
        addedAlias = true;
      }
    }
  }

  return aliases;
}

function postgresFactoryReferenceEscapes(source: string): string[] {
  const sourceFile = ts.createSourceFile(
    'hml-readonly-supabase-audit.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const postgresImport = sourceFile.statements.find(
    (statement): statement is ts.ImportDeclaration =>
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === 'postgres',
  );
  const factoryName =
    postgresImport && postgresImport.importClause && postgresImport.importClause.name?.text;
  const escapes: string[] = [];

  const visit = (node: ts.Node): void => {
    if (factoryName && ts.isIdentifier(node) && node.text === factoryName) {
      const parent = node.parent;
      const importBinding = ts.isImportClause(parent) && parent.name === node;
      const directFactoryCall = ts.isCallExpression(parent) && parent.expression === node;
      let current: ts.Node | undefined = parent;
      let allowedClientTypeAlias = false;
      while (current) {
        if (ts.isTypeAliasDeclaration(current)) {
          allowedClientTypeAlias =
            current.name.text === 'SqlClient' &&
            current.type.getText(sourceFile) === 'ReturnType<typeof postgres>';
          break;
        }
        current = current.parent;
      }
      if (!importBinding && !directFactoryCall && !allowedClientTypeAlias) {
        escapes.push(factoryName);
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return escapes;
}

function postgresReserveAssignments(source: string): string[] {
  const sourceFile = ts.createSourceFile(
    'hml-readonly-supabase-audit.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const assignments: string[] = [];
  const rootIdentifier = (expression: ts.Expression): string | undefined => {
    if (ts.isIdentifier(expression)) return expression.text;
    if (ts.isPropertyAccessExpression(expression)) return rootIdentifier(expression.expression);
    return undefined;
  };

  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === 'reserve'
    ) {
      const root = rootIdentifier(node.expression.expression) ?? '<unknown-client>';
      assignments.push(`${variableAssignmentForExpression(node)}=${root}.reserve`);
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return assignments;
}

function unsafePostgresMethodReferences(source: string): string[] {
  const sourceFile = ts.createSourceFile(
    'hml-readonly-supabase-audit.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const unsafeMethods = new Set([
    'begin',
    'file',
    'listen',
    'notify',
    'query',
    'savepoint',
    'subscribe',
    'unsafe',
  ]);
  const calls: string[] = [];

  const visit = (node: ts.Node): void => {
    const methodName = ts.isPropertyAccessExpression(node)
      ? node.name.text
      : ts.isElementAccessExpression(node) &&
          node.argumentExpression &&
          ts.isStringLiteral(node.argumentExpression)
        ? node.argumentExpression.text
        : undefined;
    if (methodName && unsafeMethods.has(methodName)) {
      calls.push(methodName);
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return calls;
}

function computedMethodAccesses(source: string): string[] {
  const sourceFile = ts.createSourceFile(
    'hml-readonly-supabase-audit.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const calls: string[] = [];
  const clientAssignments = [
    ...postgresClientFactoryAssignments(source),
    ...postgresReserveAssignments(source),
    ...sqlClientAliases(source),
  ];
  const clientIdentifiers = new Set(
    clientAssignments.map((assignment) => assignment.split('=', 1)[0] ?? ''),
  );
  const rootIdentifier = (expression: ts.Expression): string | undefined => {
    if (ts.isIdentifier(expression)) return expression.text;
    if (ts.isPropertyAccessExpression(expression)) return rootIdentifier(expression.expression);
    if (ts.isElementAccessExpression(expression)) return rootIdentifier(expression.expression);
    return undefined;
  };

  const visit = (node: ts.Node): void => {
    if (
      ts.isElementAccessExpression(node) &&
      node.argumentExpression &&
      !ts.isStringLiteral(node.argumentExpression) &&
      !ts.isNumericLiteral(node.argumentExpression) &&
      clientIdentifiers.has(rootIdentifier(node.expression) ?? '')
    ) {
      calls.push(node.getText(sourceFile));
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return calls;
}

function sqlClientArgumentEscapes(source: string): string[] {
  const sourceFile = ts.createSourceFile(
    'hml-readonly-supabase-audit.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const clientAssignments = [
    ...postgresClientFactoryAssignments(source),
    ...postgresReserveAssignments(source),
    ...sqlClientAliases(source),
  ];
  const clientIdentifiers = new Set(
    clientAssignments.map((assignment) => assignment.split('=', 1)[0] ?? ''),
  );
  const escapes: string[] = [];

  const containsClientIdentifier = (expression: ts.Expression): string | undefined => {
    let found: string | undefined;
    const visit = (node: ts.Node): void => {
      if (found) return;
      if (ts.isIdentifier(node) && clientIdentifiers.has(node.text)) found = node.text;
      ts.forEachChild(node, visit);
    };
    visit(expression);
    return found;
  };

  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      for (const argument of node.arguments) {
        const client = containsClientIdentifier(argument);
        if (client) {
          escapes.push(`${node.expression.getText(sourceFile)}(${client})`);
          break;
        }
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return escapes;
}

function sqlClientReturnEscapes(source: string): string[] {
  const sourceFile = ts.createSourceFile(
    'hml-readonly-supabase-audit.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const clientIdentifiers = new Set(
    [
      ...postgresClientFactoryAssignments(source),
      ...postgresReserveAssignments(source),
      ...sqlClientAliases(source),
    ].map((assignment) => assignment.split('=', 1)[0] ?? ''),
  );
  const escapes: string[] = [];
  const containsClientIdentifier = (node: ts.Node): string | undefined => {
    let found: string | undefined;
    const visit = (current: ts.Node): void => {
      if (found) return;
      const parent = current.parent;
      const isPropertyName =
        (ts.isPropertyAssignment(parent) && parent.name === current) ||
        (ts.isPropertyAccessExpression(parent) && parent.name === current) ||
        (ts.isMethodDeclaration(parent) && parent.name === current) ||
        (ts.isPropertyDeclaration(parent) && parent.name === current);
      if (ts.isIdentifier(current) && !isPropertyName && clientIdentifiers.has(current.text)) {
        found = current.text;
      }
      ts.forEachChild(current, visit);
    };
    visit(node);
    return found;
  };

  const visit = (node: ts.Node): void => {
    if (ts.isReturnStatement(node) && node.expression) {
      const client = containsClientIdentifier(node.expression);
      if (client) escapes.push(`return:${client}`);
    }
    if (ts.isArrowFunction(node) && !ts.isBlock(node.body)) {
      const client = containsClientIdentifier(node.body);
      if (client) escapes.push(`arrow-return:${client}`);
    }
    if (ts.isYieldExpression(node) && node.expression) {
      const client = containsClientIdentifier(node.expression);
      if (client) escapes.push(`yield:${client}`);
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return escapes;
}

function sqlClientDestructuringAssignments(source: string): string[] {
  const sourceFile = ts.createSourceFile(
    'hml-readonly-supabase-audit.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const assignments: string[] = [];
  const clientIdentifiers = new Set([
    'sql',
    'connection',
    ...sqlClientAliases(source).map((alias) => alias.split('=', 1)[0] ?? ''),
  ]);
  const unwrap = (expression: ts.Expression): ts.Expression => {
    if (
      ts.isParenthesizedExpression(expression) ||
      ts.isAsExpression(expression) ||
      ts.isNonNullExpression(expression) ||
      ts.isAwaitExpression(expression)
    ) {
      return unwrap(expression.expression);
    }
    return expression;
  };

  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && node.initializer && !ts.isIdentifier(node.name)) {
      const sourceExpression = unwrap(node.initializer);
      if (ts.isIdentifier(sourceExpression) && clientIdentifiers.has(sourceExpression.text)) {
        assignments.push(`${node.name.getText(sourceFile)}=${sourceExpression.text}`);
      }
    }
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      (ts.isObjectLiteralExpression(unwrap(node.left)) ||
        ts.isArrayLiteralExpression(unwrap(node.left)))
    ) {
      const sourceExpression = unwrap(node.right);
      if (ts.isIdentifier(sourceExpression) && clientIdentifiers.has(sourceExpression.text)) {
        assignments.push(`${unwrap(node.left).getText(sourceFile)}=${sourceExpression.text}`);
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return assignments;
}

const allowedSqlFunctions = new Set([
  'aclexplode',
  'acldefault',
  'and',
  'coalesce',
  'count',
  'current_database',
  'current_setting',
  'exists',
  'format_type',
  'from',
  'has_any_column_privilege',
  'has_column_privilege',
  'has_schema_privilege',
  'has_table_privilege',
  'in',
  'join',
  'pg_backend_pid',
  'pg_get_constraintdef',
  'pg_has_role',
  'select',
  'to_regclass',
]);

function sqlFunctionsAreAllowlisted(query: string): boolean {
  const functionNames = [
    ...query.matchAll(/(?:^|[^\p{ID_Continue}$])([_\p{ID_Start}][\p{ID_Continue}$]*)\s*\(/gu),
  ].map((match) => (match[1] ?? '').toLowerCase());
  const schemaQualifiedFunction =
    /(?:^|[^\p{ID_Continue}$])[_\p{ID_Start}][\p{ID_Continue}$]*\s*\.\s*[_\p{ID_Start}][\p{ID_Continue}$]*\s*\(/u.test(
      query,
    );

  return !schemaQualifiedFunction && functionNames.every((name) => allowedSqlFunctions.has(name));
}

function isSingleReadOnlyAuditStatement(query: string): boolean {
  return (
    /^(?:SELECT\b|BEGIN\s+TRANSACTION\s+READ\s+ONLY\b|SET\s+LOCAL\b|ROLLBACK\b)/i.test(
      query.trim(),
    ) &&
    !query.includes(';') &&
    !/--|\/\*|\*\//.test(query) &&
    !query.includes('"')
  );
}

describe('HML read-only database audit contract', () => {
  it('accepts only the expected HML project reference in a PostgreSQL URL', () => {
    expect(
      matchesExpectedHmlProject(
        'postgresql://lead_finder_discovery_runtime:placeholder@db.ondvzdvlwntrnieodifi.supabase.co:5432/postgres',
      ),
    ).toBe(true);
    expect(
      matchesExpectedHmlProject(
        'postgresql://lead_finder_discovery_runtime.ondvzdvlwntrnieodifi:placeholder@aws-0-us-east-1.pooler.supabase.com:6543/postgres',
      ),
    ).toBe(true);
    expect(
      matchesExpectedHmlProject(
        'postgresql://lead_finder_discovery_runtime:placeholder@db.ondvzdvlwntrnieodifi.supabase.co:5432/postgres?sslmode=require',
      ),
    ).toBe(true);
    expect(
      matchesExpectedHmlProject(
        'postgresql://lead_finder_discovery_runtime:placeholder@db.ondvzdvlwntrnieodifi.supabase.co:5432/postgres?sslmode=verify-full',
      ),
    ).toBe(true);
    expect(
      matchesExpectedHmlProject(
        'postgresql://lead_finder_discovery_runtime:placeholder@db.ondvzdvlwntrnieodifi.supabase.co.attacker.invalid:5432/postgres',
      ),
    ).toBe(false);
    expect(
      matchesExpectedHmlProject(
        'postgresql://lead_finder_discovery_runtime.ondvzdvlwntrnieodifi.attacker:placeholder@aws-0-us-east-1.pooler.supabase.com:6543/postgres',
      ),
    ).toBe(false);
    expect(
      matchesExpectedHmlProject(
        'postgresql://lead_finder_discovery_runtime.ondvzdvlwntrnieodifi:placeholder@aws-0-us-east-1.pooler.supabase.com:5433/postgres',
      ),
    ).toBe(false);
    expect(
      matchesExpectedHmlProject(
        'postgresql://lead_finder_discovery_runtime.ondvzdvlwntrnieodifi:placeholder@aws-0-us-east-1.pooler.supabase.com:6543/other',
      ),
    ).toBe(false);
    expect(
      matchesExpectedHmlProject(
        'postgresql://lead_finder_discovery_runtime:placeholder@db.ondvzdvlwntrnieodifi.supabase.co:5432/postgres?database=other',
      ),
    ).toBe(false);
    expect(
      matchesExpectedHmlProject(
        'postgresql://lead_finder_discovery_runtime:placeholder@db.ondvzdvlwntrnieodifi.supabase.co:5432/postgres?user=postgres',
      ),
    ).toBe(false);
    expect(
      matchesExpectedHmlProject(
        'postgresql://lead_finder_discovery_runtime:placeholder@db.ondvzdvlwntrnieodifi.supabase.co:5432/postgres?sslmode=require&sslmode=verify-full',
      ),
    ).toBe(false);
    expect(
      matchesExpectedHmlProject(
        'postgresql://lead_finder_discovery_runtime:placeholder@db.ondvzdvlwntrnieodifi.supabase.co:5432/postgres#other-target',
      ),
    ).toBe(false);
    expect(
      matchesExpectedHmlProject(
        'postgresql://postgres:placeholder@db.ondvzdvlwntrnieodifi.supabase.co:5432/postgres',
      ),
    ).toBe(false);
    expect(
      matchesExpectedHmlProject(
        'postgresql://postgres.ondvzdvlwntrnieodifi:placeholder@aws-0-us-east-1.pooler.supabase.com:6543/postgres',
      ),
    ).toBe(false);
    expect(
      matchesExpectedHmlProject(
        'postgresql://postgres:placeholder@db.productionprojectref.supabase.co:5432/postgres',
      ),
    ).toBe(false);
    expect(matchesExpectedHmlProject('not-a-database-url')).toBe(false);
  });

  it('classifies target failures with closed, non-sensitive values', () => {
    const cases = [
      ['not-a-database-url', 'INVALID_URL'],
      [
        'https://lead_finder_discovery_runtime:placeholder@db.ondvzdvlwntrnieodifi.supabase.co:5432/postgres',
        'UNSUPPORTED_PROTOCOL',
      ],
      [
        'postgresql://lead_finder_discovery_runtime:placeholder@db.ondvzdvlwntrnieodifi.supabase.co:5432/postgres?sslmode=disable',
        'UNSAFE_SSLMODE',
      ],
      [
        'postgresql://lead_finder_discovery_runtime:placeholder@db.ondvzdvlwntrnieodifi.supabase.co:5432/postgres?sslmode=require&sslmode=verify-full',
        'DUPLICATE_SSLMODE',
      ],
      [
        'postgresql://lead_finder_discovery_runtime:placeholder@db.ondvzdvlwntrnieodifi.supabase.co:5432/postgres?user=other',
        'UNSUPPORTED_URL_QUERY_OPTIONS',
      ],
      [
        'postgresql://lead_finder_discovery_runtime:placeholder@db.ondvzdvlwntrnieodifi.supabase.co:5432/postgres#other-target',
        'URL_FRAGMENT_PRESENT',
      ],
      [
        'postgresql://lead_finder_discovery_runtime.ondvzdvlwntrnieodifi:placeholder@aws-0-us-east-1.pooler.supabase.com:5433/postgres',
        'UNEXPECTED_PORT',
      ],
      [
        'postgresql://lead_finder_discovery_runtime:placeholder@db.ondvzdvlwntrnieodifi.supabase.co:5432/other',
        'UNEXPECTED_DATABASE',
      ],
      [
        'postgresql://lead_finder_discovery_runtime:placeholder@db.otherprojectref.supabase.co:5432/postgres',
        'PROJECT_REFERENCE_MISMATCH',
      ],
      [
        'postgresql://lead_finder_discovery_runtime:placeholder@db.attacker.invalid:5432/postgres',
        'HOST_NOT_ALLOWED',
      ],
      [
        'postgresql://postgres:placeholder@db.ondvzdvlwntrnieodifi.supabase.co:5432/postgres',
        'PRINCIPAL_MISMATCH',
      ],
      [
        'postgresql://lead_finder_discovery_runtime.otherprojectref:placeholder@aws-0-us-east-1.pooler.supabase.com:6543/postgres',
        'PROJECT_REFERENCE_MISMATCH',
      ],
    ] as const;

    for (const [connectionString, reason] of cases) {
      const result = classifyExpectedHmlProject(connectionString);
      expect(result).toEqual({ status: 'FAIL', reason });
      const safeReport = safeFailureResult('TARGET_CHECK', reason);
      expect(safeReport.targetFailureReason).toBe(reason);
      expect(JSON.stringify(safeReport)).not.toContain('placeholder');
      expect(JSON.stringify(safeReport)).not.toContain(connectionString);
    }
  });

  it('summarizes registry state without returning migration names or connection details', () => {
    const report = summarizeMigrationRegistries(
      [
        { version: '0074_prior_migration' },
        { version: '0075_collection_source_failure_diagnostics' },
      ],
      [
        { version: '20261201090000', name: '0074_prior_migration' },
        { version: '20261205120000', name: '0075_collection_source_failure_diagnostics' },
        { version: '20261206130000', name: 'external_imported_migration' },
      ],
      true,
      true,
    );

    expect(report.migration0075Source).toBe('BOTH');
    expect(report.localOnlyCount).toBe(0);
    expect(report.supabaseOnlyCount).toBe(1);
    expect(report.exactNameParity).toBe(false);
    expect(JSON.stringify(report)).not.toContain('external_imported_migration');
    expect(JSON.stringify(report)).not.toContain('20261205120000');
  });

  it('fails migration parity when either registry has duplicate rows', () => {
    const report = summarizeMigrationRegistries(
      [
        { version: '0075_collection_source_failure_diagnostics' },
        { version: '0075_collection_source_failure_diagnostics' },
      ],
      [
        { version: '20261205120000', name: '0075_collection_source_failure_diagnostics' },
        { version: '20261205120000', name: '0075_collection_source_failure_diagnostics' },
      ],
      true,
      true,
    );

    expect(report.localDuplicateRows).toBe(1);
    expect(report.supabaseDuplicateRows).toBe(1);
    expect(report.exactNameParity).toBe(false);
  });

  it('requires exact diagnostic constraint definitions and closed enum values', () => {
    expect(
      diagnosticConstraintDefinitionMatches(
        'collection_jobs_failure_provider_check',
        "CHECK (((failure_provider IS NULL) OR (failure_provider = ANY (ARRAY['OVERPASS'::text, 'TAVILY'::text, 'CNPJ_WS'::text, 'ENRICHMENT_HTTP'::text, 'UNKNOWN'::text]))))",
      ),
    ).toBe(true);
    expect(
      diagnosticConstraintDefinitionMatches(
        'collection_jobs_failure_provider_check',
        "CHECK (((failure_provider IS NULL) OR true OR (failure_provider = ANY (ARRAY['OVERPASS'::text, 'TAVILY'::text, 'CNPJ_WS'::text, 'ENRICHMENT_HTTP'::text, 'UNKNOWN'::text]))))",
      ),
    ).toBe(false);
    expect(
      diagnosticConstraintDefinitionMatches(
        'collection_jobs_failure_http_status_check',
        'CHECK (((failure_http_status IS NULL) OR ((failure_http_status >= 100) AND (failure_http_status <= 599))))',
      ),
    ).toBe(true);
  });

  it('validates stage, reason, and all-required diagnostic constraint definitions', () => {
    expect(
      diagnosticConstraintDefinitionMatches(
        'collection_jobs_failure_stage_check',
        "CHECK (((failure_stage IS NULL) OR (failure_stage = ANY (ARRAY['COLLECTION_REQUEST'::text, 'COLLECTION_RESPONSE'::text, 'SEARCH_REQUEST'::text, 'SEARCH_RESPONSE'::text, 'REGISTRY_REQUEST'::text, 'REGISTRY_RESPONSE'::text, 'ENRICHMENT_REQUEST'::text, 'ENRICHMENT_RESPONSE'::text, 'UNKNOWN'::text]))))",
      ),
    ).toBe(true);
    expect(
      diagnosticConstraintDefinitionMatches(
        'collection_jobs_failure_reason_check',
        "CHECK (((failure_reason IS NULL) OR (failure_reason = ANY (ARRAY['HTTP_STATUS_UNEXPECTED'::text, 'INVALID_JSON'::text, 'SCHEMA_MISMATCH'::text, 'REQUIRED_FIELD_MISSING'::text, 'CNPJ_MISMATCH'::text, 'EMPTY_RESULT'::text, 'TIMEOUT'::text, 'NETWORK_ERROR'::text, 'RATE_LIMITED'::text, 'UNKNOWN'::text]))))",
      ),
    ).toBe(true);
    expect(
      diagnosticConstraintDefinitionMatches(
        'collection_jobs_failure_stage_check',
        "CHECK (((failure_stage IS NULL) OR true OR (failure_stage = ANY (ARRAY['COLLECTION_REQUEST'::text, 'UNKNOWN'::text]))))",
      ),
    ).toBe(false);
    expect(
      diagnosticConstraintDefinitionMatches(
        'collection_jobs_failure_diagnostic_complete_check',
        'CHECK ((failure_provider IS NULL AND failure_stage IS NULL AND failure_reason IS NULL AND failure_http_status IS NULL AND failure_retryable IS NULL) OR (failure_provider IS NOT NULL AND failure_stage IS NOT NULL AND failure_reason IS NOT NULL AND failure_retryable IS NOT NULL))',
      ),
    ).toBe(true);
    expect(
      diagnosticConstraintDefinitionMatches(
        'collection_jobs_failure_diagnostic_complete_check',
        'CHECK ((failure_provider IS NULL AND failure_stage IS NULL AND failure_reason IS NULL AND failure_http_status IS NULL AND failure_retryable IS NULL) OR (failure_provider IS NOT NULL AND failure_stage IS NOT NULL AND failure_retryable IS NOT NULL))',
      ),
    ).toBe(false);
  });

  it('fails the database contract closed if any required invariant is false', () => {
    const passingChecks = [true, true, true];
    expect(evaluateDatabaseContract(passingChecks)).toBe('PASS');
    expect(evaluateDatabaseContract([...passingChecks.slice(0, 8), false])).toBe('NOT_PROVEN');
    expect(evaluateDatabaseContract([])).toBe('NOT_PROVEN');
  });

  it('requires TLS verification, a read-only transaction, and the runtime principal', () => {
    expect(
      isSafeDatabaseSession({
        read_only: true,
        tls: true,
        discovery_runtime_user: true,
        expected_database: true,
      }),
    ).toBe(true);
    expect(
      isSafeDatabaseSession({
        read_only: true,
        tls: false,
        discovery_runtime_user: true,
        expected_database: true,
      }),
    ).toBe(false);
    expect(
      isSafeDatabaseSession({
        read_only: true,
        tls: true,
        discovery_runtime_user: false,
        expected_database: true,
      }),
    ).toBe(false);
    expect(
      isSafeDatabaseSession({
        read_only: false,
        tls: true,
        discovery_runtime_user: true,
        expected_database: true,
      }),
    ).toBe(false);
    expect(
      isSafeDatabaseSession({
        read_only: true,
        tls: true,
        discovery_runtime_user: true,
        expected_database: false,
      }),
    ).toBe(false);
  });

  it('requires non-inheriting runtime attributes and rejects unexpected membership paths', () => {
    const safeRole = {
      can_login: true,
      is_superuser: false,
      can_create_db: false,
      can_create_role: false,
      can_replicate: false,
      bypasses_rls: false,
      inherits_privileges: false,
    };
    const noMembership = {
      has_role_membership: false,
      non_superuser_member_of_runtime_role: false,
    };

    expect(runtimeRoleAttributesMatchContract(safeRole, noMembership)).toBe(true);
    expect(
      runtimeRoleAttributesMatchContract({ ...safeRole, inherits_privileges: true }, noMembership),
    ).toBe(false);
    expect(
      runtimeRoleAttributesMatchContract(safeRole, { ...noMembership, has_role_membership: true }),
    ).toBe(false);
    expect(
      runtimeRoleAttributesMatchContract(safeRole, {
        ...noMembership,
        non_superuser_member_of_runtime_role: true,
      }),
    ).toBe(false);
  });

  it('returns success only for completed audits with the scoped collection_jobs contract', () => {
    expect(
      isAuditContractSuccessful({
        auditStatus: 'COMPLETED',
        collectionJobsContractStatus: 'PASS',
      }),
    ).toBe(true);
    expect(
      isAuditContractSuccessful({
        auditStatus: 'COMPLETED',
        collectionJobsContractStatus: 'NOT_PROVEN',
      }),
    ).toBe(false);
    expect(
      isAuditContractSuccessful({
        auditStatus: 'FAIL_CLOSED',
        collectionJobsContractStatus: 'PASS',
      }),
    ).toBe(false);
  });

  it('fails closed when anon or authenticated has any effective table privilege, including TRUNCATE', () => {
    expect(
      publicCollectionJobsExposureIsAbsent({
        publicHasDirectAccess: false,
        anonAuthenticatedHaveEffectiveAccess: false,
        anonAuthenticatedRolesPresent: true,
      }),
    ).toBe(true);
    expect(
      publicCollectionJobsExposureIsAbsent({
        publicHasDirectAccess: false,
        anonAuthenticatedHaveEffectiveAccess: true,
        anonAuthenticatedRolesPresent: true,
      }),
    ).toBe(false);
    expect(
      publicCollectionJobsExposureIsAbsent({
        publicHasDirectAccess: true,
        anonAuthenticatedHaveEffectiveAccess: false,
        anonAuthenticatedRolesPresent: true,
      }),
    ).toBe(false);
    expect(
      publicCollectionJobsExposureIsAbsent({
        publicHasDirectAccess: false,
        anonAuthenticatedHaveEffectiveAccess: false,
        anonAuthenticatedRolesPresent: false,
      }),
    ).toBe(false);
  });

  it('matches the exact approved collection_jobs RLS policies and rejects extras', () => {
    const policies = [
      {
        policyname: 'lead_finder_discovery_runtime_collection_jobs_select',
        permissive: 'PERMISSIVE' as const,
        command: 'SELECT',
        roles: ['lead_finder_discovery_runtime'],
        using_expression: 'true',
        check_expression: null,
      },
      {
        policyname: 'lead_finder_discovery_runtime_collection_jobs_insert',
        permissive: 'PERMISSIVE' as const,
        command: 'INSERT',
        roles: ['lead_finder_discovery_runtime'],
        using_expression: null,
        check_expression: '(true)',
      },
      {
        policyname: 'lead_finder_discovery_runtime_collection_jobs_update',
        permissive: 'PERMISSIVE' as const,
        command: 'UPDATE',
        roles: ['lead_finder_discovery_runtime'],
        using_expression: 'true',
        check_expression: 'true',
      },
    ];
    expect(collectionJobsPoliciesMatchContract(policies)).toBe(true);
    expect(
      collectionJobsPoliciesMatchContract(
        policies.map((policy, index) =>
          index === 0 ? { ...policy, permissive: 'RESTRICTIVE' as const } : policy,
        ),
      ),
    ).toBe(false);
    expect(
      collectionJobsPoliciesMatchContract([
        ...policies,
        {
          policyname: 'unexpected_public_collection_jobs_policy',
          permissive: 'PERMISSIVE',
          command: 'ALL',
          roles: ['public'],
          using_expression: 'true',
          check_expression: 'true',
        },
      ]),
    ).toBe(false);
  });

  it('requires the runtime table privilege allowlist, including no REFERENCES or TRIGGER', () => {
    const expectedPrivileges = {
      can_use_public_schema: true,
      can_select: true,
      can_insert: true,
      table_wide_update: false,
      can_delete: false,
      can_truncate: false,
      can_reference: false,
      can_reference_any_column: false,
      can_trigger: false,
    };

    expect(collectionJobsRuntimePrivilegesMatchContract(expectedPrivileges, true)).toBe(true);
    expect(
      collectionJobsRuntimePrivilegesMatchContract(
        { ...expectedPrivileges, can_reference: true },
        true,
      ),
    ).toBe(false);
    expect(
      collectionJobsRuntimePrivilegesMatchContract(
        { ...expectedPrivileges, can_reference_any_column: true },
        true,
      ),
    ).toBe(false);
    expect(
      collectionJobsRuntimePrivilegesMatchContract(
        { ...expectedPrivileges, can_trigger: true },
        true,
      ),
    ).toBe(false);
    expect(collectionJobsRuntimePrivilegesMatchContract(expectedPrivileges, false)).toBe(false);
  });

  it('reports absent remote registry as not comparable, not as a parity pass', () => {
    const report = summarizeMigrationRegistries(
      [{ version: '0075_collection_source_failure_diagnostics' }],
      [],
      true,
      false,
    );

    expect(report.supabaseRegistryPresent).toBe(false);
    expect(report.exactNameParity).toBe(false);
    expect(report.migration0075Source).toBe('LOCAL');
  });

  it('never includes raw errors in failure summaries', () => {
    const report = safeFailureResult('REGISTRIES');
    expect(report).toEqual({
      auditStatus: 'FAIL_CLOSED',
      failureStage: 'REGISTRIES',
      failureClass: 'DATABASE_OR_SCHEMA_CHECK_FAILED',
      rawErrorIncluded: false,
      collectionJobsContractStatus: 'NOT_PROVEN',
      globalRolePrivileges: 'NOT_AUDITED',
      releaseReadiness: 'NOT_PROVEN',
      databaseMutations: 0,
      providerCalls: 0,
      gmailCalls: 0,
      whatsappCalls: 0,
      commercialSends: 0,
    });
    expect(JSON.stringify(report)).not.toContain('HML_DATABASE_URL');
    expect(JSON.stringify(report)).not.toContain('password');
  });

  it('includes target reason only for a failed target check', () => {
    expect(safeFailureResult('TARGET_CHECK', 'PRINCIPAL_MISMATCH').targetFailureReason).toBe(
      'PRINCIPAL_MISMATCH',
    );
    expect(safeFailureResult('CONNECT', 'PRINCIPAL_MISMATCH')).not.toHaveProperty(
      'targetFailureReason',
    );
    expect(safeFailureResult('TARGET_CHECK')).not.toHaveProperty('targetFailureReason');
  });

  it('exposes only a manual main-branch audit and no provider or artifact steps', async () => {
    const workflow = await readFile(workflowPath, 'utf8');
    expect(workflow).toMatch(/^on:\s*\r?\n\s+workflow_dispatch:\s*$/m);
    expect(workflowTriggerKeys(workflow)).toEqual(['workflow_dispatch']);
    expect(workflowTriggerKeys('on:\n  workflow_dispatch:\n  "schedule":\n')).toEqual([
      'workflow_dispatch',
      'schedule',
    ]);
    expect(workflow).not.toMatch(/^\s+(push|pull_request|schedule|repository_dispatch):/m);
    expect(workflow).toContain("if: github.ref == 'refs/heads/main'");
    expect(workflow).toMatch(/permissions:\s*\r?\n\s+contents: read/);
    expect(workflow).toContain('HML_DATABASE_URL: ${{ secrets.HML_DATABASE_URL }}');
    expect(workflow).toContain('./node_modules/.bin/tsx scripts/hml-readonly-supabase-audit.ts');
    expect(workflow).toMatch(/environment:\s+hml-discovery/);
    expect(workflow.match(/HML_DATABASE_URL:/g)).toHaveLength(1);
    expect(workflow).toContain('actions/checkout@11d5960a326750d5838078e36cf38b85af677262');
    expect(workflow).toContain('actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020');
    expect(workflow).toContain('persist-credentials: false');
    expect(workflow).toContain('not proven');
    expect(workflow).not.toMatch(
      /TAVILY_API_KEY|GMAIL_[A-Z_]*(?:TOKEN|SECRET|CLIENT)|WHATSAPP_[A-Z_]*(?:TOKEN|SECRET)|OVERPASS_[A-Z_]*(?:TOKEN|SECRET)|upload-artifact|artifact:/i,
    );
    expect(workflow).not.toContain('set -x');
  });

  it('forces an explicit read-only transaction and excludes business-row payloads', async () => {
    const source = await readFile(
      fileURLToPath(new URL('./hml-readonly-supabase-audit.ts', import.meta.url)),
      'utf8',
    );
    expect(source).toContain('BEGIN TRANSACTION READ ONLY');
    expect(source).toContain('ROLLBACK');
    expect(source).toContain("ssl: 'verify-full'");
    expect(source).toContain("const runtimeRole = 'lead_finder_discovery_runtime'");
    expect(source).toContain('const directRuntimeUser = user === runtimeRole');
    expect(source).toContain('prepare: false');
    expect(source).toContain('businessRowsRead: 0');
    expect(source).toContain('databaseMutations: 0');
    expect(source).toContain('queueMutations: 0');
    expect(source).toContain('migrationWrites: 0');
    expect(source).toContain("registry.kind !== 'r'");
    expect(source).toContain(
      "has_table_privilege(role_record.rolname, 'public.collection_jobs', 'TRUNCATE')",
    );
    expect(source).toContain(
      "has_table_privilege(role_record.rolname, 'public.collection_jobs', 'REFERENCES')",
    );
    expect(source).toContain(
      "has_table_privilege(role_record.rolname, 'public.collection_jobs', 'TRIGGER')",
    );
    expect(source).toContain(
      "has_table_privilege('lead_finder_discovery_runtime', 'public.collection_jobs', 'REFERENCES')",
    );
    expect(source).toContain(
      "has_any_column_privilege('lead_finder_discovery_runtime', 'public.collection_jobs', 'REFERENCES')",
    );
    expect(source).toContain(
      "has_table_privilege('lead_finder_discovery_runtime', 'public.collection_jobs', 'TRIGGER')",
    );
    expect(source).toContain('pg_has_role(');
    expect(source).toContain('non_superuser_member_of_runtime_role');
    expect(source).toContain('!role.inherits_privileges');
    expect(source).toContain('serviceRoleBasicCollectionJobsAccess');
    expect(source).toContain(
      "has_schema_privilege('lead_finder_discovery_runtime', 'public', 'USAGE')",
    );
    expect(source).toContain('collectionJobsSchemaUsage');
    expect(source).toContain('collectionJobsRuntimePrivilegesMatchContract');
    expect(source).toContain('permissive::text AS permissive');
    expect(source).toContain('row.permissive === expected.permissive');
    expect(source).not.toMatch(/SELECT\s+(?:payload|email|phone|address)\s+FROM/i);
    expect(source).not.toMatch(
      /connection`\s*(?:INSERT|UPDATE|DELETE|ALTER|GRANT|CREATE|DROP|TRUNCATE|COPY)\b/i,
    );
    expect(source).not.toMatch(/console\.(?:error|log)\(error/);
    expect(source).toContain('isAuditContractSuccessful(result)');
    expect(source).toContain("globalRolePrivileges: 'NOT_AUDITED'");
    expect(source).toMatch(/current_database\(\)\s*=\s*'postgres'\s+AS\s+expected_database/i);
  });

  it('limits every SQL call to read-only catalog and migration-registry queries', async () => {
    const source = await readFile(
      fileURLToPath(new URL('./hml-readonly-supabase-audit.ts', import.meta.url)),
      'utf8',
    );
    const statements = connectionTaggedSql(source);
    const allowedRelations = new Set([
      'aclexplode',
      'pg_attribute',
      'pg_class',
      'pg_constraint',
      'pg_policies',
      'pg_roles',
      'pg_stat_ssl',
      'public.schema_migrations',
      'supabase_migrations.schema_migrations',
    ]);
    const referencedRelations = new Set<string>();

    expect(statements.length).toBeGreaterThan(10);
    expect(new Set(statements.map((statement) => statement.tag))).toEqual(new Set(['connection']));
    expect(postgresImportBindings(source)).toEqual(['default:postgres']);
    expect(dynamicExecutionEscapes(source)).toEqual([]);
    expect(
      postgresImportBindings('import postgres from "postgres"; import alternate from "postgres";'),
    ).toEqual(['default:postgres', 'default:alternate']);
    expect(postgresImportBindings('import * as pg from "postgres";')).toEqual(['namespace:pg']);
    expect(dynamicExecutionEscapes("await import('postgres');")).toEqual(['dynamic-import']);
    expect(dynamicExecutionEscapes("require('postgres');")).toEqual(['require']);
    expect(dynamicExecutionEscapes("module.require('postgres');")).toEqual(['module-require']);
    expect(dynamicExecutionEscapes("eval('require')")).toEqual(['dynamic-code-execution']);
    expect(dynamicExecutionEscapes("new Function('return require')()")).toEqual([
      'dynamic-code-execution',
    ]);
    expect(dynamicExecutionEscapes("new AsyncFunction('return require')()")).toEqual([
      'dynamic-code-execution',
    ]);
    expect(
      dynamicExecutionEscapes("const F = globalThis['Function']; F('return require')()"),
    ).toEqual(['dynamic-code-execution']);
    expect(dynamicExecutionEscapes("const e = globalThis[`eval`]; e('require')")).toEqual([
      'dynamic-code-execution',
    ]);
    expect(dynamicExecutionEscapes("(async () => 1).constructor('return require')()")).toEqual([
      'dynamic-code-execution',
    ]);
    expect(dynamicExecutionEscapes("import { Script } from 'node:vm'; new Script('code')")).toEqual(
      ['node-vm'],
    );
    expect(dynamicExecutionEscapes("process.getBuiltinModule('node:vm')")).toEqual(['node-vm']);
    expect(dynamicExecutionEscapes("process['getBuiltinModule']('node:vm')")).toEqual(['node-vm']);
    expect(dynamicExecutionEscapes("process['get' + 'BuiltinModule']('node:vm')")).toEqual([
      'dynamic-global-access',
    ]);
    expect(dynamicExecutionEscapes("const key = 'eval'; globalThis[key]('require')")).toEqual([
      'dynamic-global-access',
    ]);
    expect(
      dynamicExecutionEscapes(
        "const root = process; const key = 'getBuiltinModule'; root[key]('vm')",
      ),
    ).toEqual(['dynamic-global-access']);
    expect(
      dynamicExecutionEscapes(
        "const { process: p } = globalThis; const key = 'getBuiltinModule'; p[key]('vm')",
      ),
    ).toEqual(['dynamic-global-access']);
    expect(
      dynamicExecutionEscapes(
        "const root = globalThis; const { process: p } = root; const key = 'getBuiltinModule'; p[key]('vm')",
      ),
    ).toEqual(['dynamic-global-access']);
    expect(
      dynamicExecutionEscapes(
        "const { ['process']: p } = globalThis; const key = 'getBuiltinModule'; p[key]('vm')",
      ),
    ).toEqual(['dynamic-global-access']);
    expect(
      dynamicExecutionEscapes(
        "const key = 'process'; const { [key]: p } = globalThis; const method = getMethod(); p[method]('node:vm')",
      ),
    ).toEqual(['dynamic-global-access']);
    expect(
      dynamicExecutionEscapes(
        'const key = getProperty(); const { [key]: p } = globalThis.process; p(getModuleName())',
      ),
    ).toEqual(['dynamic-global-access']);
    expect(
      dynamicExecutionEscapes(
        "const { ...g } = globalThis; const key = 'getBuiltinModule'; g.process[key]('node:vm')",
      ),
    ).toEqual(['dynamic-global-access']);
    expect(
      dynamicExecutionEscapes("const { ['Function']: F } = globalThis; F('return 1')()"),
    ).toEqual(['dynamic-code-execution']);
    expect(
      dynamicExecutionEscapes(
        "const [p] = [process]; const key = 'getBuiltinModule'; p[key]('vm')",
      ),
    ).toEqual(['dynamic-global-access']);
    expect(
      dynamicExecutionEscapes(
        "const [p] = ([process] as NodeJS.Process[]); const key = 'getBuiltinModule'; p[key]('vm')",
      ),
    ).toEqual(['dynamic-global-access']);
    expect(
      dynamicExecutionEscapes(
        "let p; [p] = [process]; const key = 'getBuiltinModule'; p[key]('vm')",
      ),
    ).toEqual(['dynamic-global-access']);
    expect(
      dynamicExecutionEscapes(
        "let p; ({ process: p } = globalThis); const key = 'getBuiltinModule'; p[key]('vm')",
      ),
    ).toEqual(['dynamic-global-access']);
    expect(
      dynamicExecutionEscapes(
        "let p; ({ process: p = undefined } = globalThis); const key = 'getBuiltinModule'; p[key]('node:vm')",
      ),
    ).toEqual(['dynamic-global-access']);
    expect(
      dynamicExecutionEscapes(
        "const [p = process] = []; const key = 'getBuiltinModule'; p[key]('vm')",
      ),
    ).toEqual(['dynamic-global-access']);
    expect(
      dynamicExecutionEscapes(
        "const [...xs] = [process]; const key = 'getBuiltinModule'; xs[0][key]('node:vm')",
      ),
    ).toEqual(['dynamic-global-access']);
    expect(
      dynamicExecutionEscapes(
        "const [p = process] = [safeValue]; const key = 'getBuiltinModule'; p[key]('vm')",
      ),
    ).toEqual([]);
    expect(
      dynamicExecutionEscapes(
        "const missing = undefined; const [p = process] = [missing]; const method = getMethod(); p[method]('node:vm')",
      ),
    ).toEqual(['dynamic-global-access']);
    expect(
      dynamicExecutionEscapes(
        "let missing; const [p = process] = [missing]; const method = getMethod(); p[method]('node:vm')",
      ),
    ).toEqual(['dynamic-global-access']);
    expect(
      dynamicExecutionEscapes(
        "function check(missing?: string) { const [p = process] = [missing]; const method = getMethod(); p[method]('node:vm'); }",
      ),
    ).toEqual(['dynamic-global-access']);
    expect(
      dynamicExecutionEscapes(
        "function check(missing: string | undefined) { const [p = process] = [missing]; const method = getMethod(); p[method]('node:vm'); }",
      ),
    ).toEqual(['dynamic-global-access']);
    expect(
      dynamicExecutionEscapes(
        "type Maybe<T> = T | undefined; type Optional<T> = Maybe<T>; function check(missing: Optional<string>) { const [p = process] = [missing]; const method = getMethod(); p[method]('node:vm'); }",
      ),
    ).toEqual(['dynamic-global-access']);
    expect(
      dynamicExecutionEscapes(
        "function check(missing: Optional<string>) { const [p = process] = [missing]; const method = getMethod(); p[method]('node:vm'); } type Maybe<T> = T | undefined; type Optional<T> = Maybe<T>;",
      ),
    ).toEqual(['dynamic-global-access']);
    expect(
      dynamicExecutionEscapes(
        "function check<T>(missing: T) { const [p = process] = [missing]; const method = getMethod(); p[method]('node:vm'); }",
      ),
    ).toEqual(['dynamic-global-access']);
    expect(
      dynamicExecutionEscapes(
        "const [p = process] = [missing]; var missing; const method = getMethod(); p[method]('node:vm')",
      ),
    ).toEqual(['dynamic-global-access']);
    expect(
      dynamicExecutionEscapes(
        "const values = [process]; const [...xs] = values; const method = getMethod(); xs[0][method]('node:vm')",
      ),
    ).toEqual(['dynamic-global-access']);
    expect(
      dynamicExecutionEscapes(
        "const [...entries] = [process.env.DB_URL]; const key = getProperty(); entries[key]('x')",
      ),
    ).toEqual([]);
    expect(
      dynamicExecutionEscapes(
        "const { process: p } = config; const key = 'getBuiltinModule'; p[key]('vm')",
      ),
    ).toEqual([]);
    expect(
      dynamicExecutionEscapes(
        "const p = ((process) as NodeJS.Process)!; const key = 'getBuiltinModule'; p[key]('vm')",
      ),
    ).toEqual(['dynamic-global-access']);
    expect(
      dynamicExecutionEscapes(
        "const load = process['getBuiltinModule']; const vm = load('node:vm');",
      ),
    ).toEqual(['node-vm']);
    expect(
      dynamicExecutionEscapes(
        "const get = process.getBuiltinModule; const vm = get('node:vm'); const method = 'runInNewContext'; vm[method]('code');",
      ),
    ).toEqual(['node-vm']);
    expect(
      dynamicExecutionEscapes("const { getBuiltinModule: load } = process; load('node:vm');"),
    ).toEqual(['node-vm']);
    expect(dynamicExecutionEscapes("vm.runInNewContext('code')")).toEqual(['vm-execution']);
    expect(dynamicExecutionEscapes("vm['runInThisContext']('code')")).toEqual(['vm-execution']);
    expect(
      dynamicExecutionEscapes("const load = createRequire(import.meta.url); load('postgres');"),
    ).toEqual(['createRequire']);
    expect(
      dynamicExecutionEscapes(
        "const load = module.createRequire(import.meta.url); load('postgres');",
      ),
    ).toEqual(['createRequire']);
    expect(dynamicExecutionEscapes("const load = require; load('postgres');")).toEqual(['require']);
    expect(dynamicExecutionEscapes("const load = module.require; load('postgres');")).toEqual([
      'module-require',
    ]);
    expect(dynamicExecutionEscapes("const { require: load } = module; load('postgres');")).toEqual([
      'require',
    ]);
    expect(dynamicExecutionEscapes("const load = module['require']; load('postgres');")).toEqual([
      'module-require',
    ]);
    expect(sqlClientAliases('const raw = sql;')).toEqual(['raw=sql']);
    expect(sqlClientAliases('let raw; raw = sql;')).toEqual(['raw=sql']);
    expect(sqlClientAliases('let raw; let chained; raw = sql; chained = raw;')).toEqual([
      'raw=sql',
      'chained=raw',
    ]);
    expect(sqlClientAliases('const { unsafe: run } = connection;')).toEqual([
      '{ unsafe: run }=connection',
    ]);
    expect(sqlClientCopies('const clone = { ...sql };')).toEqual(['spread:sql']);
    expect(sqlClientCopies('const clone = { ...connection };')).toEqual(['spread:connection']);
    expect(sqlClientCopies('const clone = Object.assign({}, sql);')).toEqual(['Object.assign']);
    expect(
      sqlClientContainerEmbeddings(
        "import postgres from 'postgres'; const sql = postgres(url); const box = { client: sql };",
      ),
    ).toEqual(['object:sql']);
    expect(
      sqlClientContainerEmbeddings(
        "import postgres from 'postgres'; const sql = postgres(url); const clients = [sql];",
      ),
    ).toEqual(['array:sql']);
    expect(
      sqlClientContainerEmbeddings(
        "import postgres from 'postgres'; const sql = postgres(url); const box = {}; box.client = sql;",
      ),
    ).toEqual(['member-assignment:sql']);
    expect(
      sqlClientContainerEmbeddings(
        "import postgres from 'postgres'; const sql = postgres(url); const alias = sql; const box = { client: alias };",
      ),
    ).toEqual(['object:alias']);
    expect(sqlClientMetaProgramming("const run = Reflect.get(sql, 'unsafe'); run(query);")).toEqual(
      ['Reflect'],
    );
    expect(
      sqlClientMetaProgramming(
        "import postgres from 'postgres'; const sql = postgres(url); const run = Object.getOwnPropertyDescriptor(sql, 'unsafe')?.value; run(query);",
      ),
    ).toEqual(['Object.getOwnPropertyDescriptor']);
    expect(
      sqlClientMetaProgramming(
        "import postgres from 'postgres'; const sql = postgres(url); const { unsafe } = Object['getOwnPropertyDescriptors'](sql); unsafe.value(query);",
      ),
    ).toEqual(['Object.getOwnPropertyDescriptors']);
    expect(
      postgresClientFactoryAssignments(
        'import postgres from "postgres"; const sql = postgres(url);',
      ),
    ).toEqual(['sql=postgres']);
    expect(
      postgresClientFactoryAssignments(
        'import postgres from "postgres"; const raw = postgres(url);',
      ),
    ).toEqual(['raw=postgres']);
    expect(
      postgresFactoryAliases('import postgres from "postgres"; const factory = postgres;'),
    ).toEqual(['factory=postgres']);
    expect(
      postgresFactoryAliases(
        'import postgres from "postgres"; let factory: typeof postgres; factory = postgres;',
      ),
    ).toEqual(['factory=postgres']);
    expect(
      postgresClientFactoryAssignments(
        'import postgres from "postgres"; let factory: typeof postgres; factory = postgres; const client = factory(url);',
      ),
    ).toEqual(['factory=postgres', 'client=factory']);
    expect(
      postgresFactoryReferenceEscapes(
        'import postgres from "postgres"; function run(factory: typeof postgres) { const client = factory(url); client[method](query); } run(postgres);',
      ),
    ).toEqual(['postgres', 'postgres']);
    expect(postgresReserveAssignments('const connection = await sql.reserve();')).toEqual([
      'connection=sql.reserve',
    ]);
    expect(postgresReserveAssignments('const raw = await sql.reserve();')).toEqual([
      'raw=sql.reserve',
    ]);
    expect(
      unsafePostgresMethodReferences('const client = postgres(url); client.unsafe(query);'),
    ).toEqual(['unsafe']);
    expect(
      unsafePostgresMethodReferences(
        'const client = await sql.reserve(); client["unsafe"](query);',
      ),
    ).toEqual(['unsafe']);
    expect(unsafePostgresMethodReferences('const run = client.unsafe; run(query);')).toEqual([
      'unsafe',
    ]);
    expect(unsafePostgresMethodReferences('const run = client["unsafe"]; run(query);')).toEqual([
      'unsafe',
    ]);
    expect(
      computedMethodAccesses(
        'import postgres from "postgres"; const client = postgres(url); client[method](query);',
      ),
    ).toEqual(['client[method]']);
    expect(
      computedMethodAccesses(
        'import postgres from "postgres"; let factory: typeof postgres; factory = postgres; const client = factory(url); client[method](query);',
      ),
    ).toEqual(['client[method]']);
    expect(
      computedMethodAccesses('const client = await sql.reserve(); client[`unsafe`](query);'),
    ).toEqual(['client[`unsafe`]']);
    expect(
      computedMethodAccesses(
        'import postgres from "postgres"; const client = postgres(url); const run = client[method]; run(query);',
      ),
    ).toEqual(['client[method]']);
    expect(computedMethodAccesses('let raw; raw = sql; raw[method](query);')).toEqual([
      'raw[method]',
    ]);
    expect(sqlClientDestructuringAssignments('({ unsafe: run } = connection);')).toEqual([
      '{ unsafe: run }=connection',
    ]);
    expect(
      sqlClientDestructuringAssignments('const { unsafe: run } = connection; run(query);'),
    ).toEqual(['{ unsafe: run }=connection']);
    expect(
      sqlClientArgumentEscapes(
        'import postgres from "postgres"; const sql = postgres(url); function run(client: unknown) { return client; } run(sql);',
      ),
    ).toEqual(['run(sql)']);
    expect(
      sqlClientReturnEscapes(
        "import postgres from 'postgres'; const sql = postgres(url); function getClient() { return sql; } const { unsafe: run } = getClient(); run(query);",
      ),
    ).toEqual(['return:sql']);
    expect(
      sqlClientReturnEscapes(
        "import postgres from 'postgres'; const sql = postgres(url); const getClient = () => sql; const { unsafe: run } = getClient(); run(query);",
      ),
    ).toEqual(['arrow-return:sql']);
    expect(
      sqlClientReturnEscapes(
        "import postgres from 'postgres'; const sql = postgres(url); function* getClient() { yield sql; } const { unsafe: run } = getClient().next().value; run(query);",
      ),
    ).toEqual(['yield:sql']);
    expect(sqlClientPropertyAccesses("connection['unsafe']('SELECT 1')")).toEqual([
      'connection.unsafe',
    ]);
    expect(sqlClientPropertyAccesses('connection[methodName](query)')).toEqual([
      'connection.<computed>',
    ]);
    expect(sqlClientPropertyAccesses('connection[`unsafe`](query)')).toEqual([
      'connection.<computed>',
    ]);
    expect(sqlFunctionsAreAllowlisted('SELECT current_database()')).toBe(true);
    expect(sqlFunctionsAreAllowlisted('SELECT dblink_exec()')).toBe(false);
    expect(sqlFunctionsAreAllowlisted('SELECT public.current_setting()')).toBe(false);
    expect(sqlFunctionsAreAllowlisted('SELECT public . current_setting()')).toBe(false);
    expect(sqlFunctionsAreAllowlisted('SELECT public .\n current_setting()')).toBe(false);
    expect(sqlFunctionsAreAllowlisted('SELECT pg$ . current_setting()')).toBe(false);
    expect(sqlFunctionsAreAllowlisted('SELECT é.current_setting()')).toBe(false);
    expect(sqlFunctionsAreAllowlisted('SELECT evil$coalesce()')).toBe(false);
    expect(sqlFunctionsAreAllowlisted('SELECT coalesce$evil()')).toBe(false);
    expect(isSingleReadOnlyAuditStatement('SELECT 1')).toBe(true);
    expect(isSingleReadOnlyAuditStatement('SELECT 1; DELETE FROM public.schema_migrations')).toBe(
      false,
    );

    for (const statement of statements) {
      expect(isSingleReadOnlyAuditStatement(statement.query)).toBe(true);
      expect(sqlFunctionsAreAllowlisted(statement.query)).toBe(true);

      const relationPattern = /\b(?:FROM|JOIN)\s+(?:LATERAL\s+)?(?!\()([a-z_][a-z0-9_.]*)/gi;
      for (const match of statement.query.matchAll(relationPattern)) {
        referencedRelations.add((match[1] ?? '').toLowerCase());
      }
    }

    expect([...referencedRelations].sort()).toEqual([...allowedRelations].sort());
    expect(statements.flatMap((statement) => statement.interpolations)).toEqual([
      'runtimeRole.oid',
      'runtimeRole.oid',
      'runtimeRole.oid',
    ]);
    expect(sqlClientPropertyAccesses(source).sort()).toEqual(
      ['connection.release', 'sql.end', 'sql.reserve'].sort(),
    );
    expect(sqlClientAliases(source)).toEqual([]);
    expect(sqlClientCopies(source)).toEqual([]);
    expect(sqlClientContainerEmbeddings(source)).toEqual([]);
    expect(sqlClientMetaProgramming(source)).toEqual([]);
    expect(postgresFactoryReferenceEscapes(source)).toEqual([]);
    expect(postgresClientFactoryAssignments(source)).toEqual(['sql=postgres']);
    expect(postgresFactoryAliases(source)).toEqual([]);
    expect(postgresReserveAssignments(source)).toEqual(['connection=sql.reserve']);
    expect(unsafePostgresMethodReferences(source)).toEqual([]);
    expect(computedMethodAccesses(source)).toEqual([]);
    expect(sqlClientDestructuringAssignments(source)).toEqual([]);
    expect(sqlClientArgumentEscapes(source)).toEqual([]);
    expect(sqlClientReturnEscapes(source)).toEqual([]);
    expect(
      statements
        .filter((statement) => /^SET LOCAL\b/i.test(statement.query.trim()))
        .map((statement) => statement.query.trim().replace(/\s+/g, ' ').toLowerCase())
        .sort(),
    ).toEqual(
      ["set local lock_timeout = '1000ms'", "set local statement_timeout = '8000ms'"].sort(),
    );
  });
});
