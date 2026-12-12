import { BPlusTree } from './bplusTree.js';
import { TreeRenderer } from './treeRenderer.js';
import { parseSql } from './sqlParser.js';

const NAMES = ['Jesús', 'Sofía', 'Mateo', 'Lucía', 'Carlos', 'Valentina', 'Diego', 'Camila'];
const ROLES = ['Backend', 'Frontend', 'SecOps', 'AI/ML', 'DevOps', 'Data'];

const canvas = document.getElementById('tree-canvas');
const renderer = new TreeRenderer(canvas);

const statRecords = document.getElementById('stat-records');
const statHeight = document.getElementById('stat-height');
const statNodes = document.getElementById('stat-nodes');
const statJumps = document.getElementById('stat-jumps');
const traceLog = document.getElementById('trace-log');
const recordsBody = document.getElementById('records-body');

const sqlForm = document.getElementById('sql-form');
const sqlInput = document.getElementById('sql-input');
const sqlOutput = document.getElementById('sql-output');
const sqlChips = document.querySelectorAll('.sql-chip');

const insertForm = document.getElementById('insert-form');
const inputKey = document.getElementById('input-key');
const inputName = document.getElementById('input-name');
const inputRole = document.getElementById('input-role');

const inputSearch = document.getElementById('input-search');
const btnSearch = document.getElementById('btn-search');
const btnDelete = document.getElementById('btn-delete');

const inputMin = document.getElementById('input-min');
const inputMax = document.getElementById('input-max');
const btnRange = document.getElementById('btn-range');

const orderSelect = document.getElementById('order-select');
const btnSeed = document.getElementById('btn-seed');
const btnClear = document.getElementById('btn-clear');

let tree = new BPlusTree(Number(orderSelect.value));
const sqlHistory = [];
let historyCursor = 0;

function refreshView(highlightedKeys = []) {
  const stats = tree.getStats();
  statRecords.textContent = String(stats.records);
  statHeight.textContent = String(stats.height);
  statNodes.textContent = String(stats.nodeCount);

  renderer.draw(tree);

  const highlightSet = new Set(highlightedKeys);
  const all = tree.getAllRecords();

  if (!all.length) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 3;
    td.textContent = 'Sin registros aún.';
    tr.appendChild(td);
    recordsBody.replaceChildren(tr);
    return;
  }

  const rows = all.map((rec) => {
    const tr = document.createElement('tr');
    if (highlightSet.has(rec.id)) tr.classList.add('highlighted-row');

    const tdId = document.createElement('td');
    tdId.textContent = String(rec.id);
    const tdName = document.createElement('td');
    tdName.textContent = rec.name;
    const tdRole = document.createElement('td');
    tdRole.textContent = rec.role;

    tr.append(tdId, tdName, tdRole);
    return tr;
  });

  recordsBody.replaceChildren(...rows);
}

function insertRecord(id, name, role) {
  const cleanName = (name || NAMES[id % NAMES.length]).trim();
  const cleanRole = (role || ROLES[id % ROLES.length]).trim();
  const res = tree.insert(id, { id, name: cleanName, role: cleanRole });

  renderer.setHighlight({
    visitedIds: res.visitedIds,
    splitIds: res.splitIds,
    foundKey: id
  });

  if (res.splitIds.length) {
    traceLog.textContent = `ID ${id} insertado -> ¡Split! ${res.splitIds.length} nodos divididos`;
  } else {
    traceLog.textContent = `ID ${id} ${res.updated ? 'actualizado' : 'insertado'} en ${res.visitedIds.length} saltos`;
  }

  refreshView([id]);
  return res;
}

function searchRecord(id) {
  const res = tree.search(id);
  const total = tree.getStats().records;
  statJumps.textContent = `${res.jumps} saltos (vs ${total} lineal)`;

  renderer.setHighlight({
    visitedIds: res.visitedIds,
    foundKey: res.found ? id : null
  });

  traceLog.textContent = res.found
    ? `Encontrado ID ${id} (${res.record.name}) en ${res.jumps} saltos B+`
    : `ID ${id} no existe · descartado en ${res.jumps} saltos`;

  refreshView(res.found ? [id] : []);
  return res;
}

function rangeSearchRecords(min, max) {
  const res = tree.rangeQuery(min, max);
  const ids = res.results.map((r) => r.id);

  renderer.setHighlight({
    visitedIds: res.visitedIds,
    leafScanIds: res.leafScanIds
  });

  statJumps.textContent = `${res.results.length} hits · ${res.leafScanIds.length} hojas`;
  traceLog.textContent = `Rango [${Math.min(min, max)}..${Math.max(min, max)}]: ${res.results.length} resultados por punteros next`;
  refreshView(ids);
  return res;
}

function deleteRecord(id) {
  const res = tree.remove(id);
  renderer.setHighlight({ visitedIds: res.visitedIds });
  traceLog.textContent = res.deleted
    ? `ID ${id} eliminado y árbol rebalanceado`
    : `ID ${id} no encontrado para eliminar`;
  refreshView();
  return res;
}

function executeSqlQuery(raw) {
  sqlOutput.classList.remove('error');
  try {
    const ast = parseSql(raw);
    sqlHistory.push(raw);
    historyCursor = sqlHistory.length;

    if (ast.command === 'CLEAR') {
      tree = new BPlusTree(Number(orderSelect.value));
      renderer.setHighlight();
      statJumps.textContent = '—';
      traceLog.textContent = 'Árbol vaciado.';
      refreshView();
      sqlOutput.textContent = `${ast.plan} · OK (0 registros).`;
      return;
    }

    if (ast.command === 'INSERT') {
      if (ast.id < 1 || ast.id > 999) {
        throw new Error('Para visualización óptima usa un ID entre 1 y 999.');
      }
      const res = insertRecord(ast.id, ast.name, ast.role);
      sqlOutput.textContent = `${ast.plan} · ${res.splitIds.length ? 'Split ejecutado!' : 'OK (1 fila).'}`;
      return;
    }

    if (ast.command === 'SELECT_EQ') {
      const res = searchRecord(ast.key);
      sqlOutput.textContent = res.found
        ? `${ast.plan} · 1 fila (${res.record.name} · ${res.record.role}) en ${res.jumps} saltos.`
        : `${ast.plan} · 0 filas encontradas (${res.jumps} saltos).`;
      return;
    }

    if (ast.command === 'SELECT_RANGE') {
      const res = rangeSearchRecords(ast.min, ast.max);
      sqlOutput.textContent = `${ast.plan} · ${res.results.length} filas devueltas atravesando ${res.leafScanIds.length} hojas.`;
      return;
    }

    if (ast.command === 'SELECT_ALL') {
      const all = tree.getAllRecords();
      const leafIds = [];
      let cur = tree.root;
      while (!cur.isLeaf) cur = cur.children[0];
      while (cur) { leafIds.push(cur.id); cur = cur.next; }
      renderer.setHighlight({ leafScanIds: leafIds });
      refreshView(all.map((r) => r.id));
      sqlOutput.textContent = `${ast.plan} · ${all.length} filas devueltas en orden.`;
      return;
    }

    if (ast.command === 'DELETE') {
      const res = deleteRecord(ast.key);
      sqlOutput.textContent = res.deleted
        ? `${ast.plan} · 1 fila eliminada.`
        : `${ast.plan} · 0 filas afectadas (ID no existe).`;
    }
  } catch (err) {
    sqlOutput.classList.add('error');
    sqlOutput.textContent = `⚠ ${err.message}`;
  }
}

// Eventos Consola SQL
sqlForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (sqlInput.value.trim()) executeSqlQuery(sqlInput.value.trim());
});

sqlInput.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowUp' && sqlHistory.length) {
    e.preventDefault();
    historyCursor = Math.max(0, historyCursor - 1);
    sqlInput.value = sqlHistory[historyCursor] || '';
  } else if (e.key === 'ArrowDown' && sqlHistory.length) {
    e.preventDefault();
    historyCursor = Math.min(sqlHistory.length, historyCursor + 1);
    sqlInput.value = sqlHistory[historyCursor] || '';
  }
});

sqlChips.forEach((chip) => {
  chip.addEventListener('click', () => {
    sqlInput.value = chip.dataset.sql;
    executeSqlQuery(chip.dataset.sql);
  });
});

// Eventos Controles Rápidos
insertForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const id = Number(inputKey.value);
  if (!Number.isInteger(id) || id < 1 || id > 999) return;
  insertRecord(id, inputName.value, inputRole.value);
  inputKey.value = '';
  inputName.value = '';
  inputRole.value = '';
});

btnSearch.addEventListener('click', () => {
  const id = Number(inputSearch.value);
  if (Number.isInteger(id)) searchRecord(id);
});

btnDelete.addEventListener('click', () => {
  const id = Number(inputSearch.value);
  if (Number.isInteger(id)) deleteRecord(id);
});

btnRange.addEventListener('click', () => {
  const min = Number(inputMin.value);
  const max = Number(inputMax.value);
  if (!Number.isNaN(min) && !Number.isNaN(max)) rangeSearchRecords(min, max);
});

btnSeed.addEventListener('click', () => {
  const existing = new Set(tree.getAllRecords().map((r) => r.id));
  let added = 0;
  let lastId = null;

  for (let tries = 0; tries < 60 && added < 8; tries++) {
    const id = 10 + Math.floor(Math.random() * 89);
    if (!existing.has(id)) {
      existing.add(id);
      tree.insert(id, {
        id,
        name: NAMES[id % NAMES.length],
        role: ROLES[id % ROLES.length]
      });
      lastId = id;
      added++;
    }
  }

  renderer.setHighlight({ foundKey: lastId });
  traceLog.textContent = `+${added} registros reales insertados en el Árbol B+`;
  refreshView(lastId ? [lastId] : []);
});

btnClear.addEventListener('click', () => {
  tree = new BPlusTree(Number(orderSelect.value));
  renderer.setHighlight();
  statJumps.textContent = '—';
  traceLog.textContent = 'Árbol vaciado.';
  refreshView();
});

orderSelect.addEventListener('change', () => {
  const currentData = tree.getAllRecords();
  tree = new BPlusTree(Number(orderSelect.value));
  for (const rec of currentData) tree.insert(rec.id, rec);
  renderer.setHighlight();
  traceLog.textContent = `Árbol reconstruido con Orden ${tree.order}`;
  refreshView();
});

window.addEventListener('resize', () => renderer.resize());

renderer.resize();
[15, 32, 8, 44, 61, 23, 50].forEach((id) => {
  tree.insert(id, {
    id,
    name: NAMES[id % NAMES.length],
    role: ROLES[id % ROLES.length]
  });
});
refreshView();