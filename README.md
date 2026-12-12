# BPlusStudio — Motor SQL Propio y Visualizador de Árbol B+

**BPlusStudio** es un motor interactivo de base de datos en el navegador que combina un **compilador SQL propio (Lexer + Parser AST)** con una implementación real de **Árbol B+ (B+ Tree)** renderizada en tiempo real en Canvas HiDPI.

**Demo en vivo:** [https://jmanuelric8-max.github.io/bplus-studio/](https://jmanuelric8-max.github.io/bplus-studio/)

## ¿Para qué sirve este proyecto?

Cuando una base de datos real como **MySQL, PostgreSQL o SQLite** tiene millones de filas, buscar dato por dato tardaría demasiado. Para encontrar cualquier registro en pocos milisegundos, las bases de datos usan una estructura llamada **Árbol B+**.

**BPlusStudio** sirve como una radiografía en vivo para entender y demostrar cómo trabajan los motores de bases de datos por debajo:
- **Ver los índices por dentro:** al insertar datos, observas cómo se llenan las hojas y cómo el árbol se divide automáticamente (*Splits*) manteniendo siempre el equilibrio.
- **Comprobar por qué SQL es rápido:** cuando ejecutas `SELECT * FROM users WHERE id = 32`, ves exactamente en cuántos saltos (`O(log n)`) llega al dato frente a una búsqueda lineal.
- **Entender consultas por rango (`BETWEEN`):** observas cómo salta al límite inferior y luego avanza horizontalmente usando los punteros enlazados entre hojas (`next`), tal como lo hace InnoDB/PostgreSQL.

## Aspectos Técnicos Destacados

- **Árbol B+ Completo (`js/bplusTree.js`):** Soporta orden configurable (`3, 4, 5`), división de hojas y nodos internos (*copy-up* / *push-up*), enlaces horizontales entre hojas (`next`) y eliminación con préstamo (*borrow*) o fusión (*merge*).
- **Lexer & Parser SQL Propio (`js/sqlParser.js`):** Tokeniza y parsea consultas reales (`INSERT`, `SELECT *`, `WHERE id =`, `BETWEEN`, `>`, `<`, `DELETE`, `CLEAR`) generando un plan de ejecución real.
- **Renderizador HiDPI (`js/treeRenderer.js`):** Layout jerárquico automático por ancho de subárbol sin solapamientos y resaltado de rutas de búsqueda.

## Estructura del Proyecto

```text
bplus-studio/
├── index.html
├── README.md
├── css/
│   └── styles.css
└── js/
    ├── bplusTree.js
    ├── treeRenderer.js
    ├── sqlParser.js
    └── app.js