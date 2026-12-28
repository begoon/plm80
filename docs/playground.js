// node_modules/asm8080/dist/asm8.js
var {readFileSync, writeFileSync, mkdirSync} = (() => ({}));

// node:path
function assertPath(path) {
  if (typeof path !== "string")
    throw TypeError("Path must be a string. Received " + JSON.stringify(path));
}
function normalizeStringPosix(path, allowAboveRoot) {
  var res = "", lastSegmentLength = 0, lastSlash = -1, dots = 0, code;
  for (var i = 0;i <= path.length; ++i) {
    if (i < path.length)
      code = path.charCodeAt(i);
    else if (code === 47)
      break;
    else
      code = 47;
    if (code === 47) {
      if (lastSlash === i - 1 || dots === 1)
        ;
      else if (lastSlash !== i - 1 && dots === 2) {
        if (res.length < 2 || lastSegmentLength !== 2 || res.charCodeAt(res.length - 1) !== 46 || res.charCodeAt(res.length - 2) !== 46) {
          if (res.length > 2) {
            var lastSlashIndex = res.lastIndexOf("/");
            if (lastSlashIndex !== res.length - 1) {
              if (lastSlashIndex === -1)
                res = "", lastSegmentLength = 0;
              else
                res = res.slice(0, lastSlashIndex), lastSegmentLength = res.length - 1 - res.lastIndexOf("/");
              lastSlash = i, dots = 0;
              continue;
            }
          } else if (res.length === 2 || res.length === 1) {
            res = "", lastSegmentLength = 0, lastSlash = i, dots = 0;
            continue;
          }
        }
        if (allowAboveRoot) {
          if (res.length > 0)
            res += "/..";
          else
            res = "..";
          lastSegmentLength = 2;
        }
      } else {
        if (res.length > 0)
          res += "/" + path.slice(lastSlash + 1, i);
        else
          res = path.slice(lastSlash + 1, i);
        lastSegmentLength = i - lastSlash - 1;
      }
      lastSlash = i, dots = 0;
    } else if (code === 46 && dots !== -1)
      ++dots;
    else
      dots = -1;
  }
  return res;
}
function _format(sep, pathObject) {
  var dir = pathObject.dir || pathObject.root, base = pathObject.base || (pathObject.name || "") + (pathObject.ext || "");
  if (!dir)
    return base;
  if (dir === pathObject.root)
    return dir + base;
  return dir + sep + base;
}
function resolve() {
  var resolvedPath = "", resolvedAbsolute = false, cwd;
  for (var i = arguments.length - 1;i >= -1 && !resolvedAbsolute; i--) {
    var path;
    if (i >= 0)
      path = arguments[i];
    else {
      if (cwd === undefined)
        cwd = process.cwd();
      path = cwd;
    }
    if (assertPath(path), path.length === 0)
      continue;
    resolvedPath = path + "/" + resolvedPath, resolvedAbsolute = path.charCodeAt(0) === 47;
  }
  if (resolvedPath = normalizeStringPosix(resolvedPath, !resolvedAbsolute), resolvedAbsolute)
    if (resolvedPath.length > 0)
      return "/" + resolvedPath;
    else
      return "/";
  else if (resolvedPath.length > 0)
    return resolvedPath;
  else
    return ".";
}
function normalize(path) {
  if (assertPath(path), path.length === 0)
    return ".";
  var isAbsolute = path.charCodeAt(0) === 47, trailingSeparator = path.charCodeAt(path.length - 1) === 47;
  if (path = normalizeStringPosix(path, !isAbsolute), path.length === 0 && !isAbsolute)
    path = ".";
  if (path.length > 0 && trailingSeparator)
    path += "/";
  if (isAbsolute)
    return "/" + path;
  return path;
}
function isAbsolute(path) {
  return assertPath(path), path.length > 0 && path.charCodeAt(0) === 47;
}
function join() {
  if (arguments.length === 0)
    return ".";
  var joined;
  for (var i = 0;i < arguments.length; ++i) {
    var arg = arguments[i];
    if (assertPath(arg), arg.length > 0)
      if (joined === undefined)
        joined = arg;
      else
        joined += "/" + arg;
  }
  if (joined === undefined)
    return ".";
  return normalize(joined);
}
function relative(from, to) {
  if (assertPath(from), assertPath(to), from === to)
    return "";
  if (from = resolve(from), to = resolve(to), from === to)
    return "";
  var fromStart = 1;
  for (;fromStart < from.length; ++fromStart)
    if (from.charCodeAt(fromStart) !== 47)
      break;
  var fromEnd = from.length, fromLen = fromEnd - fromStart, toStart = 1;
  for (;toStart < to.length; ++toStart)
    if (to.charCodeAt(toStart) !== 47)
      break;
  var toEnd = to.length, toLen = toEnd - toStart, length = fromLen < toLen ? fromLen : toLen, lastCommonSep = -1, i = 0;
  for (;i <= length; ++i) {
    if (i === length) {
      if (toLen > length) {
        if (to.charCodeAt(toStart + i) === 47)
          return to.slice(toStart + i + 1);
        else if (i === 0)
          return to.slice(toStart + i);
      } else if (fromLen > length) {
        if (from.charCodeAt(fromStart + i) === 47)
          lastCommonSep = i;
        else if (i === 0)
          lastCommonSep = 0;
      }
      break;
    }
    var fromCode = from.charCodeAt(fromStart + i), toCode = to.charCodeAt(toStart + i);
    if (fromCode !== toCode)
      break;
    else if (fromCode === 47)
      lastCommonSep = i;
  }
  var out = "";
  for (i = fromStart + lastCommonSep + 1;i <= fromEnd; ++i)
    if (i === fromEnd || from.charCodeAt(i) === 47)
      if (out.length === 0)
        out += "..";
      else
        out += "/..";
  if (out.length > 0)
    return out + to.slice(toStart + lastCommonSep);
  else {
    if (toStart += lastCommonSep, to.charCodeAt(toStart) === 47)
      ++toStart;
    return to.slice(toStart);
  }
}
function _makeLong(path) {
  return path;
}
function dirname(path) {
  if (assertPath(path), path.length === 0)
    return ".";
  var code = path.charCodeAt(0), hasRoot = code === 47, end = -1, matchedSlash = true;
  for (var i = path.length - 1;i >= 1; --i)
    if (code = path.charCodeAt(i), code === 47) {
      if (!matchedSlash) {
        end = i;
        break;
      }
    } else
      matchedSlash = false;
  if (end === -1)
    return hasRoot ? "/" : ".";
  if (hasRoot && end === 1)
    return "//";
  return path.slice(0, end);
}
function basename(path, ext) {
  if (ext !== undefined && typeof ext !== "string")
    throw TypeError('"ext" argument must be a string');
  assertPath(path);
  var start = 0, end = -1, matchedSlash = true, i;
  if (ext !== undefined && ext.length > 0 && ext.length <= path.length) {
    if (ext.length === path.length && ext === path)
      return "";
    var extIdx = ext.length - 1, firstNonSlashEnd = -1;
    for (i = path.length - 1;i >= 0; --i) {
      var code = path.charCodeAt(i);
      if (code === 47) {
        if (!matchedSlash) {
          start = i + 1;
          break;
        }
      } else {
        if (firstNonSlashEnd === -1)
          matchedSlash = false, firstNonSlashEnd = i + 1;
        if (extIdx >= 0)
          if (code === ext.charCodeAt(extIdx)) {
            if (--extIdx === -1)
              end = i;
          } else
            extIdx = -1, end = firstNonSlashEnd;
      }
    }
    if (start === end)
      end = firstNonSlashEnd;
    else if (end === -1)
      end = path.length;
    return path.slice(start, end);
  } else {
    for (i = path.length - 1;i >= 0; --i)
      if (path.charCodeAt(i) === 47) {
        if (!matchedSlash) {
          start = i + 1;
          break;
        }
      } else if (end === -1)
        matchedSlash = false, end = i + 1;
    if (end === -1)
      return "";
    return path.slice(start, end);
  }
}
function extname(path) {
  assertPath(path);
  var startDot = -1, startPart = 0, end = -1, matchedSlash = true, preDotState = 0;
  for (var i = path.length - 1;i >= 0; --i) {
    var code = path.charCodeAt(i);
    if (code === 47) {
      if (!matchedSlash) {
        startPart = i + 1;
        break;
      }
      continue;
    }
    if (end === -1)
      matchedSlash = false, end = i + 1;
    if (code === 46) {
      if (startDot === -1)
        startDot = i;
      else if (preDotState !== 1)
        preDotState = 1;
    } else if (startDot !== -1)
      preDotState = -1;
  }
  if (startDot === -1 || end === -1 || preDotState === 0 || preDotState === 1 && startDot === end - 1 && startDot === startPart + 1)
    return "";
  return path.slice(startDot, end);
}
function format(pathObject) {
  if (pathObject === null || typeof pathObject !== "object")
    throw TypeError('The "pathObject" argument must be of type Object. Received type ' + typeof pathObject);
  return _format("/", pathObject);
}
function parse(path) {
  assertPath(path);
  var ret = { root: "", dir: "", base: "", ext: "", name: "" };
  if (path.length === 0)
    return ret;
  var code = path.charCodeAt(0), isAbsolute = code === 47, start;
  if (isAbsolute)
    ret.root = "/", start = 1;
  else
    start = 0;
  var startDot = -1, startPart = 0, end = -1, matchedSlash = true, i = path.length - 1, preDotState = 0;
  for (;i >= start; --i) {
    if (code = path.charCodeAt(i), code === 47) {
      if (!matchedSlash) {
        startPart = i + 1;
        break;
      }
      continue;
    }
    if (end === -1)
      matchedSlash = false, end = i + 1;
    if (code === 46) {
      if (startDot === -1)
        startDot = i;
      else if (preDotState !== 1)
        preDotState = 1;
    } else if (startDot !== -1)
      preDotState = -1;
  }
  if (startDot === -1 || end === -1 || preDotState === 0 || preDotState === 1 && startDot === end - 1 && startDot === startPart + 1) {
    if (end !== -1)
      if (startPart === 0 && isAbsolute)
        ret.base = ret.name = path.slice(1, end);
      else
        ret.base = ret.name = path.slice(startPart, end);
  } else {
    if (startPart === 0 && isAbsolute)
      ret.name = path.slice(1, startDot), ret.base = path.slice(1, end);
    else
      ret.name = path.slice(startPart, startDot), ret.base = path.slice(startPart, end);
    ret.ext = path.slice(startDot, end);
  }
  if (startPart > 0)
    ret.dir = path.slice(0, startPart - 1);
  else if (isAbsolute)
    ret.dir = "/";
  return ret;
}
var sep = "/";
var delimiter = ":";
var posix = ((p) => (p.posix = p, p))({ resolve, normalize, isAbsolute, join, relative, _makeLong, dirname, basename, extname, format, parse, sep, delimiter, win32: null, posix: null });

// node_modules/asm8080/dist/asm8.js
class AsmError extends Error {
  line;
  column;
  source;
  constructor(message, line, source, column = 1) {
    super(message);
    this.name = "AsmError";
    this.line = line;
    this.source = source;
    this.column = column;
  }
}
function firstNonSpaceCol(s) {
  const m = s.match(/\S/);
  return m ? (m.index ?? 0) + 1 : 1;
}
var REG8 = {
  B: 0,
  C: 1,
  D: 2,
  E: 3,
  H: 4,
  L: 5,
  M: 6,
  A: 7
};
var REG_PAIR = {
  B: 0,
  D: 1,
  H: 2,
  SP: 3
};
var REG_PAIR_PUSH = {
  B: 0,
  D: 1,
  H: 2,
  PSW: 3
};
var IMPLIED = {
  NOP: 0,
  HLT: 118,
  RET: 201,
  XCHG: 235,
  EI: 251,
  DI: 243,
  CMA: 47,
  STC: 55,
  CMC: 63,
  DAA: 39,
  RLC: 7,
  RRC: 15,
  RAL: 23,
  RAR: 31,
  PCHL: 233,
  SPHL: 249,
  XTHL: 227,
  RNZ: 192,
  RZ: 200,
  RNC: 208,
  RC: 216,
  RPO: 224,
  RPE: 232,
  RP: 240,
  RM: 248
};
var ALU_REG = {
  ADD: 128,
  ADC: 136,
  SUB: 144,
  SBB: 152,
  ANA: 160,
  XRA: 168,
  ORA: 176,
  CMP: 184
};
var ALU_IMM = {
  ADI: 198,
  ACI: 206,
  SUI: 214,
  SBI: 222,
  ANI: 230,
  XRI: 238,
  ORI: 246,
  CPI: 254
};
var ADDR16 = {
  JMP: 195,
  JNZ: 194,
  JZ: 202,
  JNC: 210,
  JC: 218,
  JPO: 226,
  JPE: 234,
  JP: 242,
  JM: 250,
  CALL: 205,
  CNZ: 196,
  CZ: 204,
  CNC: 212,
  CC: 220,
  CPO: 228,
  CPE: 236,
  CP: 244,
  CM: 252,
  LDA: 58,
  STA: 50,
  LHLD: 42,
  SHLD: 34
};
var ALL_MNEMONICS = new Set([
  ...Object.keys(IMPLIED),
  ...Object.keys(ALU_REG),
  ...Object.keys(ALU_IMM),
  ...Object.keys(ADDR16),
  "MOV",
  "MVI",
  "INR",
  "DCR",
  "LXI",
  "DAD",
  "INX",
  "DCX",
  "PUSH",
  "POP",
  "LDAX",
  "STAX",
  "IN",
  "OUT",
  "RST",
  "DB",
  "DW",
  "DS",
  "ORG",
  "SECTION",
  "END",
  "EQU"
]);
var MAX_STATEMENTS_PER_LINE = 10;
function splitStatements(line) {
  const src = stripComment(line);
  const out = [];
  let start = 0;
  let inQ = false;
  let qc = "";
  for (let i = 0;i + 2 < src.length; i++) {
    const c = src[i];
    if (inQ) {
      if (c === qc)
        inQ = false;
      continue;
    }
    if (c === '"' || c === "'") {
      inQ = true;
      qc = c;
      continue;
    }
    if (c !== " " || src[i + 1] !== "/" || src[i + 2] !== " ")
      continue;
    let j = i + 3;
    while (j < src.length && src[j] === " ")
      j++;
    let tokStart = j;
    if (src[j] === ".")
      j++;
    let tokEnd = j;
    while (tokEnd < src.length && /\w/.test(src[tokEnd]))
      tokEnd++;
    if (tokEnd === j)
      continue;
    let tok = src.slice(tokStart, tokEnd).toUpperCase();
    if (tok.startsWith("."))
      tok = tok.slice(1);
    if (!ALL_MNEMONICS.has(tok))
      continue;
    out.push(src.slice(start, i));
    start = i + 2;
    i += 2;
  }
  out.push(src.slice(start));
  if (out.length > MAX_STATEMENTS_PER_LINE) {
    throw new Error(`too many statements on one line (max ${MAX_STATEMENTS_PER_LINE})`);
  }
  return out;
}
function instrSize(m) {
  if (m in IMPLIED)
    return 1;
  if (m in ALU_REG)
    return 1;
  if (m === "MOV" || m === "INR" || m === "DCR")
    return 1;
  if (m === "PUSH" || m === "POP")
    return 1;
  if (m === "DAD" || m === "INX" || m === "DCX")
    return 1;
  if (m === "LDAX" || m === "STAX")
    return 1;
  if (m === "RST")
    return 1;
  if (m === "MVI")
    return 2;
  if (m in ALU_IMM)
    return 2;
  if (m === "IN" || m === "OUT")
    return 2;
  if (m === "LXI")
    return 3;
  if (m in ADDR16)
    return 3;
  throw new Error(`unknown mnemonic: ${m}`);
}
function stripComment(line) {
  let inQ = false;
  let qc = "";
  for (let i = 0;i < line.length; i++) {
    const c = line[i];
    if (inQ) {
      if (c === qc)
        inQ = false;
    } else if (c === '"' || c === "'") {
      inQ = true;
      qc = c;
    } else if (c === ";")
      return line.slice(0, i);
  }
  return line;
}
function splitOperands(s) {
  const r = [];
  let current = "";
  let inQ = false;
  let qc = "";
  for (const c of s) {
    if (inQ) {
      current += c;
      if (c === qc)
        inQ = false;
    } else if (c === '"' || c === "'") {
      inQ = true;
      qc = c;
      current += c;
    } else if (c === ",") {
      r.push(current.trim());
      current = "";
    } else
      current += c;
  }
  if (current.trim())
    r.push(current.trim());
  return r;
}
var DIRECTIVES = new Set(["ORG", "SECTION", "END", "DB", "DW", "DS", "EQU"]);
function stripDirectiveDot(s) {
  if (s.startsWith(".") && DIRECTIVES.has(s.slice(1).toUpperCase())) {
    return s.slice(1);
  }
  return s;
}
function parseLine(line) {
  let s = stripComment(line).trim();
  if (!s)
    return { operands: [] };
  let label;
  const ci = s.indexOf(":");
  if (ci > 0 && /^[A-Za-z_]\w*$/.test(s.slice(0, ci).trim())) {
    label = s.slice(0, ci).trim();
    s = s.slice(ci + 1).trim();
  }
  if (!s)
    return { label, operands: [] };
  const si = s.search(/\s/);
  const first = si < 0 ? s : s.slice(0, si);
  const rest = si < 0 ? "" : s.slice(si).trim();
  if (!label && rest) {
    const parts = rest.split(/\s+/);
    if (stripDirectiveDot(parts[0]).toUpperCase() === "EQU") {
      return {
        label: first,
        mnemonic: "EQU",
        operands: [parts.slice(1).join(" ")],
        isEqu: true
      };
    }
  }
  return {
    label,
    mnemonic: stripDirectiveDot(first),
    operands: rest ? splitOperands(rest) : []
  };
}
function tokenizeExpr(expr) {
  const tokens = [];
  let i = 0;
  while (i < expr.length) {
    let c = expr[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === "'" && i + 2 < expr.length && expr[i + 2] === "'") {
      tokens.push({ kind: "num", val: expr.charCodeAt(i + 1) });
      i += 3;
      continue;
    }
    if (/[0-9]/.test(c)) {
      let j = i;
      while (j < expr.length && /[0-9A-Fa-f]/.test(expr[j]))
        j++;
      if (j < expr.length && /[hH]/.test(expr[j])) {
        tokens.push({ kind: "num", val: parseInt(expr.slice(i, j), 16) });
        j++;
      } else {
        tokens.push({ kind: "num", val: parseInt(expr.slice(i, j), 10) });
      }
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < expr.length && /\w/.test(expr[j]))
        j++;
      tokens.push({ kind: "id", val: expr.slice(i, j) });
      i = j;
      continue;
    }
    if (c === "<" && expr[i + 1] === "<") {
      tokens.push({ kind: "op", val: "<<" });
      i += 2;
      continue;
    }
    if (c === ">" && expr[i + 1] === ">") {
      tokens.push({ kind: "op", val: ">>" });
      i += 2;
      continue;
    }
    if ("+-*/%&|^~()".includes(c)) {
      tokens.push({ kind: "op", val: c });
      i++;
      continue;
    }
    throw new Error(`unexpected character in expression: '${c}'`);
  }
  return tokens;
}
function evalExpr(expr, symbols) {
  const tokens = tokenizeExpr(expr);
  let pos = 0;
  function peek() {
    return tokens[pos];
  }
  function next() {
    return tokens[pos++];
  }
  function isOp(val) {
    const t = peek();
    return t !== undefined && t.kind === "op" && t.val === val;
  }
  function atom() {
    const t = peek();
    if (!t)
      throw new Error("unexpected end of expression");
    if (t.kind === "num") {
      next();
      return t.val;
    }
    if (t.kind === "id") {
      next();
      const k = t.val.toUpperCase();
      if (k === "LOW" || k === "HIGH") {
        if (!isOp("("))
          throw new Error(`${k} requires parentheses`);
        next();
        const v = parseOr();
        if (!isOp(")"))
          throw new Error("expected ')'");
        next();
        return k === "LOW" ? v & 255 : v >> 8 & 255;
      }
      if (symbols.has(k))
        return symbols.get(k);
      throw new Error(`unknown symbol: ${t.val}`);
    }
    if (t.kind === "op" && t.val === "(") {
      next();
      const v = parseOr();
      if (!isOp(")"))
        throw new Error("expected ')'");
      next();
      return v;
    }
    throw new Error(`unexpected token: ${t.val}`);
  }
  function unary() {
    if (isOp("-")) {
      next();
      return -unary() & 65535;
    }
    if (isOp("+")) {
      next();
      return unary();
    }
    if (isOp("~")) {
      next();
      return ~unary() & 65535;
    }
    return atom();
  }
  function multiplicative() {
    let v = unary();
    while (isOp("*") || isOp("/") || isOp("%")) {
      const op = next().val;
      let r = unary();
      if (op === "*")
        v = v * r & 65535;
      else if (op === "/")
        v = Math.trunc(v / r) & 65535;
      else
        v = v % r & 65535;
    }
    return v;
  }
  function additive() {
    let v = multiplicative();
    while (isOp("+") || isOp("-")) {
      const op = next().val;
      let r = multiplicative();
      v = op === "+" ? v + r & 65535 : v - r & 65535;
    }
    return v;
  }
  function shift() {
    let v = additive();
    while (isOp("<<") || isOp(">>")) {
      const op = next().val;
      let r = additive();
      v = op === "<<" ? v << r & 65535 : v >>> r & 65535;
    }
    return v;
  }
  function parseAnd() {
    let v = shift();
    while (isOp("&")) {
      next();
      v = v & shift();
    }
    return v;
  }
  function parseXor() {
    let v = parseAnd();
    while (isOp("^")) {
      next();
      v = (v ^ parseAnd()) & 65535;
    }
    return v;
  }
  function parseOr() {
    let v = parseXor();
    while (isOp("|")) {
      next();
      v = (v | parseXor()) & 65535;
    }
    return v;
  }
  const result = parseOr();
  if (pos < tokens.length)
    throw new Error(`unexpected token: ${tokens[pos].val}`);
  return result;
}
function encode(m, ops, symbols) {
  if (m in IMPLIED)
    return [IMPLIED[m]];
  if (m in ALU_REG)
    return [ALU_REG[m] | REG8[ops[0].toUpperCase()]];
  if (m in ALU_IMM)
    return [ALU_IMM[m], evalExpr(ops[0], symbols) & 255];
  if (m in ADDR16) {
    const v = evalExpr(ops[0], symbols);
    return [ADDR16[m], v & 255, v >> 8 & 255];
  }
  if (m === "MOV")
    return [
      64 | REG8[ops[0].toUpperCase()] << 3 | REG8[ops[1].toUpperCase()]
    ];
  if (m === "MVI") {
    const v = evalExpr(ops[1], symbols);
    return [6 | REG8[ops[0].toUpperCase()] << 3, v & 255];
  }
  if (m === "INR")
    return [4 | REG8[ops[0].toUpperCase()] << 3];
  if (m === "DCR")
    return [5 | REG8[ops[0].toUpperCase()] << 3];
  if (m === "LXI") {
    const v = evalExpr(ops[1], symbols);
    return [
      1 | REG_PAIR[ops[0].toUpperCase()] << 4,
      v & 255,
      v >> 8 & 255
    ];
  }
  if (m === "DAD")
    return [9 | REG_PAIR[ops[0].toUpperCase()] << 4];
  if (m === "INX")
    return [3 | REG_PAIR[ops[0].toUpperCase()] << 4];
  if (m === "DCX")
    return [11 | REG_PAIR[ops[0].toUpperCase()] << 4];
  if (m === "PUSH")
    return [197 | REG_PAIR_PUSH[ops[0].toUpperCase()] << 4];
  if (m === "POP")
    return [193 | REG_PAIR_PUSH[ops[0].toUpperCase()] << 4];
  if (m === "LDAX")
    return [10 | REG_PAIR[ops[0].toUpperCase()] << 4];
  if (m === "STAX")
    return [2 | REG_PAIR[ops[0].toUpperCase()] << 4];
  if (m === "IN")
    return [219, evalExpr(ops[0], symbols) & 255];
  if (m === "OUT")
    return [211, evalExpr(ops[0], symbols) & 255];
  if (m === "RST") {
    const n = evalExpr(ops[0], symbols);
    return [199 | n << 3];
  }
  throw new Error(`cannot encode: ${m} ${ops.join(", ")}`);
}
function dbBytes(operands, symbols) {
  const out = [];
  for (const op of operands) {
    if (op.startsWith('"') && op.endsWith('"') || op.startsWith("'") && op.endsWith("'")) {
      for (const ch of op.slice(1, -1))
        out.push(ch.charCodeAt(0));
    } else {
      out.push(evalExpr(op, symbols) & 255);
    }
  }
  return out;
}
function dwBytes(operands, symbols) {
  const out = [];
  for (const op of operands) {
    const v = evalExpr(op, symbols) & 65535;
    out.push(v & 255, v >> 8 & 255);
  }
  return out;
}
function parseDs(operands) {
  if (operands.length !== 1)
    throw new Error("DS takes one operand: count [(fill)]");
  const m = operands[0].match(/^(.+?)\s+\((.+)\)\s*$/);
  if (m)
    return { count: m[1], fill: m[2] };
  return { count: operands[0], fill: "0" };
}
function dsBytes(operands, symbols) {
  const { count, fill } = parseDs(operands);
  const n = evalExpr(count, symbols);
  const f = evalExpr(fill, symbols) & 255;
  return new Array(n).fill(f);
}
function countDs(operands, symbols) {
  const { count } = parseDs(operands);
  return evalExpr(count, symbols);
}
function countDb(operands) {
  let n = 0;
  for (const op of operands) {
    if (op.startsWith('"') && op.endsWith('"') || op.startsWith("'") && op.endsWith("'"))
      n += op.length - 2;
    else
      n++;
  }
  return n;
}
function asm(source) {
  const lines = source.split(`
`);
  const symbols = new Map;
  let pc = 0;
  let ended = false;
  for (let idx = 0;idx < lines.length && !ended; idx++) {
    const line = lines[idx];
    try {
      for (const stmt of splitStatements(line)) {
        const parts = parseLine(stmt);
        if (parts.label) {
          if (parts.isEqu) {
            symbols.set(parts.label.toUpperCase(), evalExpr(parts.operands[0], symbols));
            continue;
          }
          symbols.set(parts.label.toUpperCase(), pc);
        }
        if (!parts.mnemonic)
          continue;
        const m = parts.mnemonic.toUpperCase();
        if (m === "EQU")
          continue;
        if (m === "ORG") {
          pc = evalExpr(parts.operands[0], symbols);
          continue;
        }
        if (m === "SECTION")
          continue;
        if (m === "END") {
          ended = true;
          break;
        }
        if (m === "DB") {
          pc += countDb(parts.operands);
          continue;
        }
        if (m === "DW") {
          pc += parts.operands.length * 2;
          continue;
        }
        if (m === "DS") {
          pc += countDs(parts.operands, symbols);
          continue;
        }
        pc += instrSize(m);
      }
    } catch (e) {
      if (e instanceof AsmError)
        throw e;
      throw new AsmError(e.message, idx + 1, line, firstNonSpaceCol(line));
    }
  }
  const sections = [];
  let current = null;
  const sectionNames = new Set;
  let endedPass2 = false;
  for (let idx = 0;idx < lines.length && !endedPass2; idx++) {
    const line = lines[idx];
    try {
      for (const stmt of splitStatements(line)) {
        const parts = parseLine(stmt);
        if (parts.isEqu || !parts.mnemonic)
          continue;
        const m = parts.mnemonic.toUpperCase();
        if (m === "EQU")
          continue;
        if (m === "ORG") {
          if (current && current.data.length) {
            current.end = current.start + current.data.length - 1;
            sections.push(current);
          }
          const addr = evalExpr(parts.operands[0], symbols);
          current = { start: addr, end: addr, data: [] };
          continue;
        }
        if (m === "SECTION") {
          if (!current)
            throw new Error("SECTION before ORG");
          const name = parts.operands[0];
          if (!name)
            throw new Error("SECTION requires a name");
          if (sectionNames.has(name.toUpperCase()))
            throw new Error(`duplicate section name: ${name}`);
          sectionNames.add(name.toUpperCase());
          current.name = name;
          continue;
        }
        if (m === "END") {
          endedPass2 = true;
          break;
        }
        if (!current)
          throw new Error("code before ORG");
        const bytes = m === "DB" ? dbBytes(parts.operands, symbols) : m === "DW" ? dwBytes(parts.operands, symbols) : m === "DS" ? dsBytes(parts.operands, symbols) : encode(m, parts.operands, symbols);
        current.data.push(...bytes);
      }
    } catch (e) {
      if (e instanceof AsmError)
        throw e;
      throw new AsmError(e.message, idx + 1, line, firstNonSpaceCol(line));
    }
  }
  if (current && current.data.length) {
    current.end = current.start + current.data.length - 1;
    sections.push(current);
  }
  return sections;
}
if (false) {}

// src/token.ts
function where(pos) {
  return `${pos.file === undefined ? "" : `${pos.file}:`}${pos.line}:${pos.col}`;
}
var KEYWORDS = [
  "DECLARE",
  "PROCEDURE",
  "END",
  "IF",
  "THEN",
  "ELSE",
  "DO",
  "WHILE",
  "CASE",
  "CALL",
  "RETURN",
  "GO",
  "TO",
  "GOTO",
  "BYTE",
  "WORD",
  "ADDRESS",
  "LABEL",
  "BASED",
  "AT",
  "DATA",
  "INITIAL",
  "LITERALLY",
  "PUBLIC",
  "EXTERNAL",
  "REENTRANT",
  "INTERRUPT",
  "AND",
  "OR",
  "XOR",
  "NOT",
  "MOD",
  "PLUS",
  "MINUS",
  "HIGH",
  "LOW",
  "STRUCTURE",
  "HALT",
  "ENABLE",
  "DISABLE",
  "REGS",
  "BY",
  "SHR",
  "SHL",
  "ROR",
  "ROL"
];

// src/controls.ts
class ControlError extends Error {
  pos;
  constructor(message, pos) {
    super(`${where(pos)}: ${message}`);
    this.pos = pos;
  }
}
var TRUE = 255;
function readControls(line) {
  const found = [];
  const next = /\s*([A-Za-z][\w$]*)\s*/y;
  for (let at = 0;; ) {
    next.lastIndex = at;
    const m = next.exec(line);
    if (!m)
      return found;
    const name = m[1].toUpperCase();
    at = next.lastIndex;
    if (name === "IF" || name === "ELSEIF") {
      found.push({ name, args: line.slice(at) });
      return found;
    }
    let args = "";
    if (line[at] === "(") {
      const start = at;
      for (let depth = 0, quoted = false;at < line.length; at++) {
        if (line[at] === "'")
          quoted = !quoted;
        if (quoted)
          continue;
        if (line[at] === "(")
          depth++;
        if (line[at] === ")" && --depth === 0)
          break;
      }
      args = line.slice(start + 1, at);
      at++;
    } else if (line[at] === "=") {
      const value = /=\s*\S*/y;
      value.lastIndex = at;
      args = value.exec(line)[0];
      at = value.lastIndex;
    }
    found.push({ name, args });
  }
}

class Switches {
  values = new Map;
  constructor(initial = {}) {
    for (const [name, value] of Object.entries(initial))
      this.values.set(plain(name), value);
  }
  set(args, pos) {
    for (const part of args.split(",")) {
      const m = /^\s*([A-Za-z][\w$]*)\s*(?:=\s*(\w+)\s*)?$/.exec(part);
      const value = m?.[2] === undefined ? TRUE : toNumber(m[2]);
      if (!m || value === null)
        throw new ControlError(`expected $SET (NAME) or $SET (NAME = number)`, pos);
      this.values.set(plain(m[1]), value);
    }
  }
  reset(args) {
    for (const name of args.split(","))
      this.values.set(plain(name.trim()), 0);
  }
  test(text, pos) {
    const toks = text.replace(/\/\*.*?\*\//g, " ").match(/[\w$]+|<>|<=|>=|\S/g) ?? [];
    let i = 0;
    const fail = () => {
      throw new ControlError(`cannot understand the condition '${text.trim()}'`, pos);
    };
    const word = (w) => {
      if (toks[i]?.toUpperCase() !== w)
        return false;
      i++;
      return true;
    };
    const term = () => {
      if (word("(")) {
        const v = or();
        if (!word(")"))
          fail();
        return v;
      }
      const t = toks[i++];
      if (t === undefined)
        return fail();
      if (/^\d/.test(t))
        return toNumber(t) ?? fail();
      return /^[A-Za-z]/.test(t) ? this.values.get(plain(t)) ?? 0 : fail();
    };
    const relation = () => {
      const a = term();
      for (const [op, holds] of RELATIONS)
        if (word(op))
          return holds(a, term()) ? TRUE : 0;
      return a;
    };
    const not = () => word("NOT") ? ~not() & 65535 : relation();
    const and = () => {
      let v = not();
      while (word("AND"))
        v &= not();
      return v;
    };
    const or = () => {
      let v = and();
      for (;; ) {
        if (word("OR"))
          v |= and();
        else if (word("XOR"))
          v ^= and();
        else
          return v;
      }
    };
    const value = or();
    if (i < toks.length)
      fail();
    return (value & 1) === 1;
  }
}
var RELATIONS = [
  ["=", (a, b) => a === b],
  ["<>", (a, b) => a !== b],
  ["<=", (a, b) => a <= b],
  [">=", (a, b) => a >= b],
  ["<", (a, b) => a < b],
  [">", (a, b) => a > b]
];
function plain(name) {
  return name.replaceAll("$", "").toUpperCase();
}
function toNumber(text) {
  const hex = /^(\d[\da-f]*)h$/i.exec(text);
  if (hex)
    return parseInt(hex[1], 16);
  return /^\d+$/.test(text) ? parseInt(text, 10) : null;
}
function withoutDrive(name) {
  return name.trim().replace(/^:\w+:/, "");
}

// src/lexer.ts
var KEYWORD_SET = new Set(KEYWORDS);
var MAX_INCLUDES = 20;
function tokenize(source, opts = {}) {
  return scan(source, { opts, switches: new Switches(opts.set), openers: new Set }, opts.file === undefined ? [] : [opts.file]);
}
function tokenizeText(source) {
  return scan(source, null, []);
}
function opensComment(text) {
  return text.replace(/'[^']*'|\/\*[^]*?\*\//g, " ").includes("/*");
}
function scan(source, controls, files) {
  const file = files.at(-1);
  const tokens = [];
  let i = 0;
  let line = 1;
  let col = 1;
  const here = () => ({ line, col, offset: i, ...file !== undefined ? { file } : {} });
  const advance = (n = 1) => {
    for (let k = 0;k < n; k++) {
      if (source[i] === `
`) {
        line++;
        col = 1;
      } else
        col++;
      i++;
    }
  };
  const skipComment = () => {
    while (i < source.length && !(source[i] === "*" && source[i + 1] === "/"))
      advance();
    if (i < source.length)
      advance(2);
  };
  const branches = [];
  const skipLine = () => {
    const end = source.indexOf(`
`, i), text = source.slice(i, end < 0 ? source.length : end);
    advance(text.length);
    return text;
  };
  const control = ({ name, args }, pos) => {
    const { opts, switches } = controls, now = branches.at(-1);
    const reading = branches.every((b) => b.read), around = branches.slice(0, -1).every((b) => b.read);
    const needIf = () => {
      if (!now)
        throw new ControlError(`$${name} without $IF`, pos);
      return now;
    };
    switch (name) {
      case "IF": {
        const read = reading && switches.test(args, pos);
        branches.push({ read, taken: read, pos });
        return;
      }
      case "ELSEIF":
      case "ELSE": {
        const b = needIf();
        b.read = around && !b.taken && (name === "ELSE" || switches.test(args, pos));
        b.taken ||= b.read;
        return;
      }
      case "ENDIF":
        needIf();
        branches.pop();
        return;
    }
    if (!reading)
      return;
    if (name === "SET")
      switches.set(args, pos);
    if (name === "RESET")
      switches.reset(args);
    if (name === "INCLUDE") {
      const wanted = withoutDrive(args), found = opts.include?.(wanted, file);
      if (!found)
        throw new ControlError(`cannot find the $INCLUDE file '${wanted}'`, pos);
      if (files.length >= MAX_INCLUDES)
        throw new ControlError(`too many files including each other`, pos);
      const inner = scan(found.text, controls, [...files, found.name]);
      inner.pop();
      for (const t of inner)
        tokens.push(t);
    }
  };
  while (i < source.length) {
    const c = source[i];
    if (controls && c === "$" && col === 1) {
      const pos = here();
      for (const each of readControls(skipLine().split("\x1A")[0].slice(1)))
        control(each, pos);
      continue;
    }
    if (branches.some((b) => !b.read)) {
      if (skipLine().includes("\x1A"))
        break;
      advance();
      continue;
    }
    if (c === "\x1A")
      break;
    if (c === " " || c === "\t" || c === "\r" || c === `
`) {
      advance();
      continue;
    }
    if (c === "/" && source[i + 1] === "*") {
      advance(2);
      skipComment();
      continue;
    }
    const start = here();
    if (isAlpha(c)) {
      let j = i;
      while (j < source.length && isIdent(source[j]))
        j++;
      const text = source.slice(i, j).replaceAll("$", "").toUpperCase();
      advance(j - i);
      if (KEYWORD_SET.has(text)) {
        tokens.push({ kind: "kw", text, keyword: text, pos: start });
      } else {
        tokens.push({ kind: "ident", text, pos: start });
        if (controls?.openers.has(text))
          skipComment();
      }
      continue;
    }
    if (isDigit(c)) {
      let j = i;
      while (j < source.length && (isHexDigit(source[j]) || source[j] === "$"))
        j++;
      let base = 10;
      let digEnd = j;
      let end = j;
      const next = source[j]?.toUpperCase();
      if (next === "H") {
        base = 16;
        end = j + 1;
      } else if (next === "O" || next === "Q") {
        base = 8;
        end = j + 1;
      } else {
        const last = source[j - 1].toUpperCase();
        if (last === "B") {
          base = 2;
          digEnd = j - 1;
        } else if (last === "D") {
          base = 10;
          digEnd = j - 1;
        }
      }
      const digits = source.slice(i, digEnd).replaceAll("$", "").toUpperCase();
      const valid = digits !== "" && [...digits].every((c) => parseInt(c, 16) < base);
      const value = valid ? parseInt(digits, base) : NaN;
      const text = source.slice(i, end);
      advance(end - i);
      tokens.push({ kind: "number", text, value, pos: start });
      continue;
    }
    if (c === "'") {
      advance();
      let text = "";
      while (i < source.length) {
        if (source[i] === "'") {
          if (source[i + 1] === "'") {
            text += "'";
            advance(2);
            continue;
          }
          advance();
          break;
        }
        text += source[i];
        advance();
      }
      const [name, word] = tokens.slice(-2);
      if (controls && name?.kind === "ident" && (word?.kind === "ident" || word?.keyword === "LITERALLY") && opensComment(text)) {
        controls.openers.add(name.text);
      }
      tokens.push({ kind: "string", text, pos: start });
      continue;
    }
    const two = source.slice(i, i + 2);
    if (two === ":=" || two === "<>" || two === "<=" || two === ">=") {
      advance(2);
      tokens.push({ kind: "punct", text: two, pos: start });
      continue;
    }
    advance();
    tokens.push({ kind: "punct", text: c, pos: start });
  }
  const open = branches.at(-1);
  if (open)
    throw new ControlError(`$IF without $ENDIF`, open.pos);
  tokens.push({ kind: "eof", text: "", pos: here() });
  return tokens;
}
function isAlpha(c) {
  return c >= "A" && c <= "Z" || c >= "a" && c <= "z" || c === "_";
}
function isDigit(c) {
  return c >= "0" && c <= "9";
}
function isHexDigit(c) {
  return isDigit(c) || c >= "A" && c <= "F" || c >= "a" && c <= "f";
}
function isIdent(c) {
  return isAlpha(c) || isDigit(c) || c === "$";
}

// src/preprocess.ts
function preprocess(tokens) {
  let macros = new Map;
  const around = [];
  const out = [];
  const block = (t) => {
    if (isKw(t, "DO") || isKw(t, "PROCEDURE")) {
      around.push(macros);
      macros = new Map(macros);
    }
    if (isKw(t, "END"))
      macros = around.pop() ?? macros;
  };
  let inDeclare = false, lead = null, written = 0, depth = 0;
  for (let i = 0;i < tokens.length; i++) {
    const expanded = expand(tokens[i], macros, new Set);
    if (!inDeclare) {
      const last = expanded.at(-1);
      expanded.forEach(block);
      if (!isKw(last, "DECLARE")) {
        out.push(...expanded);
        continue;
      }
      out.push(...expanded.slice(0, -1));
      inDeclare = true;
      lead = last;
      written = depth = 0;
      continue;
    }
    if (lead && isName(tokens[i]) && tokens[i + 2]?.kind === "string" && isEnd(tokens[i + 3])) {
      const word = expand(tokens[i + 1], macros, new Set);
      if (word.length === 1 && isKw(word[0], "LITERALLY")) {
        const body = tokenizeText(tokens[i + 2].text);
        body.pop();
        macros.set(tokens[i].text, body);
        i += 3;
        if (tokens[i].text === ";") {
          if (written > 0)
            out.push(tokens[i]);
          inDeclare = false;
        }
        continue;
      }
    }
    if (lead) {
      out.push(lead);
      lead = null;
      written++;
    }
    for (const t of expanded) {
      if (t.kind === "punct" && t.text === "(")
        depth++;
      if (t.kind === "punct" && t.text === ")")
        depth--;
      if (inDeclare && depth === 0 && isEnd(t)) {
        if (t.text === ",") {
          lead = t;
          continue;
        }
        inDeclare = false;
      }
      if (lead) {
        out.push(lead);
        lead = null;
        written++;
      }
      out.push(t);
    }
  }
  return out;
}
function isKw(t, keyword) {
  return t?.kind === "kw" && t.keyword === keyword;
}
function isName(t) {
  return t.kind === "ident" || isKw(t, "WORD");
}
function isEnd(t) {
  return t?.kind === "punct" && (t.text === "," || t.text === ";");
}
function expand(tok, macros, seen) {
  if (!isName(tok) || !macros.has(tok.text) || seen.has(tok.text)) {
    return [tok];
  }
  const next = new Set(seen).add(tok.text);
  return macros.get(tok.text).flatMap((t) => expand({ ...t, pos: tok.pos }, macros, next));
}

// src/ast.ts
function* nodes(x, enterProcs = true) {
  if (typeof x !== "object" || x === null)
    return;
  if (!enterProcs && x.kind === "proc")
    return;
  if (!Array.isArray(x) && typeof x.kind === "string")
    yield x;
  for (const [key, value] of Object.entries(x))
    if (key !== "pos")
      yield* nodes(value, enterProcs);
}
function ownNodes(x) {
  return nodes(x, false);
}
function isFrameVar(d) {
  return d.at === undefined && d.based === undefined && !d.data && d.linkage !== "external";
}
function isElsewhere(p) {
  return p.at !== undefined || p.linkage === "external";
}
function isLibrary(p) {
  return p.items.every((it) => it.kind === "decl" || it.kind === "proc" || it.kind === "label" && it.linkage !== undefined || it.kind === "do" && it.module === true);
}

// src/parser.ts
class ParseError extends Error {
  pos;
  constructor(message, pos) {
    super(`${where(pos)}: ${message}`);
    this.pos = pos;
  }
}
function parse2(tokens) {
  const p = new Parser(tokens);
  return p.program();
}

class Parser {
  toks;
  i = 0;
  label;
  constructor(toks) {
    this.toks = toks;
  }
  peek(offset = 0) {
    return this.toks[this.i + offset] ?? this.toks[this.toks.length - 1];
  }
  at() {
    return this.peek();
  }
  eof() {
    return this.at().kind === "eof";
  }
  isKw(kw, offset = 0) {
    const t = this.peek(offset);
    return t.kind === "kw" && t.keyword === kw;
  }
  isPunct(s, offset = 0) {
    const t = this.peek(offset);
    return t.kind === "punct" && t.text === s;
  }
  eatKw(kw) {
    const t = this.at();
    if (!this.isKw(kw))
      throw new ParseError(`expected ${kw}, got '${t.text}'`, t.pos);
    this.i++;
    return t;
  }
  eatPunct(s) {
    const t = this.at();
    if (!this.isPunct(s))
      throw new ParseError(`expected '${s}', got '${t.text}'`, t.pos);
    this.i++;
    return t;
  }
  isName(t) {
    return t.kind === "ident" || t.kind === "kw" && (t.text === "WORD" || this.isBuiltin(t.text));
  }
  eatIdent() {
    const t = this.at();
    if (!this.isName(t))
      throw new ParseError(`expected identifier, got '${t.text}'`, t.pos);
    this.i++;
    return t;
  }
  numValue(t) {
    const v = t.value;
    if (v === undefined || Number.isNaN(v))
      throw new ParseError(`malformed number '${t.text}'`, t.pos);
    if (v > 65535)
      throw new ParseError(`number '${t.text}' does not fit in 16 bits`, t.pos);
    return v;
  }
  program() {
    const pos = this.at().pos;
    const items = [];
    let origin;
    while (!this.eof() && !this.atEndMark()) {
      const t = this.at();
      if (t.kind === "number" && this.isPunct(":", 1)) {
        if (origin !== undefined || items.some((it) => it.kind !== "decl")) {
          throw new ParseError(`the origin '${t.text}:' must come before the first procedure and statement`, t.pos);
        }
        origin = this.numValue(t);
        this.i += 2;
      } else
        this.collectItem(items);
    }
    return { kind: "program", items: moduleBody(items), pos, ...origin !== undefined ? { origin } : {} };
  }
  atEndMark() {
    const next = this.peek(1);
    return this.at().kind === "ident" && this.at().text === "EOF" && !(next.kind === "punct" && [":", "=", ",", "(", "."].includes(next.text));
  }
  collectItem(out) {
    if (this.isKw("DECLARE")) {
      this.declarations(out);
      return;
    }
    if (this.peek().kind === "ident" && this.isPunct(":", 1) && this.isKw("PROCEDURE", 2)) {
      out.push(this.procedure());
      return;
    }
    out.push(this.statement());
  }
  procedure() {
    const nameTok = this.eatIdent();
    this.eatPunct(":");
    const procKw = this.eatKw("PROCEDURE");
    const params = [];
    if (this.isPunct("(")) {
      this.eatPunct("(");
      if (!this.isPunct(")")) {
        params.push(this.eatIdent().text);
        while (this.isPunct(",")) {
          this.eatPunct(",");
          params.push(this.eatIdent().text);
        }
      }
      this.eatPunct(")");
    }
    let returnType;
    if (this.isKw("BYTE")) {
      this.eatKw("BYTE");
      returnType = "byte";
    } else if (this.isKw("WORD")) {
      this.eatKw("WORD");
      returnType = "word";
    } else if (this.isKw("ADDRESS")) {
      this.eatKw("ADDRESS");
      returnType = "address";
    }
    let at;
    let regs;
    let interrupt;
    let reentrant = false;
    let linkage;
    while (this.isKw("AT") || this.isKw("REGS") || this.isKw("INTERRUPT") || this.isKw("REENTRANT") || this.atLinkage()) {
      if (this.atLinkage())
        linkage = this.linkage(linkage);
      else if (this.isKw("REENTRANT")) {
        this.eatKw("REENTRANT");
        reentrant = true;
      } else if (this.isKw("INTERRUPT")) {
        const kw = this.eatKw("INTERRUPT");
        if (interrupt !== undefined)
          throw new ParseError(`duplicate INTERRUPT`, kw.pos);
        const t = this.at();
        if (t.kind !== "number")
          throw new ParseError(`expected an interrupt number, 0 to 7`, t.pos);
        this.i++;
        interrupt = this.numValue(t);
        if (interrupt > 7)
          throw new ParseError(`interrupt number must be 0 to 7, got ${interrupt}`, t.pos);
      } else if (this.isKw("AT")) {
        if (at !== undefined)
          throw new ParseError(`duplicate AT`, this.at().pos);
        this.eatKw("AT");
        at = this.parseAtAddress();
      } else {
        if (regs !== undefined)
          throw new ParseError(`duplicate REGS`, this.at().pos);
        this.eatKw("REGS");
        regs = this.parseRegList(procKw.pos);
      }
    }
    this.eatPunct(";");
    const body = [];
    while (!this.isKw("END")) {
      if (this.eof())
        throw new ParseError(`unterminated PROCEDURE ${nameTok.text}`, procKw.pos);
      this.collectItem(body);
    }
    this.eatKw("END");
    if (this.peek().kind === "ident") {
      const endName = this.eatIdent();
      if (endName.text !== nameTok.text) {
        throw new ParseError(`END ${endName.text} does not match PROCEDURE ${nameTok.text}`, endName.pos);
      }
    }
    this.eatPunct(";");
    const external = linkage === "external";
    if (at !== undefined || external) {
      for (const item of body) {
        if (item.kind !== "decl") {
          throw new ParseError(`PROCEDURE ${nameTok.text} ${external ? "EXTERNAL" : "AT(...)"} must have no statements; body may only DECLARE its parameters`, item.pos);
        }
      }
    }
    if (regs !== undefined && at === undefined && !external) {
      throw new ParseError(`REGS requires AT(...) or EXTERNAL on procedure ${nameTok.text}`, nameTok.pos);
    }
    if (regs !== undefined && regs.length !== params.length) {
      throw new ParseError(`REGS has ${regs.length} registers but procedure ${nameTok.text} has ${params.length} parameters`, nameTok.pos);
    }
    if (interrupt !== undefined && (params.length > 0 || returnType || at !== undefined)) {
      throw new ParseError(`INTERRUPT procedure ${nameTok.text} cannot have parameters, a type, AT or REGS`, nameTok.pos);
    }
    if (reentrant && (interrupt !== undefined || at !== undefined)) {
      throw new ParseError(`REENTRANT cannot be combined with INTERRUPT or AT on procedure ${nameTok.text}`, nameTok.pos);
    }
    if (external && (interrupt !== undefined || reentrant || at !== undefined)) {
      throw new ParseError(`EXTERNAL cannot be combined with INTERRUPT, REENTRANT or AT on procedure ${nameTok.text}`, nameTok.pos);
    }
    const proc = {
      kind: "proc",
      name: nameTok.text,
      params,
      body,
      pos: nameTok.pos
    };
    if (returnType)
      proc.returnType = returnType;
    if (at !== undefined)
      proc.at = at;
    if (regs !== undefined)
      proc.regs = regs;
    if (interrupt !== undefined)
      proc.interrupt = interrupt;
    if (reentrant)
      proc.reentrant = true;
    if (linkage)
      proc.linkage = linkage;
    return proc;
  }
  atLinkage() {
    return this.isKw("PUBLIC") || this.isKw("EXTERNAL");
  }
  linkage(before) {
    if (!this.atLinkage())
      return before;
    const t = this.at();
    if (before)
      throw new ParseError(`PUBLIC or EXTERNAL given twice`, t.pos);
    this.i++;
    return t.text === "PUBLIC" ? "public" : "external";
  }
  declarations(out) {
    const kw = this.eatKw("DECLARE");
    this.declaration(out, kw);
    while (this.isPunct(",")) {
      this.eatPunct(",");
      this.declaration(out, kw);
    }
    this.eatPunct(";");
  }
  declaredName() {
    const { text, pos } = this.eatIdent();
    if (!this.isKw("BASED"))
      return { name: text, pos };
    this.eatKw("BASED");
    const based = this.eatIdent().text;
    if (!this.isPunct("."))
      return { name: text, based, pos };
    this.eatPunct(".");
    return { name: text, based, basedMember: this.eatIdent().text, pos };
  }
  declaration(out, kw) {
    const names = [];
    if (this.isPunct("(")) {
      this.eatPunct("(");
      names.push(this.declaredName());
      while (this.isPunct(",")) {
        this.eatPunct(",");
        names.push(this.declaredName());
      }
      this.eatPunct(")");
    } else
      names.push(this.declaredName());
    if (this.isKw("LABEL")) {
      this.eatKw("LABEL");
      const linkage = this.linkage();
      if (linkage)
        for (const n of names)
          out.push({ kind: "label", name: n.name, linkage, pos: n.pos });
      return;
    }
    const open = this.isPunct("(") && this.isPunct("*", 1) && this.isPunct(")", 2);
    if (open)
      this.i += 3;
    const size = open ? OPEN_SIZE : this.dimension();
    let type = this.isKw("DATA") ? { kind: "array", element: "byte", size: size ?? OPEN_SIZE } : this.typeSpec(size);
    if (names.some((n) => n.based !== undefined) && (this.isKw("AT") || this.isKw("INITIAL") || this.isKw("DATA"))) {
      throw new ParseError(`BASED cannot combine with ${this.at().text}`, this.at().pos);
    }
    let initial;
    let at;
    let linkage = this.linkage();
    if (this.isKw("AT")) {
      const { pos } = this.eatKw("AT");
      at = this.isPunct("(") ? this.parenExpr() : { kind: "num", value: this.parseAtAddress(), pos };
      linkage = this.linkage(linkage);
    }
    const data = this.isKw("DATA");
    if (data || this.isKw("INITIAL")) {
      const word = this.at().text;
      if (at !== undefined)
        throw new ParseError(`${word} cannot combine with AT`, kw.pos);
      this.i++;
      initial = this.constantList();
      if (type.kind === "array" && type.size === OPEN_SIZE) {
        const bytes = type.element === "byte";
        type = { ...type, size: initial.reduce((n, e) => n + (bytes && e.kind === "str" ? e.value.length : 1), 0) };
      }
      if (names.length > 1 && (type.kind === "array" || type.kind === "struct" || initial.some((e) => e.kind === "str" && e.value.length > 1))) {
        throw new ParseError(`${word} with several names is only for scalars; declare names separately`, kw.pos);
      }
      const room = type.kind === "array" || type.kind === "struct" ? Infinity : names.length;
      if (initial.length > room)
        throw new ParseError(`too many ${word} values: ${initial.length} for ${room}`, kw.pos);
      linkage = this.linkage(linkage);
    }
    if (linkage === "external" && (at !== undefined || initial || names.some((n) => n.based !== undefined))) {
      throw new ParseError(`EXTERNAL cannot be combined with AT, INITIAL, DATA or BASED`, kw.pos);
    }
    if (type.kind === "array" && type.size === OPEN_SIZE || type.kind === "struct" && type.count === OPEN_SIZE) {
      throw new ParseError(`(*) needs INITIAL or DATA values to count, and a type that is not a STRUCTURE`, kw.pos);
    }
    for (const [i, n] of names.entries()) {
      const base = { kind: "decl", name: n.name, type, pos: n.pos };
      const values = names.length > 1 ? initial?.slice(i, i + 1) : initial;
      if (values && values.length > 0)
        base.initial = values;
      if (data)
        base.data = true;
      if (linkage)
        base.linkage = linkage;
      if (at !== undefined) {
        base.at = i === 0 ? at : { kind: "bin", op: "+", lhs: at, rhs: { kind: "num", value: i * bytesOf(type), pos: n.pos }, pos: n.pos };
      }
      if (n.based !== undefined)
        base.based = n.based;
      if (n.basedMember !== undefined)
        base.basedMember = n.basedMember;
      out.push(base);
    }
  }
  constantList() {
    const values = [];
    do {
      this.eatPunct(values.length === 0 ? "(" : ",");
      if (values.length > 0 && this.isPunct(")"))
        break;
      const t = this.at();
      if (t.kind === "string" && (this.isPunct(",", 1) || this.isPunct(")", 1))) {
        this.i++;
        values.push({ kind: "str", value: t.text, pos: t.pos });
      } else
        values.push(this.expression());
    } while (this.isPunct(","));
    this.eatPunct(")");
    return values;
  }
  isBuiltin(name) {
    return name === "LOW" || name === "HIGH" || name === "SHR" || name === "SHL" || name === "ROR" || name === "ROL";
  }
  parseRegList(errPos) {
    this.eatPunct("(");
    const regs = [];
    regs.push(this.parseReg(errPos));
    while (this.isPunct(",")) {
      this.eatPunct(",");
      regs.push(this.parseReg(errPos));
    }
    this.eatPunct(")");
    return regs;
  }
  parseReg(errPos) {
    const t = this.at();
    if (t.kind !== "ident")
      throw new ParseError(`expected register name`, t.pos);
    const name = t.text;
    const valid = ["A", "B", "C", "D", "E", "H", "L", "BC", "DE", "HL"];
    if (!valid.includes(name))
      throw new ParseError(`'${name}' is not a valid register`, t.pos);
    this.i++;
    return name;
  }
  parseAtAddress() {
    let hadParen = false;
    if (this.isPunct("(")) {
      this.eatPunct("(");
      hadParen = true;
    }
    const t = this.at();
    if (t.kind !== "number")
      throw new ParseError(`AT address must be a numeric literal`, t.pos);
    this.i++;
    if (hadParen)
      this.eatPunct(")");
    return this.numValue(t);
  }
  dimension() {
    if (!this.isPunct("("))
      return;
    this.eatPunct("(");
    const size = this.at();
    if (size.kind !== "number")
      throw new ParseError(`array size must be a numeric literal`, size.pos);
    this.i++;
    this.eatPunct(")");
    return this.numValue(size);
  }
  typeSpec(before) {
    const t = this.at();
    const size = () => {
      const at = this.at().pos, after = this.dimension();
      if (after !== undefined && before !== undefined)
        throw new ParseError(`array size given twice`, at);
      return after ?? before;
    };
    if (this.isKw("STRUCTURE")) {
      this.eatKw("STRUCTURE");
      const { members, stride } = this.structMembers();
      const count = size();
      return { kind: "struct", members, stride, ...count !== undefined ? { count } : {} };
    }
    let element;
    if (this.isKw("BYTE"))
      element = "byte";
    else if (this.isKw("WORD"))
      element = "word";
    else if (this.isKw("ADDRESS"))
      element = "address";
    else
      throw new ParseError(`expected BYTE/WORD/ADDRESS/STRUCTURE, got '${t.text}'`, t.pos);
    this.i++;
    const n = size();
    return n === undefined ? { kind: element } : { kind: "array", element, size: n };
  }
  structMembers() {
    const members = [];
    let stride = 0;
    this.eatPunct("(");
    do {
      if (members.length > 0)
        this.eatPunct(",");
      const names = [];
      if (this.isPunct("(")) {
        this.eatPunct("(");
        names.push(this.eatIdent());
        while (this.isPunct(",")) {
          this.eatPunct(",");
          names.push(this.eatIdent());
        }
        this.eatPunct(")");
      } else
        names.push(this.eatIdent());
      const at = this.at().pos;
      const type = this.typeSpec(this.dimension());
      if (type.kind === "struct")
        throw new ParseError(`a STRUCTURE cannot contain another STRUCTURE`, at);
      for (const n of names) {
        if (members.some((m) => m.name === n.text))
          throw new ParseError(`duplicate member '${n.text}'`, n.pos);
        members.push({ name: n.text, type, offset: stride });
        const element = type.kind === "array" ? type.element : type.kind;
        stride += (element === "byte" ? 1 : 2) * (type.kind === "array" ? type.size : 1);
      }
    } while (this.isPunct(","));
    this.eatPunct(")");
    return { members, stride };
  }
  statement() {
    const t = this.at();
    const label = this.label;
    this.label = undefined;
    if (t.kind === "ident" && this.isPunct(":", 1) && !this.isKw("PROCEDURE", 2)) {
      this.i++;
      this.eatPunct(":");
      this.label = t.text;
      return { kind: "label", name: t.text, pos: t.pos };
    }
    if (this.isKw("IF"))
      return this.ifStmt();
    if (this.isKw("DO"))
      return this.doStmt(label);
    if (this.isKw("CALL"))
      return this.callStmt();
    if (this.isKw("RETURN"))
      return this.returnStmt();
    if (this.isKw("GO") || this.isKw("GOTO"))
      return this.gotoStmt();
    for (const [kw, op] of [["ENABLE", "enable"], ["DISABLE", "disable"], ["HALT", "halt"]]) {
      if (!this.isKw(kw))
        continue;
      this.eatKw(kw);
      this.eatPunct(";");
      return { kind: "cpu", op, pos: t.pos };
    }
    if (this.isPunct(";")) {
      this.i++;
      return { kind: "null", pos: t.pos };
    }
    return this.assignStmt();
  }
  branch() {
    const { pos } = this.at(), body = [];
    do
      body.push(this.statement());
    while (body.at(-1).kind === "label");
    return body.length === 1 ? body[0] : { kind: "do", body, pos };
  }
  ifStmt() {
    const kw = this.eatKw("IF");
    const cond = this.expression();
    this.eatKw("THEN");
    const then = this.branch();
    let elseS;
    if (this.isKw("ELSE")) {
      this.eatKw("ELSE");
      elseS = this.branch();
    }
    return { kind: "if", cond, then, ...elseS ? { else: elseS } : {}, pos: kw.pos };
  }
  doStmt(label) {
    const kw = this.eatKw("DO");
    if (this.isKw("WHILE")) {
      this.eatKw("WHILE");
      const cond = this.expression();
      this.eatPunct(";");
      const body = this.doBody(kw.pos, label);
      return { kind: "while", cond, body, pos: kw.pos };
    }
    if (this.isKw("CASE")) {
      this.eatKw("CASE");
      const selector = this.expression();
      this.eatPunct(";");
      const cases = [];
      while (!this.isKw("END")) {
        if (this.eof())
          throw new ParseError(`unterminated DO CASE`, kw.pos);
        cases.push(this.branch());
      }
      this.endDo(label);
      return { kind: "case", selector, cases, pos: kw.pos };
    }
    if (this.peek().kind === "ident" && this.isPunct("=", 1)) {
      const varTok = this.eatIdent();
      this.eatPunct("=");
      const from = this.expression();
      this.eatKw("TO");
      const to = this.expression();
      let step;
      if (this.isKw("BY")) {
        this.eatKw("BY");
        step = this.expression();
      }
      this.eatPunct(";");
      const body = this.doBody(kw.pos, label);
      const s = { kind: "iter", var: varTok.text, from, to, body, pos: kw.pos };
      if (step)
        s.step = step;
      return s;
    }
    this.eatPunct(";");
    const body = this.doBody(kw.pos, label);
    return { kind: "do", body, pos: kw.pos };
  }
  endDo(label) {
    this.eatKw("END");
    const t = this.at();
    if (t.kind === "ident") {
      this.i++;
      if (t.text !== label)
        throw new ParseError(`END ${t.text} does not match ${label ? `${label}: DO` : "a DO without a label"}`, t.pos);
    }
    this.eatPunct(";");
  }
  doBody(startPos, label) {
    const body = [];
    while (!this.isKw("END")) {
      if (this.eof())
        throw new ParseError(`unterminated DO`, startPos);
      this.collectItem(body);
    }
    this.endDo(label);
    return body;
  }
  callStmt() {
    const kw = this.eatKw("CALL");
    const name = this.eatIdent();
    const args = [];
    if (this.isPunct("(")) {
      this.eatPunct("(");
      if (!this.isPunct(")")) {
        args.push(this.expression());
        while (this.isPunct(",")) {
          this.eatPunct(",");
          args.push(this.expression());
        }
      }
      this.eatPunct(")");
    }
    this.eatPunct(";");
    return { kind: "call", name: name.text, args, pos: kw.pos };
  }
  returnStmt() {
    const kw = this.eatKw("RETURN");
    let value;
    if (!this.isPunct(";"))
      value = this.expression();
    this.eatPunct(";");
    return { kind: "return", ...value ? { value } : {}, pos: kw.pos };
  }
  gotoStmt() {
    const kw = this.at();
    if (this.isKw("GO")) {
      this.eatKw("GO");
      this.eatKw("TO");
    } else
      this.eatKw("GOTO");
    const to = this.at();
    const address = to.kind === "number" ? this.numValue(to) : undefined;
    if (address === undefined)
      this.eatIdent();
    else
      this.i++;
    this.eatPunct(";");
    return { kind: "goto", label: to.text, pos: kw.pos, ...address !== undefined ? { address } : {} };
  }
  assignStmt() {
    const first = this.lvalue();
    const targets = [first];
    while (this.isPunct(",")) {
      this.eatPunct(",");
      targets.push(this.lvalue());
    }
    const eq = this.eatPunct("=");
    const value = this.expression();
    this.eatPunct(";");
    return { kind: "assign", targets, value, pos: eq.pos };
  }
  lvalue() {
    const name = this.eatIdent();
    const index = this.isPunct("(") ? this.parenExpr() : undefined;
    if (this.isPunct("."))
      return this.memberRef(name, index);
    if (index)
      return { kind: "index", name: name.text, index, pos: name.pos };
    return { kind: "ref", name: name.text, pos: name.pos };
  }
  parenExpr() {
    this.eatPunct("(");
    const e = this.expression();
    this.eatPunct(")");
    return e;
  }
  memberRef(name, index) {
    this.eatPunct(".");
    const member = this.eatIdent().text;
    const memberIndex = this.isPunct("(") ? this.parenExpr() : undefined;
    return {
      kind: "member",
      name: name.text,
      member,
      pos: name.pos,
      ...index ? { index } : {},
      ...memberIndex ? { memberIndex } : {}
    };
  }
  expression() {
    const e = this.orExpr();
    if (!this.isPunct(":="))
      return e;
    const { pos } = this.eatPunct(":=");
    return { kind: "embed", target: this.asTarget(e, pos), value: this.expression(), pos };
  }
  asTarget(e, pos) {
    if (e.kind === "ref" || e.kind === "index" || e.kind === "member")
      return e;
    if (e.kind === "call" && e.args.length === 1)
      return { kind: "index", name: e.name, index: e.args[0], pos: e.pos };
    throw new ParseError(`expected a variable before ':='`, pos);
  }
  charValue(t) {
    if (t.text.length === 0 || t.text.length > 2)
      return { kind: "str", value: t.text, pos: t.pos };
    const codes = [...t.text].map((c) => c.charCodeAt(0));
    if (codes.some((c) => c > 255))
      throw new ParseError(`'${t.text}' has no 8-bit character code`, t.pos);
    return { kind: "num", value: codes.reduce((n, c) => n << 8 | c), pos: t.pos };
  }
  orExpr() {
    let lhs = this.andExpr();
    while (this.isKw("OR") || this.isKw("XOR")) {
      const op = this.at().keyword;
      const pos = this.at().pos;
      this.i++;
      const rhs = this.andExpr();
      lhs = { kind: "bin", op, lhs, rhs, pos };
    }
    return lhs;
  }
  andExpr() {
    let lhs = this.notExpr();
    while (this.isKw("AND")) {
      const pos = this.at().pos;
      this.i++;
      const rhs = this.notExpr();
      lhs = { kind: "bin", op: "AND", lhs, rhs, pos };
    }
    return lhs;
  }
  notExpr() {
    if (this.isKw("NOT")) {
      const pos = this.at().pos;
      this.i++;
      const arg = this.notExpr();
      return { kind: "un", op: "NOT", arg, pos };
    }
    return this.relExpr();
  }
  relExpr() {
    const lhs = this.addExpr();
    const relOps = { "=": "=", "<>": "<>", "<": "<", ">": ">", "<=": "<=", ">=": ">=" };
    const t = this.at();
    if (t.kind === "punct" && t.text in relOps) {
      const op = relOps[t.text];
      const pos = t.pos;
      this.i++;
      const rhs = this.addExpr();
      return { kind: "bin", op, lhs, rhs, pos };
    }
    return lhs;
  }
  addExpr() {
    let lhs = this.mulExpr();
    while (this.isPunct("+") || this.isPunct("-") || this.isKw("PLUS") || this.isKw("MINUS")) {
      const op = this.at().text;
      const pos = this.at().pos;
      this.i++;
      const rhs = this.mulExpr();
      lhs = { kind: "bin", op, lhs, rhs, pos };
    }
    return lhs;
  }
  mulExpr() {
    let lhs = this.unaryExpr();
    while (this.isPunct("*") || this.isPunct("/") || this.isKw("MOD")) {
      const op = this.isKw("MOD") ? "MOD" : this.at().text;
      const pos = this.at().pos;
      this.i++;
      const rhs = this.unaryExpr();
      lhs = { kind: "bin", op, lhs, rhs, pos };
    }
    return lhs;
  }
  unaryExpr() {
    if (this.isPunct("-")) {
      const pos = this.at().pos;
      this.i++;
      const arg = this.unaryExpr();
      return { kind: "un", op: "-", arg, pos };
    }
    if (this.isPunct("+")) {
      const pos = this.at().pos;
      this.i++;
      const arg = this.unaryExpr();
      return { kind: "un", op: "+", arg, pos };
    }
    return this.primary();
  }
  primary() {
    const t = this.at();
    if (t.kind === "number") {
      this.i++;
      return { kind: "num", value: this.numValue(t), pos: t.pos };
    }
    if (t.kind === "string") {
      this.i++;
      return this.charValue(t);
    }
    if (this.isPunct(".")) {
      const dot = this.at();
      this.eatPunct(".");
      if (this.isPunct("("))
        return { kind: "list", values: this.constantList(), pos: dot.pos };
      const text = this.at();
      if (text.kind === "string") {
        this.i++;
        return { kind: "list", values: [{ kind: "str", value: text.text, pos: text.pos }], pos: dot.pos };
      }
      if (text.kind === "number") {
        this.i++;
        return { kind: "list", values: [{ kind: "num", value: this.numValue(text), pos: text.pos }], pos: dot.pos };
      }
      const target = this.lvalue();
      return {
        kind: "addrOf",
        name: target.name,
        pos: dot.pos,
        ...target.kind === "ref" ? {} : { target }
      };
    }
    if (t.kind === "kw" && this.isBuiltin(t.text) && this.isPunct("(", 1)) {
      const name = t.text;
      const pos = t.pos;
      this.i++;
      this.eatPunct("(");
      const args = [this.expression()];
      while (this.isPunct(",")) {
        this.eatPunct(",");
        args.push(this.expression());
      }
      this.eatPunct(")");
      return { kind: "builtin", name, args, pos };
    }
    if (this.isPunct("(")) {
      this.eatPunct("(");
      const e = this.expression();
      this.eatPunct(")");
      return e;
    }
    if (this.isName(t)) {
      this.i++;
      if (this.isPunct("(")) {
        this.eatPunct("(");
        const args = [];
        if (!this.isPunct(")")) {
          args.push(this.expression());
          while (this.isPunct(",")) {
            this.eatPunct(",");
            args.push(this.expression());
          }
        }
        this.eatPunct(")");
        if (this.isPunct(".")) {
          if (args.length !== 1)
            throw new ParseError(`'${t.text}' requires a single index`, t.pos);
          return this.memberRef(t, args[0]);
        }
        return { kind: "call", name: t.text, args, pos: t.pos };
      }
      if (this.isPunct("."))
        return this.memberRef(t, undefined);
      return { kind: "ref", name: t.text, pos: t.pos };
    }
    throw new ParseError(`unexpected '${t.text}'`, t.pos);
  }
}
var OPEN_SIZE = -1;
function bytesOf(t) {
  if (t.kind === "struct")
    return t.stride * (t.count ?? 1);
  if (t.kind === "array")
    return t.size * (t.element === "byte" ? 1 : 2);
  return t.kind === "byte" ? 1 : 2;
}
function moduleBody(items) {
  const [name, block] = items;
  if (items.length !== 2 || name?.kind !== "label" || block?.kind !== "do")
    return items;
  for (const n of nodes(block))
    if (n.kind === "goto" && n.label === name.name)
      return items;
  return block.body;
}

// src/link.ts
class LinkError extends Error {
  pos;
  constructor(message, pos) {
    super(`${where(pos)}: ${message}`);
    this.pos = pos;
  }
}
function link(files) {
  if (files.length === 1)
    return files[0];
  const mains = files.filter((f) => !isLibrary(f));
  const [main, second] = mains;
  if (second) {
    const begin = (p) => p.items.find((it) => !isLibrary({ ...p, items: [it] })).pos;
    throw new LinkError(`only one file can have statements outside procedures; the main program is at ${where(begin(main))}`, begin(second));
  }
  const linked = files.flatMap((f) => [...nodes(f.items)].filter((n) => n.linkage !== undefined));
  const publics = new Map;
  for (const it of linked) {
    if (it.linkage !== "public")
      continue;
    const other = publics.get(it.name);
    if (other)
      throw new LinkError(`'${it.name}' is already PUBLIC at ${where(other.pos)}`, it.pos);
    publics.set(it.name, it);
  }
  const publicOf = new Map;
  const overlays = new Map;
  let missing = false;
  for (const it of linked) {
    if (it.linkage !== "external")
      continue;
    const found = publics.get(it.name);
    if (!found) {
      missing = true;
      continue;
    }
    const [here, there] = [describe(it), describe(found)];
    if (it.kind === "decl" && found.kind === "decl" && here !== there && fits(it.type, found.type)) {
      it.at = { kind: "addrOf", name: it.name, pos: it.pos };
      delete it.linkage;
      overlays.set(it.at, found);
      continue;
    }
    if (here !== there)
      throw new LinkError(`'${it.name}' is ${here} here, but ${there} at ${where(found.pos)}`, it.pos);
    publicOf.set(it, found);
  }
  const closed = main !== undefined && !missing;
  if (closed) {
    for (const it of publics.values())
      if (it.kind !== "label")
        delete it.linkage;
  }
  const { origin, pos } = main ?? files.find((f) => f.origin !== undefined) ?? files[0];
  const modules = files.filter((f) => f !== main).map((f) => ({ kind: "do", module: true, body: f.items, pos: f.pos }));
  return { kind: "program", items: [...modules, ...main?.items ?? []], links: { publicOf, overlays, closed }, pos, ...origin !== undefined ? { origin } : {} };
}
function describe(it) {
  if (it.kind === "label")
    return "a LABEL";
  if (it.kind === "decl")
    return typeName(it.type);
  const params = it.params.map((name) => {
    const d = it.body.find((b) => b.kind === "decl" && b.name === name);
    return d ? typeName(d.type) : "?";
  });
  return `a PROCEDURE${params.length > 0 ? ` (${params.join(", ")})` : ""}${it.returnType ? ` ${scalar(it.returnType)}` : ""}`;
}
function fits(view, whole) {
  if (view.kind === "array" || view.kind === "struct" && view.count !== undefined)
    return true;
  return bytes(view) <= bytes(whole);
}
function bytes(t) {
  if (t.kind === "array")
    return t.size * (t.element === "byte" ? 1 : 2);
  if (t.kind === "struct")
    return t.stride * (t.count ?? 1);
  return t.kind === "byte" ? 1 : 2;
}
var scalar = (kind) => kind === "byte" ? "BYTE" : "ADDRESS";
function typeName(t) {
  if (t.kind === "array")
    return `an array of ${scalar(t.element)}`;
  if (t.kind !== "struct")
    return scalar(t.kind);
  const members = t.members.map((m) => `${m.name} ${m.type.kind === "array" ? `(${m.type.size}) ${scalar(m.type.element)}` : scalar(m.type.kind)}`);
  return `${t.count === undefined ? "a" : "an array of"} STRUCTURE (${members.join(", ")})`;
}

// src/sema.ts
class Scope {
  parent;
  kind;
  table = new Map;
  constructor(parent, kind) {
    this.parent = parent;
    this.kind = kind;
  }
  define(name, sym) {
    const existing = this.table.get(name);
    if (existing)
      return existing;
    this.table.set(name, sym);
    return null;
  }
  symbols() {
    return this.table.values();
  }
  lookupLocal(name) {
    return this.table.get(name);
  }
  lookup(name) {
    return this.table.get(name) ?? this.parent?.lookup(name);
  }
}
var PREDECLARED_CALLS = new Map([
  ["MOVE", { name: "MOVE", args: 3 }],
  ["TIME", { name: "TIME", args: 1 }]
]);

class SemaError extends Error {
  pos;
  constructor(message, pos) {
    super(`${where(pos)}: ${message}`);
    this.pos = pos;
  }
}
function analyze(program) {
  const memory = {
    kind: "decl",
    name: "MEMORY",
    type: { kind: "array", element: "byte", size: 0 },
    pos: { line: 1, col: 1, offset: 0 }
  };
  const outermost = new Scope(null, "global");
  outermost.define("MEMORY", { kind: "var", decl: memory, storage: "global" });
  const res = {
    global: new Scope(outermost, "global"),
    modules: new Map,
    procs: [],
    declsOf: new Map([[null, []]]),
    memory,
    scopeOf: new Map,
    symOf: new Map,
    typeOf: new Map,
    sigOf: new Map,
    calls: new Map,
    addressTaken: new Set,
    inInterrupt: new Set,
    outsideInterrupt: new Set,
    predeclared: new Map,
    constOf: new Map,
    baseOf: new Map,
    baseOffset: new Map,
    leaves: new Set,
    unwinds: new Map,
    stackOf: new Map,
    addressCalls: new Set,
    callsAddress: new Set,
    byAddress: new Set,
    passesByRegister: false,
    publicLabels: false,
    labelTaken: false,
    memberOf: new Map
  };
  const a = new Analyzer(res, outermost, program.links);
  a.program(program);
  return res;
}

class Analyzer {
  res;
  outermost;
  links;
  caller = null;
  enabling = new Map;
  publics = new Map;
  waiting = [];
  constructor(res, outermost, links) {
    this.res = res;
    this.outermost = outermost;
    this.links = links;
  }
  program(p) {
    for (const item of p.items) {
      if (item.kind !== "do" || !item.module)
        continue;
      const scope = new Scope(this.outermost, "global");
      this.res.modules.set(item, scope);
      for (const it of item.body)
        this.hoistLabels(it, scope);
      this.hoist(item.body, scope, null);
    }
    for (const item of p.items)
      this.hoistLabels(item, this.res.global);
    this.hoist(p.items, this.res.global, null);
    this.linkWaiting();
    this.walkItems(p.items, this.res.global, null);
    this.checkRecursion();
    if (this.res.addressCalls.size > 0) {
      for (const q of [...this.res.addressTaken, ...this.res.procs.filter((q) => q.linkage === "public")]) {
        if (q.interrupt === undefined)
          this.res.byAddress.add(q);
      }
    }
    this.checkReentrant();
    this.checkInterrupts(p);
  }
  checkInterrupts(p) {
    const { procs } = this.res;
    const reach = (into, roots) => {
      for (const root of roots)
        for (const q of procs)
          if (canReach(this.res, root, q))
            into.add(q);
    };
    const { inInterrupt, outsideInterrupt } = this.res;
    const byNumber = new Map;
    for (const proc of procs) {
      if (proc.interrupt === undefined)
        continue;
      const other = byNumber.get(proc.interrupt);
      if (other)
        throw new SemaError(`interrupt ${proc.interrupt} already has procedure '${other.name}'`, proc.pos);
      byNumber.set(proc.interrupt, proc);
    }
    reach(inInterrupt, byNumber.values());
    reach(outsideInterrupt, calledBy(this.res, null));
    reach(outsideInterrupt, [...this.res.addressTaken].filter((q) => q.interrupt === undefined));
    reach(outsideInterrupt, procs.filter((q) => q.linkage === "public" && q.interrupt === undefined));
    if (isLibrary(p)) {
      reach(outsideInterrupt, procs.filter((q) => !inInterrupt.has(q)));
    }
    for (const proc of inInterrupt) {
      const enabling = this.enabling.get(proc);
      if (enabling) {
        throw new SemaError(`${enabling.op.toUpperCase()} in '${proc.name}' would let an interrupt interrupt itself; ` + `interrupts are enabled again when the INTERRUPT procedure returns`, enabling.pos);
      }
      const own = !proc.regs && this.res.declsOf.get(proc).some(isFrameVar);
      if (own && !proc.reentrant && outsideInterrupt.has(proc)) {
        throw new SemaError(`procedure '${proc.name}' runs both inside and outside an interrupt, which could overwrite ` + `its parameters and variables in mid-call; declare it REENTRANT`, proc.pos);
      }
    }
  }
  recordCall(callee, pos) {
    if (callee.interrupt !== undefined) {
      throw new SemaError(`'${callee.name}' is an INTERRUPT procedure and cannot be called`, pos);
    }
    let edges = this.res.calls.get(this.caller);
    if (!edges)
      this.res.calls.set(this.caller, edges = new Map);
    if (!edges.has(callee))
      edges.set(callee, pos);
  }
  checkRecursion() {
    for (const [caller, edges] of this.res.calls) {
      if (!caller)
        continue;
      for (const [callee, pos] of edges) {
        if (callee.reentrant || !canReach(this.res, callee, caller))
          continue;
        const how = callee === caller ? "" : ` through '${caller.name}'`;
        throw new SemaError(`procedure '${callee.name}' calls itself${how}; declare it REENTRANT`, pos);
      }
    }
  }
  checkReentrant() {
    const ownerOf = new Map;
    for (const proc of this.res.procs) {
      if (!proc.reentrant)
        continue;
      for (const d of this.res.declsOf.get(proc)) {
        if (d.initial && !d.data)
          throw new SemaError(`'${d.name}' cannot have INITIAL in REENTRANT procedure '${proc.name}'`, d.pos);
        if (isFrameVar(d))
          ownerOf.set(d, proc);
      }
    }
    for (const node of this.res.procs.flatMap((p) => [...ownNodes(p.body)])) {
      if (node.kind !== "call")
        continue;
      const callee = this.res.symOf.get(node);
      const callees = callee?.kind === "proc" ? [callee.proc] : this.res.callsAddress.has(node) ? [...this.res.byAddress] : [];
      for (const arg of ownNodes(node.args)) {
        if (arg.kind !== "addrOf")
          continue;
        const sym = this.res.symOf.get(arg);
        const owner = sym?.kind === "var" || sym?.kind === "param" ? ownerOf.get(sym.decl) : undefined;
        if (owner && callees.some((c) => canReach(this.res, c, owner))) {
          throw new SemaError(`cannot pass the address of '${arg.name}' to a call that runs '${owner.name}' again; use a global variable`, arg.pos);
        }
      }
    }
  }
  isLinked(item, scope) {
    if (!this.links?.publicOf.has(item))
      return false;
    this.waiting.push({ item, scope });
    return true;
  }
  linkWaiting() {
    for (const { item, scope } of this.waiting) {
      const target = this.links.publicOf.get(item);
      const sym = target.kind === "label" ? this.res.global.lookupLocal(target.name) : this.publics.get(target);
      if (!sym)
        throw new SemaError(`'${item.name}' is PUBLIC but not a label of the main program`, target.pos);
      if (scope.define(item.name, sym))
        throw new SemaError(`duplicate declaration of '${item.name}'`, item.pos);
    }
    this.waiting = [];
  }
  hoist(items, scope, owner) {
    for (const item of items) {
      if (item.kind === "proc")
        this.defineProc(item, scope);
      if (item.kind !== "decl" || this.isLinked(item, scope))
        continue;
      this.defineVar(item, scope, item.at !== undefined ? "absolute" : owner ? "local" : "global", owner ?? undefined);
      this.res.declsOf.get(owner).push(item);
    }
  }
  defineVar(d, scope, storage, proc) {
    const sym = proc ? { kind: "var", decl: d, storage, proc } : { kind: "var", decl: d, storage };
    const prev = scope.define(d.name, sym);
    if (prev)
      throw new SemaError(`duplicate declaration of '${d.name}'`, d.pos);
    this.publics.set(d, sym);
  }
  defineLabel(s, scope) {
    const { name, pos, linkage } = s;
    if (linkage === "public") {
      this.res.publicLabels ||= !this.links?.closed;
      return;
    }
    if (this.isLinked(s, scope))
      return;
    const existing = scope.define(name, { kind: "label", name, pos, ...linkage ? { linkage } : {} });
    if (existing?.kind === "label")
      throw new SemaError(`duplicate label '${name}'`, pos);
    if (existing)
      throw new SemaError(`label '${name}' conflicts with existing declaration`, pos);
  }
  hoistLabels(s, scope) {
    switch (s.kind) {
      case "label":
        this.defineLabel(s, scope);
        return;
      case "if":
        this.hoistLabels(s.then, scope);
        if (s.else)
          this.hoistLabels(s.else, scope);
        return;
      case "do":
      case "while":
      case "iter":
        if (s.kind === "do" && s.module)
          return;
        for (const it of s.body)
          this.hoistLabels(it, scope);
        return;
      case "case":
        for (const c of s.cases)
          this.hoistLabels(c, scope);
        return;
    }
  }
  defineProc(proc, parent) {
    if (this.isLinked(proc, parent))
      return;
    const procScope = new Scope(parent, "proc");
    this.res.scopeOf.set(proc, procScope);
    this.res.procs.push(proc);
    const own = [];
    this.res.declsOf.set(proc, own);
    const paramKinds = new Array(proc.params.length).fill(undefined);
    for (const item of proc.body) {
      if (item.kind !== "decl")
        continue;
      const idx = proc.params.indexOf(item.name);
      if (idx >= 0) {
        if (item.based !== undefined)
          throw new SemaError(`parameter '${item.name}' cannot be BASED`, item.pos);
        const k = scalarOf(item.type, item.pos, true);
        paramKinds[idx] = k;
      }
    }
    for (let i = 0;i < proc.params.length; i++) {
      const k = paramKinds[i];
      if (!k)
        throw new SemaError(`parameter '${proc.params[i]}' has no DECLARE in body of '${proc.name}'`, proc.pos);
    }
    for (const item of proc.body) {
      if (item.kind !== "decl" || this.isLinked(item, procScope))
        continue;
      own.push(item);
      const idx = proc.params.indexOf(item.name);
      if (idx >= 0) {
        if (item.at !== undefined || item.initial || item.linkage)
          throw new SemaError(`parameter '${item.name}' cannot have AT, INITIAL, DATA, PUBLIC or EXTERNAL`, item.pos);
        const prev = procScope.define(item.name, {
          kind: "param",
          decl: item,
          index: idx,
          proc
        });
        if (prev)
          throw new SemaError(`duplicate parameter '${item.name}'`, item.pos);
      } else {
        this.defineVar(item, procScope, item.at !== undefined ? "absolute" : "local", proc);
      }
    }
    for (const item of proc.body) {
      this.hoistLabels(item, procScope);
      if (item.kind === "proc")
        this.defineProc(item, procScope);
    }
    const sig = proc.returnType ? { params: paramKinds, return: proc.returnType } : { params: paramKinds };
    this.res.sigOf.set(proc, sig);
    if (proc.regs) {
      const wordRegs = new Set(["BC", "DE", "HL"]);
      const byteRegs = new Set(["A", "B", "C", "D", "E", "H", "L"]);
      const seen = new Set;
      for (let i = 0;i < proc.regs.length; i++) {
        const r = proc.regs[i];
        for (const half of r) {
          if (seen.has(half))
            throw new SemaError(`duplicate register '${half}' in REGS for '${proc.name}'`, proc.pos);
          seen.add(half);
        }
        const pk = paramKinds[i];
        if (pk === "byte") {
          if (!byteRegs.has(r))
            throw new SemaError(`register '${r}' is not valid for BYTE parameter '${proc.params[i]}'`, proc.pos);
        } else {
          if (!wordRegs.has(r))
            throw new SemaError(`register '${r}' is not valid for WORD/ADDRESS parameter '${proc.params[i]}'`, proc.pos);
        }
      }
    }
    const sym = { kind: "proc", proc, sig };
    this.publics.set(proc, sym);
    const prev = parent.define(proc.name, sym);
    if (prev)
      throw new SemaError(`duplicate declaration of '${proc.name}'`, proc.pos);
  }
  resolveBase(d, scope) {
    if (d.based === undefined)
      return;
    const base = scope.lookup(d.based);
    if (!base)
      throw new SemaError(`undefined base '${d.based}' of '${d.name}'`, d.pos);
    if (d.basedMember !== undefined) {
      const type = base.kind === "var" && base.decl.based === undefined ? base.decl.type : undefined;
      const member = type?.kind === "struct" && type.count === undefined ? type.members.find((m) => m.name === d.basedMember) : undefined;
      if (member?.type.kind !== "address" && member?.type.kind !== "word") {
        throw new SemaError(`base '${d.based}.${d.basedMember}' of '${d.name}' must be an ADDRESS member of a STRUCTURE that is not BASED or an array`, d.pos);
      }
      this.res.baseOf.set(d, base);
      this.res.baseOffset.set(d, member.offset);
      return;
    }
    const isPointer = (base.kind === "var" || base.kind === "param") && (base.decl.type.kind === "address" || base.decl.type.kind === "word") && base.decl.based === undefined;
    if (!isPointer) {
      throw new SemaError(`base '${d.based}' of '${d.name}' must be an ADDRESS variable that is not BASED itself`, d.pos);
    }
    this.res.baseOf.set(d, base);
  }
  walkItems(items, scope, owner) {
    for (const item of items) {
      if (item.kind === "decl") {
        this.resolveBase(item, scope);
        const whole = item.at && this.links?.overlays.get(item.at);
        if (whole)
          this.res.symOf.set(item.at, this.publics.get(whole));
        else if (item.at)
          this.typeExpr(item.at, scope);
        for (const e of item.initial ?? [])
          this.typeExpr(e, scope);
      } else if (item.kind === "proc") {
        if (this.links?.publicOf.has(item))
          continue;
        const { caller } = this;
        this.caller = item;
        this.walkItems(item.body, this.res.scopeOf.get(item), item);
        this.caller = caller;
      } else
        this.walkStmt(item, scope, owner);
    }
  }
  walkBlock(items, scope, owner) {
    if (items.some((it) => it.kind === "decl" || it.kind === "proc")) {
      scope = new Scope(scope, "block");
      this.hoist(items, scope, owner);
      this.linkWaiting();
    }
    this.walkItems(items, scope, owner);
  }
  walkStmt(s, scope, enclosingProc) {
    switch (s.kind) {
      case "null":
      case "label":
        return;
      case "cpu":
        if (s.op !== "disable" && !this.enabling.has(enclosingProc))
          this.enabling.set(enclosingProc, s);
        return;
      case "assign":
        this.checkAssign(s, scope);
        return;
      case "if":
        this.typeExpr(s.cond, scope);
        this.walkStmt(s.then, scope, enclosingProc);
        if (s.else)
          this.walkStmt(s.else, scope, enclosingProc);
        return;
      case "do":
      case "while":
        if (s.kind === "while")
          this.typeExpr(s.cond, scope);
        else if (s.module) {
          this.walkItems(s.body, this.res.modules.get(s), null);
          return;
        }
        this.walkBlock(s.body, scope, enclosingProc);
        return;
      case "iter": {
        const sym = scope.lookup(s.var);
        if (!sym)
          throw new SemaError(`undefined loop variable '${s.var}'`, s.pos);
        if (sym.kind !== "var" && sym.kind !== "param") {
          throw new SemaError(`'${s.var}' is not assignable`, s.pos);
        }
        if (sym.decl.type.kind === "array" || sym.decl.type.kind === "struct") {
          throw new SemaError(`loop variable '${s.var}' must be scalar`, s.pos);
        }
        if (sym.decl.based !== undefined)
          throw new SemaError(`loop variable '${s.var}' cannot be BASED`, s.pos);
        this.typeExpr(s.from, scope);
        this.typeExpr(s.to, scope);
        if (s.step)
          this.typeExpr(s.step, scope);
        this.res.symOf.set(s, sym);
        this.walkBlock(s.body, scope, enclosingProc);
        return;
      }
      case "case":
        this.typeExpr(s.selector, scope);
        for (const c of s.cases)
          this.walkStmt(c, scope, enclosingProc);
        return;
      case "call": {
        const sym = scope.lookup(s.name);
        const known = sym ? undefined : PREDECLARED_CALLS.get(s.name);
        if (known) {
          this.checkArgCount(s, known.args);
          this.res.predeclared.set(s, known.name);
          for (const a of s.args)
            this.typeExpr(a, scope);
          return;
        }
        if (!sym)
          throw new SemaError(`undefined procedure '${s.name}'`, s.pos);
        if (isPointer(sym)) {
          if (s.args.length > 2)
            throw new SemaError(`a CALL through an address passes at most two arguments, in BC and DE`, s.pos);
          this.res.symOf.set(s, sym);
          this.res.callsAddress.add(s);
          this.res.addressCalls.add(this.caller);
          if (s.args.length > 0)
            this.res.passesByRegister = true;
          for (const a of s.args)
            this.typeExpr(a, scope);
          return;
        }
        if (sym.kind !== "proc")
          throw new SemaError(`'${s.name}' is not a procedure or an ADDRESS variable`, s.pos);
        if (sym.sig.params.length !== s.args.length) {
          throw new SemaError(`procedure '${s.name}' expects ${sym.sig.params.length} args, got ${s.args.length}`, s.pos);
        }
        this.res.symOf.set(s, sym);
        this.recordCall(sym.proc, s.pos);
        for (const a of s.args)
          this.typeExpr(a, scope);
        return;
      }
      case "return":
        if (!enclosingProc) {
          if (s.value)
            throw new SemaError(`RETURN with value outside procedure`, s.pos);
          return;
        }
        if (s.value) {
          this.typeExpr(s.value, scope);
          if (!enclosingProc.returnType) {
            throw new SemaError(`procedure '${enclosingProc.name}' is typeless; RETURN must not have a value`, s.pos);
          }
        } else if (enclosingProc.returnType) {
          throw new SemaError(`procedure '${enclosingProc.name}' returns ${enclosingProc.returnType}; RETURN needs a value`, s.pos);
        }
        return;
      case "goto": {
        const sym = s.address === undefined ? scope.lookup(s.label) : undefined;
        const pointer = sym !== undefined && isPointer(sym);
        if (s.address !== undefined || pointer) {
          if (sym)
            this.res.symOf.set(s, sym);
          if (enclosingProc?.interrupt !== undefined) {
            throw new SemaError(`an INTERRUPT procedure cannot jump to an address; it would never return`, s.pos);
          }
          if (enclosingProc && s.address !== 0 && enclosingProc.params.length > 2) {
            throw new SemaError(`GO TO ${s.label} passes on the parameters of '${enclosingProc.name}' in BC and DE; there can be only two`, s.pos);
          }
          if (enclosingProc)
            this.res.leaves.add(enclosingProc);
          if (pointer && enclosingProc && enclosingProc.params.length > 0)
            this.res.passesByRegister = true;
          return;
        }
        if (!sym || sym.kind !== "label") {
          throw new SemaError(`undefined label '${s.label}'`, s.pos);
        }
        const own = this.ownScopes(scope).some((x) => x.lookupLocal(s.label) === sym);
        const inMain = sym.linkage === "external" || this.res.global.lookupLocal(s.label) === sym;
        if (enclosingProc && inMain)
          this.res.unwinds.set(s, { from: enclosingProc, to: null });
        else if (enclosingProc && !own) {
          const to = this.ownerOfLabel(s, sym, scope);
          this.res.unwinds.set(s, { from: enclosingProc, to });
          if (!this.res.stackOf.has(to)) {
            const slot = { kind: "decl", name: "RT_SP", type: { kind: "address" }, pos: s.pos };
            this.res.stackOf.set(to, slot);
            this.res.declsOf.get(to).push(slot);
          }
        }
        this.res.symOf.set(s, sym);
        return;
      }
    }
  }
  ownerOfLabel(s, label, scope) {
    for (let x = scope;x; x = x.parent) {
      const owner = this.res.procs.find((p) => this.res.scopeOf.get(p) === x);
      if (!owner)
        continue;
      if (x.lookupLocal(s.label) === label)
        return owner;
      if (owner.interrupt !== undefined) {
        throw new SemaError(`GO TO '${s.label}' would leave INTERRUPT procedure '${owner.name}' for the procedure around it, which may not be running`, s.pos);
      }
    }
    throw new Error("internal: label without a procedure");
  }
  ownScopes(scope) {
    return scope.kind === "block" && scope.parent ? [scope, ...this.ownScopes(scope.parent)] : [scope];
  }
  checkAssign(s, scope) {
    for (const t of s.targets)
      this.checkTarget(t, scope);
    this.typeExpr(s.value, scope);
  }
  checkTarget(t, scope) {
    const sym = scope.lookup(t.name);
    if (!sym && t.name === "OUTPUT" && t.kind === "index") {
      this.typeExpr(t.index, scope);
      this.res.predeclared.set(t, "OUTPUT");
      return null;
    }
    if (!sym && t.name === "STACKPTR" && t.kind === "ref") {
      this.res.predeclared.set(t, "STACKPTR");
      return "address";
    }
    if (!sym)
      throw new SemaError(`undefined variable '${t.name}'`, t.pos);
    if (sym.kind === "proc")
      throw new SemaError(`cannot assign to procedure '${t.name}'`, t.pos);
    if (sym.kind === "label")
      throw new SemaError(`cannot assign to label '${t.name}'`, t.pos);
    this.res.symOf.set(t, sym);
    if (t.kind === "member") {
      return this.typeMember(t, scope);
    } else if (sym.decl.type.kind === "struct") {
      throw new SemaError(`assign to a member of structure '${t.name}', not to all of it`, t.pos);
    } else if (t.kind === "index") {
      if (!hasElements(sym.decl)) {
        throw new SemaError(`'${t.name}' is not an array`, t.pos);
      }
      this.typeExpr(t.index, scope);
    }
    const { type } = sym.decl;
    return type.kind === "array" ? type.element : type.kind;
  }
  typeMember(e, scope) {
    const sym = scope.lookup(e.name);
    if (!sym)
      throw new SemaError(`undefined identifier '${e.name}'`, e.pos);
    if (sym.kind !== "var" || sym.decl.type.kind !== "struct") {
      throw new SemaError(`'${e.name}' is not a STRUCTURE`, e.pos);
    }
    this.res.symOf.set(e, sym);
    const { members, count } = sym.decl.type;
    const member = members.find((m) => m.name === e.member);
    if (!member)
      throw new SemaError(`structure '${e.name}' has no member '${e.member}'`, e.pos);
    this.res.memberOf.set(e, member);
    if (count === undefined && e.index)
      throw new SemaError(`'${e.name}' is not an array of structures`, e.pos);
    const isArray = member.type.kind === "array";
    if (!isArray && e.memberIndex)
      throw new SemaError(`member '${e.member}' is not an array`, e.pos);
    if (e.index)
      this.typeExpr(e.index, scope);
    if (e.memberIndex)
      this.typeExpr(e.memberIndex, scope);
    return member.type.kind === "array" ? member.type.element : member.type.kind;
  }
  checkArgCount(call, n) {
    if (call.args.length !== n) {
      throw new SemaError(`${call.name} takes ${n} argument${n === 1 ? "" : "s"}, got ${call.args.length}`, call.pos);
    }
  }
  predeclaredFunction(e, scope) {
    if (e.name === "SCL" || e.name === "SCR") {
      this.checkArgCount(e, 2);
      for (const a of e.args)
        this.typeExpr(a, scope);
      this.res.predeclared.set(e, e.name);
      return { kind: this.res.typeOf.get(e.args[0])?.kind === "byte" ? "byte" : "word" };
    }
    if (!["DEC", "DOUBLE", "INPUT", "LENGTH", "LAST", "SIZE"].includes(e.name))
      return null;
    this.checkArgCount(e, 1);
    const arg = e.args[0];
    if (e.name === "DOUBLE") {
      this.typeExpr(arg, scope);
      this.res.predeclared.set(e, "DOUBLE");
      return { kind: "address" };
    }
    if (e.name === "DEC" || e.name === "INPUT") {
      this.typeExpr(arg, scope);
      this.res.predeclared.set(e, e.name);
      return { kind: "byte" };
    }
    const { count, unit } = this.extent(arg, scope);
    if (e.name !== "SIZE" && count === null)
      throw new SemaError(`${e.name} needs an array`, arg.pos);
    const value = e.name === "SIZE" ? (count ?? 1) * unit : e.name === "LENGTH" ? count : count - 1;
    this.res.constOf.set(e, value);
    return { kind: value > 255 ? "word" : "byte" };
  }
  extent(e, scope) {
    if (e.kind !== "ref" && e.kind !== "call" && e.kind !== "index" && e.kind !== "member") {
      throw new SemaError(`expected the name of a variable`, e.pos);
    }
    const sym = scope.lookup(e.name);
    if (!sym)
      throw new SemaError(`undefined identifier '${e.name}'`, e.pos);
    if (sym.kind !== "var" && sym.kind !== "param")
      throw new SemaError(`'${e.name}' is not a variable`, e.pos);
    if (sym.decl === this.res.memory)
      throw new SemaError(`the size of MEMORY is not known`, e.pos);
    const whole = extentOf(sym.decl.type);
    if (e.kind === "ref")
      return whole;
    if (e.kind === "member") {
      const { type } = sym.decl;
      if (type.kind !== "struct")
        throw new SemaError(`'${e.name}' is not a STRUCTURE`, e.pos);
      const member = type.members.find((m) => m.name === e.member);
      if (!member)
        throw new SemaError(`structure '${e.name}' has no member '${e.member}'`, e.pos);
      const all = extentOf(member.type);
      if (!e.memberIndex)
        return all;
      if (all.count === null)
        throw new SemaError(`member '${e.member}' is not an array`, e.pos);
      return { count: null, unit: all.unit };
    }
    if (whole.count === null)
      throw new SemaError(`'${e.name}' is not an array`, e.pos);
    return { count: null, unit: whole.unit };
  }
  typeExpr(e, scope) {
    const cached = this.res.typeOf.get(e);
    if (cached)
      return cached;
    const t = this.computeType(e, scope);
    this.res.typeOf.set(e, t);
    return t;
  }
  computeType(e, scope) {
    switch (e.kind) {
      case "num":
        return e.value > 255 ? { kind: "word" } : { kind: "byte" };
      case "str":
        return { kind: "string", length: e.value.length };
      case "ref": {
        const sym = scope.lookup(e.name);
        if (!sym && e.name === "STACKPTR") {
          this.res.predeclared.set(e, "STACKPTR");
          return { kind: "address" };
        }
        if (!sym && e.name === "CARRY") {
          this.res.predeclared.set(e, "CARRY");
          return { kind: "byte" };
        }
        if (!sym && ["ZERO", "SIGN", "PARITY"].includes(e.name)) {
          throw new SemaError(`the flag ${e.name} is not supported; test the value itself`, e.pos);
        }
        if (!sym)
          throw new SemaError(`undefined identifier '${e.name}'`, e.pos);
        this.res.symOf.set(e, sym);
        if (sym.kind === "label")
          throw new SemaError(`label '${e.name}' used as value`, e.pos);
        if (sym.kind === "proc") {
          if (sym.sig.params.length !== 0) {
            throw new SemaError(`procedure '${e.name}' expects arguments`, e.pos);
          }
          if (!sym.sig.return)
            throw new SemaError(`typeless procedure '${e.name}' has no value`, e.pos);
          this.recordCall(sym.proc, e.pos);
          return { kind: sym.sig.return };
        }
        if (sym.decl.type.kind === "struct") {
          throw new SemaError(`structure '${e.name}' has no value; name one of its members`, e.pos);
        }
        return { kind: elementOf(sym.decl.type) };
      }
      case "member":
        return { kind: this.typeMember(e, scope) };
      case "index": {
        const sym = scope.lookup(e.name);
        if (!sym)
          throw new SemaError(`undefined identifier '${e.name}'`, e.pos);
        if (sym.kind !== "var" && sym.kind !== "param") {
          throw new SemaError(`'${e.name}' is not indexable`, e.pos);
        }
        this.res.symOf.set(e, sym);
        if (!hasElements(sym.decl))
          throw new SemaError(`'${e.name}' is not an array`, e.pos);
        this.typeExpr(e.index, scope);
        return { kind: elementOf(sym.decl.type) };
      }
      case "call": {
        const sym = scope.lookup(e.name);
        const predeclared = sym ? null : this.predeclaredFunction(e, scope);
        if (predeclared)
          return predeclared;
        if (!sym)
          throw new SemaError(`undefined identifier '${e.name}'`, e.pos);
        this.res.symOf.set(e, sym);
        if (sym.kind === "var" || sym.kind === "param") {
          if (!hasElements(sym.decl)) {
            throw new SemaError(`'${e.name}' is not indexable`, e.pos);
          }
          if (e.args.length !== 1) {
            throw new SemaError(`array '${e.name}' requires a single index`, e.pos);
          }
          this.typeExpr(e.args[0], scope);
          return { kind: elementOf(sym.decl.type) };
        }
        if (sym.kind !== "proc") {
          throw new SemaError(`'${e.name}' is not callable`, e.pos);
        }
        if (sym.sig.params.length !== e.args.length) {
          throw new SemaError(`procedure '${e.name}' expects ${sym.sig.params.length} args, got ${e.args.length}`, e.pos);
        }
        this.recordCall(sym.proc, e.pos);
        for (const a of e.args)
          this.typeExpr(a, scope);
        if (!sym.sig.return)
          throw new SemaError(`typeless procedure '${e.name}' has no value`, e.pos);
        return { kind: sym.sig.return };
      }
      case "builtin": {
        if (scope.lookup(e.name))
          throw new SemaError(`'${e.name}' is declared here, so the built-in ${e.name} cannot be used`, e.pos);
        for (const a of e.args)
          this.typeExpr(a, scope);
        switch (e.name) {
          case "LOW":
          case "HIGH":
            if (e.args.length !== 1)
              throw new SemaError(`${e.name} takes 1 argument`, e.pos);
            return { kind: "byte" };
          case "SHR":
          case "SHL":
          case "ROR":
          case "ROL": {
            if (e.args.length !== 2)
              throw new SemaError(`${e.name} takes 2 arguments`, e.pos);
            const valT = this.res.typeOf.get(e.args[0]);
            return valT?.kind === "word" || valT?.kind === "address" ? { kind: "word" } : { kind: "byte" };
          }
        }
      }
      case "addrOf": {
        const sym = scope.lookup(e.name);
        if (!sym)
          throw new SemaError(`undefined identifier '${e.name}'`, e.pos);
        this.res.symOf.set(e, sym);
        if (sym.kind === "label") {
          if (e.target)
            throw new SemaError(`label '${e.name}' has no elements or members`, e.pos);
          this.res.labelTaken = true;
          return { kind: "address" };
        }
        if (sym.kind === "proc")
          this.res.addressTaken.add(sym.proc);
        const t = e.target;
        if (t?.kind === "member")
          this.typeMember(t, scope);
        else if (t?.kind === "index") {
          const type = sym.kind === "proc" ? undefined : sym.decl.type;
          if (sym.kind === "proc" || !(hasElements(sym.decl) || type?.kind === "struct" && type.count !== undefined)) {
            throw new SemaError(`'${e.name}' is not an array`, e.pos);
          }
          this.res.symOf.set(t, sym);
          this.typeExpr(t.index, scope);
        }
        return { kind: "address" };
      }
      case "list":
        for (const v of e.values)
          this.typeExpr(v, scope);
        return { kind: "address" };
      case "embed": {
        const target = this.checkTarget(e.target, scope);
        if (this.res.predeclared.has(e.target) || target === null) {
          throw new SemaError(`cannot use := with ${e.target.name}`, e.pos);
        }
        return promote({ kind: target }, this.typeExpr(e.value, scope), e.pos);
      }
      case "un":
        return this.typeExpr(e.arg, scope);
      case "bin": {
        const lt = this.typeExpr(e.lhs, scope);
        const rt = this.typeExpr(e.rhs, scope);
        switch (e.op) {
          case "=":
          case "<>":
          case "<":
          case ">":
          case "<=":
          case ">=":
            return { kind: "byte" };
          default:
            return promote(lt, rt, e.pos);
        }
      }
    }
  }
}
function reenters(res, caller, callee) {
  if (!callee.reentrant || !caller)
    return false;
  return canReach(res, callee, caller) || res.inInterrupt.has(caller) && res.outsideInterrupt.has(callee);
}
function isPointer(sym) {
  return (sym.kind === "var" || sym.kind === "param") && ["word", "address"].includes(sym.decl.type.kind);
}
function calledBy(res, caller) {
  const direct = res.calls.get(caller)?.keys() ?? [];
  return res.addressCalls.has(caller) ? [...direct, ...res.byAddress] : direct;
}
function canReach(res, from, to, seen = new Set) {
  if (from === to)
    return true;
  if (seen.has(from))
    return false;
  seen.add(from);
  for (const next of calledBy(res, from)) {
    if (canReach(res, next, to, seen))
      return true;
  }
  return false;
}
function hasElements(d) {
  return d.type.kind === "array" || d.type.kind !== "struct" && d.based !== undefined;
}
function elementOf(t) {
  if (t.kind === "struct")
    throw new Error("internal: a structure has no element type");
  return t.kind === "array" ? t.element : t.kind;
}
function extentOf(t) {
  switch (t.kind) {
    case "byte":
      return { count: null, unit: 1 };
    case "word":
    case "address":
      return { count: null, unit: 2 };
    case "array":
      return { count: t.size, unit: t.element === "byte" ? 1 : 2 };
    case "struct":
      return { count: t.count ?? null, unit: t.stride };
  }
}
function scalarOf(t, pos, allowScalarOnly) {
  if (t.kind === "struct")
    throw new SemaError(`a parameter cannot be a STRUCTURE; pass its address`, pos);
  if (t.kind === "array") {
    if (allowScalarOnly)
      throw new SemaError(`array not allowed here`, pos);
    return t.element;
  }
  return t.kind;
}
function promote(l, r, pos) {
  const lk = scalarKindOf(l, pos);
  const rk = scalarKindOf(r, pos);
  if (lk === "word" || rk === "word")
    return { kind: "word" };
  if (lk === "address" || rk === "address")
    return { kind: "address" };
  return { kind: "byte" };
}
function scalarKindOf(t, pos) {
  if (t.kind === "byte" || t.kind === "word" || t.kind === "address")
    return t.kind;
  throw new SemaError(`expected scalar, got ${t.kind}`, pos);
}

// src/asm.ts
function op(name, ...args) {
  return { kind: "op", op: name, args };
}
function format2(lines) {
  return lines.map(formatLine).join(`
`) + `
`;
}
function formatLine(l) {
  switch (l.kind) {
    case "text":
      return l.text;
    case "label":
      return `${l.name}:`;
    case "op":
      return l.args.length === 0 ? `    ${l.op}` : `    ${l.op.padEnd(4)} ${l.args.join(", ")}`;
  }
}
function parseAsm(source) {
  return source.split(`
`).map((raw) => {
    const text = raw.trim();
    if (text.endsWith(":"))
      return { kind: "label", name: text.slice(0, -1) };
    const [name, ...rest] = text.split(/\s+/);
    const args = rest.join(" ");
    return op(name, ...args === "" ? [] : args.split(/,\s*/));
  });
}
var CYCLES = {
  lxi: 10,
  lda: 13,
  sta: 13,
  lhld: 16,
  shld: 16,
  inx: 5,
  dcx: 5,
  dad: 10,
  xchg: 4,
  push: 11,
  pop: 10,
  jmp: 10,
  jz: 10,
  jnz: 10,
  jc: 10,
  jnc: 10,
  call: 17,
  ret: 10,
  rz: 8,
  rnz: 8,
  rc: 8,
  rnc: 8,
  pchl: 5,
  sphl: 5,
  in: 10,
  out: 10
};
var LONG = new Set(["lxi", "lda", "sta", "lhld", "shld", "jmp", "jz", "jnz", "jc", "jnc", "call"]);
var IMMEDIATE = new Set(["mvi", "adi", "aci", "sui", "sbi", "ani", "ori", "xri", "cpi", "in", "out"]);
function cost(lines) {
  let cycles = 0, bytes = 0;
  for (const l of lines) {
    if (l.kind !== "op")
      continue;
    const m = l.args.includes("m"), immediate = IMMEDIATE.has(l.op);
    bytes += LONG.has(l.op) ? 3 : immediate ? 2 : 1;
    if (l.op === "mov")
      cycles += m ? 7 : 5;
    else if (l.op === "mvi")
      cycles += m ? 10 : 7;
    else if (l.op === "inr" || l.op === "dcr")
      cycles += m ? 10 : 5;
    else
      cycles += CYCLES[l.op] ?? (m || immediate ? 7 : 4);
  }
  return { cycles, bytes };
}

// src/labels.ts
var RESERVED = new Set(["equ", "high", "low", "start"]);
var GENERATED = /^(l\d+_|rt_)/;

class Labels {
  byNode = new Map;
  taken = new Set;
  externals = new Map;
  constructor(res) {
    const { procs } = res;
    const addLocals = (proc) => {
      for (const d of res.declsOf.get(proc))
        this.add(d, `${proc.name}_${d.name}`);
    };
    this.addExternals(res);
    for (const proc of procs)
      if (proc.linkage === "public")
        this.add(proc, proc.name);
    for (const d of res.declsOf.get(null))
      if (d.linkage === "public")
        this.add(d, d.name);
    for (const proc of procs)
      if (proc.linkage !== "external")
        this.add(proc, proc.name);
    for (const proc of procs)
      if (isElsewhere(proc))
        addLocals(proc);
    for (const d of res.declsOf.get(null))
      this.add(d, d.name);
    for (const proc of procs)
      if (!isElsewhere(proc))
        addLocals(proc);
    this.add(res.memory, res.memory.name);
    for (const sym of res.global.symbols()) {
      if (sym.kind === "label")
        this.add(sym, sym.name);
    }
    for (const proc of procs) {
      for (const sym of res.scopeOf.get(proc).symbols()) {
        if (sym.kind === "label")
          this.add(sym, `${proc.name}_${sym.name}`);
      }
    }
  }
  addExternals(res) {
    const first = new Map;
    const share = (node, name, proc) => {
      if (!first.has(name)) {
        this.add(node, name);
        first.set(name, proc);
        this.externals.set(name, this.get(node));
        return;
      }
      this.byNode.set(node, this.externals.get(name));
    };
    const slots = (p) => p.params.map((n) => res.declsOf.get(p).find((d) => d.name === n));
    for (const p of res.procs) {
      if (p.linkage !== "external")
        continue;
      const known = first.get(p.name);
      share(p, p.name, p);
      if (known)
        slots(p).forEach((d, i) => {
          const other = slots(known)[i];
          if (other)
            this.byNode.set(d, this.get(other));
        });
      else
        for (const d of slots(p))
          this.add(d, `${p.name}_${d.name}`);
    }
    for (const d of [...res.declsOf.values()].flat())
      if (d.linkage === "external")
        share(d, d.name, null);
    for (const scope of [res.global, ...res.modules.values(), ...res.scopeOf.values()]) {
      for (const sym of scope.symbols())
        if (sym.kind === "label" && sym.linkage)
          share(sym, sym.name, null);
    }
  }
  alias(decl, place) {
    this.byNode.set(decl, place);
  }
  ofDecl(decl) {
    return this.get(decl);
  }
  ofProc(proc) {
    return this.get(proc);
  }
  ofSym(sym) {
    if (sym.kind === "proc")
      return this.get(sym.proc);
    return this.get(sym.kind === "label" ? sym : sym.decl);
  }
  get(node) {
    const label = this.byNode.get(node);
    if (!label)
      throw new Error("internal: symbol has no asm label");
    return label;
  }
  add(node, name) {
    if (this.byNode.has(node))
      return;
    const base = name.toLowerCase();
    let label = base;
    for (let n = 2;this.taken.has(label) || RESERVED.has(label) || GENERATED.test(label); n++) {
      label = GENERATED.test(base) ? `u_${base}_${n}` : `${base}_${n}`;
    }
    this.taken.add(label);
    this.byNode.set(node, label);
  }
}

// src/peephole.ts
var INVERSE = {
  jz: "jnz",
  jnz: "jz",
  jc: "jnc",
  jnc: "jc"
};
var GENERATED2 = /^L\d+_/;
var SETS_ZERO_FROM_A = new Set([
  "add",
  "adi",
  "adc",
  "aci",
  "sub",
  "sui",
  "sbb",
  "sbi",
  "ana",
  "ani",
  "ora",
  "ori",
  "xra",
  "xri"
]);
var CHANGES_ONLY_A = new Set([...SETS_ZERO_FROM_A, "rlc", "rrc", "ral", "rar", "cma"]);
function peephole(lines, isVolatile) {
  let code = lines;
  for (;; ) {
    const before = code.length;
    const jumps = simplifyJumps(code);
    code = dropLoads(jumps.code, isVolatile);
    if (!jumps.changed && code.length === before)
      return code;
  }
}
function isOp(l, ...names) {
  return l?.kind === "op" && names.includes(l.op);
}
function isJump(l) {
  return isOp(l, "jmp") || isCondJump(l);
}
function isCondJump(l) {
  return l?.kind === "op" && l.op in INVERSE;
}
function simplifyJumps(input) {
  let changed = false;
  const referenced = new Set;
  for (const l of input)
    if (l.kind === "op")
      for (const a of l.args)
        referenced.add(a);
  const code = input.filter((l) => l.kind !== "label" || !GENERATED2.test(l.name) || referenced.has(l.name));
  const landing = new Map;
  let next;
  for (let i = code.length - 1;i >= 0; i--) {
    const l = code[i];
    if (l.kind === "op")
      next = l;
    else if (l.kind === "label" && next)
      landing.set(l.name, next);
  }
  const finalTarget = (label) => {
    const seen = new Set;
    for (let t = label;; ) {
      const at = landing.get(t);
      if (seen.has(t) || !isOp(at, "jmp"))
        return t;
      seen.add(t);
      t = at.args[0];
    }
  };
  const reaches = (from, label) => {
    for (let i = from;; i++) {
      const l = code[i];
      if (l?.kind === "label" && l.name === label)
        return true;
      if (l?.kind !== "label")
        return false;
    }
  };
  const out = [];
  for (let i = 0;i < code.length; i++) {
    const l = code[i];
    const prev = out.at(-1);
    const following = code[i + 1];
    if (l.kind !== "op") {
      out.push(l);
      continue;
    }
    if (isOp(prev, "jmp", "ret", "pchl") && !isOp(l, "dw", "ds", "org")) {
      changed = true;
      continue;
    }
    if (isJump(l)) {
      const target = finalTarget(l.args[0]);
      if (reaches(i + 1, l.args[0])) {
        changed = true;
        continue;
      }
      if (isOp(landing.get(target), "ret")) {
        out.push(op(l.op === "jmp" ? "ret" : `r${l.op.slice(1)}`));
        changed = true;
        continue;
      }
      if (isCondJump(l) && isOp(following, "jmp") && reaches(i + 2, l.args[0])) {
        out.push(op(INVERSE[l.op], following.args[0]));
        changed = true;
        i++;
        continue;
      }
      if (target !== l.args[0]) {
        out.push(op(l.op, target));
        changed = true;
        continue;
      }
    }
    if (isOp(l, "call") && nextOpIs(code, i + 1, "ret")) {
      out.push(op("jmp", l.args[0]));
      changed = true;
      continue;
    }
    if (isOp(l, "xchg") && isOp(prev, "xchg")) {
      out.pop();
      changed = true;
      continue;
    }
    if (isOp(l, "mov") && isOp(prev, "mov") && l.args[0] === prev.args[1] && l.args[1] === prev.args[0]) {
      changed = true;
      continue;
    }
    if (isOp(l, "ora") && l.args[0] === "a" && isOp(following, "jz", "jnz") && zeroFlagShowsA(prev)) {
      changed = true;
      continue;
    }
    out.push(l);
  }
  return { code: out, changed: changed || out.length !== input.length };
}
function nextOpIs(code, from, name) {
  let i = from;
  while (code[i]?.kind === "label")
    i++;
  return isOp(code[i], name);
}
function zeroFlagShowsA(l) {
  if (l?.kind !== "op")
    return false;
  return SETS_ZERO_FROM_A.has(l.op) || isOp(l, "inr", "dcr") && l.args[0] === "a";
}

class Known {
  a = new Set;
  hl = new Set;
  forget() {
    this.a.clear();
    this.hl.clear();
  }
  memoryChanged(label) {
    for (const facts of [this.a, this.hl]) {
      for (const f of facts) {
        if (f[0] === "@" && (label === undefined || baseLabel(f.slice(1)) === baseLabel(label)))
          facts.delete(f);
      }
    }
  }
}
function baseLabel(label) {
  return label.split(/[+-]/)[0];
}
function constant(text) {
  return /^\d[0-9a-f]*h$/i.test(text) ? `=${parseInt(text, 16)}` : `=${text}`;
}
function dropLoads(code, isVolatile) {
  const known = new Known;
  return code.filter((l) => {
    if (l.kind === "text")
      return true;
    if (l.kind === "label") {
      known.forget();
      return true;
    }
    const [x = "", y = ""] = l.args;
    const load = (facts, fact, keep) => {
      if (facts.has(fact))
        return false;
      facts.clear();
      if (keep)
        facts.add(fact);
      return true;
    };
    const store = (facts) => {
      const shared = isVolatile(baseLabel(x));
      known.memoryChanged(shared ? undefined : x);
      if (!shared)
        facts.add(`@${x}`);
      return true;
    };
    const written = (reg) => {
      if (reg === "a")
        known.a.clear();
      if (reg === "h" || reg === "l")
        known.hl.clear();
      if (reg === "m")
        known.memoryChanged();
      return true;
    };
    switch (l.op) {
      case "lda":
        return load(known.a, `@${x}`, !isVolatile(baseLabel(x)));
      case "lhld":
        return load(known.hl, `@${x}`, !isVolatile(baseLabel(x)));
      case "sta":
        return store(known.a);
      case "shld":
        return store(known.hl);
      case "mvi":
        return x === "a" ? load(known.a, constant(y), true) : written(x);
      case "lxi":
        return x === "h" ? load(known.hl, constant(y), true) : true;
      case "mov":
      case "inr":
      case "dcr":
      case "inx":
      case "dcx":
        return written(x);
      case "dad":
      case "xchg":
        return written("h");
      case "pop":
        return written(x === "psw" ? "a" : x);
      case "in":
        return written("a");
      case "out":
      case "push":
      case "cmp":
      case "cpi":
      case "jz":
      case "jnz":
      case "jc":
      case "jnc":
      case "rz":
      case "rnz":
      case "rc":
      case "rnc":
        return true;
    }
    if ((l.op === "ora" || l.op === "ana") && x === "a")
      return true;
    if (CHANGES_ONLY_A.has(l.op))
      return written("a");
    known.forget();
    return true;
  });
}

// src/runtime.ts
var RUNTIME = {
  rt_call: `rt_call:
    pchl`,
  rt_move: `rt_move:
    mov  a, b
    ora  c
    rz
    dcx  b
    inr  b
    inr  c
rt_move_loop:
    mov  a, m
    stax d
    inx  h
    inx  d
    dcr  c
    jnz  rt_move_loop
    dcr  b
    jnz  rt_move_loop
    ret`,
  rt_time: `rt_time:
    ora  a
    rz
rt_time_loop:
    mvi  b, 12
rt_time_unit:
    dcr  b
    jnz  rt_time_unit
    dcr  a
    jnz  rt_time_loop
    ret`,
  rt_mul8: `rt_mul8:
    mov  c, a
    mvi  a, 0
    mvi  d, 8
rt_mul8_loop:
    add  a
    mov  e, a
    mov  a, c
    add  a
    mov  c, a
    mov  a, e
    jnc  rt_mul8_skip
    add  b
rt_mul8_skip:
    dcr  d
    jnz  rt_mul8_loop
    ret`,
  rt_div8: `rt_div8:
    mov  c, a
    lxi  d, 0800h
rt_div8_loop:
    mov  a, c
    add  a
    mov  c, a
    mov  a, e
    ral
    jc   rt_div8_sub
    cmp  b
    jc   rt_div8_next
rt_div8_sub:
    sub  b
    inr  c
rt_div8_next:
    mov  e, a
    dcr  d
    jnz  rt_div8_loop
    mov  a, c
    ret`,
  rt_mod8: `rt_mod8:
    call rt_div8
    mov  a, e
    ret`,
  rt_mul16: `rt_mul16:
    mov  b, h
    mov  c, l
    lxi  h, 0
    mvi  a, 16
rt_mul16_loop:
    push psw
    dad  h
    ora  a
    mov  a, c
    ral
    mov  c, a
    mov  a, b
    ral
    mov  b, a
    jnc  rt_mul16_skip
    dad  d
rt_mul16_skip:
    pop  psw
    dcr  a
    jnz  rt_mul16_loop
    ret`,
  rt_div16: `rt_div16:
    mov  b, d
    mov  c, e
    xchg
    lxi  h, 0
    mvi  a, 16
rt_div16_loop:
    push psw
    xchg
    dad  h
    xchg
    mov  a, l
    ral
    mov  l, a
    mov  a, h
    ral
    mov  h, a
    jc   rt_div16_sub
    mov  a, l
    sub  c
    mov  a, h
    sbb  b
    jc   rt_div16_next
rt_div16_sub:
    mov  a, l
    sub  c
    mov  l, a
    mov  a, h
    sbb  b
    mov  h, a
    inr  e
rt_div16_next:
    pop  psw
    dcr  a
    jnz  rt_div16_loop
    xchg
    ret`,
  rt_mod16: `rt_mod16:
    call rt_div16
    xchg
    ret`
};
var RUNTIME_NEEDS = {
  rt_mod8: ["rt_div8"],
  rt_mod16: ["rt_div16"]
};

// src/usage.ts
class Usage {
  res;
  addressed = new Set;
  usedIn = new Map;
  outlives = new Set;
  byProc = new Map;
  pinned = new Set;
  shared = new Set;
  constructor(program, res) {
    this.res = res;
    for (const node of nodes(program)) {
      if (node.kind !== "addrOf")
        continue;
      const decl = this.declOf(res.symOf.get(node));
      if (decl)
        this.addressed.add(decl);
    }
    this.findPinned(program);
    this.findCounters(program.items, null);
    for (const proc of res.procs) {
      this.findCounters(proc.body, proc);
      this.byProc.set(proc, this.direct(proc.body).touched);
    }
    this.findShared(program);
    for (const proc of res.leaves) {
      for (const it of proc.body)
        if (it.kind === "decl" && proc.params.includes(it.name))
          this.outlives.add(it);
    }
    for (const [proc, decls] of this.byProc) {
      if (proc.reentrant) {
        for (const d of decls)
          if (!res.declsOf.get(proc).includes(d))
            this.outlives.add(d);
      }
    }
  }
  findPinned(program) {
    for (const node of nodes(program)) {
      if (node.kind !== "call")
        continue;
      const call = node, callee = this.res.symOf.get(call);
      if (callee?.kind === "proc" && !callee.proc.regs && !callee.proc.reentrant)
        continue;
      for (const e of nodes(call.args)) {
        if (e.kind !== "embed")
          continue;
        const decl = this.declOf(this.res.symOf.get(e.target));
        if (decl)
          this.pinned.add(decl);
      }
    }
  }
  findShared(program) {
    if (this.res.inInterrupt.size === 0)
      return;
    const used = (procs) => [...procs].flatMap((p) => [...this.byProc.get(p)]);
    const inside = new Set(this.res.inInterrupt);
    for (const p of this.byProc.keys())
      if ([...inside].some((q) => this.callsBack(q, p)))
        inside.add(p);
    const main = this.direct(program.items).touched;
    const outside = new Set([...main, ...used(this.res.outsideInterrupt)]);
    for (const d of used(inside))
      if (outside.has(d))
        this.shared.add(d);
  }
  isPrivate(d) {
    return d.at === undefined && d.based === undefined && !d.linkage && !this.addressed.has(d) && !this.shared.has(d) && !this.pinned.has(d);
  }
  isCounterOnly(d) {
    return this.isPrivate(d) && !this.outlives.has(d);
  }
  findCounters(items, owner) {
    const elsewhere = (d) => this.usedIn.has(d) && this.usedIn.get(d) !== owner;
    const visit = (x, counters) => {
      if (typeof x !== "object" || x === null)
        return;
      const s = x;
      if (s.kind === "proc")
        return;
      if (s.kind !== "iter")
        for (const d of this.declsOf(this.res.symOf.get(x))) {
          if (!counters.has(d) || elsewhere(d))
            this.outlives.add(d);
          this.usedIn.set(d, owner);
        }
      const counter = s.kind === "iter" ? this.declOf(this.res.symOf.get(s)) : undefined;
      if (s.kind === "iter" && counter) {
        if (elsewhere(counter))
          this.outlives.add(counter);
        this.usedIn.set(counter, owner);
        visit(s.from, counters);
        const inside = new Set(counters).add(counter);
        for (const part of [s.to, s.step, s.body])
          visit(part, inside);
        return;
      }
      for (const [key, value] of Object.entries(x))
        if (key !== "pos")
          visit(value, counters);
    };
    visit(items, new Set);
  }
  loop(parts) {
    const { touched, written, called } = this.direct(parts);
    const outside = new Set;
    for (const [proc, decls] of this.byProc) {
      if ([...called].some((c) => canReach(this.res, c, proc) || this.callsBack(c, proc))) {
        for (const d of decls)
          outside.add(d);
      }
    }
    const kinds = new Set([...ownNodes(parts)].map((n) => n.kind));
    const { callsAddress, labelTaken, publicLabels } = this.res;
    const unknown = [...ownNodes(parts)].some((n) => callsAddress.has(n));
    const lost = [...called].some((c) => this.unwinds(c)) || unknown && (labelTaken || publicLabels);
    const setsStack = [...ownNodes(parts)].some((n) => n.kind === "assign" && n.targets.some((t) => this.res.predeclared.get(t) === "STACKPTR"));
    const exits = kinds.has("goto") || kinds.has("return") || setsStack;
    return { noRegister: lost || kinds.has("label"), exits, touched, written, outside };
  }
  unwinds(from) {
    const { unwinds, publicLabels, labelTaken } = this.res;
    return [...unwinds.values()].some(({ from: p }) => canReach(this.res, from, p) || this.callsBack(from, p)) || publicLabels && [...this.byProc.keys()].some((p) => (p.linkage === "external" || this.res.addressCalls.has(p)) && canReach(this.res, from, p)) || labelTaken && [...this.byProc.keys()].some((p) => this.goesOutside(p) && canReach(this.res, from, p));
  }
  goesOutside(p) {
    return isElsewhere(p) || this.res.leaves.has(p) || this.res.addressCalls.has(p);
  }
  callsBack(from, to) {
    const external = [...this.byProc.keys()].some((p) => this.goesOutside(p) && canReach(this.res, from, p));
    return external && [...this.res.addressTaken, ...this.res.procs.filter((p) => p.linkage === "public")].some((p) => canReach(this.res, p, to));
  }
  direct(items) {
    const touched = new Set, written = new Set, called = new Set;
    const touch = (sym) => {
      if (sym?.kind === "proc")
        called.add(sym.proc);
      for (const d of this.declsOf(sym))
        touched.add(d);
    };
    for (const node of ownNodes(items)) {
      touch(this.res.symOf.get(node));
      if (this.res.callsAddress.has(node))
        for (const p of this.res.byAddress)
          called.add(p);
      const s = node;
      if (s.kind === "iter") {
        const counter = this.declOf(this.res.symOf.get(s));
        if (counter)
          written.add(counter);
      } else if (s.kind === "assign" || node.kind === "embed") {
        const { targets, target } = node;
        for (const t of targets ?? [target]) {
          const decl = this.declOf(this.res.symOf.get(t));
          if (decl)
            written.add(decl);
        }
      }
    }
    return { touched, written, called };
  }
  declsOf(sym) {
    const decl = this.declOf(sym);
    const pointer = decl && this.declOf(this.res.baseOf.get(decl));
    return [decl, pointer].filter((d) => d !== undefined);
  }
  declOf(sym) {
    return sym?.kind === "var" || sym?.kind === "param" ? sym.decl : undefined;
  }
}

// src/carry.ts
var USES = new Set(["CARRY", "SCL", "SCR"]);

class CarryFlow {
  res;
  isConst;
  isZero;
  saves = new Set;
  blind = new Set;
  last = new Set;
  owner = null;
  changed = false;
  atLabel = new Map;
  atEntry = new Map;
  atExit = new Map;
  constructor(program, res, isConst, isZero) {
    this.res = res;
    this.isConst = isConst;
    this.isZero = isZero;
    if (![...nodes(program)].some((n) => this.uses(n)))
      return;
    do {
      this.changed = false;
      this.blind.clear();
      this.owner = null;
      this.last = new Set;
      this.items(program.items);
      for (const proc of res.procs) {
        this.owner = proc;
        this.last = new Set(this.atEntry.get(proc));
        this.items(proc.body);
        this.join(this.atExit, proc);
      }
    } while (this.changed);
  }
  uses(e) {
    return USES.has(this.res.predeclared.get(e) ?? "") || e.kind === "bin" && (e.op === "PLUS" || e.op === "MINUS");
  }
  join(map, key) {
    let known = map.get(key);
    if (!known)
      map.set(key, known = new Set);
    const before = known.size;
    for (const e of this.last)
      known.add(e);
    if (known.size !== before)
      this.changed = true;
  }
  either(one, other) {
    this.last = new Set([...one, ...other]);
  }
  use(e) {
    if (this.last.size === 0)
      this.blind.add(e);
    else
      this.blind.delete(e);
    for (const op of this.last)
      this.saves.add(op);
  }
  items(items) {
    for (const it of items)
      this.item(it);
  }
  loop(head, body) {
    for (let start = this.last;; ) {
      this.last = new Set(start);
      head();
      const end = this.last;
      body();
      const again = new Set([...start, ...this.last]);
      if (again.size === start.size) {
        this.last = end;
        return;
      }
      start = again;
    }
  }
  item(s) {
    switch (s.kind) {
      case "assign":
        this.expr(s.value);
        for (const t of s.targets)
          this.target(t);
        return;
      case "if": {
        this.expr(s.cond);
        const after = this.last;
        this.last = new Set(after);
        this.item(s.then);
        const then = this.last;
        this.last = new Set(after);
        if (s.else)
          this.item(s.else);
        this.either(then, this.last);
        return;
      }
      case "do":
        this.items(s.body);
        return;
      case "while":
        this.loop(() => this.expr(s.cond), () => this.items(s.body));
        return;
      case "iter":
        this.expr(s.from);
        this.loop(() => this.expr(s.to), () => {
          this.items(s.body);
          if (s.step)
            this.expr(s.step);
        });
        return;
      case "case": {
        this.expr(s.selector);
        const start = this.last, ends = new Set(start);
        for (const c of s.cases) {
          this.last = new Set(start);
          this.item(c);
          for (const e of this.last)
            ends.add(e);
        }
        this.last = ends;
        return;
      }
      case "call": {
        for (const a of s.args)
          this.expr(a);
        const sym = this.res.symOf.get(s);
        if (sym?.kind === "proc")
          this.call([sym.proc]);
        else if (this.res.callsAddress.has(s))
          this.call([...this.res.byAddress]);
        return;
      }
      case "return":
        if (s.value)
          this.expr(s.value);
        if (this.owner)
          this.join(this.atExit, this.owner);
        this.last = new Set;
        return;
      case "label": {
        const scope = this.owner ? this.res.scopeOf.get(this.owner) : this.res.global;
        const sym = scope.lookupLocal(s.name);
        if (sym && !s.linkage)
          this.either(this.last, this.atLabel.get(sym) ?? new Set);
        return;
      }
      case "goto": {
        const sym = this.res.symOf.get(s);
        if (sym?.kind === "label")
          this.join(this.atLabel, sym);
        this.last = new Set;
        return;
      }
    }
  }
  call(procs) {
    const before = this.last, after = new Set;
    for (const p of procs) {
      if (isElsewhere(p))
        continue;
      this.last = before;
      this.join(this.atEntry, p);
      for (const e of this.atExit.get(p) ?? [])
        after.add(e);
    }
    this.last = after;
  }
  target(t) {
    if (t.kind === "index")
      this.expr(t.index, false);
    if (t.kind === "member") {
      for (const i of [t.index, t.memberIndex])
        if (i)
          this.expr(i, false);
    }
  }
  expr(e, counts = true) {
    if (this.res.constOf.has(e) || this.isConst(e))
      return;
    const done = () => {
      if (counts)
        this.last = new Set([e]);
    };
    switch (e.kind) {
      case "num":
      case "str":
      case "list":
        return;
      case "addrOf":
        if (e.target)
          this.target(e.target);
        return;
      case "index":
      case "member":
        this.target(e);
        return;
      case "un":
        this.expr(e.arg, counts);
        return;
      case "embed":
        this.expr(e.value, counts);
        this.target(e.target);
        return;
      case "ref":
      case "call": {
        const sym = this.res.symOf.get(e), args = e.kind === "call" ? e.args : [];
        if (sym && sym.kind !== "proc") {
          for (const a of args)
            this.expr(a, false);
          return;
        }
        const known = this.res.predeclared.get(e);
        const sum = known === "DEC" ? args[0] : null;
        if (sum?.kind === "bin" && (sum.op === "+" || sum.op === "PLUS")) {
          this.expr(sum.lhs, counts);
          this.expr(sum.rhs, counts);
          if (sum.op === "PLUS")
            this.use(sum);
        } else
          for (const a of args)
            this.expr(a, counts);
        if (this.uses(e))
          this.use(e);
        if (known === "DEC")
          done();
        if ((known === "SCL" || known === "SCR") && !this.isZero(args[1])) {
          const before = this.last;
          done();
          if (!this.isConst(args[1]))
            this.either(before, this.last);
        }
        if (sym)
          this.call([sym.proc]);
        return;
      }
      case "bin": {
        this.expr(e.lhs, counts);
        this.expr(e.rhs, counts);
        if (this.uses(e))
          this.use(e);
        if (["+", "-", "PLUS", "MINUS"].includes(e.op))
          done();
        return;
      }
      case "builtin": {
        for (const a of e.args)
          this.expr(a, counts);
        if (e.name === "LOW" || e.name === "HIGH")
          return;
        if (this.isZero(e.args[1]))
          return;
        const before = this.last;
        done();
        if (!this.isConst(e.args[1]))
          this.either(before, this.last);
        return;
      }
    }
  }
}

// src/codegen.ts
var STACK_SLOT = "rt_sp";
var CARRY_SLOT = "rt_carry";
var OWN_STACK = "rt_stack";
var OWN_STACK_SIZE = 256;

class CodegenError extends Error {
  pos;
  constructor(message, pos) {
    super(`${where(pos)}: ${message}`);
    this.pos = pos;
  }
}
function generate(program, res, opts = {}) {
  const cg = new Codegen(program, res, opts);
  return cg.run();
}

class Codegen {
  program;
  res;
  opts;
  out = [];
  labelCounter = 0;
  procs = [];
  absolute = new Map;
  overlaid = new Set;
  currentProc = null;
  usedRuntime = new Set;
  labels;
  usage;
  carry;
  shared;
  reg = null;
  loopRegs = new Map;
  counters = new Set;
  interruptEnd = null;
  lists = new Map;
  stackSlot = false;
  nestedCycles = 0;
  constructor(program, res, opts) {
    this.program = program;
    this.res = res;
    this.opts = opts;
    this.labels = new Labels(res);
    this.usage = new Usage(program, res);
    for (const d of this.allDecls())
      this.placeAt(d);
    this.shared = new Set([...this.absolute.keys(), ...this.usage.shared].map((d) => this.labels.ofDecl(d)));
    for (const d of this.allDecls())
      if (d.linkage === "external")
        this.shared.add(this.labels.ofDecl(d));
    if (this.interrupts().length > 0)
      for (const base of this.overlaid)
        this.shared.add(base);
    const isConst = (e) => this.fold(e, "word") !== null || ![...nodes(e)].some((n) => n.kind === "list") && this.constText(e, "word") !== null;
    this.carry = new CarryFlow(program, res, isConst, (e) => this.fold(e, "byte") === 0);
  }
  run() {
    const origin = this.opts.origin ?? this.program.origin ?? 256;
    this.text(`; generated by plm-80`);
    const { externals } = this.labels;
    if (externals.size > 0)
      this.text(`; defined elsewhere: ${[...externals.values()].join(", ")}`);
    this.emitAbsoluteEqus();
    this.emitVectors(origin);
    this.label("start");
    if (this.opts.stack !== undefined)
      this.ins("lxi", "sp", hex16(this.opts.stack));
    else if (this.ownStack())
      this.ins("lxi", "sp", OWN_STACK);
    else if (this.opts.cpm) {
      this.ins("lhld", hex16(6));
      this.ins("sphl");
    }
    this.procs = this.res.procs.filter((p) => this.isUsed(p));
    this.planStack();
    for (const item of this.program.items) {
      if (item.kind !== "decl" && item.kind !== "proc")
        this.emitStmt(item);
    }
    if (this.interrupts().length > 0)
      this.ins("di");
    if (this.opts.cpm)
      this.ins("jmp", hex16(0));
    else
      this.ins("hlt");
    for (const proc of this.procs) {
      if (isElsewhere(proc)) {
        if (this.hasEntry(proc)) {
          this.blank();
          this.emitEntry(proc);
        }
        continue;
      }
      this.blank();
      this.emitProc(proc);
    }
    for (const name of this.usedRuntime) {
      for (const dep of RUNTIME_NEEDS[name] ?? [])
        this.usedRuntime.add(dep);
      this.blank();
      const body = RUNTIME[name];
      if (!body)
        throw new Error(`internal: unknown runtime helper '${name}'`);
      this.out.push(...parseAsm(body));
    }
    this.out = this.optimize(this.out);
    this.blank();
    this.emitData();
    this.ins("end");
    return format2(this.out);
  }
  optimize(lines) {
    return peephole(lines, (label) => this.shared.has(label));
  }
  interrupts() {
    return this.res.procs.filter((p) => p.interrupt !== undefined).sort((a, b) => a.interrupt - b.interrupt);
  }
  emitVectors(origin) {
    const vectors = this.opts.vectors === false ? [] : this.interrupts();
    const end = Math.max(0, ...vectors.map((p) => 8 * p.interrupt + 3));
    const jump = origin < end;
    for (const p of vectors) {
      const at = 8 * p.interrupt;
      if (jump && at < origin + 3 && origin < at + 3) {
        throw new CodegenError(`the vector of interrupt ${p.interrupt} at ${hex16(at)} overlaps the program entry at ${hex16(origin)}; ` + `change --org or use --no-vectors`, p.pos);
      }
    }
    if (jump) {
      this.ins("org", hex16(origin));
      this.ins("jmp", "start");
    }
    for (const p of vectors) {
      this.ins("org", hex16(8 * p.interrupt));
      this.ins("jmp", this.labels.ofProc(p));
    }
    this.ins("org", hex16(jump ? end : origin));
  }
  isUsed(proc) {
    if (this.res.addressTaken.has(proc))
      return true;
    if (proc.linkage === "external")
      return [...this.res.calls.values()].some((edges) => edges.has(proc));
    if (proc.at !== undefined || proc.interrupt !== undefined || proc.linkage === "public" || isLibrary(this.program))
      return true;
    const roots = [
      ...this.res.calls.get(null)?.keys() ?? [],
      ...this.res.addressTaken,
      ...this.interrupts(),
      ...this.res.procs.filter((p) => p.linkage === "public")
    ];
    if (roots.some((r) => canReach(this.res, r, proc)))
      return true;
    for (const n of nodes(proc.body))
      if (n.kind === "proc" && this.isUsed(n))
        return true;
    return false;
  }
  planStack() {
    const used = new Set(this.procs);
    if (![...this.res.unwinds.values()].some(({ from, to }) => to === null && used.has(from)))
      return;
    const moved = [...ownNodes(this.program.items)].some((n) => n.kind === "assign" && n.targets.some((t) => this.isStackPtr(t)));
    if (this.opts.stack !== undefined && !moved)
      return;
    this.stackSlot = true;
    this.readStackPtr();
    this.ins("shld", STACK_SLOT);
  }
  ownStack() {
    return this.opts.cpm === true && this.opts.stack === undefined && this.usesMemory();
  }
  usesMemory() {
    return [...this.res.symOf.values()].some((sym) => sym.kind === "var" && sym.decl === this.res.memory);
  }
  isStackPtr(t) {
    return this.res.predeclared.get(t) === "STACKPTR";
  }
  readStackPtr() {
    this.ins("lxi", "h", "0");
    this.ins("dad", "sp");
  }
  ownStackSlot() {
    if (!this.currentProc)
      return this.stackSlot ? STACK_SLOT : null;
    const slot = this.res.stackOf.get(this.currentProc);
    return slot ? this.labels.ofDecl(slot) : null;
  }
  writeStackPtr() {
    this.ins("sphl");
    const slot = this.ownStackSlot();
    if (slot)
      this.ins("shld", slot);
  }
  allDecls() {
    return [...this.res.declsOf.values()].flat();
  }
  placeAt(d, waiting = []) {
    if (!d.at || this.absolute.has(d) || this.overlaid.has(this.labels.ofDecl(d).split(/[+-]/)[0]))
      return;
    if (waiting.includes(d))
      throw new CodegenError(`the address of '${d.name}' depends on itself`, d.pos);
    for (const e of nodes(d.at)) {
      const sym = this.res.symOf.get(e);
      if (sym?.kind === "var")
        this.placeAt(sym.decl, [...waiting, d]);
    }
    const n = this.fold(d.at, "word"), text = this.constText(d.at, "word");
    if (n !== null)
      this.absolute.set(d, n);
    else if (text !== null) {
      this.labels.alias(d, text);
      this.overlaid.add(text.split(/[+-]/)[0]);
    } else
      throw new CodegenError(`the address of '${d.name}' must be a constant`, d.pos);
  }
  emitAbsoluteEqus() {
    const equs = [...this.absolute].map(([d, addr]) => ({ label: this.labels.ofDecl(d), addr }));
    for (const proc of this.res.procs)
      if (proc.at !== undefined)
        equs.push({ label: this.labels.ofProc(proc), addr: proc.at });
    if (equs.length === 0)
      return;
    for (const e of equs)
      this.text(`${e.label} equ ${hex16(e.addr)}`);
    this.blank();
  }
  emitProc(proc) {
    this.emitEntry(proc);
    this.currentProc = proc;
    this.label(this.labels.ofProc(proc));
    if (proc.interrupt !== undefined) {
      this.emitInterruptBody(proc);
      this.currentProc = null;
      return;
    }
    this.emitProcBody(proc);
    if (!this.lastLineIsRet())
      this.ins("ret");
    this.currentProc = null;
  }
  hasEntry(proc) {
    return this.res.passesByRegister && this.res.addressTaken.has(proc) && !proc.regs && (proc.params.length === 1 || proc.params.length === 2);
  }
  entryOf(proc) {
    const label = this.labels.ofProc(proc);
    return this.hasEntry(proc) ? `rt_in_${label}` : label;
  }
  emitEntry(proc) {
    if (!this.hasEntry(proc))
      return;
    this.label(this.entryOf(proc));
    const scope = this.res.scopeOf.get(proc);
    proc.params.forEach((name, i) => {
      const sym = scope.lookupLocal(name), slot = this.labels.ofSym(sym);
      const last = i === 1;
      if (sym.decl.type.kind === "byte") {
        this.ins("mov", "a", last ? "e" : "c");
        this.ins("sta", slot);
      } else {
        if (last)
          this.ins("xchg");
        else {
          this.ins("mov", "h", "b");
          this.ins("mov", "l", "c");
        }
        this.ins("shld", slot);
      }
    });
    if (isElsewhere(proc))
      this.ins("jmp", this.labels.ofProc(proc));
  }
  emitInterruptBody(proc) {
    const { out } = this;
    const end = this.interruptEnd = this.fresh("intend");
    this.out = [];
    this.emitProcBody(proc);
    const body = this.out;
    this.out = out;
    this.interruptEnd = null;
    const keepCarry = this.carry.saves.size > 0;
    const saved = keepCarry ? ["psw", "b", "d", "h"] : usedPairs(body);
    for (const pair of saved)
      this.ins("push", pair);
    if (keepCarry) {
      this.ins("lda", CARRY_SLOT);
      this.ins("push", "psw");
    }
    out.push(...body);
    this.label(end);
    if (keepCarry) {
      this.ins("pop", "psw");
      this.ins("sta", CARRY_SLOT);
    }
    for (const pair of saved.reverse())
      this.ins("pop", pair);
    this.ins("ei");
    this.ins("ret");
  }
  lastLineIsRet() {
    const last = this.out.at(-1);
    return last?.kind === "op" && last.op === "ret";
  }
  emitData() {
    this.text(`; --- data ---`);
    const placed = new Set;
    const emitDecl = (d) => {
      const labelName = this.labels.ofDecl(d);
      if (d.at !== undefined || d.based !== undefined || d.linkage === "external")
        return;
      if (placed.has(labelName))
        return;
      placed.add(labelName);
      const t = d.type;
      if (t.kind === "byte") {
        if (d.initial) {
          this.text(`${labelName}: db ${this.constByte(d.initial[0], d.pos)}`);
        } else {
          this.text(`${labelName}: ds 1`);
        }
      } else if (t.kind === "word" || t.kind === "address") {
        if (d.initial) {
          this.text(`${labelName}: dw ${this.constWord(d.initial[0], d.pos)}`);
        } else {
          this.text(`${labelName}: ds 2`);
        }
      } else if (t.kind === "struct") {
        this.emitStructData(d, t, labelName);
      } else {
        const unit = t.element === "byte" ? 1 : 2;
        if (d.initial) {
          if (unit === 1) {
            const parts = [];
            let used = 0;
            for (const e of d.initial) {
              if (e.kind === "str") {
                parts.push(...textItems(e.value));
                used += e.value.length;
              } else {
                parts.push(this.constByte(e, d.pos));
                used += 1;
              }
            }
            this.text(`${labelName}: db ${parts.join(", ")}`);
            const pad = t.size - used;
            if (pad > 0)
              this.ins("ds", String(pad));
          } else {
            const parts = d.initial.map((e) => this.constWord(e, d.pos));
            this.text(`${labelName}: dw ${parts.join(", ")}`);
            const pad = t.size - d.initial.length;
            if (pad > 0)
              this.ins("ds", String(pad * 2));
          }
        } else {
          this.text(`${labelName}: ds ${t.size * unit}`);
        }
      }
    };
    for (const [e, label] of this.lists)
      if (e.kind === "list")
        this.emitList(label, e.values);
    const groups = [this.res.declsOf.get(null), ...this.procs.filter((p) => !p.regs).map((p) => this.res.declsOf.get(p))];
    for (const d of groups.flat())
      if (d.data)
        emitDecl(d);
    for (const d of groups.flat())
      if (!d.data)
        emitDecl(d);
    if (this.stackSlot)
      this.text(`${STACK_SLOT}: ds 2`);
    if (this.carry.saves.size > 0)
      this.text(`${CARRY_SLOT}: ds 1`);
    if (this.ownStack()) {
      this.ins("ds", String(OWN_STACK_SIZE));
      this.label(OWN_STACK);
    }
    if (this.usesMemory())
      this.label(this.labels.ofDecl(this.res.memory));
  }
  emitList(label, values) {
    this.label(label);
    for (const v of values) {
      if (v.kind === "str") {
        if (v.value !== "")
          this.ins("db", ...textItems(v.value));
        continue;
      }
      const text = this.constText(v, "word"), n = this.fold(v, "word");
      if (text === null)
        throw new CodegenError(`expected a constant`, v.pos);
      if (n !== null && n <= 255)
        this.ins("db", hex8(n));
      else
        this.ins("dw", text);
    }
  }
  emitStructData(d, t, label) {
    const size = t.stride * (t.count ?? 1);
    if (!d.initial) {
      this.text(`${label}: ds ${size}`);
      return;
    }
    const slots = Array.from({ length: t.count ?? 1 }).flatMap(() => t.members.flatMap((m) => {
      const byte = (m.type.kind === "array" ? m.type.element : m.type.kind) === "byte";
      return Array.from({ length: m.type.kind === "array" ? m.type.size : 1 }, () => byte ? 1 : 2);
    }));
    const values = d.initial.flatMap((e) => e.kind !== "str" ? [e] : [...e.value].map((c) => ({ kind: "num", value: c.charCodeAt(0), pos: e.pos })));
    if (values.length > slots.length) {
      throw new CodegenError(`too many INITIAL values for '${d.name}': ${values.length} for ${slots.length} items`, d.pos);
    }
    this.label(label);
    let used = 0;
    for (let i = 0;i < values.length; ) {
      const unit = slots[i], run = [];
      for (;i < values.length && slots[i] === unit; i++) {
        run.push(unit === 1 ? this.constByte(values[i], d.pos) : this.constWord(values[i], d.pos));
        used += unit;
      }
      this.ins(unit === 1 ? "db" : "dw", ...run);
    }
    if (used < size)
      this.ins("ds", String(size - used));
  }
  constByte(e, where) {
    if (e.kind === "str" && e.value.length > 0 && e.value.length <= 1)
      e = charsToNumber(e);
    this.checkLiteral(e, "byte");
    return this.initialValue(e, "byte", where);
  }
  constWord(e, where) {
    if (e.kind === "str" && e.value.length > 0 && e.value.length <= 2)
      e = charsToNumber(e);
    return this.initialValue(e, "word", where);
  }
  initialValue(e, width, where) {
    const text = this.constText(e, width);
    if (text === null)
      throw new CodegenError("INITIAL and DATA values must be constants", where);
    return text;
  }
  emitStmt(s) {
    switch (s.kind) {
      case "null":
        return;
      case "label":
        if (!s.linkage)
          this.label(this.labels.ofSym(this.labelHere(s.name)));
        return;
      case "assign":
        this.emitAssign(s);
        return;
      case "if":
        this.emitIf(s);
        return;
      case "do":
        this.emitBody(s.body);
        return;
      case "while":
        this.emitWhile(s);
        return;
      case "iter":
        this.emitIter(s);
        return;
      case "case":
        this.emitCase(s);
        return;
      case "call":
        if (this.res.predeclared.has(s))
          this.emitPredeclared(s);
        else if (this.res.callsAddress.has(s))
          this.emitAddressCall(s);
        else
          this.emitCall(this.res.symOf.get(s), s.args, s.pos);
        return;
      case "return":
        this.spill();
        if (s.value && this.emitTailCall(s.value))
          return;
        if (s.value)
          this.evalValue(s.value, this.procReturnType());
        if (this.interruptEnd)
          this.ins("jmp", this.interruptEnd);
        else
          this.ins("ret");
        return;
      case "cpu":
        if (s.op !== "disable")
          this.ins("ei");
        if (s.op === "disable")
          this.ins("di");
        if (s.op === "halt")
          this.ins("hlt");
        return;
      case "goto":
        this.spill();
        if (this.leaves(s)) {
          if (s.address !== undefined) {
            this.passParams();
            this.ins("jmp", hex16(s.address));
          } else {
            const target = { kind: "ref", name: s.label, pos: s.pos };
            this.res.symOf.set(target, this.res.symOf.get(s));
            this.evalExpr(target, "word");
            this.ins("push", "h");
            this.passParams();
            this.ins("ret");
          }
          return;
        }
        const unwind = this.res.unwinds.get(s);
        if (unwind) {
          if (unwind.to) {
            this.ins("lhld", this.labels.ofDecl(this.res.stackOf.get(unwind.to)));
            this.ins("sphl");
          } else if (this.stackSlot) {
            this.ins("lhld", STACK_SLOT);
            this.ins("sphl");
          } else
            this.ins("lxi", "sp", hex16(this.opts.stack));
        }
        this.ins("jmp", this.userLabel(s));
        return;
    }
  }
  passParams() {
    const proc = this.currentProc;
    if (!proc || proc.params.length > 2)
      return;
    const scope = this.res.scopeOf.get(proc);
    for (const i of [...proc.params.keys()].reverse()) {
      const sym = scope.lookupLocal(proc.params[i]);
      const byte = this.res.sigOf.get(proc).params[i] === "byte";
      this.ins(byte ? "lda" : "lhld", this.labels.ofSym(sym));
      this.moveToReg(byte ? "byte" : "word", i === 0 ? byte ? "C" : "BC" : byte ? "E" : "DE", proc.pos);
    }
  }
  emitProcBody(proc) {
    const slot = this.ownStackSlot();
    if (slot) {
      this.readStackPtr();
      this.ins("shld", slot);
    }
    this.emitBody(proc.body);
  }
  emitBody(items) {
    for (const it of items) {
      if (it.kind !== "decl" && it.kind !== "proc")
        this.emitStmt(it);
    }
  }
  emitAssign(s) {
    if (s.targets.length === 1) {
      this.emitSingleAssign(s.targets[0], s.value);
      return;
    }
    const types = s.targets.map((t) => this.targetWidth(t));
    const width = types.includes("word") ? "word" : "byte";
    this.checkLiteral(s.value, width);
    this.assignTo(s.targets, s.value, width, false);
  }
  assignTo(targets, value, width, needed) {
    const early = this.addressesFirst(targets, value);
    this.evalExpr(value, width);
    targets.forEach((t, i) => {
      if (!early.has(t)) {
        this.store(t, width, needed || i < targets.length - 1);
        return;
      }
      const to = this.targetWidth(t);
      if (width === "word")
        this.ins("xchg");
      this.ins("pop", "h");
      this.ins("mov", "m", width === "word" ? "e" : "a");
      if (to === "word") {
        this.ins("inx", "h");
        this.ins("mov", "m", "d");
      }
      if (width === "word")
        this.ins("xchg");
    });
  }
  addressesFirst(targets, value) {
    if (!this.assigns(value) && !targets.some((t) => this.assigns(t)))
      return new Set;
    const computed = targets.filter((t) => !this.isPort(t) && !this.isStackPtr(t) && !this.inReg(t) && !this.place(t));
    for (const t of [...computed].reverse()) {
      this.emitAddr(this.locate(t));
      this.ins("push", "h");
    }
    return new Set(computed);
  }
  store(t, from, needed) {
    if (this.isStackPtr(t)) {
      this.writeStackPtr();
      return;
    }
    const to = this.targetWidth(t);
    const place = this.place(t), reg = this.inReg(t), port = this.isPort(t);
    const keep = !place && !reg && !port && needed;
    if (keep)
      this.ins("push", from === "word" ? "h" : "psw");
    if (from === "word" && to === "byte")
      this.wordToByte();
    if (port)
      this.output(t);
    else if (reg)
      this.toReg();
    else if (place)
      this.ins(to === "byte" ? "sta" : "shld", place.label);
    else
      this.storeIndexed(t, to);
    if (keep)
      this.ins("pop", from === "word" ? "h" : "psw");
  }
  isPort(t) {
    return this.res.predeclared.get(t) === "OUTPUT";
  }
  output(t) {
    this.ins("out", this.portNumber(t.name, t.index));
  }
  portNumber(name, e) {
    const n = this.fold(e, "word");
    if (n === null)
      throw new CodegenError(`the port number of ${name} must be a constant`, e.pos);
    if (n > 255)
      throw new CodegenError(`port number out of range: ${n}`, e.pos);
    return hex8(n);
  }
  emitSingleAssign(t, value) {
    if (this.isPort(t)) {
      this.evalValue(value, "byte");
      this.output(t);
      return;
    }
    if (this.isStackPtr(t)) {
      const text = this.ownStackSlot() ? null : this.constText(value, "word");
      if (text !== null) {
        this.ins("lxi", "sp", text);
        return;
      }
      this.evalValue(value, "word");
      this.writeStackPtr();
      return;
    }
    const width = this.targetWidth(t);
    const place = this.place(t), reg = this.inReg(t);
    const step = width === "byte" || reg ? this.smallStep(t, value, width) : 0;
    if (reg) {
      const c = this.fold(value, width);
      if (step !== 0) {
        const name = width === "byte" ? step > 0 ? "inr" : "dcr" : step > 0 ? "inx" : "dcx";
        for (let i = 0;i < Math.abs(step); i++)
          this.ins(name, width === "byte" ? "c" : "b");
      } else if (c !== null) {
        this.checkLiteral(value, width);
        this.regConst(c);
      } else {
        this.evalValue(value, width);
        this.toReg();
      }
      return;
    }
    if (step !== 0) {
      if (place)
        this.ins("lxi", "h", place.label);
      else
        this.emitAddr(this.locate(t));
      for (let i = 0;i < Math.abs(step); i++)
        this.ins(step > 0 ? "inr" : "dcr", "m");
      return;
    }
    if (place) {
      this.evalValue(value, width);
      this.ins(width === "byte" ? "sta" : "shld", place.label);
      return;
    }
    const el = this.locate(t);
    const c = this.fold(value, width);
    const from = this.place(value);
    if (c === null && (this.assigns(value) || this.assigns(t))) {
      this.checkLiteral(value, width);
      this.assignTo([t], value, width, false);
    } else if (c !== null) {
      this.checkLiteral(value, width);
      this.emitAddr(el);
      this.ins("mvi", "m", hex8(c));
      if (width === "word") {
        this.ins("inx", "h");
        this.ins("mvi", "m", hex8(c >> 8));
      }
    } else if (this.inReg(value) && (width === "byte" || this.pairOf(value))) {
      this.emitAddr(el);
      this.ins("mov", "m", "c");
      if (width === "word") {
        this.ins("inx", "h");
        this.ins("mov", "m", "b");
      }
    } else if (width === "byte" && from && !el.terms.some((x) => this.hasCall(x.index))) {
      this.emitAddr(el);
      this.ins("lda", from.label);
      this.ins("mov", "m", "a");
    } else {
      this.evalValue(value, width);
      this.storeIndexed(t, width);
    }
  }
  smallStep(t, value, width) {
    if (value.kind !== "bin" || value.op !== "+" && value.op !== "-" || this.carry.saves.has(value))
      return 0;
    let n = this.fold(value.rhs, width), other = value.lhs;
    if (n === null && value.op === "+") {
      n = this.fold(value.lhs, width);
      other = value.rhs;
    }
    if (n === null || !this.sameElement(t, other))
      return 0;
    const limit = width === "byte" ? 2 : 4, range = width === "byte" ? 256 : 65536;
    if (n >= range - limit)
      n -= range;
    if (Math.abs(n) > limit)
      return 0;
    return value.op === "+" ? n : -n;
  }
  targetWidth(t) {
    if (this.isPort(t))
      return "byte";
    if (this.isStackPtr(t))
      return "word";
    const sym = this.res.symOf.get(t);
    if (!sym || sym.kind !== "var" && sym.kind !== "param") {
      throw new CodegenError(`cannot resolve assignment target '${t.name}'`, t.pos);
    }
    return this.locate(t).width;
  }
  storeIndexed(t, width) {
    const el = this.locate(t);
    const inBC = this.addrKeepsBC(el) && (width === "byte" ? this.bFree() : !this.reg);
    if (width === "byte") {
      if (this.addrKeepsA(el)) {
        this.emitAddr(el);
        this.ins("mov", "m", "a");
        return;
      }
      if (inBC)
        this.ins("mov", "b", "a");
      else
        this.ins("push", "psw");
      this.emitAddr(el);
      if (!inBC)
        this.ins("pop", "psw");
      this.ins("mov", "m", inBC ? "b" : "a");
      return;
    }
    if (inBC) {
      this.ins("mov", "b", "h");
      this.ins("mov", "c", "l");
    } else
      this.ins("push", "h");
    this.emitAddr(el);
    if (!inBC)
      this.ins("pop", "d");
    this.ins("mov", "m", inBC ? "c" : "e");
    this.ins("inx", "h");
    this.ins("mov", "m", inBC ? "b" : "d");
  }
  emitIf(s) {
    if (!s.else && s.then.kind === "goto" && !this.leaves(s.then) && !this.res.unwinds.has(s.then) && !(this.reg?.dirty && this.reg.needed)) {
      this.condJump(s.cond, this.userLabel(s.then), true);
      return;
    }
    const elseLabel = s.else ? this.fresh("else") : "";
    const endLabel = this.fresh("endif");
    this.condJump(s.cond, s.else ? elseLabel : endLabel, false);
    this.emitStmt(s.then);
    if (s.else) {
      this.ins("jmp", endLabel);
      this.label(elseLabel);
      this.emitStmt(s.else);
    }
    this.label(endLabel);
  }
  emitWhile(s) {
    const always = this.fold(s.cond, "byte");
    if (always !== null && (always & 1) === 0)
      return;
    const usage = this.usage.loop([s.cond, s.body]);
    this.emitLoop({ stmt: s, usage, counter: null, emit: () => {
      const body = this.fresh("loop");
      const test = this.fresh("while");
      if (always === null)
        this.ins("jmp", test);
      this.label(body);
      this.emitBody(s.body);
      this.label(test);
      this.condJump(s.cond, body, true);
    } });
  }
  emitLoop(loop) {
    const outer = this.reg;
    const own = this.loopRegs.get(loop.stmt);
    if (outer) {
      this.cheapest(loop, own && own.decl !== outer.decl ? [outer, own] : [outer]);
      return;
    }
    const choices = own !== undefined ? [own] : [null, ...loop.usage.noRegister ? [] : this.regChoices(loop.usage)];
    this.loopRegs.set(loop.stmt, this.cheapest(loop, choices));
  }
  cheapest(loop, choices) {
    if (choices.length === 1) {
      this.emitLoopWith(choices[0], loop);
      return choices[0];
    }
    const { out, labelCounter, usedRuntime, nestedCycles } = this;
    const start = { out, labelCounter, usedRuntime, nestedCycles };
    let best = { price: Infinity, reg: null, state: start };
    for (const reg of choices) {
      Object.assign(this, start, { out: [], usedRuntime: new Set(usedRuntime) });
      const price = this.emitLoopWith(reg, loop);
      if (price < best.price) {
        const { out, labelCounter, usedRuntime, nestedCycles } = this;
        best = { price, reg, state: { out, labelCounter, usedRuntime, nestedCycles } };
      }
    }
    out.push(...best.state.out);
    Object.assign(this, best.state, { out });
    return best.reg;
  }
  emitLoopWith(reg, { counter, usage, emit }) {
    const outer = this.reg, kept = outer !== null && reg === outer;
    const evicted = outer !== null && !kept;
    const onStack = evicted && !usage.exits && !usage.touched.has(outer.decl);
    const start = this.out.length;
    if (onStack)
      this.ins("push", "b");
    else if (evicted)
      this.saveReg();
    const inReg = reg !== null && counter !== null && counter.decl === reg.decl;
    if (counter && !inReg) {
      this.evalExpr(counter.from, counter.width);
      this.ins(counter.width === "byte" ? "sta" : "shld", this.labels.ofDecl(counter.decl));
    }
    if (reg && (!kept || inReg))
      this.enterReg(reg, inReg ? counter.from : null);
    this.reg = reg;
    const top = this.out.length, nestedBefore = this.nestedCycles;
    this.nestedCycles = 0;
    emit();
    const bottom = this.out.length;
    if (!kept) {
      this.spill();
      this.reg = outer;
      if (onStack)
        this.ins("pop", "b");
      else if (outer)
        this.enterReg(outer, null);
    }
    const price = (from, to) => cost(this.optimize(this.out.slice(from, to)));
    const before = price(start, top), body = price(top, bottom), after = price(bottom, this.out.length);
    const inside = ASSUMED_ITERATIONS * (body.cycles + this.nestedCycles);
    this.nestedCycles = nestedBefore + inside - body.cycles;
    return before.cycles + after.cycles + inside + before.bytes + body.bytes + after.bytes;
  }
  regChoices(usage) {
    return [...usage.touched].flatMap((decl) => {
      if (!this.usage.isPrivate(decl) || usage.outside.has(decl))
        return [];
      const { kind } = decl.type, dirty = usage.written.has(decl);
      const needed = this.counters.has(decl) || !this.usage.isCounterOnly(decl);
      if (kind === "array" || kind === "struct")
        return [];
      if (kind !== "byte")
        return [{ decl, width: "word", pair: true, dirty, needed }];
      return [false, true].map((pair) => ({ decl, width: "byte", pair, dirty, needed }));
    });
  }
  enterReg(reg, value) {
    const n = value && this.fold(value, reg.width);
    if (n === null) {
      if (value)
        this.evalExpr(value, reg.width);
      else
        this.ins(reg.width === "byte" ? "lda" : "lhld", this.labels.ofDecl(reg.decl));
    }
    this.reg = reg;
    if (n !== null && reg.pair) {
      this.ins("lxi", "b", hex16(n));
      return;
    }
    if (n !== null)
      this.regConst(n);
    else
      this.toReg();
    if (reg.width === "byte" && reg.pair)
      this.ins("mvi", "b", "0");
  }
  emitIter(s) {
    const sym = this.res.symOf.get(s);
    if (!sym || sym.kind !== "var" && sym.kind !== "param") {
      throw new CodegenError(`loop variable '${s.var}' not assignable`, s.pos);
    }
    const { decl } = sym;
    if (decl.type.kind === "array" || decl.type.kind === "struct") {
      throw new CodegenError(`loop variable '${s.var}' must be scalar`, s.pos);
    }
    const width = decl.type.kind === "byte" ? "byte" : "word";
    const max = width === "byte" ? 255 : 65535;
    const from = this.fold(s.from, width);
    const to = this.fold(s.to, width);
    const step = s.step ? this.fold(s.step, width) : 1;
    this.checkLiteral(s.from, width);
    this.checkLiteral(s.to, width);
    if (s.step)
      this.checkLiteral(s.step, width);
    const usage = this.usage.loop([s.to, s.step, s.body]);
    const steady = this.usage.isPrivate(decl) && !usage.written.has(decl) && !usage.outside.has(decl);
    const wraps = !(steady && to !== null && step !== null && to + step <= max);
    usage.touched.add(decl);
    usage.written.add(decl);
    this.emitLoop({ stmt: s, usage, counter: { decl, from: s.from, width }, emit: () => {
      const body = this.fresh("iter");
      const test = this.fresh("itertest");
      const end = this.fresh("iterend");
      if (from === null || to === null || from > to)
        this.ins("jmp", test);
      this.label(body);
      const nested = this.counters.has(decl);
      this.counters.add(decl);
      this.emitBody(s.body);
      if (!nested)
        this.counters.delete(decl);
      this.stepCounter(sym, width, step, s.step, wraps ? end : null);
      this.label(test);
      if (to === max)
        this.ins("jmp", body);
      else
        this.testCounter(sym, width, to, s.to, body);
      this.label(end);
    } });
  }
  stepCounter(sym, width, n, step, wrapped) {
    const reg = this.isRegSym(sym), label = this.labels.ofSym(sym);
    if (width === "byte") {
      if (n === 1) {
        if (!reg)
          this.ins("lxi", "h", label);
        this.ins("inr", reg ? "c" : "m");
        if (wrapped)
          this.ins("jz", wrapped);
        return;
      }
      if (n !== null) {
        if (reg)
          this.fromReg("byte");
        else
          this.ins("lda", label);
        this.ins("adi", hex8(n));
      } else {
        this.evalExpr(step, width);
        if (!reg)
          this.ins("lxi", "h", label);
        this.ins("add", reg ? "c" : "m");
      }
      if (reg)
        this.toReg();
      else
        this.ins("sta", label);
    } else if (n === 1) {
      if (reg)
        this.ins("inx", "b");
      else {
        this.ins("lhld", label);
        this.ins("inx", "h");
        this.ins("shld", label);
      }
      if (!wrapped)
        return;
      this.ins("mov", "a", reg ? "b" : "h");
      this.ins("ora", reg ? "c" : "l");
      this.ins("jz", wrapped);
      return;
    } else {
      this.evalExpr(step, width);
      if (reg) {
        this.ins("dad", "b");
        this.toReg();
      } else {
        this.ins("xchg");
        this.ins("lhld", label);
        this.ins("dad", "d");
        this.ins("shld", label);
      }
    }
    if (wrapped)
      this.ins("jc", wrapped);
  }
  testCounter(sym, width, n, to, body) {
    const reg = this.isRegSym(sym), label = this.labels.ofSym(sym);
    if (n !== null) {
      if (width === "byte") {
        if (reg)
          this.fromReg("byte");
        else
          this.ins("lda", label);
        this.ins("cpi", hex8(n + 1));
      } else {
        if (!reg)
          this.ins("lhld", label);
        this.subtractForFlags(reg ? "bc" : "hl", n + 1);
      }
      this.ins("jc", body);
      return;
    }
    this.evalExpr(to, width);
    if (width === "byte") {
      if (!reg)
        this.ins("lxi", "h", label);
      this.ins("cmp", reg ? "c" : "m");
    } else {
      if (!reg) {
        this.ins("xchg");
        this.ins("lhld", label);
      }
      const [limit, counter] = reg ? ["hl", "bc"] : ["de", "hl"];
      this.ins("mov", "a", limit[1]);
      this.ins("sub", counter[1]);
      this.ins("mov", "a", limit[0]);
      this.ins("sbb", counter[0]);
    }
    this.ins("jnc", body);
  }
  emitCase(s) {
    const end = this.fresh("caseend");
    const table = this.fresh("casetab");
    const labels = s.cases.map((_, i) => `${table}_${i}`);
    this.evalExpr(s.selector, "word");
    this.ins("dad", "h");
    this.ins("lxi", "d", table);
    this.ins("dad", "d");
    this.ins("mov", "a", "m");
    this.ins("inx", "h");
    this.ins("mov", "h", "m");
    this.ins("mov", "l", "a");
    this.ins("pchl");
    s.cases.forEach((c, i) => {
      this.label(labels[i]);
      this.emitStmt(c);
      this.ins("jmp", end);
    });
    this.label(table);
    if (labels.length > 0)
      this.ins("dw", ...labels);
    this.label(end);
  }
  emitCall(sym, args, pos) {
    if (sym?.kind !== "proc")
      throw new CodegenError(`not a procedure`, pos);
    const proc = sym.proc;
    const widths = sym.sig.params.map((p) => p === "byte" ? "byte" : "word");
    const frame = reenters(this.res, this.currentProc, proc) ? this.frameOf(proc) : null;
    const early = proc.regs !== undefined || frame !== null;
    if (this.reg && early)
      this.ins("push", "b");
    if (frame)
      this.saveFrame(frame);
    if (proc.regs)
      this.emitRegArgs(args, widths, proc.regs, pos);
    else
      this.emitSlotArgs(proc, args, widths, frame !== null);
    if (this.reg && !early)
      this.ins("push", "b");
    this.ins("call", this.labels.ofProc(proc));
    if (frame)
      this.restoreFrame(frame, proc.returnType);
    if (this.reg)
      this.ins("pop", "b");
  }
  emitAddressCall(s) {
    const target = { kind: "ref", name: s.name, pos: s.pos };
    this.res.symOf.set(target, this.res.symOf.get(s));
    const frames = [...this.res.byAddress].filter((p) => reenters(this.res, this.currentProc, p)).map((p) => this.frameOf(p)).filter((f) => f !== null);
    if (this.reg)
      this.ins("push", "b");
    for (const f of frames)
      this.saveFrame(f);
    const simple = this.place(target);
    const late = simple !== null && !s.args.some((a) => this.hasCall(a));
    if (!late) {
      this.evalExpr(target, "word");
      this.ins("push", "h");
    }
    this.emitRegArgs(s.args, s.args.map(() => "word"), ["BC", "DE"].slice(0, s.args.length), s.pos);
    if (late)
      this.ins("lhld", simple.label);
    else
      this.ins("pop", "h");
    this.usedRuntime.add("rt_call");
    this.ins("call", "rt_call");
    for (const f of frames.reverse())
      this.restoreFrame(f, undefined);
    if (this.reg)
      this.ins("pop", "b");
  }
  frameOf(proc) {
    const own = this.res.declsOf.get(proc).filter(isFrameVar);
    if (own.length === 0)
      return null;
    return { label: this.labels.ofDecl(own[0]), size: own.reduce((n, d) => n + sizeOf(d.type), 0) };
  }
  frameWords({ size }) {
    const at = [];
    for (let i = 0;i + 1 < size; i += 2)
      at.push(i);
    if (size % 2 === 1)
      at.push(size - 2);
    return at;
  }
  saveFrame(frame) {
    const { label, size } = frame;
    if (size === 1) {
      this.ins("lda", label);
      this.ins("push", "psw");
    } else if (size <= INLINE_FRAME) {
      for (const i of this.frameWords(frame)) {
        this.ins("lhld", offset(label, i));
        this.ins("push", "h");
      }
    } else {
      this.ins("lxi", "h", label);
      this.repeat(size, "save", "d", () => {
        this.ins("mov", "a", "m");
        this.ins("push", "psw");
        this.ins("inx", "sp");
        this.ins("inx", "h");
      });
    }
  }
  restoreFrame(frame, result) {
    const { label, size } = frame;
    if (size === 1) {
      this.ins("pop", "d");
      this.ins("mov", "e", "a");
      this.ins("mov", "a", "d");
      this.ins("sta", label);
      this.ins("mov", "a", "e");
      return;
    }
    const wide = result === "word" || result === "address";
    if (wide)
      this.ins("xchg");
    if (size <= INLINE_FRAME) {
      for (const i of this.frameWords(frame).reverse()) {
        this.ins("pop", "h");
        this.ins("shld", offset(label, i));
      }
    } else {
      if (result === "byte")
        this.ins("mov", "e", "a");
      this.ins("lxi", "h", offset(label, size - 1));
      this.repeat(size, "restore", "b", () => {
        this.ins("dcx", "sp");
        this.ins("pop", "psw");
        this.ins("mov", "m", "a");
        this.ins("dcx", "h");
      });
      if (result === "byte")
        this.ins("mov", "a", "e");
    }
    if (wide)
      this.ins("xchg");
  }
  repeat(n, hint, pair, body) {
    const loop = this.fresh(hint);
    if (n <= 256)
      this.ins("mvi", pair, hex8(n));
    else
      this.ins("lxi", pair, hex16(n));
    this.label(loop);
    body();
    if (n <= 256)
      this.ins("dcr", pair);
    else {
      this.ins("dcx", pair);
      this.ins("mov", "a", pair);
      this.ins("ora", pair === "b" ? "c" : "e");
    }
    this.ins("jnz", loop);
  }
  emitTailCall(e) {
    if (e.kind !== "call" || !this.currentProc)
      return false;
    const sym = this.res.symOf.get(e);
    if (sym?.kind !== "proc" || sym.proc !== this.currentProc)
      return false;
    this.emitSlotArgs(sym.proc, e.args, sym.sig.params.map((p) => p === "byte" ? "byte" : "word"), true);
    this.ins("jmp", this.labels.ofProc(sym.proc));
    return true;
  }
  emitPredeclared(s) {
    if (this.res.predeclared.get(s) === "TIME") {
      this.evalValue(s.args[0], "byte");
      this.callRuntime("rt_time");
      return;
    }
    if (this.reg)
      this.ins("push", "b");
    this.emitRegArgs(s.args, ["word", "word", "word"], ["BC", "HL", "DE"], s.pos);
    this.usedRuntime.add("rt_move");
    this.ins("call", "rt_move");
    if (this.reg)
      this.ins("pop", "b");
  }
  emitDecimal(sum) {
    if (sum.kind === "bin" && sum.op === "PLUS") {
      this.checkCarry(sum);
      this.carryOperands(sum, "byte");
      this.loadCarry();
      this.ins("adc", "e");
    } else if (sum.kind !== "bin" || sum.op !== "+") {
      this.evalExpr(sum, "byte");
      this.ins("ora", "a");
    } else {
      const swap = this.fold(sum.lhs, "byte") !== null;
      const [lhs, rhs] = swap ? [sum.rhs, sum.lhs] : [sum.lhs, sum.rhs];
      const n = this.fold(rhs, "byte");
      if (n !== null) {
        this.evalExpr(lhs, "byte");
        this.ins("adi", hex8(n));
      } else
        this.ins("add", this.operandsByte(lhs, rhs));
    }
    this.ins("daa");
  }
  emitSlotArgs(proc, args, widths, running = false) {
    const scope = this.res.scopeOf.get(proc);
    const store = (i) => {
      const slot = this.labels.ofSym(scope.lookupLocal(proc.params[i]));
      this.ins(widths[i] === "byte" ? "sta" : "shld", slot);
    };
    const waiting = [];
    args.forEach((arg, i) => {
      this.evalValue(arg, widths[i]);
      const later = args.slice(i + 1);
      if (later.some((a) => running && this.fold(a, "word") === null || this.hasCall(a, proc))) {
        this.ins("push", widths[i] === "byte" ? "psw" : "h");
        waiting.push(i);
      } else
        store(i);
    });
    for (const i of waiting.reverse()) {
      this.ins("pop", widths[i] === "byte" ? "psw" : "h");
      store(i);
    }
  }
  emitRegArgs(args, widths, regs, pos) {
    const computed = [];
    const constant = [];
    args.forEach((e, i) => {
      const width = widths[i], reg = regs[i];
      this.checkLiteral(e, width);
      const text = this.constText(e, width);
      if (text !== null)
        constant.push({ text, width, reg });
      else
        computed.push({ e, width, reg });
    });
    computed.sort((a, b) => Number(b.reg === "A") - Number(a.reg === "A"));
    computed.forEach((a, i) => {
      this.evalExpr(a.e, a.width);
      if (i === computed.length - 1)
        this.moveToReg(a.width, a.reg, pos);
      else
        this.ins("push", a.width === "byte" ? "psw" : "h");
    });
    for (const a of computed.slice(0, -1).reverse()) {
      if (a.width === "byte") {
        this.ins("pop", "psw");
        this.moveToReg("byte", a.reg, pos);
      } else
        this.ins("pop", a.reg[0].toLowerCase());
    }
    for (const a of constant) {
      this.ins(a.width === "byte" ? "mvi" : "lxi", a.reg[0].toLowerCase(), a.text);
    }
  }
  moveToReg(width, reg, pos) {
    if (width === "byte") {
      if (reg.length !== 1)
        throw new CodegenError(`internal: bad byte reg '${reg}'`, pos);
      if (reg !== "A")
        this.ins("mov", reg.toLowerCase(), "a");
    } else if (reg === "DE")
      this.ins("xchg");
    else if (reg === "BC") {
      this.ins("mov", "b", "h");
      this.ins("mov", "c", "l");
    } else if (reg !== "HL")
      throw new CodegenError(`internal: bad word reg '${reg}'`, pos);
  }
  leaves(s) {
    return s.address !== undefined || this.res.symOf.get(s).kind !== "label";
  }
  userLabel(s) {
    return this.labels.ofSym(this.res.symOf.get(s));
  }
  labelHere(name) {
    const scope = this.currentProc ? this.res.scopeOf.get(this.currentProc) : this.res.global;
    return scope.lookupLocal(name);
  }
  procReturnType() {
    const rt = this.currentProc?.returnType;
    return rt === "word" || rt === "address" ? "word" : "byte";
  }
  widthOf(e) {
    const k = this.res.typeOf.get(e)?.kind;
    return k === "word" || k === "address" ? "word" : "byte";
  }
  widest(a, b) {
    return this.widthOf(a) === "word" || this.widthOf(b) === "word" ? "word" : "byte";
  }
  fold(e, want) {
    const cut = (v, w = want) => v & (w === "byte" ? 255 : 65535);
    switch (e.kind) {
      case "num":
        return cut(e.value);
      case "call": {
        const v = this.res.constOf.get(e) ?? (this.res.predeclared.get(e) === "DOUBLE" ? this.fold(e.args[0], this.widthOf(e.args[0])) : null);
        return v === null ? null : cut(v);
      }
      case "un": {
        const v = this.fold(e.arg, this.widthOf(e.arg) === "word" ? "word" : want);
        if (v === null)
          return null;
        return cut(e.op === "-" ? -v : e.op === "NOT" ? ~v : v);
      }
      case "bin": {
        const isRel = RELATIONAL.has(e.op);
        const at = this.widest(e.lhs, e.rhs) === "word" ? "word" : isRel ? "byte" : want;
        const a = this.fold(e.lhs, at);
        if (a === null)
          return null;
        const b = this.fold(e.rhs, at);
        if (b === null)
          return null;
        switch (e.op) {
          case "+":
            return cut(a + b);
          case "-":
            return cut(a - b);
          case "*":
            return cut(Math.imul(a, b));
          case "/":
            return b === 0 ? null : cut(Math.floor(a / b));
          case "MOD":
            return b === 0 ? null : cut(a % b);
          case "AND":
            return cut(a & b);
          case "OR":
            return cut(a | b);
          case "XOR":
            return cut(a ^ b);
          case "=":
            return a === b ? 255 : 0;
          case "<>":
            return a !== b ? 255 : 0;
          case "<":
            return a < b ? 255 : 0;
          case ">":
            return a > b ? 255 : 0;
          case "<=":
            return a <= b ? 255 : 0;
          case ">=":
            return a >= b ? 255 : 0;
        }
        return null;
      }
      case "builtin": {
        const at = this.widthOf(e.args[0]);
        const v = this.fold(e.args[0], at);
        if (v === null)
          return null;
        if (e.name === "LOW")
          return v & 255;
        if (e.name === "HIGH")
          return v >> 8;
        const n = this.fold(e.args[1], "byte"), bits = at === "word" ? 16 : 8;
        if (n === null || n >= bits)
          return null;
        switch (e.name) {
          case "SHL":
            return cut(cut(v << n, at));
          case "SHR":
            return cut(v >> n);
          case "ROL":
            return cut(cut(v << n | v >> bits - n, at));
          case "ROR":
            return cut(cut(v >> n | v << bits - n, at));
        }
        return null;
      }
      default:
        return null;
    }
  }
  constText(e, want) {
    const c = this.fold(e, want);
    if (c !== null)
      return want === "byte" ? hex8(c) : hex16(c);
    if (e.kind === "list") {
      let label = this.lists.get(e);
      if (!label)
        this.lists.set(e, label = `L0_const${this.lists.size + 1}`);
      return want === "byte" ? `low(${label})` : label;
    }
    if (e.kind === "bin" && (e.op === "+" || e.op === "-")) {
      const swap = e.op === "+" && this.fold(e.lhs, "word") !== null;
      const [address, distance] = swap ? [e.rhs, e.lhs] : [e.lhs, e.rhs];
      const n = this.fold(distance, "word"), label = n === null || address.kind === "num" ? null : this.constText(address, "word");
      if (n === null || label === null)
        return null;
      const text = offset(label, e.op === "-" ? -n : n);
      return want === "byte" ? `low(${text})` : text;
    }
    if (e.kind === "builtin" && (e.name === "LOW" || e.name === "HIGH") && e.args[0].kind !== "num") {
      const label = this.constText(e.args[0], "word");
      return label === null ? null : `${e.name.toLowerCase()}(${label})`;
    }
    if (e.kind !== "addrOf")
      return null;
    const sym = this.res.symOf.get(e);
    if (!sym)
      throw new CodegenError(`unresolved addrOf '${e.name}'`, e.pos);
    let label;
    const at = this.addressed(e);
    if (at) {
      const known = this.fixedOffset(at);
      if (known === null)
        return null;
      label = offset(this.labels.ofDecl(at.decl), known);
    } else
      label = sym.kind === "proc" ? this.entryOf(sym.proc) : this.labels.ofSym(sym);
    return want === "byte" ? `low(${label})` : label;
  }
  locate(e) {
    if (e.kind !== "ref" && e.kind !== "index" && e.kind !== "call" && e.kind !== "member")
      return null;
    const sym = this.res.symOf.get(e);
    if (!sym || sym.kind !== "var" && sym.kind !== "param")
      return null;
    const { decl } = sym, { type } = decl;
    const widthOf = (t) => (t.kind === "array" ? t.element : t.kind) === "byte" ? "byte" : "word";
    if (e.kind === "member") {
      const member = this.res.memberOf.get(e);
      if (!member || type.kind !== "struct")
        throw new Error("internal: unresolved member");
      const width = widthOf(member.type), terms = [];
      if (e.index)
        terms.push({ index: e.index, unit: type.stride });
      if (e.memberIndex)
        terms.push({ index: e.memberIndex, unit: width === "byte" ? 1 : 2 });
      return { decl, width, offset: member.offset, terms };
    }
    const width = widthOf(type);
    const index = e.kind === "index" ? e.index : e.kind === "call" ? e.args[0] : undefined;
    if (!index)
      return { decl, width, offset: 0, terms: [] };
    const unit = type.kind === "struct" ? type.stride : width === "byte" ? 1 : 2;
    return { decl, width, offset: 0, terms: [{ index, unit }] };
  }
  addressed(e) {
    if (e.target)
      return this.locate(e.target);
    const sym = this.res.symOf.get(e);
    if (sym?.kind !== "var" && sym?.kind !== "param")
      return null;
    return { decl: sym.decl, width: "byte", offset: 0, terms: [] };
  }
  fixedOffset(at) {
    if (at.decl.based !== undefined)
      return null;
    let total = at.offset;
    for (const t of at.terms) {
      const i = this.fold(t.index, "word");
      if (i === null)
        return null;
      total += i * t.unit;
    }
    return total;
  }
  place(e) {
    if (this.inReg(e))
      return null;
    const at = this.locate(e);
    if (!at)
      return null;
    const known = this.fixedOffset(at);
    return known === null ? null : { label: offset(this.labels.ofDecl(at.decl), known), width: at.width };
  }
  hasCall(e, target) {
    if (this.res.constOf.has(e))
      return false;
    if (!target && (this.carry.saves.has(e) || this.carry.uses(e)))
      return true;
    switch (e.kind) {
      case "num":
      case "str":
      case "list":
        return false;
      case "embed":
        return !target || this.hasCall(e.value, target) || this.locate(e.target).terms.some((t) => this.hasCall(t.index, target));
      case "addrOf":
        return this.addressed(e)?.terms.some((t) => this.hasCall(t.index, target)) ?? false;
      case "member":
        return this.locate(e).terms.some((t) => this.hasCall(t.index, target));
      case "ref":
      case "call": {
        const sym = this.res.symOf.get(e);
        if (sym?.kind === "proc" && (!target || canReach(this.res, sym.proc, target)))
          return true;
        return e.kind === "call" && e.args.some((a) => this.hasCall(a, target));
      }
      case "index":
        return this.hasCall(e.index, target);
      case "un":
        return this.hasCall(e.arg, target);
      case "bin":
        return this.hasCall(e.lhs, target) || this.hasCall(e.rhs, target);
      case "builtin":
        return e.args.some((a) => this.hasCall(a, target));
    }
  }
  assigns(e) {
    for (const node of nodes(e))
      if (node.kind === "embed")
        return true;
    return false;
  }
  readsPort(e) {
    for (const node of nodes(e))
      if (this.res.predeclared.get(node) === "INPUT")
        return true;
    return false;
  }
  isLeaf(e) {
    return this.fold(e, "word") !== null || this.inReg(e) || this.place(e) !== null;
  }
  keepsBC(e) {
    if (this.res.predeclared.get(e) === "INPUT")
      return true;
    if (this.isLeaf(e))
      return true;
    const el = e.kind === "addrOf" ? this.addressed(e) : this.locate(e);
    if (el)
      return this.addrKeepsBC(el);
    if (e.kind === "addrOf" || e.kind === "list")
      return true;
    if (e.kind === "un")
      return this.keepsBC(e.arg);
    if (e.kind === "builtin") {
      const constant = e.name === "LOW" || e.name === "HIGH" || this.fold(e.args[1], "byte") !== null;
      return constant && this.keepsBC(e.args[0]);
    }
    if (e.kind !== "bin" || !["+", "-", "AND", "OR", "XOR"].includes(e.op))
      return false;
    if (this.isLeaf(e.rhs))
      return this.keepsBC(e.lhs);
    return e.op !== "-" && this.isLeaf(e.lhs) && this.keepsBC(e.rhs);
  }
  addrKeepsBC(at) {
    return at.terms.every((t) => this.keepsBC(t.index) && this.canMulConst(t.unit, "word"));
  }
  addrKeepsA(at) {
    const direct = (e) => this.fold(e, "word") !== null || this.inReg(e) || this.place(e)?.width === "word";
    return at.terms.every((t) => {
      const { rest } = this.splitIndex(t.index);
      if (rest === undefined)
        return true;
      if (!this.canMulConst(t.unit, "word"))
        return false;
      return direct(rest) || rest.kind === "bin" && rest.op === "+" && direct(rest.lhs) && direct(rest.rhs);
    });
  }
  lowByteSuffices(e) {
    if (e.kind === "un")
      return this.lowByteSuffices(e.arg);
    if (e.kind !== "bin" || RELATIONAL.has(e.op))
      return true;
    return e.op !== "/" && e.op !== "MOD" && this.lowByteSuffices(e.lhs) && this.lowByteSuffices(e.rhs);
  }
  sameElement(t, e) {
    if (this.inReg(t) || this.inReg(e))
      return this.inReg(t) && this.inReg(e);
    const a = this.place(t), b = this.place(e);
    if (a || b)
      return a?.label === b?.label;
    const x = this.locate(t), y = this.locate(e);
    return x !== null && y !== null && x.decl === y.decl && x.offset === y.offset && x.width === y.width && x.terms.length === y.terms.length && x.terms.every((t, i) => !this.hasCall(t.index) && this.sameExpr(t.index, y.terms[i].index));
  }
  sameExpr(a, b) {
    if (a.kind === "num")
      return b.kind === "num" && a.value === b.value;
    if (a.kind === "ref")
      return b.kind === "ref" && this.res.symOf.get(a) === this.res.symOf.get(b);
    if (a.kind === "bin") {
      return b.kind === "bin" && a.op === b.op && this.sameExpr(a.lhs, b.lhs) && this.sameExpr(a.rhs, b.rhs);
    }
    return false;
  }
  checkLiteral(e, want) {
    if (want === "byte" && e.kind === "num" && e.value > 255) {
      throw new CodegenError(`byte literal out of range: ${e.value}`, e.pos);
    }
  }
  evalValue(e, want) {
    this.checkLiteral(e, want);
    this.evalExpr(e, want);
  }
  evalExpr(e, want) {
    const text = this.constText(e, want);
    if (text !== null) {
      if (want === "byte")
        this.ins("mvi", "a", text);
      else
        this.ins("lxi", "h", text);
      return;
    }
    if (e.kind === "bin" && (this.carry.saves.has(e) || this.carry.uses(e))) {
      this.emitCarrySum(e, want);
      return;
    }
    if (e.kind === "builtin" && this.carry.saves.has(e)) {
      this.emitCarryShift(e, e.name, want);
      return;
    }
    const place = this.place(e);
    if (place) {
      if (want === "byte")
        this.ins("lda", place.label);
      else if (place.width === "word")
        this.ins("lhld", place.label);
      else {
        this.ins("lda", place.label);
        this.byteToWord();
      }
      return;
    }
    if (this.inReg(e)) {
      this.fromReg(want);
      return;
    }
    const el = this.locate(e);
    if (el) {
      this.emitAddr(el);
      if (want === "byte")
        this.ins("mov", "a", "m");
      else if (el.width === "byte") {
        this.ins("mov", "l", "m");
        this.ins("mvi", "h", "0");
      } else {
        this.ins("mov", "e", "m");
        this.ins("inx", "h");
        this.ins("mov", "d", "m");
        this.ins("xchg");
      }
      return;
    }
    switch (e.kind) {
      case "ref":
      case "call": {
        const predeclared = this.res.predeclared.get(e);
        if (e.kind === "call" && predeclared === "DOUBLE") {
          const width = this.widthOf(e.args[0]);
          this.evalExpr(e.args[0], width);
          this.convert(width, want);
          return;
        }
        if (predeclared === "STACKPTR") {
          this.readStackPtr();
          this.convert("word", want);
          return;
        }
        if (predeclared === "CARRY") {
          this.checkCarry(e);
          this.ins("lda", CARRY_SLOT);
          this.convert("byte", want);
          return;
        }
        if (e.kind === "call" && (predeclared === "SCL" || predeclared === "SCR")) {
          this.checkCarry(e);
          this.emitCarryShift(e, predeclared, want);
          return;
        }
        if (e.kind === "call" && predeclared) {
          if (predeclared === "DEC") {
            this.emitDecimal(e.args[0]);
            if (this.carry.saves.has(e))
              this.saveCarry();
          } else
            this.ins("in", this.portNumber(e.name, e.args[0]));
          this.convert("byte", want);
          return;
        }
        const sym = this.res.symOf.get(e);
        if (sym?.kind !== "proc")
          throw new CodegenError(`'${e.name}' has no value`, e.pos);
        this.emitCall(sym, e.kind === "call" ? e.args : [], e.pos);
        this.convert(sym.sig.return === "byte" ? "byte" : "word", want);
        return;
      }
      case "builtin":
        this.emitBuiltin(e, want);
        return;
      case "un":
      case "bin":
        if (e.kind === "bin" && RELATIONAL.has(e.op)) {
          this.emitRelValue(e);
          this.convert("byte", want);
        } else if (want === "byte" && this.widthOf(e) === "word" && !this.lowByteSuffices(e)) {
          this.evalExpr(e, "word");
          this.wordToByte();
        } else if (e.kind === "bin")
          this.emitBinary(e, want);
        else
          this.emitUnary(e, want);
        return;
      case "addrOf": {
        const at = this.addressed(e);
        if (!at)
          throw new CodegenError(`cannot take the address of '${e.name}'`, e.pos);
        this.emitAddr(at);
        if (want === "byte")
          this.wordToByte();
        return;
      }
      case "embed": {
        const width = this.widthOf(e);
        this.checkLiteral(e.value, this.targetWidth(e.target));
        this.assignTo([e.target], e.value, width, true);
        this.convert(width, want);
        return;
      }
      case "str":
        throw new CodegenError(`a string used as a number must have one or two characters; for its address write .'text'`, e.pos);
      default:
        throw new CodegenError(`cannot evaluate '${e.kind}'`, e.pos);
    }
  }
  emitAddr(at) {
    let fixed = at.offset;
    const terms = [];
    for (const t of at.terms) {
      const { rest, constant } = this.splitIndex(t.index);
      fixed += constant * t.unit;
      if (rest)
        terms.push({ index: rest, unit: t.unit });
    }
    const pointer = this.res.baseOf.get(at.decl);
    const label = this.labels.ofDecl(at.decl);
    if (terms.length === 0) {
      if (pointer) {
        this.loadPointer(pointer, at.decl);
        this.addConst(fixed, "word");
      } else
        this.ins("lxi", "h", offset(label, fixed));
      return;
    }
    const base = this.absolute.get(at.decl);
    const distance = base === undefined || pointer ? null : base + fixed & 65535;
    const near = distance !== null && distance <= 3;
    if (terms.length === 1 && terms[0].unit === 1 && this.pairOf(terms[0].index) && !near) {
      if (pointer)
        this.loadPointer(pointer, at.decl);
      else
        this.ins("lxi", "h", offset(label, fixed));
      this.ins("dad", "b");
      if (pointer)
        this.addConst(fixed, "word");
      return;
    }
    terms.forEach((t, i) => {
      if (i > 0)
        this.ins("push", "h");
      this.evalExpr(t.index, "word");
      if (this.canMulConst(t.unit, "word"))
        this.mulLoaded(t.unit, "word");
      else {
        this.ins("lxi", "d", hex16(t.unit));
        this.callRuntime("rt_mul16");
      }
      if (i > 0) {
        this.ins("pop", "d");
        this.ins("dad", "d");
      }
    });
    if (pointer) {
      if (this.isRegSym(pointer))
        this.ins("dad", "b");
      else {
        this.ins("xchg");
        this.loadPointer(pointer, at.decl);
        this.ins("dad", "d");
      }
      this.addConst(fixed, "word");
      return;
    }
    if (near) {
      this.addConst(distance, "word");
      return;
    }
    this.ins("lxi", "d", offset(label, fixed));
    this.ins("dad", "d");
  }
  loadPointer(pointer, based) {
    if (this.isRegSym(pointer))
      this.fromReg("word");
    else
      this.ins("lhld", offset(this.labels.ofSym(pointer), this.res.baseOffset.get(based) ?? 0));
  }
  splitIndex(index) {
    const c = this.fold(index, "word");
    if (c !== null)
      return { constant: c };
    if (index.kind === "bin" && (index.op === "+" || index.op === "-")) {
      const r = this.fold(index.rhs, "word");
      if (r !== null) {
        const s = this.splitIndex(index.lhs);
        return { ...s, constant: s.constant + (index.op === "+" ? r : -r) };
      }
      const l = index.op === "+" ? this.fold(index.lhs, "word") : null;
      if (l !== null) {
        const s = this.splitIndex(index.rhs);
        return { ...s, constant: s.constant + l };
      }
    }
    return { rest: index, constant: 0 };
  }
  emitUnary(e, want) {
    this.evalExpr(e.arg, want);
    if (e.op === "+")
      return;
    if (want === "byte") {
      this.ins("cma");
      if (e.op === "-")
        this.ins("inr", "a");
    } else if (e.op === "-") {
      this.ins("xra", "a");
      this.ins("sub", "l");
      this.ins("mov", "l", "a");
      this.ins("mvi", "a", "0");
      this.ins("sbb", "h");
      this.ins("mov", "h", "a");
    } else {
      for (const r of ["l", "h"]) {
        this.ins("mov", "a", r);
        this.ins("cma");
        this.ins("mov", r, "a");
      }
    }
  }
  checkCarry(use) {
    if (!this.carry.blind.has(use))
      return;
    throw new CodegenError(`the carry flag is not known here: no addition, subtraction or shift in this file comes before`, use.pos);
  }
  saveCarry() {
    this.ins("push", "psw");
    this.ins("sbb", "a");
    this.ins("sta", CARRY_SLOT);
    this.ins("pop", "psw");
  }
  loadCarry() {
    this.ins("mov", "d", "a");
    this.ins("lda", CARRY_SLOT);
    this.ins("ral");
    this.ins("mov", "a", "d");
  }
  carryOperands(e, at) {
    this.evalExpr(e.lhs, at);
    this.ins("push", at === "word" ? "h" : "psw");
    this.evalExpr(e.rhs, at);
    if (at === "word") {
      this.ins("xchg");
      this.ins("pop", "h");
    } else {
      this.ins("mov", "e", "a");
      this.ins("pop", "psw");
    }
  }
  emitCarrySum(e, want) {
    const width = this.widest(e.lhs, e.rhs), at = want === "word" ? "word" : width;
    const using = this.carry.uses(e), saving = this.carry.saves.has(e), down = e.op === "-" || e.op === "MINUS";
    const next = down ? "sbb" : "adc", first = using ? next : down ? "sub" : "add";
    if (using)
      this.checkCarry(e);
    this.carryOperands(e, at);
    if (at === "byte") {
      if (using)
        this.loadCarry();
      this.ins(first, "e");
      if (saving)
        this.saveCarry();
      return;
    }
    if (using) {
      this.ins("lda", CARRY_SLOT);
      this.ins("ral");
    }
    this.ins("mov", "a", "l");
    this.ins(first, "e");
    if (saving && width === "byte")
      this.saveCarry();
    this.ins("mov", "l", "a");
    this.ins("mov", "a", "h");
    this.ins(next, "d");
    if (saving && width === "word")
      this.saveCarry();
    this.ins("mov", "h", "a");
    this.convert("word", want);
  }
  emitCarryShift(e, name, want) {
    const [value, count] = e.args;
    const width = this.widthOf(value), n = this.fold(count, "byte"), pair = width === "word" ? "h" : "psw";
    if (n !== null && n > (width === "word" ? 16 : 8))
      throw new CodegenError(`${name} count out of range`, e.pos);
    this.evalExpr(value, width);
    if (n === null) {
      this.ins("push", pair);
      this.evalExpr(count, "byte");
      this.ins("mov", "e", "a");
      this.ins("pop", pair);
    } else if (n > 0)
      this.ins("mvi", "e", hex8(n));
    if (n !== 0) {
      const loop = this.fresh("shift"), end = this.fresh("shifted");
      if (n === null) {
        this.ins("inr", "e");
        this.ins("dcr", "e");
        this.ins("jz", end);
      }
      if (name === "SCL" || name === "SCR")
        this.loadCarry();
      this.label(loop);
      for (const [op, ...args] of CARRY_STEPS[name][width])
        this.ins(op, ...args);
      this.ins("dcr", "e");
      this.ins("jnz", loop);
      if (this.carry.saves.has(e))
        this.saveCarry();
      this.label(end);
    }
    this.convert(width, want);
  }
  emitBinary(e, want) {
    const { op } = e;
    let { lhs, rhs } = e;
    const commutes = op !== "-" && op !== "/" && op !== "MOD";
    if (commutes && this.isLeaf(lhs) && (this.fold(lhs, want) !== null || !this.isLeaf(rhs)) && !this.hasCall(rhs)) {
      [lhs, rhs] = [rhs, lhs];
    }
    const n = this.fold(rhs, want);
    if (n !== null && this.emitWithConst(op, lhs, n, want))
      return;
    if (want === "byte") {
      const r = this.operandsByte(lhs, rhs);
      const helper = BYTE_HELPERS[op];
      if (helper)
        this.callRuntime(helper, r);
      else
        this.ins(BYTE_OPS[op], r);
      return;
    }
    const [l, r] = this.operandsWord(lhs, rhs);
    const helper = WORD_HELPERS[op];
    if (helper) {
      if (r === "bc") {
        this.ins("mov", "d", "b");
        this.ins("mov", "e", "c");
      } else if (l === "bc") {
        this.ins("xchg");
        this.fromReg("word");
      } else if (l === "de" && !commutes)
        this.ins("xchg");
      this.callRuntime(helper);
    } else if (op === "+")
      this.ins("dad", l === "bc" || r === "bc" ? "b" : "d");
    else {
      const [lowOp, highOp] = op === "-" ? ["sub", "sbb"] : [BYTE_OPS[op], BYTE_OPS[op]];
      this.ins("mov", "a", l[1]);
      this.ins(lowOp, r[1]);
      this.ins("mov", "l", "a");
      this.ins("mov", "a", l[0]);
      this.ins(highOp, r[0]);
      this.ins("mov", "h", "a");
    }
  }
  emitWithConst(op, lhs, n, want) {
    const bits = want === "byte" ? 8 : 16;
    const log2 = n > 0 && (n & n - 1) === 0 ? Math.log2(n) : -1;
    switch (op) {
      case "+":
      case "-":
        this.evalExpr(lhs, want);
        this.addConst(op === "+" ? n : -n, want);
        return true;
      case "AND":
      case "OR":
      case "XOR":
        this.evalExpr(lhs, want);
        this.bitwiseConst(op, n, want);
        return true;
      case "*":
        if (n === 0)
          return false;
        return this.mulConst(lhs, n, want);
      case "/":
        if (log2 < 0)
          return false;
        this.evalExpr(lhs, want);
        this.shiftConst("SHR", log2, want === "word");
        return true;
      case "MOD":
        if (log2 < 0 || log2 >= bits)
          return false;
        this.evalExpr(lhs, want);
        this.bitwiseConst("AND", n - 1, want);
        return true;
      default:
        return false;
    }
  }
  addConst(n, want) {
    if (want === "byte") {
      const v = n & 255;
      if (v === 1)
        this.ins("inr", "a");
      else if (v === 255)
        this.ins("dcr", "a");
      else if (v !== 0)
        this.ins("adi", hex8(v));
      return;
    }
    const v = n & 65535;
    if (v <= 3)
      for (let i = 0;i < v; i++)
        this.ins("inx", "h");
    else if (v >= 65533)
      for (let i = v;i <= 65535; i++)
        this.ins("dcx", "h");
    else {
      this.ins("lxi", "d", hex16(v));
      this.ins("dad", "d");
    }
  }
  bitwiseConst(op, n, want) {
    const imm = { AND: "ani", OR: "ori", XOR: "xri" }[op];
    const neutral = op === "AND" ? 255 : 0;
    const apply = (v) => {
      if (op === "XOR" && v === 255)
        this.ins("cma");
      else
        this.ins(imm, hex8(v));
    };
    if (want === "byte") {
      if (n !== neutral)
        apply(n);
      return;
    }
    for (const [r, v] of [["l", n & 255], ["h", n >> 8]]) {
      if (v === neutral)
        continue;
      if (op === "AND" && v === 0) {
        this.ins("mvi", r, "0");
        continue;
      }
      this.ins("mov", "a", r);
      apply(v);
      this.ins("mov", r, "a");
    }
  }
  mulConst(lhs, n, want) {
    if (!this.canMulConst(n, want))
      return false;
    this.evalExpr(lhs, want);
    this.mulLoaded(n, want);
    return true;
  }
  canMulConst(n, want) {
    if (n === 0)
      return false;
    const { digits, adds } = mulPlan(n, want);
    return digits.length + adds <= (want === "byte" ? 8 : 10);
  }
  mulLoaded(n, want) {
    const { digits, adds, byHigh } = mulPlan(n, want);
    if (want === "byte") {
      if (adds > 0)
        this.ins("mov", "e", "a");
      for (const d of digits) {
        this.ins("add", "a");
        if (d === "1")
          this.ins("add", "e");
      }
      return;
    }
    if (adds > 0) {
      this.ins("mov", "d", "h");
      this.ins("mov", "e", "l");
    }
    for (const d of digits) {
      this.ins("dad", "h");
      if (d === "1")
        this.ins("dad", "d");
    }
    if (byHigh) {
      this.ins("mov", "h", "l");
      this.ins("mvi", "l", "0");
    }
  }
  operandsByte(lhs, rhs) {
    const spare = this.bFree() ? "b" : "e";
    const n = this.constText(rhs, "byte");
    if (n !== null) {
      this.evalExpr(lhs, "byte");
      this.ins("mvi", spare, n);
      return spare;
    }
    if (this.inReg(rhs)) {
      this.evalExpr(lhs, "byte");
      return "c";
    }
    const place = this.place(rhs);
    if (place) {
      this.evalExpr(lhs, "byte");
      this.ins("lxi", "h", place.label);
      return "m";
    }
    const el = this.locate(rhs);
    if (this.isLeaf(lhs) && !this.hasCall(rhs)) {
      if (el)
        this.emitAddr(el);
      else {
        this.evalExpr(rhs, "byte");
        this.ins("mov", spare, "a");
      }
      this.evalExpr(lhs, "byte");
      return el ? "m" : spare;
    }
    this.evalExpr(lhs, "byte");
    if (el && this.addrKeepsA(el)) {
      this.emitAddr(el);
      return "m";
    }
    if (this.keepsBC(rhs) && this.bFree()) {
      this.ins("mov", "b", "a");
      if (el)
        this.emitAddr(el);
      else {
        this.evalExpr(rhs, "byte");
        this.ins("mov", "e", "a");
      }
      this.ins("mov", "a", "b");
      return el ? "m" : "e";
    }
    this.ins("push", "psw");
    this.evalExpr(rhs, "byte");
    this.ins("mov", spare, "a");
    this.ins("pop", "psw");
    return spare;
  }
  operandsWord(lhs, rhs) {
    const n = this.constText(rhs, "word");
    if (n !== null) {
      this.evalExpr(lhs, "word");
      this.ins("lxi", "d", n);
      return ["hl", "de"];
    }
    if (this.pairOf(rhs)) {
      this.evalExpr(lhs, "word");
      return ["hl", "bc"];
    }
    if (this.pairOf(lhs) && !this.assigns(rhs)) {
      this.evalExpr(rhs, "word");
      return ["bc", "hl"];
    }
    if (this.place(rhs) || this.inReg(rhs)) {
      this.evalExpr(lhs, "word");
      this.ins("xchg");
      this.evalExpr(rhs, "word");
      return ["de", "hl"];
    }
    if (this.isLeaf(lhs) && !this.hasCall(rhs)) {
      this.evalExpr(rhs, "word");
      this.ins("xchg");
      this.evalExpr(lhs, "word");
      return ["hl", "de"];
    }
    this.evalExpr(lhs, "word");
    this.ins("push", "h");
    this.evalExpr(rhs, "word");
    this.ins("pop", "d");
    return ["de", "hl"];
  }
  callRuntime(name, rhs = "b") {
    this.usedRuntime.add(name);
    if (this.reg)
      this.ins("push", "b");
    if (rhs !== "b")
      this.ins("mov", "b", rhs);
    this.ins("call", name);
    if (this.reg)
      this.ins("pop", "b");
  }
  isRegSym(sym) {
    return this.reg !== null && (sym?.kind === "var" || sym?.kind === "param") && sym.decl === this.reg.decl;
  }
  inReg(e) {
    return this.reg !== null && e.kind === "ref" && this.isRegSym(this.res.symOf.get(e));
  }
  pairOf(e) {
    return this.inReg(e) && this.reg.pair;
  }
  bFree() {
    return !this.reg?.pair;
  }
  loadPair(e) {
    if (this.pairOf(e))
      return "bc";
    this.evalExpr(e, "word");
    return "hl";
  }
  fromReg(want) {
    if (want === "byte") {
      this.ins("mov", "a", "c");
      return;
    }
    if (this.reg.pair)
      this.ins("mov", "h", "b");
    else
      this.ins("mvi", "h", "0");
    this.ins("mov", "l", "c");
  }
  toReg() {
    if (this.reg.width === "word") {
      this.ins("mov", "b", "h");
      this.ins("mov", "c", "l");
    } else
      this.ins("mov", "c", "a");
  }
  regConst(n) {
    if (this.reg.width === "word")
      this.ins("lxi", "b", hex16(n));
    else
      this.ins("mvi", "c", hex8(n));
  }
  spill() {
    if (this.reg?.dirty && this.reg.needed)
      this.saveReg();
  }
  saveReg() {
    if (!this.reg?.dirty)
      return;
    const label = this.labels.ofDecl(this.reg.decl);
    this.fromReg(this.reg.width);
    this.ins(this.reg.width === "byte" ? "sta" : "shld", label);
  }
  splits(e) {
    return this.widthOf(e) === "byte" || [e.lhs, e.rhs].every((side) => this.widthOf(side) === "word" || this.lowByteSuffices(side));
  }
  condJump(e, target, when) {
    const c = this.fold(e, "byte");
    if (c !== null) {
      if ((c & 1) === Number(when))
        this.ins("jmp", target);
      return;
    }
    if (e.kind === "bin" && RELATIONAL.has(e.op)) {
      const cc = this.compare(e);
      this.ins(when ? cc.yes : cc.no, target);
      return;
    }
    if (e.kind === "un" && e.op === "NOT") {
      this.condJump(e.arg, target, !when);
      return;
    }
    if (e.kind === "bin" && (e.op === "AND" || e.op === "OR") && !this.hasCall(e.rhs) && !this.readsPort(e.rhs) && this.splits(e)) {
      if (e.op === "OR" === when) {
        this.condJump(e.lhs, target, when);
        this.condJump(e.rhs, target, when);
      } else {
        const skip = this.fresh("skip");
        this.condJump(e.lhs, skip, !when);
        this.condJump(e.rhs, target, when);
        this.label(skip);
      }
      return;
    }
    this.evalExpr(e, "byte");
    this.ins("rrc");
    this.ins(when ? "jc" : "jnc", target);
  }
  compare(e) {
    let { op, lhs, rhs } = e;
    const width = this.widest(lhs, rhs);
    if (this.fold(lhs, width) !== null) {
      [lhs, rhs] = [rhs, lhs];
      op = MIRRORED[op] ?? op;
    }
    const n = this.fold(rhs, width);
    const max = width === "byte" ? 255 : 65535;
    if (op === "=" || op === "<>") {
      if (n !== null)
        this.compareEqualConst(lhs, n, width);
      else if (width === "byte")
        this.ins("cmp", this.operandsByte(lhs, rhs));
      else {
        const [x, y] = this.operandsWord(lhs, rhs);
        const differ = this.fresh("differ");
        this.ins("mov", "a", x[1]);
        this.ins("cmp", y[1]);
        this.ins("jnz", differ);
        this.ins("mov", "a", x[0]);
        this.ins("cmp", y[0]);
        this.label(differ);
      }
      return op === "=" ? { yes: "jz", no: "jnz" } : { yes: "jnz", no: "jz" };
    }
    if (n !== null && (n < max || op === "<" || op === ">=")) {
      const limit = op === ">" || op === "<=" ? n + 1 : n;
      if (width === "byte") {
        this.evalExpr(lhs, width);
        this.ins("cpi", hex8(limit));
      } else
        this.subtractForFlags(this.loadPair(lhs), limit);
      return op === "<" || op === "<=" ? { yes: "jc", no: "jnc" } : { yes: "jnc", no: "jc" };
    }
    const swap = op === ">" || op === "<=";
    const strict = op === "<" || op === ">";
    const yesNo = strict ? { yes: "jc", no: "jnc" } : { yes: "jnc", no: "jc" };
    if (swap && (this.hasCall(lhs) || this.hasCall(rhs)) && !this.isConst(lhs) && !this.isConst(rhs)) {
      this.evalExpr(lhs, width);
      this.ins("push", width === "byte" ? "psw" : "h");
      this.evalExpr(rhs, width);
      this.ins("pop", "d");
      if (width === "byte")
        this.ins("cmp", "d");
      else {
        this.ins("mov", "a", "l");
        this.ins("sub", "e");
        this.ins("mov", "a", "h");
        this.ins("sbb", "d");
      }
      return yesNo;
    }
    const [a, b] = swap ? [rhs, lhs] : [lhs, rhs];
    if (width === "byte")
      this.ins("cmp", this.operandsByte(a, b));
    else {
      const [x, y] = this.operandsWord(a, b);
      this.ins("mov", "a", x[1]);
      this.ins("sub", y[1]);
      this.ins("mov", "a", x[0]);
      this.ins("sbb", y[0]);
    }
    return yesNo;
  }
  isConst(e) {
    return this.constText(e, "word") !== null;
  }
  compareEqualConst(e, n, width) {
    if (width === "byte") {
      this.evalExpr(e, width);
      if (n === 0)
        this.ins("ora", "a");
      else
        this.ins("cpi", hex8(n));
      return;
    }
    const [high, low] = this.loadPair(e);
    if (n === 0) {
      this.ins("mov", "a", high);
      this.ins("ora", low);
    } else {
      const differ = this.fresh("differ");
      this.ins("mov", "a", low);
      this.ins("cpi", hex8(n));
      this.ins("jnz", differ);
      this.ins("mov", "a", high);
      this.ins("cpi", hex8(n >> 8));
      this.label(differ);
    }
  }
  subtractForFlags(pair, n) {
    const [high, low] = pair;
    if ((n & 255) !== 0) {
      this.ins("mov", "a", low);
      this.ins("sui", hex8(n));
      this.ins("mov", "a", high);
      this.ins("sbi", hex8(n >> 8));
    } else {
      this.ins("mov", "a", high);
      this.ins("cpi", hex8(n >> 8));
    }
  }
  emitRelValue(e) {
    const { yes } = this.compare(e);
    if (yes === "jc" || yes === "jnc") {
      this.ins("sbb", "a");
      if (yes === "jnc")
        this.ins("cma");
      return;
    }
    const end = this.fresh("cend");
    this.ins("mvi", "a", "0FFh");
    this.ins(yes, end);
    this.ins("xra", "a");
    this.label(end);
  }
  emitBuiltin(e, want) {
    const arg = e.args[0];
    const width = this.widthOf(arg);
    if (e.name === "LOW" || e.name === "HIGH") {
      const place = this.place(arg);
      if (e.name === "LOW")
        this.evalExpr(arg, "byte");
      else if (this.pairOf(arg))
        this.ins("mov", "a", "b");
      else if (place?.width === "word")
        this.ins("lda", offset(place.label, 1));
      else {
        this.evalExpr(arg, width);
        if (width === "word")
          this.ins("mov", "a", "h");
        else
          this.ins("mvi", "a", "0");
      }
      this.convert("byte", want);
      return;
    }
    const wide = width === "word";
    const count = e.args[1];
    const n = this.fold(count, "byte");
    if (n !== null) {
      if (n > (wide ? 15 : 7))
        throw new CodegenError(`${e.name} count out of range`, e.pos);
      this.evalExpr(arg, width);
      this.shiftConst(e.name, n, wide);
    } else {
      this.evalExpr(arg, width);
      if (this.keepsBC(count) && !wide && this.bFree()) {
        this.ins("mov", "b", "a");
        this.evalExpr(count, "byte");
        this.ins("mov", "e", "a");
        this.ins("mov", "a", "b");
      } else {
        this.ins("push", wide ? "h" : "psw");
        this.evalExpr(count, "byte");
        this.ins("mov", "e", "a");
        this.ins("pop", wide ? "h" : "psw");
      }
      this.shiftLoop(e.name, wide);
    }
    this.convert(width, want);
  }
  shiftLoop(name, wide) {
    const loop = this.fresh(`${name.toLowerCase()}_loop`);
    const done = this.fresh(`${name.toLowerCase()}_done`);
    this.ins("inr", "e");
    this.label(loop);
    this.ins("dcr", "e");
    this.ins("jz", done);
    this.shiftOnce(name, wide);
    this.ins("jmp", loop);
    this.label(done);
  }
  shiftConst(name, n, wide) {
    const repeat = (times, ...ins) => {
      for (let i = 0;i < times; i++)
        this.ins(ins[0], ...ins.slice(1));
    };
    if (!wide) {
      if (name === "SHL" && n < 5) {
        repeat(n, "add", "a");
        return;
      }
      if (n === 0)
        return;
      const right = name === "SHR" || name === "ROR" ? n : 8 - n;
      if (right <= 4)
        repeat(right, "rrc");
      else
        repeat(8 - right, "rlc");
      if (name === "SHR")
        this.ins("ani", hex8(255 >> n));
      if (name === "SHL")
        this.ins("ani", hex8(255 << n));
      return;
    }
    if (n >= 8 && name === "SHL") {
      this.ins("mov", "h", "l");
      this.ins("mvi", "l", "0");
      repeat(n - 8, "dad", "h");
    } else if (n >= 8 && name === "SHR") {
      if (n === 8)
        this.ins("mov", "l", "h");
      else {
        this.ins("mov", "a", "h");
        this.shiftConst("SHR", n - 8, false);
        this.ins("mov", "l", "a");
      }
      this.ins("mvi", "h", "0");
    } else if (n <= 3 || name === "SHL") {
      for (let i = 0;i < n; i++)
        this.shiftOnce(name, true);
    } else {
      this.ins("mvi", "e", hex8(n));
      const loop = this.fresh(`${name.toLowerCase()}_loop`);
      this.label(loop);
      this.shiftOnce(name, true);
      this.ins("dcr", "e");
      this.ins("jnz", loop);
    }
  }
  shiftOnce(name, wide) {
    if (!wide) {
      if (name === "SHR")
        this.ins("ora", "a");
      if (name === "SHL")
        this.ins("add", "a");
      else
        this.ins({ SHR: "rar", ROR: "rrc", ROL: "rlc" }[name]);
      return;
    }
    if (name === "SHL" || name === "ROL") {
      this.ins("dad", "h");
      if (name === "SHL")
        return;
      const skip = this.fresh("rol_skip");
      this.ins("jnc", skip);
      this.ins("inr", "l");
      this.label(skip);
      return;
    }
    if (name === "SHR")
      this.ins("ora", "a");
    else {
      this.ins("mov", "a", "l");
      this.ins("rrc");
    }
    for (const r of ["h", "l"]) {
      this.ins("mov", "a", r);
      this.ins("rar");
      this.ins("mov", r, "a");
    }
  }
  convert(from, to) {
    if (from === "byte" && to === "word")
      this.byteToWord();
    if (from === "word" && to === "byte")
      this.wordToByte();
  }
  byteToWord() {
    this.ins("mov", "l", "a");
    this.ins("mvi", "h", "0");
  }
  wordToByte() {
    this.ins("mov", "a", "l");
  }
  ins(name, ...args) {
    this.out.push(op(name, ...args));
  }
  label(name) {
    this.out.push({ kind: "label", name });
  }
  text(text) {
    this.out.push({ kind: "text", text });
  }
  blank() {
    this.text("");
  }
  fresh(hint) {
    this.labelCounter++;
    return `L${this.labelCounter}_${hint}`;
  }
}
var ASSUMED_ITERATIONS = 8;
var INLINE_FRAME = 16;
var RELATIONAL = new Set(["=", "<>", "<", ">", "<=", ">="]);
var MIRRORED = { "<": ">", ">": "<", "<=": ">=", ">=": "<=" };
var BYTE_OPS = { "+": "add", "-": "sub", AND: "ana", OR: "ora", XOR: "xra" };
var BYTE_HELPERS = { "*": "rt_mul8", "/": "rt_div8", MOD: "rt_mod8" };
var WORD_HELPERS = { "*": "rt_mul16", "/": "rt_div16", MOD: "rt_mod16" };
var CARRY_STEPS = {
  SHL: { byte: [["add", "a"]], word: [["dad", "h"]] },
  SHR: {
    byte: [["ora", "a"], ["rar"]],
    word: [["mov", "a", "h"], ["ora", "a"], ["rar"], ["mov", "h", "a"], ["mov", "a", "l"], ["rar"], ["mov", "l", "a"]]
  },
  ROL: {
    byte: [["rlc"]],
    word: [["mov", "a", "h"], ["rlc"], ["mov", "a", "l"], ["ral"], ["mov", "l", "a"], ["mov", "a", "h"], ["ral"], ["mov", "h", "a"]]
  },
  ROR: {
    byte: [["rrc"]],
    word: [["mov", "a", "l"], ["rrc"], ["mov", "a", "h"], ["rar"], ["mov", "h", "a"], ["mov", "a", "l"], ["rar"], ["mov", "l", "a"]]
  },
  SCL: { byte: [["ral"]], word: [["mov", "a", "l"], ["ral"], ["mov", "l", "a"], ["mov", "a", "h"], ["ral"], ["mov", "h", "a"]] },
  SCR: { byte: [["rar"]], word: [["mov", "a", "h"], ["rar"], ["mov", "h", "a"], ["mov", "a", "l"], ["rar"], ["mov", "l", "a"]] }
};
function usedPairs(code) {
  const pairs = ["psw", "b", "d", "h"];
  const used = new Set;
  const KEEPS_PSW = new Set(["mov", "mvi", "lxi", "lhld", "shld", "inx", "dcx", "xchg", "push", "pop", "jmp"]);
  for (const l of code) {
    if (l.kind !== "op")
      continue;
    if (l.op === "call")
      return pairs;
    if (!KEEPS_PSW.has(l.op) || l.args.includes("a"))
      used.add("psw");
    if (["lhld", "shld", "dad", "xchg", "pchl", "sphl"].includes(l.op))
      used.add("h");
    if (l.op === "xchg")
      used.add("d");
    for (const [pair, names] of [["b", ["b", "c"]], ["d", ["d", "e"]], ["h", ["h", "l", "m"]]]) {
      if (l.args.some((a) => names.includes(a)))
        used.add(pair);
    }
  }
  return pairs.filter((p) => used.has(p));
}
function sizeOf(t) {
  switch (t.kind) {
    case "byte":
      return 1;
    case "word":
    case "address":
      return 2;
    case "array":
      return t.size * (t.element === "byte" ? 1 : 2);
    case "struct":
      return t.stride * (t.count ?? 1);
  }
}
function mulPlan(n, want) {
  const byHigh = want === "word" && (n & 255) === 0;
  const digits = (byHigh ? n >> 8 : n).toString(2).slice(1);
  return { digits, adds: digits.replaceAll("0", "").length, byHigh };
}
function offset(label, n) {
  const v = n & 65535;
  if (v === 0)
    return label;
  return v < 32768 ? `${label}+${v}` : `${label}-${65536 - v}`;
}
function textItems(text) {
  return [...text.matchAll(/[^\x00-\x1f"]+|[^]/g)].map(([part]) => /^[\x00-\x1f"]/.test(part) ? hex8(part.charCodeAt(0)) : `"${part}"`);
}
function charsToNumber(e) {
  return { kind: "num", value: [...e.value].reduce((n, c) => n << 8 | c.charCodeAt(0), 0), pos: e.pos };
}
function hex8(n) {
  const s = (n & 255).toString(16).toUpperCase().padStart(2, "0");
  return (s[0] >= "A" ? "0" : "") + s + "h";
}
function hex16(n) {
  const s = (n & 65535).toString(16).toUpperCase().padStart(4, "0");
  return (s[0] >= "A" ? "0" : "") + s + "h";
}

// src/compile.ts
function compile(source, opts = {}) {
  return compileFiles([{ text: source }], opts);
}
function compileFiles(files, opts = {}) {
  const ast = link(files.map((f) => parseFile(f, opts)));
  return generate(ast, analyze(ast), opts);
}
function parseFile(f, opts = {}) {
  return parse2(preprocess(tokenize(f.text, { ...opts, ...f.name !== undefined ? { file: f.name } : {} })));
}

// docs/build-info.ts
var BUILD_TIME = "2026-12-28 19:51:58";

// docs/playground.ts
var fetchExample = (f) => fetch(`examples/${f}`).then((r) => r.text());
var EXAMPLES = (window.plm80Examples ?? []).map((e) => {
  const ex = {
    name: e.name,
    filename: e.filename,
    source: fetchExample(e.filename)
  };
  ex.source.then((s) => {
    ex.resolvedSource = s;
    renderTabs();
  }, () => {});
  return ex;
});
function tabMatchesExample(t) {
  const ex = EXAMPLES.find((e) => e.filename === t.filename);
  return !!ex && ex.resolvedSource === t.source;
}
var TABS_KEY = "plm80-playground:tabs";
var ACTIVE_KEY = "plm80-playground:active";
var THEME_KEY = "plm80-playground:theme";
var FORMAT_KEY = "plm80-playground:format";
var ORG_KEY = "plm80-playground:org";
var STACK_KEY = "plm80-playground:stack";
var DEFAULT_FILENAME = "program.plm";
var DEFAULT_ORG = "0";
var DEFAULT_STACK = "76CFh";
var OUTPUT_FORMATS = ["plm", "asm", "bin", "rk", "rkr", "pki", "gam"];
var DEFAULT_FORMAT = "plm";
var tabs = [];
var active = 0;
function applyTheme(t) {
  document.body.classList.toggle("theme-light", t === "light");
}
function loadTheme() {
  try {
    return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}
function saveTheme(t) {
  try {
    localStorage.setItem(THEME_KEY, t);
  } catch {}
}
var source = document.getElementById("source");
var asmOut = document.getElementById("asm");
var bytesOut = document.getElementById("bytes");
var bytesTitle = document.getElementById("bytes-title");
var errorEl = document.getElementById("error");
var select = document.getElementById("example");
var confirmModal = document.getElementById("confirm-modal");
var confirmMessage = document.getElementById("confirm-message");
var confirmOk = document.getElementById("confirm-ok");
var confirmCancel = document.getElementById("confirm-cancel");
var uploadBtn = document.getElementById("upload-btn");
var downloadBtn = document.getElementById("download-btn");
var downloadFormatSel = document.getElementById("download-format");
var runBinBtn = document.getElementById("run-bin");
var resetBtn = document.getElementById("reset");
var themeBtn = document.getElementById("theme");
var fileInput = document.getElementById("file-input");
var filenameInput = document.getElementById("filename");
var orgInput = document.getElementById("org");
var stackInput = document.getElementById("stack");
var tabsEl = document.getElementById("tabs");
function plmName() {
  return filenameInput.value.trim() || DEFAULT_FILENAME;
}
function stem(name) {
  return name.replace(/\.[^.]*$/, "") || name;
}
function outputName(format) {
  return `${stem(plmName())}.${format}`;
}
function rk86CheckSum(v) {
  let sum = 0;
  let j = 0;
  while (j < v.length - 1) {
    const c = v[j];
    sum = sum + c + (c << 8) & 65535;
    j += 1;
  }
  const sum_h = sum & 65280;
  const sum_l = sum & 255;
  sum = sum_h | sum_l + v[j] & 255;
  return sum;
}
function buildOutputFile(sections, format) {
  if (sections.length === 0)
    return new Uint8Array(0);
  const start = sections.reduce((m, s) => Math.min(m, s.start), Infinity);
  const end = sections.reduce((m, s) => Math.max(m, s.end), 0);
  const size = end - start + 1;
  const payload = new Uint8Array(size);
  for (const s of sections)
    payload.set(s.data, s.start - start);
  if (format === "bin")
    return payload;
  const hasSync = format === "pki" || format === "gam";
  const headerLen = hasSync ? 5 : 4;
  const out = new Uint8Array(headerLen + size + 3);
  let o = 0;
  if (hasSync)
    out[o++] = 230;
  out[o++] = start >> 8 & 255;
  out[o++] = start & 255;
  out[o++] = end >> 8 & 255;
  out[o++] = end & 255;
  out.set(payload, o);
  o += size;
  const checksum = rk86CheckSum(payload);
  out[o++] = 230;
  out[o++] = checksum >> 8 & 255;
  out[o++] = checksum & 255;
  return out;
}
for (const ex of EXAMPLES) {
  const opt = document.createElement("option");
  opt.value = ex.name;
  opt.textContent = ex.name;
  select.appendChild(opt);
}
select.addEventListener("change", async () => {
  const ex = EXAMPLES.find((e) => e.name === select.value);
  if (!ex)
    return;
  const exSource = await ex.source;
  tabs[active].source = source.value;
  const uniqueName = uniqueFilename(ex.filename);
  tabs.push({ filename: uniqueName, source: exSource });
  active = tabs.length - 1;
  source.value = exSource;
  filenameInput.value = uniqueName;
  lastGoodName = uniqueName;
  source.scrollTop = 0;
  saveTabs();
  renderTabs();
  onChange();
  source.focus();
});
function uniqueFilename(base) {
  if (!tabs.some((t, i) => i !== active && t.filename === base))
    return base;
  const m = base.match(/^(.*?)(\.[^.]*)?$/);
  const s = m ? m[1] : base;
  const ext = m && m[2] ? m[2] : "";
  let n = 2;
  while (tabs.some((t, i) => i !== active && t.filename === `${s}-${n}${ext}`))
    n++;
  return `${s}-${n}${ext}`;
}
function deselectExample() {
  if (select.value)
    select.value = "";
}
source.addEventListener("input", deselectExample);
filenameInput.addEventListener("input", deselectExample);
function esc(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function hex2(n) {
  return n.toString(16).toUpperCase().padStart(2, "0");
}
function hex4(n) {
  return n.toString(16).toUpperCase().padStart(4, "0");
}
function formatBytes(data, base) {
  const perRow = 16;
  const rows = [];
  for (let i = 0;i < data.length; i += perRow) {
    const chunk = data.slice(i, i + perRow);
    const hex = Array.from(chunk).map(hex2).join(" ").padEnd(perRow * 3 - 1, " ");
    let ascii = "";
    for (const b of chunk)
      ascii += b >= 32 && b < 127 ? String.fromCharCode(b) : ".";
    rows.push(`<span class="addr">${hex4(base + i)}</span>  ` + `<span class="byte">${esc(hex)}</span>  ` + `<span class="ascii">${esc(ascii)}</span>`);
  }
  return rows.join(`
`);
}
var confirmResolver = null;
function askConfirm(message) {
  confirmMessage.textContent = message;
  confirmModal.hidden = false;
  confirmOk.focus();
  return new Promise((resolve) => {
    confirmResolver = resolve;
  });
}
function closeConfirm(result) {
  confirmModal.hidden = true;
  const r = confirmResolver;
  confirmResolver = null;
  if (r)
    r(result);
}
confirmOk.addEventListener("click", () => closeConfirm(true));
confirmCancel.addEventListener("click", () => closeConfirm(false));
confirmModal.addEventListener("click", (e) => {
  if (e.target === confirmModal)
    closeConfirm(false);
});
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !confirmModal.hidden)
    closeConfirm(false);
  if (e.key === "Enter" && !confirmModal.hidden) {
    e.preventDefault();
    closeConfirm(true);
  }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "e") {
    if (runBinBtn.disabled)
      return;
    e.preventDefault();
    runBinBtn.click();
  }
});
function parseHex(raw) {
  const v = raw.trim();
  if (!v)
    return;
  const m = v.match(/^0x([0-9a-f]+)$|^([0-9a-f]+)h?$/i);
  if (!m)
    return null;
  return parseInt(m[1] ?? m[2], 16);
}
var lastAsm = null;
var lastSections = null;
function setError(msg) {
  errorEl.textContent = msg;
  errorEl.classList.add("visible");
}
function clearError() {
  errorEl.textContent = "";
  errorEl.classList.remove("visible");
}
function formatCompileError(e, file) {
  if (e instanceof ControlError || e instanceof ParseError || e instanceof SemaError || e instanceof CodegenError) {
    return `${file}:${e.message}`;
  }
  if (e instanceof AsmError) {
    return `assembler line ${e.line}: ${e.message}`;
  }
  return e.message ?? String(e);
}
function runPipeline() {
  const src = source.value;
  const file = plmName();
  const org = parseHex(orgInput.value);
  const sp = parseHex(stackInput.value);
  if (org === null) {
    setError(`org: invalid hex value '${orgInput.value}'`);
    lastAsm = null;
    lastSections = null;
    asmOut.textContent = "";
    bytesOut.innerHTML = "";
    bytesTitle.textContent = "bytes";
    updateDownloadEnabled();
    runBinBtn.disabled = true;
    return;
  }
  if (sp === null) {
    setError(`sp: invalid hex value '${stackInput.value}'`);
    lastAsm = null;
    lastSections = null;
    asmOut.textContent = "";
    bytesOut.innerHTML = "";
    bytesTitle.textContent = "bytes";
    updateDownloadEnabled();
    runBinBtn.disabled = true;
    return;
  }
  const opts = {};
  if (org !== undefined)
    opts.origin = org;
  if (sp !== undefined)
    opts.stack = sp;
  let asmText;
  try {
    asmText = compile(src, opts);
  } catch (e) {
    lastAsm = null;
    lastSections = null;
    asmOut.textContent = "";
    bytesOut.innerHTML = "";
    bytesTitle.textContent = "bytes";
    setError(formatCompileError(e, file));
    updateDownloadEnabled();
    runBinBtn.disabled = true;
    return;
  }
  lastAsm = asmText;
  asmOut.textContent = asmText;
  try {
    lastSections = asm(asmText);
  } catch (e) {
    lastSections = null;
    bytesOut.innerHTML = "";
    bytesTitle.textContent = "bytes";
    setError(formatCompileError(e, file));
    updateDownloadEnabled();
    runBinBtn.disabled = true;
    return;
  }
  clearError();
  const sec = lastSections[0];
  if (!sec) {
    bytesOut.innerHTML = "";
    bytesTitle.textContent = "bytes (empty)";
  } else {
    const bytes = Uint8Array.from(sec.data);
    bytesOut.innerHTML = formatBytes(bytes, sec.start);
    const span = sec.end - sec.start + 1;
    bytesTitle.textContent = `bytes — ${hex4(sec.start)}..${hex4(sec.end)} (${span} B)`;
  }
  updateDownloadEnabled();
  runBinBtn.disabled = !lastSections || lastSections.length === 0;
}
function saveTabs() {
  try {
    localStorage.setItem(TABS_KEY, JSON.stringify(tabs));
    localStorage.setItem(ACTIVE_KEY, String(active));
  } catch {}
}
function save() {
  tabs[active].source = source.value;
  saveTabs();
}
function renderTabs() {
  tabsEl.innerHTML = "";
  tabs.forEach((t, i) => {
    const el = document.createElement("div");
    const live = i === active ? source.value : t.source;
    const matches = tabMatchesExample({ filename: t.filename, source: live });
    el.className = "tab" + (i === active ? " active" : "") + (matches ? " example" : " modified");
    el.title = t.filename;
    const name = document.createElement("span");
    name.textContent = t.filename || "(untitled)";
    el.appendChild(name);
    const close = document.createElement("button");
    close.type = "button";
    close.className = "close";
    close.textContent = "×";
    close.title = "close tab";
    close.addEventListener("click", (e) => {
      e.stopPropagation();
      closeTab(i);
    });
    el.appendChild(close);
    el.addEventListener("click", () => switchTab(i));
    tabsEl.appendChild(el);
  });
  const add = document.createElement("button");
  add.type = "button";
  add.className = "tab-add";
  add.textContent = "+";
  add.title = "new tab";
  add.addEventListener("click", () => newTab());
  tabsEl.appendChild(add);
}
function nextUntitled() {
  let n = 1;
  while (tabs.some((t) => t.filename === `untitled-${n}.plm`))
    n++;
  return `untitled-${n}.plm`;
}
function switchTab(i) {
  if (i === active || i < 0 || i >= tabs.length)
    return;
  tabs[active].source = source.value;
  active = i;
  source.value = tabs[active].source;
  filenameInput.value = tabs[active].filename;
  lastGoodName = tabs[active].filename;
  source.scrollTop = 0;
  saveTabs();
  renderTabs();
  deselectExample();
  runPipeline();
  source.focus();
}
function newTab() {
  tabs[active].source = source.value;
  tabs.push({ filename: nextUntitled(), source: "" });
  active = tabs.length - 1;
  source.value = "";
  filenameInput.value = tabs[active].filename;
  lastGoodName = tabs[active].filename;
  source.scrollTop = 0;
  saveTabs();
  renderTabs();
  deselectExample();
  runPipeline();
  source.focus();
}
async function closeTab(i) {
  const current = i === active ? source.value : tabs[i].source;
  const matchesExample = tabMatchesExample({
    filename: tabs[i].filename,
    source: current
  });
  if (current.trim().length > 0 && !matchesExample) {
    const ok = await askConfirm(`Close "${tabs[i].filename}"? Its content will be lost.`);
    if (!ok)
      return;
  }
  if (tabs.length === 1) {
    tabs[0] = { filename: DEFAULT_FILENAME, source: "" };
    active = 0;
    source.value = "";
    filenameInput.value = tabs[0].filename;
    lastGoodName = tabs[0].filename;
  } else {
    tabs.splice(i, 1);
    if (active > i)
      active--;
    else if (active === i && active >= tabs.length)
      active = tabs.length - 1;
    source.value = tabs[active].source;
    filenameInput.value = tabs[active].filename;
    lastGoodName = tabs[active].filename;
  }
  saveTabs();
  renderTabs();
  deselectExample();
  runPipeline();
}
var lastGoodName = "";
filenameInput.addEventListener("focus", () => {
  lastGoodName = filenameInput.value;
});
filenameInput.addEventListener("input", () => {
  tabs[active].filename = filenameInput.value;
  saveTabs();
  renderTabs();
});
filenameInput.addEventListener("change", () => {
  const val = filenameInput.value.trim();
  const dup = tabs.findIndex((t, i) => i !== active && t.filename === val);
  if (!val || dup !== -1) {
    if (dup !== -1)
      alert(`A tab named "${val}" already exists.`);
    filenameInput.value = lastGoodName;
    tabs[active].filename = lastGoodName;
  } else {
    filenameInput.value = val;
    tabs[active].filename = val;
    lastGoodName = val;
  }
  saveTabs();
  renderTabs();
});
function onChange() {
  save();
  runPipeline();
  renderTabs();
}
source.addEventListener("input", onChange);
function saveOrgStack() {
  try {
    localStorage.setItem(ORG_KEY, orgInput.value);
    localStorage.setItem(STACK_KEY, stackInput.value);
  } catch {}
}
orgInput.addEventListener("input", () => {
  saveOrgStack();
  runPipeline();
});
stackInput.addEventListener("input", () => {
  saveOrgStack();
  runPipeline();
});
function downloadBlob(data, name, type) {
  const blob = new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
function findOverlap(sections) {
  const sorted = [...sections].sort((a, b) => a.start - b.start);
  for (let i = 1;i < sorted.length; i++) {
    if (sorted[i].start <= sorted[i - 1].end)
      return [sorted[i - 1], sorted[i]];
  }
  return null;
}
function buildBinary(format) {
  if (!lastSections || lastSections.length === 0)
    return null;
  const overlap = findOverlap(lastSections);
  if (overlap) {
    const [a, b] = overlap;
    alert(`sections overlap: ${hex4(a.start)}-${hex4(a.end)} and ${hex4(b.start)}-${hex4(b.end)}`);
    return null;
  }
  return buildOutputFile(lastSections, format);
}
function toBase64(bytes) {
  let s = "";
  for (let i = 0;i < bytes.length; i++)
    s += String.fromCharCode(bytes[i]);
  return btoa(s);
}
function loadFormat() {
  try {
    const v = localStorage.getItem(FORMAT_KEY);
    if (v && OUTPUT_FORMATS.includes(v)) {
      return v;
    }
  } catch {}
  return DEFAULT_FORMAT;
}
function saveFormat(f) {
  try {
    localStorage.setItem(FORMAT_KEY, f);
  } catch {}
}
function selectedFormat() {
  return downloadFormatSel.value;
}
function updateDownloadEnabled() {
  const fmt = selectedFormat();
  if (fmt === "plm") {
    downloadBtn.disabled = false;
    return;
  }
  if (fmt === "asm") {
    downloadBtn.disabled = lastAsm === null;
    return;
  }
  downloadBtn.disabled = !lastSections || lastSections.length === 0;
}
downloadFormatSel.value = loadFormat();
updateDownloadEnabled();
downloadFormatSel.addEventListener("change", () => {
  saveFormat(selectedFormat());
  updateDownloadEnabled();
});
downloadBtn.addEventListener("click", () => {
  const fmt = selectedFormat();
  if (fmt === "plm") {
    downloadBlob(source.value, plmName(), "text/plain");
    return;
  }
  if (fmt === "asm") {
    if (lastAsm === null)
      return;
    downloadBlob(lastAsm, outputName("asm"), "text/plain");
    return;
  }
  const data = buildBinary(fmt);
  if (!data)
    return;
  downloadBlob(data, outputName(fmt), "application/octet-stream");
});
var EMULATOR_URL_DEFAULT = "https://rk86.ru/beta/index.html";
var EMULATOR_URL = window.plm80EmulatorUrl ?? EMULATOR_URL_DEFAULT;
var HANDOFF_PREFIX = "plm80-handoff:";
var HANDOFF_TTL_MS = 60 * 60 * 1000;
function sweepStaleHandoffs() {
  try {
    const now = Date.now();
    for (let i = localStorage.length - 1;i >= 0; i--) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(HANDOFF_PREFIX))
        continue;
      const raw = localStorage.getItem(key);
      if (!raw)
        continue;
      try {
        const { ts } = JSON.parse(raw);
        if (!ts || now - ts > HANDOFF_TTL_MS)
          localStorage.removeItem(key);
      } catch {
        localStorage.removeItem(key);
      }
    }
  } catch {}
}
function newHandoffId() {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function")
    return c.randomUUID();
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
}
runBinBtn.addEventListener("click", () => {
  const rk = buildBinary("rk");
  if (!rk)
    return;
  const target = new URL(EMULATOR_URL, location.href);
  const dataUrl = `data:;name=${outputName("rk")};base64,${toBase64(rk)}`;
  if (target.origin === location.origin) {
    sweepStaleHandoffs();
    const id = newHandoffId();
    try {
      localStorage.setItem(HANDOFF_PREFIX + id, JSON.stringify({ ts: Date.now(), url: dataUrl }));
    } catch (e) {
      alert(`localStorage unavailable, cannot hand off to emulator: ${e.message}`);
      return;
    }
    target.searchParams.set("handoff", id);
  } else {
    target.searchParams.set("run", dataUrl);
  }
  window.open(target.toString(), "_blank", "noopener");
});
uploadBtn.addEventListener("click", () => fileInput.click());
resetBtn.addEventListener("click", async () => {
  const ok = await askConfirm("Reset the current tab to the first example? This replaces its content.");
  if (!ok)
    return;
  const def = EXAMPLES[0];
  if (!def)
    return;
  const defSource = await def.source;
  const uniqueName = uniqueFilename(def.filename);
  tabs[active] = { filename: uniqueName, source: defSource };
  source.value = defSource;
  filenameInput.value = uniqueName;
  lastGoodName = uniqueName;
  select.value = def.name;
  source.scrollTop = 0;
  saveTabs();
  renderTabs();
  onChange();
  source.focus();
});
fileInput.addEventListener("change", async () => {
  const f = fileInput.files?.[0];
  if (!f)
    return;
  const text = await f.text();
  const uniqueName = uniqueFilename(f.name);
  tabs.push({ filename: uniqueName, source: text });
  active = tabs.length - 1;
  source.value = text;
  filenameInput.value = uniqueName;
  lastGoodName = uniqueName;
  source.scrollTop = 0;
  fileInput.value = "";
  saveTabs();
  renderTabs();
  onChange();
  source.focus();
});
var buildTimeEl = document.getElementById("build-time");
if (buildTimeEl && BUILD_TIME)
  buildTimeEl.textContent = BUILD_TIME;
themeBtn.addEventListener("click", () => {
  const next = document.body.classList.contains("theme-light") ? "dark" : "light";
  applyTheme(next);
  saveTheme(next);
});
applyTheme(loadTheme());
function loadOrgStack() {
  try {
    orgInput.value = localStorage.getItem(ORG_KEY) ?? DEFAULT_ORG;
    stackInput.value = localStorage.getItem(STACK_KEY) ?? DEFAULT_STACK;
  } catch {
    orgInput.value = DEFAULT_ORG;
    stackInput.value = DEFAULT_STACK;
  }
}
async function loadTabsFromStorage() {
  try {
    const raw = localStorage.getItem(TABS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        tabs = parsed.map((t) => ({
          filename: String(t.filename ?? DEFAULT_FILENAME),
          source: String(t.source ?? "")
        }));
        const a = Number(localStorage.getItem(ACTIVE_KEY) ?? 0) | 0;
        active = a < 0 || a >= tabs.length ? 0 : a;
        return;
      }
    }
  } catch {}
  const src = await EXAMPLES[0]?.source ?? "";
  const name = EXAMPLES[0]?.filename ?? DEFAULT_FILENAME;
  tabs = [{ filename: name, source: src }];
  active = 0;
  saveTabs();
}
(async () => {
  loadOrgStack();
  await loadTabsFromStorage();
  source.value = tabs[active].source;
  filenameInput.value = tabs[active].filename;
  lastGoodName = tabs[active].filename;
  renderTabs();
  onChange();
})();
