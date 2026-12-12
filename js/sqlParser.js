/**
 * BPlusStudio — Lexer (Tokenizador) y Parser AST SQL propio
 * Soporta: INSERT, SELECT (=, BETWEEN, >, >=, <, <=), DELETE, CLEAR
 */

const KEYWORDS = new Set([
  'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES',
  'DELETE', 'BETWEEN', 'AND', 'CLEAR', 'TRUNCATE'
]);

export function tokenizeSql(input) {
  const tokens = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    // Ignorar espacios
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Punto y coma opcional
    if (ch === ';') {
      i++;
      continue;
    }

    // Cadenas entre comillas simples o dobles
    if (ch === "'" || ch === '"') {
      const quote = ch;
      i++;
      let str = '';
      while (i < input.length && input[i] !== quote) {
        str += input[i++];
      }
      if (i >= input.length) {
        throw new Error('Error sintáctico: comilla sin cerrar.');
      }
      i++; // Cerrar comilla
      tokens.push({ type: 'STRING', value: str });
      continue;
    }

    // Operadores de 2 caracteres (>=, <=)
    if ((ch === '>' || ch === '<') && input[i + 1] === '=') {
      tokens.push({ type: 'OP', value: ch + '=' });
      i += 2;
      continue;
    }

    // Operadores y símbolos simples
    if ('=><(),*'.includes(ch)) {
      tokens.push({ type: ch === '=' || ch === '>' || ch === '<' ? 'OP' : 'SYM', value: ch });
      i++;
      continue;
    }

    // Números enteros
    if (/[0-9]/.test(ch) || (ch === '-' && /[0-9]/.test(input[i + 1] || ''))) {
      let numStr = ch;
      i++;
      while (i < input.length && /[0-9]/.test(input[i])) {
        numStr += input[i++];
      }
      tokens.push({ type: 'NUMBER', value: Number(numStr) });
      continue;
    }

    // Identificadores y palabras clave
    if (/[A-Za-z_]/.test(ch)) {
      let word = ch;
      i++;
      while (i < input.length && /[A-Za-z0-9_]/.test(input[i])) {
        word += input[i++];
      }
      const upper = word.toUpperCase();
      tokens.push({
        type: KEYWORDS.has(upper) ? 'KEYWORD' : 'IDENT',
        value: KEYWORDS.has(upper) ? upper : word
      });
      continue;
    }

    throw new Error(`Carácter SQL no reconocido: "${ch}"`);
  }

  return tokens;
}

export function parseSql(rawSql) {
  const tokens = tokenizeSql(String(rawSql || '').trim());
  if (!tokens.length) throw new Error('Escribe una consulta SQL.');

  let pos = 0;
  const peek = () => tokens[pos] || null;
  const consume = () => tokens[pos++];

  const expectKeyword = (kw) => {
    const t = consume();
    if (!t || t.type !== 'KEYWORD' || t.value !== kw) {
      throw new Error(`Se esperaba la palabra clave "${kw}".`);
    }
    return t;
  };

  const expectSym = (sym) => {
    const t = consume();
    if (!t || t.value !== sym) {
      throw new Error(`Se esperaba "${sym}".`);
    }
    return t;
  };

  const expectNumber = () => {
    const t = consume();
    if (!t || t.type !== 'NUMBER' || !Number.isInteger(t.value)) {
      throw new Error('Se esperaba un número entero para el ID.');
    }
    return t.value;
  };

  const first = peek();

  // CLEAR / TRUNCATE
  if (first.type === 'KEYWORD' && (first.value === 'CLEAR' || first.value === 'TRUNCATE')) {
    return { command: 'CLEAR', plan: 'RESET B+ TREE' };
  }

  // INSERT INTO users VALUES (42, 'Jesús', 'Backend')
  if (first.type === 'KEYWORD' && first.value === 'INSERT') {
    consume();
    expectKeyword('INTO');
    const tableTok = consume();
    if (!tableTok || tableTok.type !== 'IDENT') {
      throw new Error('Falta el nombre de la tabla (ej. users).');
    }

    // Soportar lista opcional de columnas: INSERT INTO users (id, name, role) VALUES (...)
    if (peek()?.value === '(') {
      consume();
      while (peek() && peek().value !== ')') consume();
      expectSym(')');
    }

    expectKeyword('VALUES');
    expectSym('(');

    const id = expectNumber();
    let name = null;
    let role = null;

    if (peek()?.value === ',') {
      consume();
      const nameTok = consume();
      if (!nameTok || (nameTok.type !== 'STRING' && nameTok.type !== 'IDENT')) {
        throw new Error('El nombre debe ir entre comillas (ej. \'Jesús\').');
      }
      name = nameTok.value;
    }

    if (peek()?.value === ',') {
      consume();
      const roleTok = consume();
      if (!roleTok || (roleTok.type !== 'STRING' && roleTok.type !== 'IDENT')) {
        throw new Error('El rol debe ir entre comillas (ej. \'Backend\').');
      }
      role = roleTok.value;
    }

    expectSym(')');
    return {
      command: 'INSERT',
      id,
      name,
      role,
      plan: `B+ INSERT (id=${id}) + AUTO-SPLIT`
    };
  }

  // SELECT * FROM users [WHERE id ...]
  if (first.type === 'KEYWORD' && first.value === 'SELECT') {
    consume();
    if (peek()?.value !== '*') {
      throw new Error('Usa "SELECT * FROM users ..." para consultar los registros.');
    }
    consume();
    expectKeyword('FROM');
    const tableTok = consume();
    if (!tableTok || tableTok.type !== 'IDENT') {
      throw new Error('Falta el nombre de la tabla después de FROM.');
    }

    if (!peek()) {
      return { command: 'SELECT_ALL', plan: 'FULL LEAF LINKED-LIST SCAN' };
    }

    expectKeyword('WHERE');
    const colTok = consume();
    if (!colTok || colTok.type !== 'IDENT') {
      throw new Error('Falta la columna en WHERE (ej. id).');
    }

    const opTok = peek();
    if (!opTok) throw new Error('Falta condición después de WHERE.');

    if (opTok.type === 'KEYWORD' && opTok.value === 'BETWEEN') {
      consume();
      const min = expectNumber();
      expectKeyword('AND');
      const max = expectNumber();
      return {
        command: 'SELECT_RANGE',
        min,
        max,
        plan: `B+ INDEX RANGE SCAN [${min}..${max}] via next`
      };
    }

    if (opTok.type === 'OP') {
      consume();
      const val = expectNumber();
      if (opTok.value === '=') {
        return {
          command: 'SELECT_EQ',
          key: val,
          plan: `B+ POINT LOOKUP (id=${val}) O(log n)`
        };
      }
      if (opTok.value === '>=') {
        return { command: 'SELECT_RANGE', min: val, max: 999999, plan: `B+ INDEX SCAN (id >= ${val})` };
      }
      if (opTok.value === '>') {
        return { command: 'SELECT_RANGE', min: val + 1, max: 999999, plan: `B+ INDEX SCAN (id > ${val})` };
      }
      if (opTok.value === '<=') {
        return { command: 'SELECT_RANGE', min: -999999, max: val, plan: `B+ INDEX SCAN (id <= ${val})` };
      }
      if (opTok.value === '<') {
        return { command: 'SELECT_RANGE', min: -999999, max: val - 1, plan: `B+ INDEX SCAN (id < ${val})` };
      }
    }

    throw new Error('Operador WHERE no soportado. Usa =, BETWEEN, >, >=, < o <=.');
  }

  // DELETE FROM users WHERE id = 42
  if (first.type === 'KEYWORD' && first.value === 'DELETE') {
    consume();
    expectKeyword('FROM');
    const tableTok = consume();
    if (!tableTok || tableTok.type !== 'IDENT') {
      throw new Error('Falta el nombre de la tabla.');
    }
    expectKeyword('WHERE');
    const colTok = consume();
    if (!colTok || colTok.type !== 'IDENT') {
      throw new Error('Falta la columna en WHERE.');
    }
    const eqTok = consume();
    if (!eqTok || eqTok.value !== '=') {
      throw new Error('DELETE soporta "WHERE id = <número>".');
    }
    const key = expectNumber();
    return {
      command: 'DELETE',
      key,
      plan: `B+ DELETE (id=${key}) + REBALANCE`
    };
  }

  throw new Error(`Comando no soportado: "${first.value}". Usa SELECT, INSERT, DELETE o CLEAR.`);
}