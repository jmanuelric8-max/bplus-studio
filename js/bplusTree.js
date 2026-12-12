/**
 * BPlusStudio — Implementación real de Árbol B+ (B+ Tree)
 * Soporta orden M >= 3 (máximo M-1 llaves por nodo).
 */

export class BPlusTree {
  constructor(order = 4) {
    this.order = Math.max(3, order);
    this.maxKeys = this.order - 1;
    this.minKeys = Math.ceil(this.order / 2) - 1;
    this.nextNodeId = 1;
    this.root = this.#createNode(true);
  }

  #createNode(isLeaf) {
    return {
      id: this.nextNodeId++,
      isLeaf,
      keys: [],
      values: [],   // Solo en hojas
      children: [], // Solo en nodos internos
      next: null    // Puntero horizontal entre hojas
    };
  }

  search(key) {
    const visitedIds = [];
    let node = this.root;

    while (!node.isLeaf) {
      visitedIds.push(node.id);
      let idx = 0;
      while (idx < node.keys.length && key >= node.keys[idx]) {
        idx++;
      }
      node = node.children[idx];
    }

    visitedIds.push(node.id);
    const pos = node.keys.indexOf(key);
    const record = pos !== -1 ? node.values[pos] : null;

    return {
      found: Boolean(record),
      record,
      visitedIds,
      leafId: node.id,
      jumps: visitedIds.length
    };
  }

  rangeQuery(minKey, maxKey) {
    const low = Math.min(minKey, maxKey);
    const high = Math.max(minKey, maxKey);
    const visitedIds = [];
    const leafScanIds = [];
    const results = [];

    let node = this.root;
    while (!node.isLeaf) {
      visitedIds.push(node.id);
      let idx = 0;
      while (idx < node.keys.length && low >= node.keys[idx]) idx++;
      node = node.children[idx];
    }

    visitedIds.push(node.id);

    // Recorrido secuencial a través de los punteros horizontales next de las hojas
    while (node) {
      leafScanIds.push(node.id);
      let reachedEnd = false;
      for (let i = 0; i < node.keys.length; i++) {
        const k = node.keys[i];
        if (k > high) {
          reachedEnd = true;
          break;
        }
        if (k >= low) {
          results.push(node.values[i]);
        }
      }
      if (reachedEnd) break;
      node = node.next;
    }

    return { results, visitedIds, leafScanIds };
  }

  insert(key, record) {
    const visitedIds = [];
    const splitIds = [];
    const stack = []; // { node, childIdx }

    let node = this.root;
    while (!node.isLeaf) {
      visitedIds.push(node.id);
      let idx = 0;
      while (idx < node.keys.length && key >= node.keys[idx]) idx++;
      stack.push({ node, childIdx: idx });
      node = node.children[idx];
    }
    visitedIds.push(node.id);

    // Actualizar si el ID ya existe
    const existingIdx = node.keys.indexOf(key);
    if (existingIdx !== -1) {
      node.values[existingIdx] = record;
      return { updated: true, visitedIds, splitIds, targetLeafId: node.id };
    }

    // Insertar ordenado en hoja
    let pos = 0;
    while (pos < node.keys.length && node.keys[pos] < key) pos++;
    node.keys.splice(pos, 0, key);
    node.values.splice(pos, 0, record);

    let targetLeafId = node.id;

    // Si la hoja excede el máximo, dividir (Split) y propagar hacia arriba
    if (node.keys.length > this.maxKeys) {
      const mid = Math.floor(node.keys.length / 2);
      const rightLeaf = this.#createNode(true);
      rightLeaf.keys = node.keys.splice(mid);
      rightLeaf.values = node.values.splice(mid);
      rightLeaf.next = node.next;
      node.next = rightLeaf;

      splitIds.push(node.id, rightLeaf.id);
      if (key >= rightLeaf.keys[0]) targetLeafId = rightLeaf.id;

      let promotedKey = rightLeaf.keys[0]; // Copy-up en B+ Tree
      let rightChild = rightLeaf;

      while (stack.length > 0) {
        const { node: parent, childIdx } = stack.pop();
        parent.keys.splice(childIdx, 0, promotedKey);
        parent.children.splice(childIdx + 1, 0, rightChild);

        if (parent.keys.length <= this.maxKeys) {
          promotedKey = null;
          break;
        }

        // Split de nodo interno (Push-up)
        const pMid = Math.floor(parent.keys.length / 2);
        const upKey = parent.keys[pMid];
        const rightInternal = this.#createNode(false);
        rightInternal.keys = parent.keys.splice(pMid + 1);
        parent.keys.pop(); // Quitar upKey del izquierdo
        rightInternal.children = parent.children.splice(pMid + 1);

        splitIds.push(parent.id, rightInternal.id);
        promotedKey = upKey;
        rightChild = rightInternal;
      }

      if (promotedKey !== null) {
        const newRoot = this.#createNode(false);
        newRoot.keys = [promotedKey];
        newRoot.children = [this.root, rightChild];
        this.root = newRoot;
        splitIds.push(newRoot.id);
      }
    }

    return { updated: false, visitedIds, splitIds, targetLeafId };
  }

  remove(key) {
    const visitedIds = [];
    const stack = [];
    let node = this.root;

    while (!node.isLeaf) {
      visitedIds.push(node.id);
      let idx = 0;
      while (idx < node.keys.length && key >= node.keys[idx]) idx++;
      stack.push({ parent: node, childIdx: idx });
      node = node.children[idx];
    }
    visitedIds.push(node.id);

    const pos = node.keys.indexOf(key);
    if (pos === -1) {
      return { deleted: false, visitedIds };
    }

    node.keys.splice(pos, 1);
    node.values.splice(pos, 1);

    if (node === this.root) {
      return { deleted: true, visitedIds };
    }

    // Actualizar llave guía si se borró la primera llave de una hoja
    if (pos === 0 && node.keys.length > 0) {
      this.#replaceSeparatorKey(stack, key, node.keys[0]);
    }

    if (node.keys.length < this.minKeys) {
      this.#rebalanceLeaf(node, stack);
    }

    return { deleted: true, visitedIds };
  }

  #replaceSeparatorKey(stack, oldKey, newKey) {
    for (let i = stack.length - 1; i >= 0; i--) {
      const { parent } = stack[i];
      const idx = parent.keys.indexOf(oldKey);
      if (idx !== -1) {
        parent.keys[idx] = newKey;
        return;
      }
    }
  }

  #rebalanceLeaf(leaf, stack) {
    const { parent, childIdx } = stack.pop();
    const leftSib = childIdx > 0 ? parent.children[childIdx - 1] : null;
    const rightSib = childIdx < parent.children.length - 1 ? parent.children[childIdx + 1] : null;

    // 1. Intentar pedir prestado al hermano izquierdo
    if (leftSib && leftSib.keys.length > this.minKeys) {
      leaf.keys.unshift(leftSib.keys.pop());
      leaf.values.unshift(leftSib.values.pop());
      parent.keys[childIdx - 1] = leaf.keys[0];
      return;
    }

    // 2. Intentar pedir prestado al hermano derecho
    if (rightSib && rightSib.keys.length > this.minKeys) {
      leaf.keys.push(rightSib.keys.shift());
      leaf.values.push(rightSib.values.shift());
      parent.keys[childIdx] = rightSib.keys[0];
      return;
    }

    // 3. Fusionar (Merge) con hermano izquierdo o derecho
    if (leftSib) {
      leftSib.keys.push(...leaf.keys);
      leftSib.values.push(...leaf.values);
      leftSib.next = leaf.next;
      parent.keys.splice(childIdx - 1, 1);
      parent.children.splice(childIdx, 1);
    } else if (rightSib) {
      leaf.keys.push(...rightSib.keys);
      leaf.values.push(...rightSib.values);
      leaf.next = rightSib.next;
      parent.keys.splice(childIdx, 1);
      parent.children.splice(childIdx + 1, 1);
    }

    this.#rebalanceInternal(parent, stack);
  }

  #rebalanceInternal(node, stack) {
    if (node === this.root) {
      if (node.keys.length === 0 && node.children.length === 1) {
        this.root = node.children[0];
      }
      return;
    }

    if (node.keys.length >= this.minKeys || stack.length === 0) return;

    const { parent, childIdx } = stack.pop();
    const leftSib = childIdx > 0 ? parent.children[childIdx - 1] : null;
    const rightSib = childIdx < parent.children.length - 1 ? parent.children[childIdx + 1] : null;

    if (leftSib && leftSib.keys.length > this.minKeys) {
      node.keys.unshift(parent.keys[childIdx - 1]);
      parent.keys[childIdx - 1] = leftSib.keys.pop();
      node.children.unshift(leftSib.children.pop());
      return;
    }

    if (rightSib && rightSib.keys.length > this.minKeys) {
      node.keys.push(parent.keys[childIdx]);
      parent.keys[childIdx] = rightSib.keys.shift();
      node.children.push(rightSib.children.shift());
      return;
    }

    if (leftSib) {
      leftSib.keys.push(parent.keys[childIdx - 1], ...node.keys);
      leftSib.children.push(...node.children);
      parent.keys.splice(childIdx - 1, 1);
      parent.children.splice(childIdx, 1);
    } else if (rightSib) {
      node.keys.push(parent.keys[childIdx], ...rightSib.keys);
      node.children.push(...rightSib.children);
      parent.keys.splice(childIdx, 1);
      parent.children.splice(childIdx + 1, 1);
    }

    this.#rebalanceInternal(parent, stack);
  }

  getAllRecords() {
    let node = this.root;
    while (!node.isLeaf) node = node.children[0];
    const all = [];
    while (node) {
      all.push(...node.values);
      node = node.next;
    }
    return all;
  }

  getStats() {
    let height = 0;
    let cur = this.root;
    while (cur) {
      height++;
      cur = cur.isLeaf ? null : cur.children[0];
    }

    let nodeCount = 0;
    const queue = [this.root];
    while (queue.length) {
      const n = queue.shift();
      nodeCount++;
      if (!n.isLeaf) queue.push(...n.children);
    }

    return {
      records: this.getAllRecords().length,
      height,
      nodeCount
    };
  }
}