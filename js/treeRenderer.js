/**
 * BPlusStudio — Renderizador HiDPI del Árbol B+ con animación de trayectoria
 */

export class TreeRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.highlight = {
      visitedIds: new Set(),
      leafScanIds: new Set(),
      splitIds: new Set(),
      foundKey: null
    };
    this.lastTree = null;
  }

  setHighlight({ visitedIds = [], leafScanIds = [], splitIds = [], foundKey = null } = {}) {
    this.highlight = {
      visitedIds: new Set(visitedIds),
      leafScanIds: new Set(leafScanIds),
      splitIds: new Set(splitIds),
      foundKey
    };
  }

  resize() {
    const parent = this.canvas.parentElement;
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (this.lastTree) this.draw(this.lastTree);
  }

  #computeLayout(tree, viewW, viewH) {
    const keyBoxW = 34;
    const nodeH = 34;
    const nodeGapX = 16;

    const getWidth = (node) => Math.max(46, node.keys.length * keyBoxW + 10);

    // 1. Medir ancho de cada subárbol de abajo hacia arriba
    const measureSubtree = (node) => {
      const ownW = getWidth(node);
      if (node.isLeaf || !node.children.length) {
        return { node, ownW, subtreeW: ownW, children: [] };
      }
      const childLayouts = node.children.map(measureSubtree);
      const totalChildrenW =
        childLayouts.reduce((s, c) => s + c.subtreeW, 0) +
        nodeGapX * Math.max(0, childLayouts.length - 1);
      return {
        node,
        ownW,
        subtreeW: Math.max(ownW, totalChildrenW),
        children: childLayouts
      };
    };

    const rootMeasure = measureSubtree(tree.root);
    const { height } = tree.getStats();
    const levelGapY = Math.min(92, Math.max(58, (viewH - 70) / Math.max(1, height)));
    const topPad = 42;

    const positions = new Map();

    // 2. Escalar horizontalmente si el árbol crece más que el canvas
    const scaleX = rootMeasure.subtreeW > viewW - 36
      ? (viewW - 36) / rootMeasure.subtreeW
      : 1;

    const assignCoords = (m, centerX, depth) => {
      const w = m.ownW * Math.max(0.55, scaleX);
      positions.set(m.node.id, {
        node: m.node,
        x: centerX,
        y: topPad + depth * levelGapY,
        w,
        h: nodeH
      });

      if (!m.children.length) return;

      const totalW = m.children.reduce((s, c) => s + c.subtreeW * scaleX, 0) +
        nodeGapX * scaleX * Math.max(0, m.children.length - 1);
      let cursorX = centerX - totalW / 2;

      for (const child of m.children) {
        const cw = child.subtreeW * scaleX;
        assignCoords(child, cursorX + cw / 2, depth + 1);
        cursorX += cw + nodeGapX * scaleX;
      }
    };

    assignCoords(rootMeasure, viewW / 2, 0);
    return positions;
  }

  draw(tree) {
    this.lastTree = tree;
    const viewW = this.canvas.parentElement.clientWidth;
    const viewH = this.canvas.parentElement.clientHeight;
    const ctx = this.ctx;

    ctx.clearRect(0, 0, viewW, viewH);

    const positions = this.#computeLayout(tree, viewW, viewH);

    // 1. Dibujar conexiones padre -> hijo
    for (const pos of positions.values()) {
      const { node, x, y, h } = pos;
      if (node.isLeaf) continue;

      node.children.forEach((child, idx) => {
        const childPos = positions.get(child.id);
        if (!childPos) return;

        const isHot =
          this.highlight.visitedIds.has(node.id) &&
          this.highlight.visitedIds.has(child.id);

        const slotSpread = pos.w / Math.max(1, node.children.length);
        const startX = pos.x - pos.w / 2 + slotSpread * (idx + 0.5);

        ctx.beginPath();
        ctx.moveTo(startX, y + h / 2);
        ctx.bezierCurveTo(
          startX,
          (y + childPos.y) / 2,
          childPos.x,
          (y + childPos.y) / 2,
          childPos.x,
          childPos.y - childPos.h / 2
        );
        ctx.strokeStyle = isHot ? '#facc15' : 'rgba(148, 163, 184, 0.28)';
        ctx.lineWidth = isHot ? 2.5 : 1.3;
        ctx.stroke();
      });
    }

    // 2. Dibujar punteros secuenciales horizontales (next) entre hojas
    for (const pos of positions.values()) {
      const { node } = pos;
      if (!node.isLeaf || !node.next) continue;
      const nextPos = positions.get(node.next.id);
      if (!nextPos) continue;

      const isScanHot =
        this.highlight.leafScanIds.has(node.id) &&
        this.highlight.leafScanIds.has(node.next.id);

      const x1 = pos.x + pos.w / 2;
      const x2 = nextPos.x - nextPos.w / 2;
      const y = pos.y;

      ctx.save();
      ctx.beginPath();
      if (!isScanHot) ctx.setLineDash([4, 3]);
      ctx.moveTo(x1, y);
      ctx.lineTo(x2 - 4, y);
      ctx.strokeStyle = isScanHot ? '#10b981' : 'rgba(16, 185, 129, 0.42)';
      ctx.lineWidth = isScanHot ? 2.6 : 1.4;
      ctx.stroke();

      // Punta de flecha
      ctx.beginPath();
      ctx.moveTo(x2, y);
      ctx.lineTo(x2 - 6, y - 4);
      ctx.lineTo(x2 - 6, y + 4);
      ctx.closePath();
      ctx.fillStyle = isScanHot ? '#10b981' : 'rgba(16, 185, 129, 0.55)';
      ctx.fill();
      ctx.restore();
    }

    // 3. Dibujar nodos con llaves
    for (const pos of positions.values()) {
      const { node, x, y, w, h } = pos;
      const left = x - w / 2;
      const top = y - h / 2;

      const isVisited = this.highlight.visitedIds.has(node.id);
      const isSplit = this.highlight.splitIds.has(node.id);
      const isLeafHot = this.highlight.leafScanIds.has(node.id);

      let strokeCol = node.isLeaf ? '#0ea5e9' : '#6366f1';
      let fillCol = node.isLeaf ? '#0c1f33' : '#161b33';

      if (isVisited) strokeCol = '#facc15';
      if (isLeafHot) strokeCol = '#10b981';
      if (isSplit) {
        strokeCol = '#f472b6';
        fillCol = '#2a1226';
      }

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(left, top, w, h, 8);
      ctx.fillStyle = fillCol;
      ctx.fill();
      ctx.lineWidth = isVisited || isSplit || isLeafHot ? 2.2 : 1.3;
      ctx.strokeStyle = strokeCol;
      ctx.stroke();

      // Dibujar llaves y divisores internos
      const count = node.keys.length;
      if (count === 0) {
        ctx.fillStyle = '#64748b';
        ctx.font = '600 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('vacío', x, y);
      } else {
        const cellW = w / count;
        for (let i = 0; i < count; i++) {
          const cx = left + cellW * (i + 0.5);
          if (i > 0) {
            ctx.beginPath();
            ctx.moveTo(left + cellW * i, top + 4);
            ctx.lineTo(left + cellW * i, top + h - 4);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
            ctx.lineWidth = 1;
            ctx.stroke();
          }

          const keyVal = node.keys[i];
          const isMatch = node.isLeaf && keyVal === this.highlight.foundKey;

          if (isMatch) {
            ctx.fillStyle = 'rgba(250, 204, 21, 0.25)';
            ctx.fillRect(left + cellW * i + 2, top + 2, cellW - 4, h - 4);
          }

          ctx.fillStyle = isMatch ? '#fde047' : '#f8fafc';
          ctx.font = '700 12px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(keyVal), cx, y);
        }
      }
      ctx.restore();
    }
  }
}