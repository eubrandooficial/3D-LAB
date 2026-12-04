import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

// ============================================================================
// Estado da Aplicação
// ============================================================================
const FACES = ['front', 'back', 'left', 'right'];

const state = {
  images: {
    front: null, // { img, width, height, rgba, mask, bbox }
    back: null,
    left: null,
    right: null,
  },
  chromaTolerance: 38,
  chromaSoftness: 20,
  resolution: 88,
  depthFactor: 1.15,
  smoothPasses: 3,
  flipSideZ: false,
  wireframe: false,
  autoRotate: false,
  bgMode: 0, // 0: preto, 1: cinza, 2: claro
};

// ============================================================================
// Referências DOM
// ============================================================================
const dropzone = document.getElementById('dropzone');
const multiFileInput = document.getElementById('multiFileInput');
const btnClearAll = document.getElementById('btnClearAll');
const btnGenerate = document.getElementById('btnGenerate');
const btnExportTop = document.getElementById('btnExportTop');
const btnExportBottom = document.getElementById('btnExportBottom');
const statusPill = document.getElementById('statusPill');
const statusText = document.getElementById('statusText');

const rangeChroma = document.getElementById('rangeChroma');
const rangeSoftness = document.getElementById('rangeSoftness');
const rangeDepth = document.getElementById('rangeDepth');
const rangeSmooth = document.getElementById('rangeSmooth');
const chkFlipSideZ = document.getElementById('chkFlipSideZ');

const valChroma = document.getElementById('valChroma');
const valSoftness = document.getElementById('valSoftness');
const valDepth = document.getElementById('valDepth');
const valSmooth = document.getElementById('valSmooth');

const resButtons = document.querySelectorAll('.seg-btn');
const faceCards = document.querySelectorAll('.face-card');

const emptyOverlay = document.getElementById('emptyOverlay');
const loadingOverlay = document.getElementById('loadingOverlay');
const loadingText = document.getElementById('loadingText');

const statVertices = document.getElementById('statVertices');
const statTriangles = document.getElementById('statTriangles');
const statTime = document.getElementById('statTime');

const btnWireframe = document.getElementById('btnWireframe');
const btnAutoRotate = document.getElementById('btnAutoRotate');
const btnToggleBg = document.getElementById('btnToggleBg');
const btnResetCam = document.getElementById('btnResetCam');

// ============================================================================
// Setup Three.js Viewport
// ============================================================================
const viewportContainer = document.getElementById('viewportContainer');
const threeCanvas = document.getElementById('threeCanvas');

const scene = new THREE.Scene();
const bgThemes = [
  { bg: 0x0b0b0b, grid1: 0x262626, grid2: 0x161616 },
  { bg: 0x262626, grid1: 0x404040, grid2: 0x303030 },
  { bg: 0xe5e5e5, grid1: 0xb0b0b0, grid2: 0xd0d0d0 },
];
scene.background = new THREE.Color(bgThemes[0].bg);

const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 50);
camera.position.set(0, 0.2, 2.5);

const renderer = new THREE.WebGLRenderer({
  canvas: threeCanvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.target.set(0, 0, 0);

// Iluminação de estúdio neutra
const ambientLight = new THREE.AmbientLight(0xffffff, 0.85);
scene.add(ambientLight);

const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
keyLight.position.set(2.5, 4, 3);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xffffff, 0.65);
fillLight.position.set(-3, 1.5, 2);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xffffff, 0.85);
rimLight.position.set(0, 2.5, -3.5);
scene.add(rimLight);

let gridHelper = new THREE.GridHelper(3, 18, bgThemes[0].grid1, bgThemes[0].grid2);
gridHelper.position.y = -0.65;
scene.add(gridHelper);

let generatedMesh = null;

function resizeViewport() {
  const w = viewportContainer.clientWidth;
  const h = viewportContainer.clientHeight;
  if (w === 0 || h === 0) return;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}

const resizeObserver = new ResizeObserver(resizeViewport);
resizeObserver.observe(viewportContainer);
resizeViewport();

function animate() {
  requestAnimationFrame(animate);
  controls.autoRotate = state.autoRotate;
  controls.autoRotateSpeed = 2.0;
  controls.update();
  renderer.render(scene, camera);
}
animate();

// ============================================================================
// Upload e Gerenciamento das Faces (front, back, left, right)
// ============================================================================
function detectFaceFromFilename(filename) {
  const base = filename.toLowerCase().replace(/\.[^/.]+$/, '');
  if (base === 'front' || base.includes('front') || base.includes('frente')) return 'front';
  if (base === 'back' || base.includes('back') || base.includes('costas') || base.includes('tras')) return 'back';
  if (base === 'left' || base.includes('left') || base.includes('esquerda')) return 'left';
  if (base === 'right' || base.includes('right') || base.includes('direita')) return 'right';
  return null;
}

function loadImageFile(file, forcedFace = null) {
  const face = forcedFace || detectFaceFromFilename(file.name);
  if (!face) {
    setStatus(`Nome "${file.name}" não reconhecido. Use front, back, left ou right.`, false);
    return;
  }

  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      // Redimensiona proporcionalmente para máximo 512px para processamento ágil
      const maxDim = 512;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(32, Math.round(img.width * scale));
      const h = Math.max(32, Math.round(img.height * scale));

      const offCanvas = document.createElement('canvas');
      offCanvas.width = w;
      offCanvas.height = h;
      const ctx = offCanvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, w, h);
      const originalData = ctx.getImageData(0, 0, w, h);

      state.images[face] = {
        width: w,
        height: h,
        originalPixels: originalData.data,
        processedPixels: new Uint8ClampedArray(originalData.data.length),
        mask: new Uint8Array(w * h),
        bbox: { minX: 0, minY: 0, maxX: w - 1, maxY: h - 1, valid: false },
      };

      applyChromaKeyToFace(face);
      updateUIState();
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function handleMultipleFiles(fileList) {
  const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
  files.forEach((file) => loadImageFile(file));
}

// Eventos Dropzone
dropzone.addEventListener('click', () => multiFileInput.click());
dropzone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    multiFileInput.click();
  }
});

multiFileInput.addEventListener('change', (e) => {
  handleMultipleFiles(e.target.files);
  multiFileInput.value = '';
});

dropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropzone.classList.add('dragover');
});
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropzone.classList.remove('dragover');
  handleMultipleFiles(e.dataTransfer.files);
});

// Eventos individuais nos cards
faceCards.forEach((card) => {
  const face = card.dataset.face;
  const input = card.querySelector('.face-input');
  const removeBtn = card.querySelector('.face-remove');

  card.addEventListener('click', (e) => {
    if (e.target.closest('.face-remove')) return;
    input.click();
  });

  input.addEventListener('change', (e) => {
    if (e.target.files[0]) {
      loadImageFile(e.target.files[0], face);
      input.value = '';
    }
  });

  removeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    state.images[face] = null;
    card.classList.remove('has-image');
    const canvas = card.querySelector('.face-canvas');
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    updateUIState();
  });
});

btnClearAll.addEventListener('click', () => {
  FACES.forEach((face) => {
    state.images[face] = null;
    const card = document.querySelector(`.face-card[data-face="${face}"]`);
    card.classList.remove('has-image');
    const canvas = card.querySelector('.face-canvas');
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
  });
  updateUIState();
});

// ============================================================================
// Chroma Key (Remoção de Fundo Verde + De-spill)
// ============================================================================
function applyChromaKeyToFace(face) {
  const entry = state.images[face];
  if (!entry) return;

  const { width, height, originalPixels, processedPixels, mask } = entry;
  const tol = state.chromaTolerance;
  const soft = Math.max(1, state.chromaSoftness);

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let i = 0; i < width * height; i++) {
    const idx = i * 4;
    const r = originalPixels[idx];
    const g = originalPixels[idx + 1];
    const b = originalPixels[idx + 2];
    const a = originalPixels[idx + 3];

    if (a < 20) {
      processedPixels[idx] = 0;
      processedPixels[idx + 1] = 0;
      processedPixels[idx + 2] = 0;
      processedPixels[idx + 3] = 0;
      mask[i] = 0;
      continue;
    }

    const maxRB = Math.max(r, b);
    const maxRGB = Math.max(g, maxRB);
    const minRGB = Math.min(r, g, b);
    const sat = maxRGB > 0 ? (maxRGB - minRGB) / maxRGB : 0;
    const greenExcess = g - maxRB;

    let alpha = 255;
    if (g > maxRB && sat > 0.14) {
      if (greenExcess >= tol) {
        alpha = 0;
      } else if (greenExcess > tol - soft) {
        alpha = Math.round(255 * (1 - (greenExcess - (tol - soft)) / soft));
      }
    }

    // De-spill nas bordas para eliminar halo verde
    let outG = g;
    if (g > maxRB && (alpha < 255 || greenExcess > tol * 0.45)) {
      const spillMix = alpha < 255 ? 0.85 : 0.45;
      outG = Math.round(g * (1 - spillMix) + maxRB * spillMix);
    }

    processedPixels[idx] = r;
    processedPixels[idx + 1] = outG;
    processedPixels[idx + 2] = b;
    processedPixels[idx + 3] = alpha;

    const isSolid = alpha >= 128 ? 1 : 0;
    mask[i] = isSolid;

    if (isSolid) {
      const x = i % width;
      const y = (i / width) | 0;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  entry.bbox =
    maxX >= minX && maxY >= minY
      ? { minX, minY, maxX, maxY, valid: true }
      : { minX: 0, minY: 0, maxX: width - 1, maxY: height - 1, valid: false };

  // Atualiza miniatura do card
  const card = document.querySelector(`.face-card[data-face="${face}"]`);
  const canvas = card.querySelector('.face-canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.putImageData(new ImageData(processedPixels, width, height), 0, 0);
  card.classList.add('has-image');
}

function reapplyAllChromaKeys() {
  FACES.forEach((face) => {
    if (state.images[face]) applyChromaKeyToFace(face);
  });
}

// ============================================================================
// Controles da Interface
// ============================================================================
rangeChroma.addEventListener('input', () => {
  state.chromaTolerance = Number(rangeChroma.value);
  valChroma.textContent = state.chromaTolerance;
  reapplyAllChromaKeys();
});

rangeSoftness.addEventListener('input', () => {
  state.chromaSoftness = Number(rangeSoftness.value);
  valSoftness.textContent = state.chromaSoftness;
  reapplyAllChromaKeys();
});

rangeDepth.addEventListener('input', () => {
  state.depthFactor = Number(rangeDepth.value);
  valDepth.textContent = state.depthFactor.toFixed(2);
});

rangeSmooth.addEventListener('input', () => {
  state.smoothPasses = Number(rangeSmooth.value);
  valSmooth.textContent = state.smoothPasses;
});

chkFlipSideZ.addEventListener('change', () => {
  state.flipSideZ = chkFlipSideZ.checked;
});

resButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    resButtons.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.resolution = Number(btn.dataset.res);
  });
});

function setStatus(text, isReady = false) {
  statusText.textContent = text;
  statusPill.classList.toggle('ready', isReady);
}

function updateUIState() {
  const loadedFaces = FACES.filter((f) => state.images[f] && state.images[f].bbox.valid);
  btnGenerate.disabled = loadedFaces.length === 0;

  if (loadedFaces.length === 0) {
    setStatus('Aguardando imagens', false);
  } else {
    setStatus(`${loadedFaces.length} face(s) pronta(s): ${loadedFaces.join(', ')}`, true);
  }
}

// ============================================================================
// Transformada Euclidiana de Distância 2D (Felzenszwalb & Huttenlocher)
// ============================================================================
function edt1D(f, n, d, v, z) {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;

  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k] && k > 0) {
      k--;
      s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }

  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dx = q - v[k];
    d[q] = dx * dx + f[v[k]];
  }
}

function compute2DSDF(binaryMask, w, h) {
  const INF = 1e9;
  const size = w * h;
  const f = new Float64Array(Math.max(w, h));
  const d = new Float64Array(Math.max(w, h));
  const v = new Int32Array(Math.max(w, h));
  const z = new Float64Array(Math.max(w, h) + 1);

  const runEDT = (targetValue) => {
    const grid = new Float64Array(size);
    let anyZero = false;
    for (let i = 0; i < size; i++) {
      if (binaryMask[i] === targetValue) {
        grid[i] = 0;
        anyZero = true;
      } else {
        grid[i] = INF;
      }
    }
    if (!anyZero) return new Float32Array(size).fill(1e4);

    // Passo colunas (Y)
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) f[y] = grid[x + y * w];
      edt1D(f, h, d, v, z);
      for (let y = 0; y < h; y++) grid[x + y * w] = d[y];
    }

    // Passo linhas (X)
    for (let y = 0; y < h; y++) {
      const rowOffset = y * w;
      for (let x = 0; x < w; x++) f[x] = grid[rowOffset + x];
      edt1D(f, w, d, v, z);
      for (let x = 0; x < w; x++) grid[rowOffset + x] = d[x];
    }

    const out = new Float32Array(size);
    for (let i = 0; i < size; i++) out[i] = Math.sqrt(grid[i]);
    return out;
  };

  const distToOutside = runEDT(0);
  const distToInside = runEDT(1);
  const sdf = new Float32Array(size);

  for (let i = 0; i < size; i++) {
    if (binaryMask[i] === 1) {
      sdf[i] = (distToOutside[i] - 0.5) / h;
    } else {
      sdf[i] = -(distToInside[i] - 0.5) / h;
    }
  }
  return sdf;
}

// ============================================================================
// Preparação das Vistas Normalizadas & Amostragem
// ============================================================================
function buildNormalizedViewSDF(face, gridSize = 128) {
  const entry = state.images[face];
  if (!entry || !entry.bbox.valid) return null;

  const { width, height, mask, bbox } = entry;
  const bw = bbox.maxX - bbox.minX + 1;
  const bh = bbox.maxY - bbox.minY + 1;

  // Margem interna de 4% para garantir bordas fechadas no SDF
  const pad = 4;
  const inner = gridSize - pad * 2;
  const normMask = new Uint8Array(gridSize * gridSize);

  for (let gy = 0; gy < inner; gy++) {
    const sy = Math.min(height - 1, bbox.minY + Math.floor((gy / inner) * bh));
    for (let gx = 0; gx < inner; gx++) {
      const sx = Math.min(width - 1, bbox.minX + Math.floor((gx / inner) * bw));
      normMask[(gx + pad) + (gy + pad) * gridSize] = mask[sx + sy * width];
    }
  }

  const sdf = compute2DSDF(normMask, gridSize, gridSize);
  return {
    face,
    entry,
    aspect: bw / bh,
    gridSize,
    pad,
    inner,
    sdf,
  };
}

function sampleSDF(view, u, v, mirrorX = false) {
  const uu = mirrorX ? 1 - u : u;
  const fx = view.pad + uu * view.inner;
  const fy = view.pad + v * view.inner;

  const x0 = Math.max(0, Math.min(view.gridSize - 2, Math.floor(fx)));
  const y0 = Math.max(0, Math.min(view.gridSize - 2, Math.floor(fy)));
  const tx = Math.max(0, Math.min(1, fx - x0));
  const ty = Math.max(0, Math.min(1, fy - y0));

  const gs = view.gridSize;
  const s00 = view.sdf[x0 + y0 * gs];
  const s10 = view.sdf[x0 + 1 + y0 * gs];
  const s01 = view.sdf[x0 + (y0 + 1) * gs];
  const s11 = view.sdf[x0 + 1 + (y0 + 1) * gs];

  return (s00 * (1 - tx) + s10 * tx) * (1 - ty) + (s01 * (1 - tx) + s11 * tx) * ty;
}

function sampleForegroundColor(entry, u, v, mirrorX = false) {
  const { width, height, processedPixels, bbox } = entry;
  const uu = Math.max(0, Math.min(1, mirrorX ? 1 - u : u));
  const vv = Math.max(0, Math.min(1, v));

  const cx = Math.round(bbox.minX + uu * (bbox.maxX - bbox.minX));
  const cy = Math.round(bbox.minY + vv * (bbox.maxY - bbox.minY));

  const getPixel = (x, y) => {
    const px = Math.max(0, Math.min(width - 1, x));
    const py = Math.max(0, Math.min(height - 1, y));
    const idx = (px + py * width) * 4;
    return [
      processedPixels[idx],
      processedPixels[idx + 1],
      processedPixels[idx + 2],
      processedPixels[idx + 3],
    ];
  };

  const center = getPixel(cx, cy);
  if (center[3] >= 160) return center;

  // Busca espiral local para evitar pixels transparentes nas bordas
  for (let rad = 1; rad <= 6; rad++) {
    let best = null;
    let bestAlpha = 0;
    for (let dy = -rad; dy <= rad; dy++) {
      for (let dx = -rad; dx <= rad; dx++) {
        if (Math.abs(dx) !== rad && Math.abs(dy) !== rad) continue;
        const p = getPixel(cx + dx, cy + dy);
        if (p[3] > bestAlpha) {
          bestAlpha = p[3];
          best = p;
        }
      }
    }
    if (best && bestAlpha >= 140) return best;
  }

  return center;
}

// ============================================================================
// Extração de Malha 3D via Surface Nets + Suavização Taubin
// ============================================================================
function extractSurfaceNets(field, nx, ny, nz, spacing, originX, originY, originZ) {
  const cellVertIdx = new Int32Array(nx * ny * nz).fill(-1);
  const vertices = [];

  const idx3 = (x, y, z) => x + y * nx + z * nx * ny;
  const edgeTable = [
    [0, 1], [2, 3], [4, 5], [6, 7],
    [0, 2], [1, 3], [4, 6], [5, 7],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];

  // Passo 1: Gerar vértices dentro das células ativas
  for (let z = 0; z < nz - 1; z++) {
    for (let y = 0; y < ny - 1; y++) {
      for (let x = 0; x < nx - 1; x++) {
        const vals = [
          field[idx3(x, y, z)],
          field[idx3(x + 1, y, z)],
          field[idx3(x, y + 1, z)],
          field[idx3(x + 1, y + 1, z)],
          field[idx3(x, y, z + 1)],
          field[idx3(x + 1, y, z + 1)],
          field[idx3(x, y + 1, z + 1)],
          field[idx3(x + 1, y + 1, z + 1)],
        ];

        let mask = 0;
        for (let c = 0; c < 8; c++) {
          if (vals[c] > 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;

        let sumX = 0;
        let sumY = 0;
        let sumZ = 0;
        let count = 0;

        for (let e = 0; e < 12; e++) {
          const [a, b] = edgeTable[e];
          const va = vals[a];
          const vb = vals[b];
          if ((va > 0) === (vb > 0)) continue;

          const t = va / (va - vb);
          const ax = a & 1, ay = (a >> 1) & 1, az = (a >> 2) & 1;
          const bx = b & 1, by = (b >> 1) & 1, bz = (b >> 2) & 1;

          sumX += ax + t * (bx - ax);
          sumY += ay + t * (by - ay);
          sumZ += az + t * (bz - az);
          count++;
        }

        const vIdx = vertices.length / 3;
        cellVertIdx[idx3(x, y, z)] = vIdx;
        vertices.push(
          originX + (x + sumX / count) * spacing,
          originY + (y + sumY / count) * spacing,
          originZ + (z + sumZ / count) * spacing
        );
      }
    }
  }

  // Passo 2: Conectar quads/triângulos pelas arestas internas que cruzam o zero
  const indices = [];
  const quads = [];

  const emitQuad = (c0, c1, c2, c3, flip) => {
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) return;
    if (!flip) {
      indices.push(c0, c1, c2, c0, c2, c3);
      quads.push(c0, c1, c2, c3);
    } else {
      indices.push(c0, c3, c2, c0, c2, c1);
      quads.push(c0, c3, c2, c1);
    }
  };

  for (let z = 0; z < nz - 1; z++) {
    for (let y = 0; y < ny - 1; y++) {
      for (let x = 0; x < nx - 1; x++) {
        const vHere = field[idx3(x, y, z)] > 0;

        // Aresta X
        if (y > 0 && z > 0 && x < nx - 1) {
          const vNextX = field[idx3(x + 1, y, z)] > 0;
          if (vHere !== vNextX) {
            emitQuad(
              cellVertIdx[idx3(x, y - 1, z - 1)],
              cellVertIdx[idx3(x, y, z - 1)],
              cellVertIdx[idx3(x, y, z)],
              cellVertIdx[idx3(x, y - 1, z)],
              !vHere
            );
          }
        }

        // Aresta Y
        if (x > 0 && z > 0 && y < ny - 1) {
          const vNextY = field[idx3(x, y + 1, z)] > 0;
          if (vHere !== vNextY) {
            emitQuad(
              cellVertIdx[idx3(x - 1, y, z - 1)],
              cellVertIdx[idx3(x - 1, y, z)],
              cellVertIdx[idx3(x, y, z)],
              cellVertIdx[idx3(x, y, z - 1)],
              !vHere
            );
          }
        }

        // Aresta Z
        if (x > 0 && y > 0 && z < nz - 1) {
          const vNextZ = field[idx3(x, y, z + 1)] > 0;
          if (vHere !== vNextZ) {
            emitQuad(
              cellVertIdx[idx3(x - 1, y - 1, z)],
              cellVertIdx[idx3(x, y - 1, z)],
              cellVertIdx[idx3(x, y, z)],
              cellVertIdx[idx3(x - 1, y, z)],
              !vHere
            );
          }
        }
      }
    }
  }

  return {
    positions: new Float32Array(vertices),
    indices: new Uint32Array(indices),
    quads,
  };
}

function taubinSmooth(positions, quads, passes) {
  if (passes <= 0) return;
  const vertCount = positions.length / 3;
  const sum = new Float32Array(positions.length);
  const counts = new Uint16Array(vertCount);

  const laplacianStep = (factor) => {
    sum.fill(0);
    counts.fill(0);

    for (let i = 0; i < quads.length; i += 4) {
      const a = quads[i], b = quads[i + 1], c = quads[i + 2], d = quads[i + 3];
      const edges = [
        [a, b],
        [b, c],
        [c, d],
        [d, a],
      ];
      for (let e = 0; e < 4; e++) {
        const u = edges[e][0];
        const v = edges[e][1];
        sum[u * 3] += positions[v * 3];
        sum[u * 3 + 1] += positions[v * 3 + 1];
        sum[u * 3 + 2] += positions[v * 3 + 2];
        counts[u]++;

        sum[v * 3] += positions[u * 3];
        sum[v * 3 + 1] += positions[u * 3 + 1];
        sum[v * 3 + 2] += positions[u * 3 + 2];
        counts[v]++;
      }
    }

    for (let i = 0; i < vertCount; i++) {
      const cnt = counts[i];
      if (cnt === 0) continue;
      const i3 = i * 3;
      const avgX = sum[i3] / cnt;
      const avgY = sum[i3 + 1] / cnt;
      const avgZ = sum[i3 + 2] / cnt;
      positions[i3] += factor * (avgX - positions[i3]);
      positions[i3 + 1] += factor * (avgY - positions[i3 + 1]);
      positions[i3 + 2] += factor * (avgZ - positions[i3 + 2]);
    }
  };

  for (let p = 0; p < passes; p++) {
    laplacianStep(0.5);
    laplacianStep(-0.53);
  }
}

// ============================================================================
// Pipeline Principal: Reconstrução 2D -> 3D e Pintura das Faces
// ============================================================================
async function generate3DModel() {
  const startTime = performance.now();
  emptyOverlay.classList.add('hidden');
  loadingOverlay.classList.remove('hidden');
  loadingText.textContent = 'Extraindo silhuetas e calculando campo de distância...';

  // Permite atualização visual do spinner antes do cálculo pesado
  await new Promise((r) => setTimeout(r, 30));

  try {
    const viewFront = buildNormalizedViewSDF('front');
    const viewBack = buildNormalizedViewSDF('back');
    const viewLeft = buildNormalizedViewSDF('left');
    const viewRight = buildNormalizedViewSDF('right');

    if (!viewFront && !viewBack && !viewLeft && !viewRight) {
      throw new Error('Nenhuma silhueta válida encontrada após remoção do fundo verde.');
    }

    // Proporções normalizadas do personagem (altura = 1.2 unidades)
    const worldHeight = 1.2;
    const aspectXY = viewFront ? viewFront.aspect : viewBack ? viewBack.aspect : 0.85;
    const aspectZY = viewLeft ? viewLeft.aspect : viewRight ? viewRight.aspect : 0.38 * state.depthFactor;

    const worldWidth = worldHeight * aspectXY;
    const worldDepth = Math.max(0.25, worldHeight * aspectZY * (viewLeft || viewRight ? 1.05 : 1.0));

    const maxExtent = Math.max(worldWidth, worldHeight, worldDepth);
    const padCells = 4;
    const activeMaxCells = state.resolution - padCells * 2;
    const spacing = maxExtent / activeMaxCells;

    const nx = Math.max(16, Math.ceil(worldWidth / spacing) + padCells * 2);
    const ny = Math.max(16, Math.ceil(worldHeight / spacing) + padCells * 2);
    const nz = Math.max(16, Math.ceil(worldDepth / spacing) + padCells * 2);

    const originX = -((nx - 1) * spacing) / 2;
    const originY = -((ny - 1) * spacing) / 2;
    const originZ = -((nz - 1) * spacing) / 2;

    const hasSideViews = Boolean(viewLeft || viewRight);
    const field = new Float32Array(nx * ny * nz);

    loadingText.textContent = 'Esculpindo volume 3D em T-Pose...';
    await new Promise((r) => setTimeout(r, 15));

    // Precomputa centro Z por altura y para alinhamento fino quando houver vistas laterais
    const zCenters = new Float32Array(ny).fill(0.5);
    if (hasSideViews) {
      for (let y = 0; y < ny; y++) {
        const wy = originY + y * spacing;
        const vY = 0.5 - wy / worldHeight;
        if (vY < 0 || vY > 1) continue;
        let sumZ = 0;
        let cntZ = 0;
        for (let z = 0; z < nz; z++) {
          const wz = originZ + z * spacing;
          const uZ = wz / worldDepth + 0.5;
          if (uZ < 0 || uZ > 1) continue;
          const sL = viewLeft ? sampleSDF(viewLeft, uZ, vY, state.flipSideZ) : null;
          const sR = viewRight ? sampleSDF(viewRight, uZ, vY, !state.flipSideZ) : null;
          const sSide = sL !== null && sR !== null ? 0.5 * (sL + sR) : sL !== null ? sL : sR;
          if (sSide > 0) {
            sumZ += uZ;
            cntZ++;
          }
        }
        if (cntZ > 0) zCenters[y] = sumZ / cntZ;
      }
    }

    // Preenchimento do campo escalar 3D
    for (let z = 1; z < nz - 1; z++) {
      const wz = originZ + z * spacing;
      const uZ = wz / worldDepth + 0.5;
      const zPlaneOffset = z * nx * ny;

      for (let y = 1; y < ny - 1; y++) {
        const wy = originY + y * spacing;
        const vY = 0.5 - wy / worldHeight;
        const yOffset = zPlaneOffset + y * nx;

        if (vY < -0.02 || vY > 1.02) {
          for (let x = 1; x < nx - 1; x++) field[yOffset + x] = -0.1;
          continue;
        }

        const zCenterWorld = (zCenters[y] - 0.5) * worldDepth;
        const dZ = Math.abs(wz - zCenterWorld);

        let sdfZY = 1.0;
        if (hasSideViews) {
          if (uZ < -0.02 || uZ > 1.02) {
            sdfZY = -0.1;
          } else {
            const sL = viewLeft ? sampleSDF(viewLeft, uZ, vY, state.flipSideZ) * worldHeight : null;
            const sR = viewRight ? sampleSDF(viewRight, uZ, vY, !state.flipSideZ) * worldHeight : null;
            sdfZY = sL !== null && sR !== null ? 0.5 * (sL + sR) : sL !== null ? sL : sR;
          }
        }

        for (let x = 1; x < nx - 1; x++) {
          const wx = originX + x * spacing;
          const uX = wx / worldWidth + 0.5;

          if (uX < -0.02 || uX > 1.02) {
            field[yOffset + x] = -0.1;
            continue;
          }

          let sdfXY = 1.0;
          if (viewFront || viewBack) {
            const sF = viewFront ? sampleSDF(viewFront, uX, vY, false) * worldHeight : null;
            const sB = viewBack ? sampleSDF(viewBack, uX, vY, true) * worldHeight : null;
            sdfXY = sF !== null && sB !== null ? 0.5 * (sF + sB) : sF !== null ? sF : sB;
          } else {
            // Caso só existam imagens laterais
            sdfXY = 0.18 * worldHeight - Math.abs(wx);
          }

          // Inflação elíptica arredondada (mantém braços da T-Pose cilíndricos)
          let fTube;
          if (sdfXY <= 0) {
            fTube = sdfXY;
          } else {
            const zNorm = dZ / state.depthFactor;
            const diffSq = sdfXY * sdfXY - zNorm * zNorm;
            fTube = diffSq >= 0 ? Math.sqrt(diffSq) : -Math.sqrt(-diffSq);
          }

          field[yOffset + x] = hasSideViews ? Math.min(fTube, sdfZY) : fTube;
        }
      }
    }

    // Força contorno externo negativo para garantir malha fechada
    for (let z = 0; z < nz; z++) {
      for (let y = 0; y < ny; y++) {
        for (let x = 0; x < nx; x++) {
          if (x === 0 || y === 0 || z === 0 || x === nx - 1 || y === ny - 1 || z === nz - 1) {
            field[x + y * nx + z * nx * ny] = -1.0;
          }
        }
      }
    }

    loadingText.textContent = 'Gerando polígonos e suavizando malha...';
    await new Promise((r) => setTimeout(r, 15));

    const { positions, indices, quads } = extractSurfaceNets(field, nx, ny, nz, spacing, originX, originY, originZ);
    if (positions.length === 0) {
      throw new Error('Não foi possível gerar geometria. Tente reduzir a tolerância do fundo verde.');
    }

    taubinSmooth(positions, quads, state.smoothPasses);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.computeVertexNormals();

    // Projeção direcional das cores das faces nos vértices
    loadingText.textContent = 'Projetando texturas das faces na malha 3D...';
    await new Promise((r) => setTimeout(r, 15));

    const normals = geometry.attributes.normal.array;
    const vertCount = positions.length / 3;
    const colors = new Float32Array(vertCount * 3);
    const tmpColor = new THREE.Color();

    for (let i = 0; i < vertCount; i++) {
      const i3 = i * 3;
      const vx = positions[i3];
      const vy = positions[i3 + 1];
      const vz = positions[i3 + 2];

      const nrmX = normals[i3];
      const nrmZ = normals[i3 + 2];

      const uX = vx / worldWidth + 0.5;
      const vY = 0.5 - vy / worldHeight;
      const uZ = vz / worldDepth + 0.5;

      let wFront = viewFront ? Math.pow(Math.max(0, nrmZ), 1.6) + 0.02 : 0;
      let wBack = viewBack ? Math.pow(Math.max(0, -nrmZ), 1.6) + 0.02 : 0;
      let wLeft = viewLeft ? Math.pow(Math.max(0, -nrmX), 1.6) + 0.01 : 0;
      let wRight = viewRight ? Math.pow(Math.max(0, nrmX), 1.6) + 0.01 : 0;

      let sumW = wFront + wBack + wLeft + wRight;
      if (sumW === 0) {
        wFront = viewFront ? 1 : 0;
        sumW = 1;
      }

      let rAcc = 0, gAcc = 0, bAcc = 0;

      if (wFront > 0 && viewFront) {
        const c = sampleForegroundColor(viewFront.entry, uX, vY, false);
        rAcc += c[0] * wFront;
        gAcc += c[1] * wFront;
        bAcc += c[2] * wFront;
      }
      if (wBack > 0 && viewBack) {
        const c = sampleForegroundColor(viewBack.entry, uX, vY, true);
        rAcc += c[0] * wBack;
        gAcc += c[1] * wBack;
        bAcc += c[2] * wBack;
      }
      if (wLeft > 0 && viewLeft) {
        const c = sampleForegroundColor(viewLeft.entry, uZ, vY, state.flipSideZ);
        rAcc += c[0] * wLeft;
        gAcc += c[1] * wLeft;
        bAcc += c[2] * wLeft;
      }
      if (wRight > 0 && viewRight) {
        const c = sampleForegroundColor(viewRight.entry, uZ, vY, !state.flipSideZ);
        rAcc += c[0] * wRight;
        gAcc += c[1] * wRight;
        bAcc += c[2] * wRight;
      }

      tmpColor.setRGB(
        rAcc / sumW / 255,
        gAcc / sumW / 255,
        bAcc / sumW / 255,
        THREE.SRGBColorSpace
      );

      colors[i3] = tmpColor.r;
      colors[i3 + 1] = tmpColor.g;
      colors[i3 + 2] = tmpColor.b;
    }

    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    // Remove modelo anterior se existir
    if (generatedMesh) {
      scene.remove(generatedMesh);
      generatedMesh.geometry.dispose();
      generatedMesh.material.dispose();
    }

    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.65,
      metalness: 0.05,
      wireframe: state.wireframe,
    });

    generatedMesh = new THREE.Mesh(geometry, material);
    generatedMesh.name = '3D_LAB_Model';
    scene.add(generatedMesh);

    // Atualiza estatísticas
    const elapsed = Math.round(performance.now() - startTime);
    statVertices.textContent = vertCount.toLocaleString('pt-BR');
    statTriangles.textContent = (indices.length / 3).toLocaleString('pt-BR');
    statTime.textContent = `${elapsed} ms`;

    btnExportTop.disabled = false;
    btnExportBottom.disabled = false;
    setStatus('Modelo 3D gerado com sucesso', true);
    resetCamera();
  } catch (err) {
    console.error(err);
    setStatus(err.message || 'Erro ao gerar modelo 3D', false);
    if (!generatedMesh) emptyOverlay.classList.remove('hidden');
  } finally {
    loadingOverlay.classList.add('hidden');
  }
}

btnGenerate.addEventListener('click', generate3DModel);

// ============================================================================
// Ferramentas do Viewport e Exportação .GLB
// ============================================================================
function resetCamera() {
  camera.position.set(0, 0.15, 2.35);
  controls.target.set(0, 0, 0);
  controls.update();
}

btnResetCam.addEventListener('click', resetCamera);

btnWireframe.addEventListener('click', () => {
  state.wireframe = !state.wireframe;
  btnWireframe.classList.toggle('active', state.wireframe);
  if (generatedMesh) {
    generatedMesh.material.wireframe = state.wireframe;
  }
});

btnAutoRotate.addEventListener('click', () => {
  state.autoRotate = !state.autoRotate;
  btnAutoRotate.classList.toggle('active', state.autoRotate);
});

btnToggleBg.addEventListener('click', () => {
  state.bgMode = (state.bgMode + 1) % bgThemes.length;
  const theme = bgThemes[state.bgMode];
  scene.background = new THREE.Color(theme.bg);

  scene.remove(gridHelper);
  gridHelper.geometry.dispose();
  gridHelper.material.dispose();
  gridHelper = new THREE.GridHelper(3, 18, theme.grid1, theme.grid2);
  gridHelper.position.y = -0.65;
  scene.add(gridHelper);
});

async function exportGLB() {
  if (!generatedMesh) return;

  setStatus('Exportando arquivo .GLB...', true);
  const exporter = new GLTFExporter();

  // Clona sem wireframe para garantir exportação sólida limpa
  const exportMat = generatedMesh.material.clone();
  exportMat.wireframe = false;
  const exportMesh = new THREE.Mesh(generatedMesh.geometry, exportMat);
  exportMesh.name = '3D_LAB_Model';

  try {
    const glbBuffer = await exporter.parseAsync(exportMesh, { binary: true });
    const blob = new Blob([glbBuffer], { type: 'model/gltf-binary' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `3d-lab-model-${Date.now()}.glb`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    setStatus('Download do .GLB concluído', true);
  } catch (err) {
    console.error(err);
    setStatus('Falha ao exportar .GLB', false);
  } finally {
    exportMat.dispose();
  }
}

btnExportTop.addEventListener('click', exportGLB);
btnExportBottom.addEventListener('click', exportGLB);