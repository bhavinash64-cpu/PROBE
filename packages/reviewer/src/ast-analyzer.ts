import crypto from 'node:crypto';
import ts from 'typescript';
import type { Severity } from '@probe/schemas';
import {
  makeFixPrompt,
  redactSecret,
  type CodeReviewCategory,
  type CodeReviewFinding,
} from './types.js';

export interface FileComplexityStats {
  filePath: string;
  functionsAnalyzed: number;
  maxFunctionLines: number;
  maxFunctionName?: string;
  maxCyclomaticComplexity: number;
  totalCyclomaticComplexity: number;
  anyCount: number;
  tsIgnoreCount: number;
}

export interface FileAnalysisResult {
  findings: CodeReviewFinding[];
  stats: FileComplexityStats;
}

const SECRET_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'Stripe Live Secret Key', regex: /\b(sk_live_[A-Za-z0-9]{16,})\b/ },
  { label: 'Stripe Restricted Key', regex: /\b(rk_live_[A-Za-z0-9]{16,})\b/ },
  { label: 'Stripe Webhook Signing Secret', regex: /\b(whsec_[A-Za-z0-9]{20,})\b/ },
  { label: 'Anthropic API Key', regex: /\b(sk-ant-[A-Za-z0-9_-]{24,})\b/ },
  { label: 'SendGrid API Key', regex: /\b(SG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43})\b/ },
  { label: 'OpenRouter API Key', regex: /\b(sk-or-v1-[A-Za-z0-9]{16,})\b/ },
  { label: 'NVIDIA API Key', regex: /\b(nvapi-[A-Za-z0-9_-]{20,})\b/ },
  { label: 'GitHub Classic Token', regex: /\b(ghp_[A-Za-z0-9]{20,})\b/ },
  { label: 'GitHub Fine-Grained Token', regex: /\b(github_pat_[A-Za-z0-9_]{30,})\b/ },
  { label: 'AWS Access Key ID', regex: /\b(AKIA[0-9A-Z]{16})\b/ },
  { label: 'Slack Bot Token', regex: /\b(xoxb-[0-9A-Za-z-]{20,})\b/ },
  { label: 'Mailgun API Key', regex: /\b(key-[0-9a-zA-Z]{32})\b/ },
  { label: 'Google API Key', regex: /\b(AIza[0-9A-Za-z_-]{32,})\b/ },
  { label: 'Signed JWT Token Literal', regex: /\b(eyJ[A-Za-z0-9_-]{12,}\.eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,})\b/ },
  { label: 'Private Key Block', regex: /(-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----)/ },
  { label: 'Hardcoded Postgres Credential URL', regex: /\b(postgres(?:ql)?:\/\/[^/\s:'"`]+:[^@\s'"`]{6,}@[^\s'"`]+)/i },
  { label: 'Generic Hardcoded Secret Assignment', regex: /\b(?:SECRET_KEY|API_SECRET|JWT_SECRET|SIGNING_SECRET|DB_PASSWORD|MASTER_KEY|PRIVATE_KEY)\s*[:=]\s*['"`]([^'"`\s]{12,})['"`]/ },
];

const HOOK_NAMES = new Set([
  'useState',
  'useEffect',
  'useLayoutEffect',
  'useMemo',
  'useCallback',
  'useRef',
  'useContext',
  'useReducer',
  'useTransition',
  'useDeferredValue',
  'useId',
]);

function isRedosProneRegex(pattern: string): boolean {
  // Flags classic catastrophic backtracking: nested quantifiers like (a+)+, (.*a){2,}, (a|aa)+
  return /\((?:[^()\\]|\\.)*[+*](?:[^()\\]|\\.)*\)\s*(?:[+*]|\{\d+,)/.test(pattern);
}

function getScriptKind(normPath: string): ts.ScriptKind {
  const lower = normPath.toLowerCase();
  if (lower.endsWith('.tsx')) return ts.ScriptKind.TSX;
  if (lower.endsWith('.jsx')) return ts.ScriptKind.JSX;
  if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

function hasTextInJsxChildren(el: ts.JsxElement): boolean {
  for (const child of el.children) {
    if (ts.isJsxText(child) && child.text.trim().length > 0) return true;
    if (ts.isJsxExpression(child) && child.expression) return true;
  }
  return false;
}

function getJsxAttr(
  attrs: ts.JsxAttributes,
  name: string
): ts.JsxAttribute | undefined {
  for (const prop of attrs.properties) {
    if (ts.isJsxAttribute(prop) && prop.name.getText() === name) return prop;
  }
  return undefined;
}

function hasSpreadAttr(attrs: ts.JsxAttributes): boolean {
  return attrs.properties.some((p) => ts.isJsxSpreadAttribute(p));
}

function isInsideBranching(node: ts.Node): boolean {
  let cur: ts.Node | undefined = node.parent;
  while (cur) {
    if (ts.isFunctionLike(cur) || ts.isSourceFile(cur)) return false;
    if (
      ts.isIfStatement(cur) ||
      ts.isForStatement(cur) ||
      ts.isForInStatement(cur) ||
      ts.isForOfStatement(cur) ||
      ts.isWhileStatement(cur) ||
      ts.isDoStatement(cur) ||
      ts.isConditionalExpression(cur) ||
      ts.isCaseClause(cur)
    ) {
      return true;
    }
    cur = cur.parent;
  }
  return false;
}

function hasWindowGuardInAncestors(node: ts.Node): boolean {
  let cur: ts.Node | undefined = node.parent;
  while (cur) {
    if (ts.isIfStatement(cur)) {
      const exprText = cur.expression.getText();
      if (/typeof\s+window/.test(exprText)) return true;
    }
    if (ts.isCallExpression(cur)) {
      const callee = cur.expression.getText();
      if (
        callee === 'useEffect' ||
        callee === 'React.useEffect' ||
        callee === 'useLayoutEffect' ||
        callee === 'React.useLayoutEffect'
      ) {
        return true;
      }
      // Event handlers or callbacks registered inside JSX / listeners execute strictly on client
      if (callee === 'addEventListener' || callee.endsWith('.addEventListener')) return true;
    }
    if (ts.isJsxAttribute(cur)) {
      const attr = cur.name.getText();
      if (/^on[A-Z]/.test(attr)) return true;
    }
    if (ts.isFunctionDeclaration(cur) || ts.isArrowFunction(cur) || ts.isFunctionExpression(cur)) {
      const name = ts.isFunctionDeclaration(cur) && cur.name ? cur.name.text : '';
      if (/^handle[A-Z]|^on[A-Z]/.test(name)) return true;
    }
    cur = cur.parent;
  }
  return false;
}

function isInsideTryBlock(node: ts.Node): boolean {
  let cur: ts.Node | undefined = node.parent;
  while (cur) {
    if (ts.isTryStatement(cur)) return true;
    if (ts.isFunctionLike(cur) || ts.isSourceFile(cur)) return false;
    cur = cur.parent;
  }
  return false;
}

function computeFunctionComplexity(body: ts.Node): { cc: number; maxDepth: number } {
  let cc = 1;
  let maxDepth = 0;

  const visit = (n: ts.Node, depth: number) => {
    if (depth > maxDepth) maxDepth = depth;
    let nextDepth = depth;

    if (
      ts.isIfStatement(n) ||
      ts.isForStatement(n) ||
      ts.isForInStatement(n) ||
      ts.isForOfStatement(n) ||
      ts.isWhileStatement(n) ||
      ts.isDoStatement(n) ||
      ts.isCatchClause(n) ||
      ts.isConditionalExpression(n)
    ) {
      cc++;
      nextDepth = depth + 1;
    } else if (ts.isCaseClause(n)) {
      cc++;
    } else if (
      ts.isBinaryExpression(n) &&
      (n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
        n.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
        n.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)
    ) {
      cc++;
    }

    // Don't double-count nested functions inside outer function's complexity
    if (n !== body && ts.isFunctionLike(n)) return;
    ts.forEachChild(n, (child) => visit(child, nextDepth));
  };

  visit(body, 0);
  return { cc, maxDepth };
}

function getFunctionLabel(node: ts.FunctionLikeDeclarationBase): string {
  if (node.name && ts.isIdentifier(node.name)) return node.name.text;
  if (ts.isVariableDeclaration(node.parent) && ts.isIdentifier(node.parent.name)) {
    return node.parent.name.text;
  }
  if (ts.isPropertyAssignment(node.parent)) return node.parent.name.getText();
  return 'anonymous';
}

export function analyzeFileWithAst(relPath: string, content: string): FileAnalysisResult {
  const norm = relPath.replace(/\\/g, '/');
  const lines = content.split(/\r?\n/);
  const findings: CodeReviewFinding[] = [];
  const seenKeys = new Set<string>();
  const perRuleCount = new Map<string, number>();

  const stats: FileComplexityStats = {
    filePath: norm,
    functionsAnalyzed: 0,
    maxFunctionLines: 0,
    maxCyclomaticComplexity: 0,
    totalCyclomaticComplexity: 0,
    anyCount: 0,
    tsIgnoreCount: 0,
  };

  let nonNullAssertions = 0;

  const push = (
    ruleId: string,
    category: CodeReviewCategory,
    severity: Severity,
    line: number,
    title: string,
    description: string,
    suggestedFix: string,
    confidence = 0.94,
    options?: { column?: number; unifiedDiff?: string; capPerFile?: number }
  ) => {
    const safeLine = Math.max(1, Math.min(lines.length, line));
    const dedup = `${ruleId}:${norm}:${safeLine}`;
    if (seenKeys.has(dedup)) return;
    // Inch-by-inch line auditing: never silently hide findings after 2-5 lines unless extreme spam
    const cap = Math.max(options?.capPerFile ?? 30, 30);
    const count = perRuleCount.get(ruleId) ?? 0;
    if (count >= cap) return;
    seenKeys.add(dedup);
    perRuleCount.set(ruleId, count + 1);

    const snippet = (lines[safeLine - 1] ?? '').trim().slice(0, 220);
    const id = `cr_${crypto.createHash('sha1').update(`${norm}:${safeLine}:${ruleId}`).digest('hex').slice(0, 10)}`;
    findings.push({
      id,
      ruleId,
      category,
      severity,
      title,
      description,
      filePath: norm,
      line: safeLine,
      ...(options?.column ? { column: options.column } : {}),
      snippet,
      confidence,
      source: 'static',
      suggestedFix,
      ...(options?.unifiedDiff ? { unifiedDiff: options.unifiedDiff } : {}),
      copyFixPrompt: makeFixPrompt({ title, severity, filePath: norm, line: safeLine, snippet, suggestedFix }),
    });
  };

  // Oversized module check
  if (lines.length > 600) {
    push(
      'maint-oversized-module',
      'maintainability',
      'polish',
      1,
      `Large source module (${lines.length} lines)`,
      `${norm} spans ${lines.length} lines, increasing review complexity and state coupling.`,
      'Split cohesive sub-components or domain utilities into separate single-purpose modules.',
      0.9
    );
  }

  // Raw line scan for @ts-ignore / @ts-nocheck and hardcoded secrets (works across TS, JS, CSS, HTML, PY)
  const isSourceJsTs = /\.[cm]?[jt]sx?$/i.test(norm);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] ?? '';
    const lineNum = i + 1;
    const trimmed = raw.trim();

    if (isSourceJsTs && (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) && /@ts-ignore\b|@ts-nocheck\b/.test(trimmed)) {
      stats.tsIgnoreCount++;
      push(
        'maint-ts-ignore',
        'maintainability',
        'warning',
        lineNum,
        'TypeScript check suppressed with @ts-ignore / @ts-nocheck',
        'Suppressing TypeScript hides real null/type bugs that can crash at runtime.',
        'Fix the underlying type mismatch or use `@ts-expect-error` with a concise justification.',
        0.95
      );
    }

    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('#')) continue;
    if (/test|dummy|example|placeholder|0000000000/i.test(raw)) continue;

    for (const pat of SECRET_PATTERNS) {
      const m = raw.match(pat.regex);
      if (m?.[1]) {
        const redacted = redactSecret(m[1]);
        push(
          'sec-hardcoded-secret',
          'security',
          'critical',
          lineNum,
          `Hardcoded ${pat.label} (${redacted})`,
          `Detected literal secret token ${redacted} inside source code.`,
          'Revoke/rotate the credential immediately and load it exclusively via server-side environment variables.',
          0.99
        );
        break;
      }
    }
  }

  // Non-JS/TS files (HTML, Vue, Svelte, Python, PHP, Go, Java, SQL, YAML, Shell, JSON) get line-by-line deep security checks
  if (!isSourceJsTs) {
    const lowerNorm = norm.toLowerCase();
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i] ?? '';
      const ln = i + 1;
      if (lowerNorm.endsWith('.html') || lowerNorm.endsWith('.vue') || lowerNorm.endsWith('.svelte') || lowerNorm.endsWith('.astro')) {
        if (/<img\s+(?![^>]*\balt=)[^>]*>/i.test(raw)) {
          push('a11y-img-alt', 'accessibility', 'warning', ln, 'Image element missing alt attribute', '<img> lacks an alt attribute for screen readers.', 'Add meaningful alt text or alt="" for decorative images.', 0.95);
        }
        if (/<script[^>]*\bsrc=["']http:\/\//i.test(raw)) {
          push('sec-mixed-content', 'security', 'warning', ln, 'Insecure HTTP script include', 'Loading scripts over plain HTTP exposes visitors to MITM injection.', 'Switch to HTTPS.', 0.96);
        }
        if (/\bv-html\s*=|\{@html\b/.test(raw)) {
          push('sec-template-raw-html', 'security', 'critical', ln, 'Raw HTML template injection directive', 'Using `v-html` or `{@html}` renders unescaped HTML and creates XSS vectors if input is untrusted.', 'Sanitize HTML with DOMPurify or bind text safely.', 0.92);
        }
      }
      if (lowerNorm.endsWith('.py') && (/\bshell\s*=\s*True\b/.test(raw) || /\b(?:eval|exec)\s*\(/.test(raw) || /\bpickle\.loads?\s*\(/.test(raw))) {
        push('sec-python-unsafe-exec', 'security', 'critical', ln, 'Unsafe Python execution or deserialization', 'Using `eval()`, `exec()`, `pickle.load()`, or `subprocess(..., shell=True)` allows code/command injection.', 'Use `ast.literal_eval`, `json.loads`, or argument arrays with `shell=False`.', 0.94);
      }
      if (lowerNorm.endsWith('.php') && /\$(?:_GET|_POST|_REQUEST|_COOKIE)\b.*\b(?:echo|mysqli_query|mysql_query|exec|shell_exec|system)\b|\b(?:eval|shell_exec|system)\s*\(\s*\$/.test(raw)) {
        push('sec-php-injection', 'security', 'critical', ln, 'Unsanitized PHP input in dangerous sink', 'Passing request superglobals into SQL/shell/output functions risks SQLi, RCE, or XSS.', 'Use PDO prepared statements, `htmlspecialchars()`, and avoid dynamic shell calls.', 0.93);
      }
      if (lowerNorm.endsWith('.sh') && /\bcurl\b[^|]*\|\s*(?:ba)?sh\b/i.test(raw)) {
        push('sec-pipe-to-shell', 'security', 'critical', ln, 'Remote script piped directly into shell (curl | sh)', 'Executing remote scripts without checksum/signature verification enables trivial supply-chain RCE.', 'Download, verify SHA-256 checksum, then execute.', 0.96);
      }
      if ((lowerNorm.endsWith('.yml') || lowerNorm.endsWith('.yaml')) && /\$\{\{\s*github\.event\.(?:issue|pull_request|comment|head_ref)[^}]*\}\}/.test(raw)) {
        push('sec-gha-script-injection', 'security', 'critical', ln, 'GitHub Actions expression injection via untrusted event field', 'Interpolating `${{ github.event.* }}` directly inside `run:` allows PR authors to execute arbitrary shell commands.', 'Pass event strings via an `env:` variable (`"$TITLE"`) instead of inline `${{ ... }}` interpolation.', 0.93);
      }
      if (lowerNorm.endsWith('.sql') && /\bDELETE\s+FROM\s+[A-Za-z0-9_."`]+\s*;/i.test(raw)) {
        push('rel-sql-unbounded-delete', 'reliability', 'critical', ln, 'Unbounded DELETE FROM without WHERE clause', 'Executing `DELETE FROM table;` wipes all rows unconditionally.', 'Add an explicit `WHERE` predicate or use `TRUNCATE` intentionally.', 0.95);
      }
    }
    return { findings, stats };
  }

  // True TypeScript Compiler API AST parse (zero comment/string false positives!)
  const sf = ts.createSourceFile(
    norm,
    content,
    ts.ScriptTarget.Latest,
    true,
    getScriptKind(norm)
  );

  const lineCol = (pos: number) => {
    const lc = sf.getLineAndCharacterOfPosition(pos);
    return { line: lc.line + 1, column: lc.character + 1 };
  };

  // Detect module-level 'use client' directive accurately via AST
  const firstStmt = sf.statements[0];
  const isClientComponent =
    firstStmt !== undefined &&
    ts.isExpressionStatement(firstStmt) &&
    ts.isStringLiteral(firstStmt.expression) &&
    firstStmt.expression.text === 'use client';

  const isBackendFile = /(?:^|\/)(?:api|server|worker|scripts|cli)\//.test(norm);
  const isUiFile = /\.(tsx|jsx)$/.test(norm) && (isClientComponent || /(?:^|\/)(?:components|app)\//.test(norm));

  const visit = (node: ts.Node) => {
    // 1. Track explicit `any` type annotations & non-null `!` crash risks
    if (node.kind === ts.SyntaxKind.AnyKeyword) {
      stats.anyCount++;
    }
    if (ts.isNonNullExpression(node)) {
      nonNullAssertions++;
      if (nonNullAssertions <= 10 && ts.isNonNullExpression(node.expression)) {
        const { line, column } = lineCol(node.getStart(sf));
        push(
          'rel-non-null-chain',
          'reliability',
          'warning',
          line,
          'Chained TypeScript non-null assertion (!)',
          'Chained `!` assertions bypass compiler null checks and throw runtime TypeErrors if an optional property is missing.',
          'Use optional chaining (`?.`) and explicit null guards before dereferencing.',
          0.9,
          { column }
        );
      }
    }

    // 2. Private server env leak in "use client" module
    if (
      isClientComponent &&
      ts.isPropertyAccessExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.expression.getText(sf) === 'process' &&
      node.expression.name.text === 'env'
    ) {
      const envName = node.name.text;
      if (!envName.startsWith('NEXT_PUBLIC_') && envName !== 'NODE_ENV') {
        const { line, column } = lineCol(node.getStart(sf));
        push(
          'sec-client-env-leak',
          'security',
          'critical',
          line,
          `Private env variable "${envName}" referenced in Client Component`,
          `Client modules cannot safely read process.env.${envName} and risk exposing secrets or resolving undefined.`,
          `Move access to a Server Component / Route Handler or pass only sanitized non-secret flags.`,
          0.97,
          { column }
        );
      }
    }

    // 3. ReDoS nested quantifier regex literal
    if (ts.isRegularExpressionLiteral(node)) {
      const rawRegex = node.text;
      const lastSlash = rawRegex.lastIndexOf('/');
      const body = lastSlash > 1 ? rawRegex.slice(1, lastSlash) : rawRegex;
      if (isRedosProneRegex(body)) {
        const { line, column } = lineCol(node.getStart(sf));
        push(
          'sec-redos-regex',
          'security',
          'warning',
          line,
          'Potentially ReDoS-prone nested quantifier regex',
          `Regular expression ${rawRegex.slice(0, 60)} contains nested quantifiers that can freeze the event loop on adversarial input.`,
          'Flatten nested quantifiers, use possessive/non-overlapping character classes, or validate input length first.',
          0.86,
          { column }
        );
      }
    }

    // 4. Empty catch block (single-line AND multi-line!), ignoring blocks with intentional comments
    if (ts.isCatchClause(node)) {
      const block = node.block;
      if (block.statements.length === 0) {
        const rawBlock = content.slice(block.getStart(sf), block.getEnd());
        const hasComment = /\/\/|\/\*/.test(rawBlock);
        if (!hasComment) {
          const { line, column } = lineCol(node.getStart(sf));
          push(
            'rel-empty-catch',
            'reliability',
            'warning',
            line,
            'Empty catch block silently swallows errors',
            'An empty catch block hides runtime failures from logs, telemetry, and error boundaries.',
            'Log/surface the error state, or add a concise comment explaining why ignoring it is intentionally safe.',
            0.9,
            { column }
          );
        }
      }
    }

    // 5. Prototype pollution (__proto__ / constructor.prototype)
    if (
      ts.isPropertyAccessExpression(node) &&
      (node.name.text === '__proto__' ||
        (node.name.text === 'prototype' && node.expression.getText(sf).endsWith('constructor')))
    ) {
      const { line, column } = lineCol(node.getStart(sf));
      push(
        'sec-prototype-pollution',
        'security',
        'critical',
        line,
        'Dangerous prototype chain manipulation',
        `Accessing \`${node.getText(sf)}\` risks prototype pollution if reachable from untrusted input.`,
        'Use `Object.create(null)` or `Map` instead of mutating prototypes.',
        0.93,
        { column }
      );
    }

    // 6. Dangerous DOM assignments (innerHTML / outerHTML) & disabled TLS (rejectUnauthorized: false)
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const leftText = node.left.getText(sf);
      if (/\.(?:innerHTML|outerHTML)$/.test(leftText)) {
        const { line, column } = lineCol(node.getStart(sf));
        push(
          'sec-unsafe-html',
          'security',
          'warning',
          line,
          `Direct DOM HTML assignment (${leftText.split('.').pop()})`,
          'Writing unvalidated HTML to innerHTML/outerHTML introduces DOM XSS risk.',
          'Use `textContent`, structured JSX, or sanitize with DOMPurify first.',
          0.93,
          { column }
        );
      }
      if (/^window\.location(?:\.href)?$/.test(leftText)) {
        const rhsText = node.right.getText(sf);
        if (/searchParams\.get|req\.nextUrl\.searchParams|query\./.test(rhsText)) {
          const { line, column } = lineCol(node.getStart(sf));
          push(
            'sec-unvalidated-redirect',
            'security',
            'critical',
            line,
            'Unvalidated redirect from URL query parameter',
            'Redirecting directly using user-controlled query parameters enables open-redirect phishing attacks.',
            'Validate redirect targets against an explicit relative path prefix (`/`) or allowlisted origin.',
            0.95,
            { column }
          );
        }
      }
    }

    if (
      ts.isPropertyAssignment(node) &&
      node.name.getText(sf) === 'rejectUnauthorized' &&
      node.initializer.kind === ts.SyntaxKind.FalseKeyword
    ) {
      const { line, column } = lineCol(node.getStart(sf));
      push(
        'sec-tls-disabled',
        'security',
        'critical',
        line,
        'TLS certificate verification disabled (rejectUnauthorized: false)',
        'Disabling TLS verification allows man-in-the-middle interception of traffic and secrets.',
        'Remove `rejectUnauthorized: false` and trust proper CA certificates.',
        0.98,
        { column }
      );
    }

    // 6a. Unsafe Electron BrowserWindow webPreferences or child_process { shell: true }
    if (ts.isPropertyAssignment(node)) {
      const propKey = node.name.getText(sf);
      if (
        (propKey === 'nodeIntegration' && node.initializer.kind === ts.SyntaxKind.TrueKeyword) ||
        (propKey === 'webSecurity' && node.initializer.kind === ts.SyntaxKind.FalseKeyword) ||
        (propKey === 'contextIsolation' && node.initializer.kind === ts.SyntaxKind.FalseKeyword) ||
        (propKey === 'allowRunningInsecureContent' && node.initializer.kind === ts.SyntaxKind.TrueKeyword)
      ) {
        const { line, column } = lineCol(node.getStart(sf));
        push(
          'sec-electron-unsafe',
          'security',
          'critical',
          line,
          `Insecure Electron BrowserWindow setting (${propKey})`,
          `Enabling \`${propKey}: ${node.initializer.getText(sf)}\` weakens renderer sandboxing and enables XSS-to-RCE escalation.`,
          'Keep `contextIsolation: true`, `nodeIntegration: false`, `webSecurity: true`, and `allowRunningInsecureContent: false`.',
          0.97,
          { column }
        );
      }
      if (propKey === 'shell' && node.initializer.kind === ts.SyntaxKind.TrueKeyword && isBackendFile) {
        const { line, column } = lineCol(node.getStart(sf));
        push(
          'sec-child-process-shell',
          'security',
          'warning',
          line,
          'Child process launched with shell: true',
          'Passing `shell: true` to `spawn`/`execFile` passes arguments through OS shell interpretation, increasing command-injection risk.',
          'Keep `shell: false` (default) and pass discrete arguments in an array.',
          0.9,
          { column }
        );
      }
    }

    // 6ab. Unreachable statements after unconditional return / throw inside a block
    if (ts.isBlock(node) && node.statements.length > 1) {
      for (let i = 0; i < node.statements.length - 1; i++) {
        const stmt = node.statements[i]!;
        if (ts.isReturnStatement(stmt) || ts.isThrowStatement(stmt)) {
          const nextStmt = node.statements[i + 1]!;
          if (!ts.isFunctionDeclaration(nextStmt)) {
            const { line, column } = lineCol(nextStmt.getStart(sf));
            push(
              'maint-unreachable-code',
              'reliability',
              'warning',
              line,
              'Unreachable statement after return/throw',
              'Code placed directly after an unconditional `return` or `throw` inside the same block will never execute.',
              'Remove dead code or fix control flow branching.',
              0.96,
              { column }
            );
          }
          break;
        }
      }
    }

    // 6ac. Timing-unsafe secret/signature/token comparison using === / !==
    if (
      ts.isBinaryExpression(node) &&
      (node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken ||
        node.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken)
    ) {
      const lhs = node.left.getText(sf);
      const rhs = node.right.getText(sf);
      const secVarRe = /\b(?:hmac|signature|webhookSig|expectedHash|computedHash|expectedSig|apiSecret|syncKeyHash|webhookSecret|secretToken)\b/i;
      if (secVarRe.test(lhs) && !/null|undefined|['"]['"]/.test(rhs)) {
        const { line, column } = lineCol(node.getStart(sf));
        push(
          'sec-timing-unsafe-compare',
          'security',
          'warning',
          line,
          `Timing-unsafe secret comparison (${lhs})`,
          'Comparing cryptographic hashes, HMAC signatures, or secrets with `===` leaks length/prefix bytes via timing side-channels.',
          'Compare fixed-length digests using `crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))`.',
          0.91,
          { column }
        );
      }
    }

    // 6ad. Unbounded infinite loop check (while (true) with no break/return/throw)
    if (
      ts.isWhileStatement(node) &&
      node.expression.kind === ts.SyntaxKind.TrueKeyword
    ) {
      const bodyText = node.statement.getText(sf);
      if (!/\b(?:break|return|throw|yield|await)\b/.test(bodyText)) {
        const { line, column } = lineCol(node.getStart(sf));
        push(
          'rel-infinite-loop',
          'reliability',
          'critical',
          line,
          'Synchronous infinite while(true) loop without exit',
          'Loop has no `break`, `return`, `throw`, or `await` checkpoint and will freeze the thread completely.',
          'Add an explicit termination guard or yield cleanly.',
          0.95,
          { column }
        );
      }
    }

    // 6b. Hardcoded wildcard CORS header ('Access-Control-Allow-Origin': '*')
    if (
      ts.isPropertyAssignment(node) &&
      /['"]?access-control-allow-origin['"]?/i.test(node.name.getText(sf)) &&
      ts.isStringLiteralLike(node.initializer) &&
      node.initializer.text.trim() === '*'
    ) {
      const { line, column } = lineCol(node.getStart(sf));
      push(
        'sec-cors-wildcard',
        'security',
        'warning',
        line,
        'Wildcard CORS origin ("*") configured',
        'Returning `Access-Control-Allow-Origin: *` allows any third-party site to read API responses cross-origin.',
        'Restrict CORS to an explicit origin allowlist from environment configuration.',
        0.92,
        { column }
      );
    }

    // 6c. Unverified JWT decoding (`jwt.decode(...)` instead of `jwt.verify(...)`)
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === 'decode' &&
      /(?:^|\.)jwt$/i.test(node.expression.expression.getText(sf))
    ) {
      const { line, column } = lineCol(node.getStart(sf));
      push(
        'sec-jwt-decode-no-verify',
        'security',
        'critical',
        line,
        'JWT decoded without signature verification (jwt.decode)',
        '`jwt.decode()` reads attacker-forgeable payload claims without checking the cryptographic signature.',
        'Use `jwt.verify(token, secretOrPublicKey, { algorithms: [...] })` before trusting any JWT claim.',
        0.95,
        { column }
      );
    }

    // 6d. Sequential `await` directly inside a loop (N+1 waterfall)
    if (ts.isAwaitExpression(node)) {
      let cur: ts.Node | undefined = node.parent;
      let inLoop = false;
      while (cur) {
        if (ts.isFunctionLike(cur) || ts.isSourceFile(cur)) break;
        if (
          ts.isForStatement(cur) ||
          ts.isForOfStatement(cur) ||
          ts.isForInStatement(cur) ||
          ts.isWhileStatement(cur)
        ) {
          inLoop = true;
          break;
        }
        cur = cur.parent;
      }
      if (inLoop) {
        const { line, column } = lineCol(node.getStart(sf));
        push(
          'rel-await-in-loop',
          'reliability',
          'polish',
          line,
          'Sequential await inside loop (potential N+1 waterfall)',
          'Awaiting async I/O inside a loop runs each iteration serially instead of concurrently.',
          'Batch independent calls with `Promise.all(...)` (or bounded concurrency) if order is not required.',
          0.84,
          { column, capPerFile: 2 }
        );
      }
    }

    // 7. Loose equality `==` / `!=` (excluding null checks)
    if (
      ts.isBinaryExpression(node) &&
      (node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsToken ||
        node.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsToken)
    ) {
      const leftNull = node.left.kind === ts.SyntaxKind.NullKeyword;
      const rightNull = node.right.kind === ts.SyntaxKind.NullKeyword;
      if (!leftNull && !rightNull) {
        const { line, column } = lineCol(node.getStart(sf));
        push(
          'rel-loose-equality',
          'reliability',
          'polish',
          line,
          `Loose equality operator "${node.operatorToken.getText(sf)}"`,
          'Loose equality coerces types unexpectedly (e.g. `"" == 0` is true).',
          'Use strict `===` / `!==` comparison.',
          0.89,
          { column, capPerFile: 3 }
        );
      }
    }

    // 8. Accidental assignment inside `if (a = b)` condition
    if (
      ts.isIfStatement(node) &&
      ts.isBinaryExpression(node.expression) &&
      node.expression.operatorToken.kind === ts.SyntaxKind.EqualsToken
    ) {
      const { line, column } = lineCol(node.expression.getStart(sf));
      push(
        'rel-assign-in-condition',
        'reliability',
        'warning',
        line,
        'Assignment inside if(...) condition',
        'Using `=` instead of `===` inside an `if` condition silently mutates state and breaks branching.',
        'Use strict comparison (`===`) or assign the variable before the `if` statement.',
        0.96,
        { column }
      );
    }

    // 9. Duplicate `case` clauses inside `switch`
    if (ts.isSwitchStatement(node)) {
      const seenCases = new Set<string>();
      for (const clause of node.caseBlock.clauses) {
        if (ts.isCaseClause(clause)) {
          const key = clause.expression.getText(sf);
          if (seenCases.has(key)) {
            const { line, column } = lineCol(clause.getStart(sf));
            push(
              'rel-duplicate-switch-case',
              'reliability',
              'warning',
              line,
              `Duplicate switch case: ${key}`,
              'Duplicate `case` branches are unreachable dead code and indicate a copy-paste bug.',
              'Remove or correct the duplicate `case` expression.',
              0.98,
              { column }
            );
          }
          seenCases.add(key);
        }
      }
    }

    // 10. Call Expression deep checks
    if (ts.isCallExpression(node)) {
      const calleeText = node.expression.getText(sf);
      const { line, column } = lineCol(node.getStart(sf));
      const firstArg = node.arguments[0];

      // .forEach(async (...) => ...) drops rejected promises & runs without awaiting iterations
      if (
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === 'forEach' &&
        firstArg &&
        (ts.isArrowFunction(firstArg) || ts.isFunctionExpression(firstArg)) &&
        Boolean(firstArg.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword))
      ) {
        push(
          'rel-async-foreach',
          'reliability',
          'warning',
          line,
          'Async callback passed to Array.forEach()',
          '`Array.prototype.forEach` ignores returned Promises—async iterations finish out-of-order and unhandled rejections escape try/catch.',
          'Replace with `for (const item of items) { await ... }` or `await Promise.all(items.map(...))`.',
          0.96,
          { column }
        );
      }

      // eval() / new Function() / string setTimeout
      if (
        calleeText === 'eval' ||
        ((calleeText === 'setTimeout' || calleeText === 'setInterval') &&
          firstArg &&
          (ts.isStringLiteral(firstArg) || ts.isTemplateExpression(firstArg)))
      ) {
        push(
          'sec-unsafe-eval',
          'security',
          'critical',
          line,
          `Dynamic code execution via ${calleeText}()`,
          `Passing code strings to ${calleeText}() enables arbitrary code injection if influenced by input.`,
          'Pass a callback function or refactor to safe structured data.',
          0.97,
          { column }
        );
      }

      // SQL template interpolation
      if (
        /(?:sql\.raw|\.query|\.execute)$/.test(calleeText) &&
        firstArg &&
        ts.isTemplateExpression(firstArg) &&
        firstArg.templateSpans.length > 0
      ) {
        push(
          'sec-sql-interpolation',
          'security',
          'critical',
          line,
          'Unparameterized SQL template interpolation',
          'SQL query interpolates dynamic expressions directly into a template string, creating SQL injection risk.',
          'Use Drizzle ORM query builders or parameterized placeholders instead of template interpolation.',
          0.95,
          { column }
        );
      }

      // Path traversal: fs read/write/unlink/rm with dynamic path.join/resolve and no containment check in enclosing function
      if (
        /(?:^|\.)(?:readFile|readFileSync|writeFile|writeFileSync|unlink|unlinkSync|rm|rmSync)$/.test(calleeText) &&
        firstArg &&
        !ts.isStringLiteral(firstArg) &&
        !ts.isNoSubstitutionTemplateLiteral(firstArg)
      ) {
        const argText = firstArg.getText(sf);
        if (/(?:path\.join|path\.resolve)/.test(argText)) {
          let fnNode: ts.Node | undefined = node.parent;
          while (fnNode && !ts.isFunctionLike(fnNode) && !ts.isSourceFile(fnNode)) {
            fnNode = fnNode.parent;
          }
          const scopeText = fnNode ? fnNode.getText(sf) : content;
          const hasContainmentGuard =
            /startsWith\s*\(|isSafePath|isSafeArchivePath|path\.relative\s*\(/.test(scopeText);
          if (!hasContainmentGuard) {
            push(
              'sec-path-traversal',
              'security',
              'warning',
              line,
              `Potential path traversal in ${calleeText}()`,
              'Passing dynamic `path.join`/`path.resolve` input to filesystem APIs without verifying containment risks arbitrary file access.',
              'Normalize with `path.resolve(baseDir, input)` and verify `target.startsWith(baseDir + path.sep)` before accessing disk.',
              0.87,
              { column }
            );
          }
        }
      }

      // Weak randomness: Math.random() used in token/secret/password/session/otp/nonce/auth contexts
      if (calleeText === 'Math.random') {
        let cur: ts.Node | undefined = node.parent;
        let ctxName = '';
        for (let step = 0; step < 12 && cur; step++) {
          if (ts.isBlock(cur) || ts.isSourceFile(cur)) break;
          if (ts.isVariableDeclaration(cur) && ts.isIdentifier(cur.name)) {
            ctxName = cur.name.text;
            break;
          }
          if (ts.isPropertyAssignment(cur)) {
            ctxName = cur.name.getText(sf);
            break;
          }
          if (ts.isFunctionDeclaration(cur) && cur.name) {
            ctxName = cur.name.text;
            break;
          }
          cur = cur.parent;
        }
        if (/(?:token|secret|password|passwd|otp|pin|nonce|session|auth|csrf|salt|apiKey|resetCode|verifyCode)/i.test(ctxName)) {
          push(
            'sec-weak-random',
            'security',
            'warning',
            line,
            `Insecure Math.random() used for "${ctxName}"`,
            '`Math.random()` is predictable and unsafe for security tokens, OTPs, session IDs, or nonces.',
            'Use `crypto.randomBytes()` or `crypto.randomUUID()` from `node:crypto` / Web Crypto API.',
            0.93,
            { column }
          );
        }
      }

      // Insecure cookie attributes: cookies.set(name, value, opts) missing httpOnly/secure
      if (calleeText.endsWith('cookies.set') && node.arguments.length >= 2) {
        const optsArg = node.arguments.length >= 3 ? node.arguments[2] : node.arguments[0];
        if (optsArg && ts.isObjectLiteralExpression(optsArg)) {
          const optText = optsArg.getText(sf);
          const missingHttpOnly = !/\bhttpOnly\s*:\s*true\b/.test(optText);
          const insecureFlag = /\bsecure\s*:\s*false\b/.test(optText) || !/\bsecure\s*:\s*true\b/.test(optText);
          if (missingHttpOnly || insecureFlag) {
            const flags = [
              ...(missingHttpOnly ? ['httpOnly: true'] : []),
              ...(insecureFlag ? ['secure: true'] : []),
            ];
            push(
              'sec-insecure-cookie',
              'security',
              'warning',
              line,
              `Cookie set without ${flags.join(' and ')}`,
              `Missing ${flags.join(' / ')} exposes cookies to client XSS theft or plaintext HTTP interception.`,
              `Add \`${flags.join(', ')}\` (and \`sameSite: 'lax'\`) to cookie options.`,
              0.9,
              { column }
            );
          }
        }
      }

      // Command injection (exec / execSync with dynamic args)
      if (
        /(?:^|\.)(?:exec|execSync)$/.test(calleeText) &&
        firstArg &&
        (ts.isTemplateExpression(firstArg) ||
          (ts.isBinaryExpression(firstArg) && firstArg.operatorToken.kind === ts.SyntaxKind.PlusToken))
      ) {
        push(
          'sec-command-injection',
          'security',
          'critical',
          line,
          `Potential command injection in ${calleeText}()`,
          'Dynamic string interpolation in shell commands allows OS command injection if arguments contain untrusted data.',
          'Use `execFile`/`spawn` with an explicit argument array (`shell: false`) instead of shell strings.',
          0.94,
          { column }
        );
      }

      // Weak crypto (md5 / sha1)
      if (
        calleeText.endsWith('createHash') &&
        firstArg &&
        ts.isStringLiteral(firstArg) &&
        /^(md5|sha1)$/i.test(firstArg.text)
      ) {
        // Non-cryptographic short cache/finding IDs using sha1 are low priority polish, never claim critical
        push(
          'sec-weak-hash',
          'security',
          'polish',
          line,
          `Weak hash algorithm "${firstArg.text}"`,
          `\`${firstArg.text}\` is vulnerable to collisions; acceptable only for non-security checksums/UI IDs.`,
          'Use `sha256` (or `scrypt`/`argon2` for passwords) if security integrity matters.',
          0.8,
          { column }
        );
      }

      // Open redirect in NextResponse.redirect(...)
      if (
        calleeText === 'NextResponse.redirect' &&
        firstArg &&
        /searchParams\.get|req\.nextUrl\.searchParams|query\./.test(firstArg.getText(sf))
      ) {
        push(
          'sec-unvalidated-redirect',
          'security',
          'critical',
          line,
          'Unvalidated redirect from URL query parameter',
          'Redirecting directly using user-controlled query parameters enables open-redirect phishing attacks.',
          'Validate redirect targets against an explicit relative path prefix (`/`) or allowlisted origin.',
          0.95,
          { column }
        );
      }

      // document.write()
      if (calleeText === 'document.write' || calleeText === 'document.writeln') {
        push(
          'sec-unsafe-html',
          'security',
          'warning',
          line,
          `Unsafe ${calleeText}() call`,
          'document.write() can introduce XSS and blocks HTML parsing.',
          'Use safe DOM APIs or React JSX rendering instead.',
          0.95,
          { column }
        );
      }

      // (await fetch(...)).json() without response.ok check (multi-line AST safe!)
      if (
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === 'json'
      ) {
        const inner = ts.isParenthesizedExpression(node.expression.expression)
          ? node.expression.expression.expression
          : node.expression.expression;
        if (
          ts.isAwaitExpression(inner) &&
          ts.isCallExpression(inner.expression) &&
          inner.expression.expression.getText(sf) === 'fetch'
        ) {
          push(
            'rel-unchecked-fetch-json',
            'reliability',
            'warning',
            line,
            'Unchecked fetch().json() call bypasses HTTP status check',
            'Calling .json() directly on await fetch(...) throws opaque parse errors on HTML 404/500 responses.',
            'Assign `const res = await fetch(...)`, verify `if (!res.ok) throw ...`, then parse JSON cleanly.',
            0.94,
            { column }
          );
        } else if (
          /^(?:res|response|resp)$/.test(node.expression.expression.getText(sf)) &&
          ts.isVariableDeclaration(node.parent) &&
          !ts.isAwaitExpression(node.parent.initializer!)
        ) {
          push(
            'rel-unawaited-fetch-json',
            'reliability',
            'warning',
            line,
            'Response.json() called without await',
            '`res.json()` returns a Promise; assigning it without `await` treats a Promise object as parsed payload.',
            'Await `res.json()` before reading payload fields and verify `res.ok` first.',
            0.95,
            { column }
          );
        }
      }

      // Backend fetch() missing AbortSignal/timeout
      if (
        isBackendFile &&
        calleeText === 'fetch' &&
        !node.arguments.some((a) => /signal|AbortSignal/.test(a.getText(sf)))
      ) {
        const init = node.arguments[1];
        if (!init || !/signal/.test(init.getText(sf))) {
          push(
            'rel-fetch-no-timeout',
            'reliability',
            'polish',
            line,
            'Server fetch() missing AbortSignal timeout',
            'Unbounded network requests in API routes or workers can hang indefinitely when an upstream stalls.',
            'Pass `signal: AbortSignal.timeout(10_000)` or an `AbortController` signal to `fetch()`.',
            0.84,
            { column, capPerFile: 2 }
          );
        }
      }

      // JSON.parse without try/catch guard
      if (calleeText === 'JSON.parse' && !isInsideTryBlock(node)) {
        push(
          'rel-unguarded-json-parse',
          'reliability',
          'warning',
          line,
          'JSON.parse() outside try/catch block',
          'Malformed input or corrupted storage crashes the caller when JSON.parse() throws SyntaxError.',
          'Wrap `JSON.parse()` in a `try/catch` block and validate the parsed shape with Zod.',
          0.83,
          { column, capPerFile: 2 }
        );
      }

      // parseInt without radix
      if (calleeText === 'parseInt' && node.arguments.length === 1) {
        push(
          'rel-parseint-radix',
          'reliability',
          'polish',
          line,
          'parseInt() called without explicit radix',
          'Always pass radix `10` to `parseInt(val, 10)` for unambiguous decimal parsing.',
          'Change `parseInt(x)` to `parseInt(x, 10)` or `Number.parseInt(x, 10)`.',
          0.9,
          { column }
        );
      }

      // React Rules of Hooks violations
      const hookName = ts.isIdentifier(node.expression)
        ? node.expression.text
        : ts.isPropertyAccessExpression(node.expression)
          ? node.expression.name.text
          : '';
      if (HOOK_NAMES.has(hookName) && isInsideBranching(node)) {
        push(
          'rel-react-hook-conditional',
          'reliability',
          'critical',
          line,
          `React hook "${hookName}" called conditionally or inside loop`,
          'Calling hooks inside conditionals or loops breaks React hook call order and crashes rendering.',
          `Move \`${hookName}(...)\` unconditionally to the top level of the component/custom hook.`,
          0.96,
          { column }
        );
      }

      // useEffect leak check: addEventListener / setInterval without cleanup return
      if (
        (hookName === 'useEffect' || hookName === 'useLayoutEffect') &&
        firstArg &&
        (ts.isArrowFunction(firstArg) || ts.isFunctionExpression(firstArg)) &&
        ts.isBlock(firstArg.body)
      ) {
        const bodyText = firstArg.body.getText(sf);
        const registersLeak =
          /\b(?:addEventListener|setInterval)\s*\(/.test(bodyText);
        const hasReturn = firstArg.body.statements.some((s) => ts.isReturnStatement(s) && Boolean(s.expression));
        if (registersLeak && !hasReturn) {
          push(
            'rel-effect-missing-cleanup',
            'reliability',
            'warning',
            line,
            `${hookName} registers listener/interval without cleanup`,
            'Registering `addEventListener` or `setInterval` without returning a cleanup callback leaks memory and causes duplicate handlers on re-renders.',
            'Return `() => { removeEventListener(...); clearInterval(...); }` from the effect callback.',
            0.9,
            { column }
          );
        }
      }

      // Leftover debug console.log / console.debug in UI component code
      if (
        isUiFile &&
        (calleeText === 'console.log' || calleeText === 'console.debug')
      ) {
        push(
          'maint-console-leak',
          'maintainability',
          'polish',
          line,
          `Debug ${calleeText}() left in UI component`,
          'Debug logging adds browser console noise and can leak internal runtime state.',
          'Remove leftover debug logging or replace with structured telemetry.',
          0.9,
          { column }
        );
      }
    }

    // 11. `new Function(...)` check
    if (ts.isNewExpression(node) && node.expression.getText(sf) === 'Function') {
      const { line, column } = lineCol(node.getStart(sf));
      push(
        'sec-unsafe-eval',
        'security',
        'critical',
        line,
        'Dynamic code execution via new Function()',
        'new Function() compiles arbitrary code strings and can introduce code injection.',
        'Replace with static functions or safe expression parsers.',
        0.96,
        { column }
      );
    }

    // 12. Unprotected SSR localStorage/sessionStorage access (exact AST ancestor check — fixes indexOf bug!)
    if (
      ts.isPropertyAccessExpression(node) &&
      (node.expression.getText(sf) === 'localStorage' ||
        node.expression.getText(sf) === 'sessionStorage') &&
      !hasWindowGuardInAncestors(node)
    ) {
      const { line, column } = lineCol(node.getStart(sf));
      push(
        'perf-ssr-storage',
        'reliability',
        'warning',
        line,
        'Unchecked Web Storage access risks SSR ReferenceError',
        'Accessing localStorage/sessionStorage without checking `typeof window !== "undefined"` or inside `useEffect` crashes SSR.',
        'Move storage access inside `useEffect` or guard with `if (typeof window !== "undefined")`.',
        0.86,
        { column }
      );
    }

    // 13. JSX Accessibility & Reliability checks (fully multi-line safe!)
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(sf);
      const attrs = node.attributes;
      const { line, column } = lineCol(node.getStart(sf));

      // dangerouslySetInnerHTML
      if (getJsxAttr(attrs, 'dangerouslySetInnerHTML')) {
        push(
          'sec-unsafe-html',
          'security',
          'warning',
          line,
          'Unsafe dangerouslySetInnerHTML usage',
          'Rendering raw HTML bypasses React escaping and creates XSS risk if input is untrusted.',
          'Render structured JSX directly or sanitize untrusted HTML with DOMPurify.',
          0.94,
          { column }
        );
      }

      // Multi-line <img> missing alt
      if (tag === 'img' && !getJsxAttr(attrs, 'alt') && !hasSpreadAttr(attrs)) {
        const rawLine = lines[line - 1] ?? '';
        const diff = /<img\s+/i.test(rawLine)
          ? `--- a/${norm}\n+++ b/${norm}\n@@ -${line},1 +${line},1 @@\n-${rawLine}\n+${rawLine.replace(/<img\s+/i, '<img alt="" ')}`
          : undefined;
        push(
          'a11y-img-alt',
          'accessibility',
          'warning',
          line,
          'Image element missing alt attribute',
          '<img> lacks an alt attribute required for screen readers.',
          'Add meaningful alt text (or alt="" for purely decorative images).',
          0.97,
          { column, ...(diff ? { unifiedDiff: diff } : {}) }
        );
      }

      // External target="_blank" missing rel="noopener"
      if (tag === 'a') {
        const targetAttr = getJsxAttr(attrs, 'target');
        const targetVal = targetAttr?.initializer ? targetAttr.initializer.getText(sf) : '';
        if (targetVal.includes('_blank')) {
          const relAttr = getJsxAttr(attrs, 'rel');
          const relVal = relAttr?.initializer ? relAttr.initializer.getText(sf) : '';
          if (!/noopener/i.test(relVal)) {
            const rawLine = lines[line - 1] ?? '';
            const diff = /\btarget\s*=\s*["']_blank["']/i.test(rawLine)
              ? `--- a/${norm}\n+++ b/${norm}\n@@ -${line},1 +${line},1 @@\n-${rawLine}\n+${rawLine.replace(/\btarget\s*=\s*(["'])_blank\1/i, 'target="_blank" rel="noopener noreferrer"')}`
              : undefined;
            push(
              'sec-unsafe-target-blank',
              'security',
              'polish',
              line,
              'External target="_blank" link missing rel="noopener noreferrer"',
              'Links opening a new tab without `rel="noopener noreferrer"` expose `window.opener` tabnabbing risks.',
              'Add `rel="noopener noreferrer"` alongside `target="_blank"`.',
              0.96,
              { column, ...(diff ? { unifiedDiff: diff } : {}) }
            );
          }
        }
      }

      // Dead no-op onClick={() => {}} (multi-line JSX safe!)
      const onClickAttr = getJsxAttr(attrs, 'onClick');
      if (onClickAttr?.initializer && ts.isJsxExpression(onClickAttr.initializer)) {
        const expr = onClickAttr.initializer.expression;
        if (
          expr &&
          (ts.isArrowFunction(expr) || ts.isFunctionExpression(expr)) &&
          ts.isBlock(expr.body) &&
          expr.body.statements.length === 0
        ) {
          push(
            'rel-noop-handler',
            'reliability',
            'warning',
            line,
            'Dead no-op button handler: onClick={() => {}}',
            'Control renders an interactive click handler whose body is empty.',
            'Implement the real click action or disable/remove the placeholder control.',
            0.97,
            { column }
          );
        }
      }

      // Non-semantic clickable <div> or <span> without role
      if (
        (tag === 'div' || tag === 'span') &&
        onClickAttr &&
        !getJsxAttr(attrs, 'role') &&
        !hasSpreadAttr(attrs)
      ) {
        push(
          'a11y-clickable-div',
          'accessibility',
          'warning',
          line,
          `Non-semantic clickable <${tag}> lacks ARIA role`,
          'Interactive handlers on `<div>`/`<span>` are unreachable via keyboard Tab/Enter and invisible to screen readers.',
          'Replace with `<button type="button">` or add `role="button"`, `tabIndex={0}`, and keyboard handler.',
          0.93,
          { column }
        );
      }

      // Icon-only <button> missing aria-label
      if (
        tag === 'button' &&
        ts.isJsxOpeningElement(node) &&
        ts.isJsxElement(node.parent) &&
        !getJsxAttr(attrs, 'aria-label') &&
        !getJsxAttr(attrs, 'aria-labelledby') &&
        !getJsxAttr(attrs, 'title') &&
        !hasSpreadAttr(attrs) &&
        !hasTextInJsxChildren(node.parent)
      ) {
        push(
          'a11y-button-label',
          'accessibility',
          'polish',
          line,
          'Icon-only <button> missing accessible label',
          'Button has no visible text children and no `aria-label` / `title` for screen readers.',
          'Add a descriptive `aria-label="..."` attribute to the `<button>`.',
          0.88,
          { column, capPerFile: 3 }
        );
      }

      // Array index used as React key inside .map((item, idx) => ...)
      const keyAttr = getJsxAttr(attrs, 'key');
      if (keyAttr?.initializer && ts.isJsxExpression(keyAttr.initializer) && keyAttr.initializer.expression) {
        const keyText = keyAttr.initializer.expression.getText(sf).trim();
        if (/^(?:idx|index|i)$/.test(keyText)) {
          // Verify ancestor is a `.map` callback whose 2nd param matches keyText
          let cur: ts.Node | undefined = node.parent;
          while (cur) {
            if (ts.isArrowFunction(cur) || ts.isFunctionExpression(cur)) {
              const secondParam = cur.parameters[1]?.name.getText(sf);
              if (
                secondParam === keyText &&
                ts.isCallExpression(cur.parent) &&
                ts.isPropertyAccessExpression(cur.parent.expression) &&
                cur.parent.expression.name.text === 'map'
              ) {
                push(
                  'rel-react-index-key',
                  'reliability',
                  'polish',
                  line,
                  'Array index used as React key in dynamic list',
                  'Using array indices as React `key` props causes state mismatches when items reorder or delete.',
                  'Use a stable unique entity ID (`item.id`) as the `key` prop.',
                  0.91,
                  { column }
                );
              }
              break;
            }
            cur = cur.parent;
          }
        }
      }
    }

    // 14. Function complexity, length, and deep nesting metrics
    if (
      (ts.isFunctionDeclaration(node) ||
        ts.isArrowFunction(node) ||
        ts.isFunctionExpression(node) ||
        ts.isMethodDeclaration(node)) &&
      node.body
    ) {
      const startLine = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
      const endLine = sf.getLineAndCharacterOfPosition(node.getEnd()).line + 1;
      const fnLines = endLine - startLine + 1;
      const fnName = getFunctionLabel(node);
      const { cc, maxDepth } = computeFunctionComplexity(node.body);

      stats.functionsAnalyzed++;
      stats.totalCyclomaticComplexity += cc;
      if (cc > stats.maxCyclomaticComplexity) stats.maxCyclomaticComplexity = cc;
      if (fnLines > stats.maxFunctionLines) {
        stats.maxFunctionLines = fnLines;
        stats.maxFunctionName = fnName;
      }

      if (fnLines > 160 && fnName !== 'anonymous' && !/\.(tsx|jsx)$/.test(norm)) {
        push(
          'maint-giant-function',
          'maintainability',
          'polish',
          startLine,
          `Giant function "${fnName}" (${fnLines} lines)`,
          `Long functions (${fnLines} lines) are hard to unit-test and reason about safely.`,
          `Decompose "${fnName}" into smaller single-responsibility helper functions.`,
          0.9
        );
      }

      if (cc > 22) {
        push(
          'maint-high-complexity',
          'maintainability',
          'warning',
          startLine,
          `High cyclomatic complexity in "${fnName}" (CC=${cc})`,
          `Function "${fnName}" has ${cc} decision paths, dramatically elevating regression risk during edits.`,
          'Extract branch handlers into named helpers or lookup tables to bring complexity under 15.',
          0.92
        );
      } else if (maxDepth >= 6) {
        push(
          'maint-deep-nesting',
          'maintainability',
          'polish',
          startLine,
          `Deeply nested logic in "${fnName}" (depth ${maxDepth})`,
          `Control flow nested ${maxDepth} levels deep harms readability and hides edge cases.`,
          'Use early returns / guard clauses to flatten nested branches.',
          0.88
        );
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sf);

  // Flag excessive explicit `any` or `!` assertions per file
  if (stats.anyCount >= 5) {
    push(
      'maint-any-explosion',
      'maintainability',
      'polish',
      1,
      `Heavy explicit "any" usage (${stats.anyCount} occurrences)`,
      `Using \`any\` ${stats.anyCount} times bypasses TypeScript safety across this module.`,
      'Replace `any` with `unknown` + Zod/type guards or concrete domain interfaces.',
      0.9
    );
  }
  if (nonNullAssertions >= 6) {
    push(
      'maint-nonnull-overuse',
      'reliability',
      'polish',
      1,
      `Frequent non-null "!" assertions (${nonNullAssertions} occurrences)`,
      `${nonNullAssertions} TypeScript \`!\` assertions suppress undefined checks and risk runtime crashes.`,
      'Replace non-null assertions with optional chaining (`?.`) or explicit guards.',
      0.88
    );
  }

  return { findings, stats };
}
