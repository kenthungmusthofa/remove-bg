/* ==========================================================================
   HAPUSLATAR — LOGIKA HAPUS LATAR (CERDAS AI & WARNA POLOS)
   Semua proses berjalan 100% lokal di browser pengguna.
   ========================================================================== */

(function () {
  "use strict";

  const TRANSFORMERS_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js";
  const HEIC_TO_URL = "https://cdn.jsdelivr.net/npm/heic-to@1.6.7/dist/iife/heic-to.js";
  const PAKO_URL = "https://cdn.jsdelivr.net/npm/pako@2.1.0/dist/pako.min.js";
  const UTIF_URL = "https://cdn.jsdelivr.net/npm/utif2@4.1.0/UTIF.js";
  const AG_PSD_URL = "https://cdn.jsdelivr.net/npm/ag-psd@34.2.4/dist/bundle.js";
  const TGA_URL = "https://cdn.jsdelivr.net/npm/tga-js@1.1.1/dist/umd/tga.js";
  const JXL_ESM_URL = "https://esm.sh/@jsquash/jxl@1.3.0/decode";

  const MODEL_ID = "briaai/RMBG-1.4";
  const FALLBACK_MODEL_ID = "Xenova/modnet";
  const MAX_SIDE = 3000; // batas sisi terpanjang agar tetap ringan di perangkat

  const SUPPORTED_EXTS = new Set([
    "png", "jpg", "jpeg", "jfif", "pjpeg", "pjp", "webp", "avif", "gif", "apng",
    "bmp", "dib", "svg", "svgz", "ico", "cur", "heic", "heif", "hif",
    "tif", "tiff", "dng", "psd", "psb", "tga", "icb", "vda", "vst",
    "jxl", "ppm", "pgm", "pbm", "pnm", "hdr", "pic", "xbm"
  ]);

  const $ = (id) => document.getElementById(id);

  const MAX_HISTORY = 15;

  const els = {
    workspace: $("workspace"),
    modeDesc: $("modeDesc"),
    modeSwitch: document.querySelector(".mode-switch"),
    tabs: [...document.querySelectorAll(".mode-tab")],
    solidBar: $("solidBar"),
    colorInput: $("colorInput"),
    colorSwatch: $("colorSwatch"),
    colorHex: $("colorHex"),
    toleranceRange: $("toleranceRange"),
    toleranceVal: $("toleranceVal"),
    fileInput: $("fileInput"),
    dropzone: $("dropzone"),
    changeImgBtn: $("changeImgBtn"),
    viewer: $("viewer"),
    editorHead: $("editorHead"),
    viewSwitch: $("viewSwitch"),
    viewTabs: [...document.querySelectorAll(".view-tab")],
    edgeBar: $("edgeBar"),
    edgeShiftRange: $("edgeShiftRange"),
    edgeShiftVal: $("edgeShiftVal"),
    edgeSmoothRange: $("edgeSmoothRange"),
    edgeSmoothVal: $("edgeSmoothVal"),
    decontamBtn: $("decontamBtn"),
    maskToolbar: $("maskToolbar"),
    toolBtns: [...document.querySelectorAll(".tool-pill")],
    polBtns: [...document.querySelectorAll(".pol-pill")],
    undoMaskBtn: $("undoMaskBtn"),
    redoMaskBtn: $("redoMaskBtn"),
    resetMaskBtn: $("resetMaskBtn"),
    resetMaskLabel: $("resetMaskLabel"),
    wandParams: $("wandParams"),
    wandTolRange: $("wandTolRange"),
    wandTolVal: $("wandTolVal"),
    brushParams: $("brushParams"),
    brushSizeRange: $("brushSizeRange"),
    brushSizeVal: $("brushSizeVal"),
    edgeSnapBtn: $("edgeSnapBtn"),
    bgChips: [...document.querySelectorAll(".bg-chip")],
    compareBox: $("compareBox"),
    resultCanvas: $("resultCanvas"),
    originalClip: $("originalClip"),
    originalCanvas: $("originalCanvas"),
    splitLine: $("splitLine"),
    brushCursor: $("brushCursor"),
    loadingVeil: $("loadingVeil"),
    loadingText: $("loadingText"),
    viewerCaption: $("viewerCaption"),
    actionBar: $("actionBar"),
    downloadBtn: $("downloadBtn"),
    themeQuickBtn: $("themeQuickBtn"),
    yearNow: $("yearNow"),
    toast: $("toast"),
  };

  if (els.yearNow) els.yearNow.textContent = String(new Date().getFullYear());

  /* ---------------------------------------------------------------------------
     Sinkronisasi Tema, Atmosfer, & Sorotan Pointer Liquid Glass (Portofolio)
  --------------------------------------------------------------------------- */
  const STORAGE_KEY = "hf-tampilan";
  const root = document.documentElement;

  const syncThemeColorMeta = () => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) return;
    const bgVal = getComputedStyle(root).getPropertyValue("--bg").trim();
    if (bgVal) meta.content = bgVal;
  };
  syncThemeColorMeta();

  els.themeQuickBtn?.addEventListener("click", () => {
    const nextTema = root.dataset.tema === "gelap" ? "terang" : "gelap";
    root.dataset.tema = nextTema;
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") || {};
      saved.tema = nextTema;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    } catch (_) {}
    syncThemeColorMeta();
    showToast(`Mode ${nextTema === "gelap" ? "Gelap" : "Terang"} diaktifkan`);
  });

  window.addEventListener("storage", (e) => {
    if (e.key !== STORAGE_KEY) return;
    try {
      const saved = JSON.parse(e.newValue || "{}") || {};
      if (saved.tema === "terang" || saved.tema === "gelap") root.dataset.tema = saved.tema;
      if (["lautan", "hutan", "senja", "malam"].includes(saved.latar)) root.dataset.latar = saved.latar;
      if (["clear", "frosted", "blur"].includes(saved.kaca)) root.dataset.kaca = saved.kaca;
      syncThemeColorMeta();
    } catch (_) {}
  });

  if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    let activeGlass = null;
    let rafPointer = 0;
    let px = 0;
    let py = 0;

    document.addEventListener(
      "pointermove",
      (e) => {
        const panel = e.target.closest?.(".glass");
        if (!panel) return;
        activeGlass = panel;
        px = e.clientX;
        py = e.clientY;
        if (rafPointer) return;
        rafPointer = requestAnimationFrame(() => {
          rafPointer = 0;
          if (!activeGlass) return;
          const r = activeGlass.getBoundingClientRect();
          activeGlass.style.setProperty("--mx", `${(px - r.left).toFixed(1)}px`);
          activeGlass.style.setProperty("--my", `${(py - r.top).toFixed(1)}px`);
        });
      },
      { passive: true }
    );
  }

  const MODE_DESC = {
    smart: "Memisahkan subjek utama dari latar kompleks secara presisi dengan AI + perapian tepi cerdas, lalu pilih bagian yang tidak ingin dihapus.",
    solid: "Menghapus latar belakang berwarna polos secara otomatis — klik latar untuk pilih warna, atau edit masker untuk mempertahankan objek senada.",
  };

  const state = {
    mode: "smart",
    viewMode: "compare", // "compare" | "edit"
    editTool: "wand", // "wand" (Pilih Cepat) | "brush" (Kuas Masker)
    polarity: "keep", // "keep" (+) | "erase" (-)
    maskPreview: "ruby", // "ruby" | "transparent" | "white" | "dark"
    selectTolerance: 32,
    brushSize: 36,
    edgeSnap: true,
    edgeShift: 0, // -3 .. +3
    edgeSmooth: 0, // 0 .. 4
    decontaminate: true,
    fileName: "gambar",
    width: 0,
    height: 0,
    originalData: null, // ImageData gambar asli
    sobelGrad: null, // Uint8Array gradien Sobel (cache per gambar)
    rawAiMask: null, // Uint8Array probabilitas awal AI sebelum guided filter
    smartBaseMask: null, // Uint8Array masker AI sesudah guided refinement (cache per gambar)
    smartSavedMask: null, // Uint8Array simpanan editan pengguna pada mode smart
    solidBaseMask: null, // Uint8Array masker flood-fill warna polos
    baseMask: null, // Uint8Array masker acuan mode aktif (untuk Reset)
    workingMask: null, // Uint8Array masker aktif yang diedit pengguna
    finalMask: null, // Uint8Array masker sesudah edgeShift & edgeSmooth
    previewBuffer: null, // ImageData buffer kanvas pratinjau untuk dirty-rect cepat
    undoStack: [],
    redoStack: [],
    bgColor: [255, 255, 255],
    tolerance: 28,
    busy: false,
    jobId: 0,
  };

  /* ---------------------------------------------------------------------------
     Tabel Pra-Hitung (LUT) & Stensil Kernel untuk Pemrosesan Tepi Real-Time
  --------------------------------------------------------------------------- */
  const MAX_PERCEPTUAL_D2 = 146308; // ((2 + 4 + 3) * 255^2) >> 2 + margin
  const BILAT_COLOR_LUT = new Float32Array(MAX_PERCEPTUAL_D2);
  const SNAP_COLOR_LUT = new Float32Array(MAX_PERCEPTUAL_D2);
  for (let i = 0; i < MAX_PERCEPTUAL_D2; i++) {
    BILAT_COLOR_LUT[i] = Math.exp(-i / 1984.5); // sigma ~ 21
    SNAP_COLOR_LUT[i] = i > 15500 ? 0 : Math.exp(-i / 2812.5); // sigma ~ 25 + batas tajam
  }

  const bilatTapList = [];
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const r2 = dx * dx + dy * dy;
      if (r2 <= 13) {
        bilatTapList.push({ dx, dy, sw: Math.exp(-r2 / 8.82) });
      }
    }
  }
  const BILAT_N = bilatTapList.length;
  const BILAT_DX = new Int8Array(BILAT_N);
  const BILAT_DY = new Int8Array(BILAT_N);
  const BILAT_SW = new Float32Array(BILAT_N);
  bilatTapList.forEach((t, idx) => {
    BILAT_DX[idx] = t.dx;
    BILAT_DY[idx] = t.dy;
    BILAT_SW[idx] = t.sw;
  });

  const ringCoords = [
    [-3, 0], [3, 0], [0, -3], [0, 3], [-2, -2], [2, -2], [-2, 2], [2, 2],
    [-7, 0], [7, 0], [0, -7], [0, 7], [-5, -5], [5, -5], [-5, 5], [5, 5],
    [-12, 0], [12, 0], [0, -12], [0, 12], [-9, -9], [9, -9], [-9, 9], [9, 9],
  ];
  const RING_N = ringCoords.length;
  const RING_DX = new Int8Array(RING_N);
  const RING_DY = new Int8Array(RING_N);
  const RING_W = new Float32Array(RING_N);
  ringCoords.forEach(([dx, dy], idx) => {
    RING_DX[idx] = dx;
    RING_DY[idx] = dy;
    RING_W[idx] = 1 / Math.hypot(dx, dy);
  });

  /* ---------------------------------------------------------------------------
     Utilitas UI & Pemuat Pustaka Eksternal (Lazy Loader)
  --------------------------------------------------------------------------- */
  let toastTimer = 0;
  const showToast = (msg) => {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (els.toast.hidden = true), 3000);
  };

  const setLoading = (on, text = "") => {
    els.loadingVeil.hidden = !on;
    if (text) els.loadingText.textContent = text;
    els.downloadBtn.disabled = on;
  };

  const scriptCache = new Map();
  const loadExternalScript = (src) => {
    if (scriptCache.has(src)) return scriptCache.get(src);
    const p = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.crossOrigin = "anonymous";
      s.onload = () => resolve();
      s.onerror = () => {
        scriptCache.delete(src);
        reject(new Error(`Gagal memuat pustaka: ${src}`));
      };
      document.head.appendChild(s);
    });
    scriptCache.set(src, p);
    return p;
  };

  const toHex = ([r, g, b]) =>
    "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();

  const fromHex = (hex) => {
    const h = hex.replace("#", "");
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  };

  const syncColorUi = () => {
    const hex = toHex(state.bgColor);
    els.colorInput.value = hex.toLowerCase();
    els.colorSwatch.style.background = hex;
    els.colorHex.textContent = `${hex} · Klik gambar untuk pilih warna`;
  };

  const setSplit = (pct) => {
    const v = Math.max(0, Math.min(100, pct));
    els.compareBox.style.setProperty("--split", `${v}%`);
    els.splitLine.setAttribute("aria-valuenow", String(Math.round(v)));
  };

  const revealAnimation = () => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setSplit(0);
      return;
    }
    const start = performance.now();
    const dur = 900;
    const step = (now) => {
      const t = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - t, 3);
      setSplit(100 - eased * 100);
      if (t < 1) requestAnimationFrame(step);
    };
    setSplit(100);
    requestAnimationFrame(step);
  };

  /* ---------------------------------------------------------------------------
     Dekoder Multi-Format Gambar (Native + SVG + HEIC + TIFF + PSD + TGA + JXL + PNM + HDR + XBM)
  --------------------------------------------------------------------------- */
  const getFileExt = (name = "") => {
    const m = /\.([a-z0-9]+)$/i.exec(name.trim());
    return m ? m[1].toLowerCase() : "";
  };

  const readMagic = async (file, len = 32) => {
    const slice = file.slice(0, len);
    const buf = await slice.arrayBuffer();
    return new Uint8Array(buf);
  };

  const detectFormatByMagic = (bytes) => {
    if (!bytes || bytes.length < 4) return "";
    // PSD / PSB: "8BPS"
    if (bytes[0] === 0x38 && bytes[1] === 0x42 && bytes[2] === 0x50 && bytes[3] === 0x53) return "psd";
    // TIFF / DNG: "II*\0" atau "MM\0*"
    if (
      (bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
      (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a)
    ) {
      return "tiff";
    }
    // ISO BMFF (HEIC/HEIF/AVIF): bytes 4..7 == "ftyp"
    if (bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
      const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
      if (["heic", "heix", "hevc", "hevx", "mif1", "msf1", "heif"].includes(brand)) return "heic";
      if (["avif", "avis"].includes(brand)) return "avif";
    }
    // JPEG XL codestream (FF 0A) atau container JXL
    if (
      (bytes[0] === 0xff && bytes[1] === 0x0a) ||
      (bytes.length >= 12 &&
        bytes[0] === 0x00 && bytes[1] === 0x00 && bytes[2] === 0x00 && bytes[3] === 0x0c &&
        bytes[4] === 0x4a && bytes[5] === 0x58 && bytes[6] === 0x4c && bytes[7] === 0x20)
    ) {
      return "jxl";
    }
    // Radiance HDR: "#?RADIANCE" atau "#?RGBE"
    const headStr = new TextDecoder("ascii").decode(bytes.subarray(0, Math.min(16, bytes.length)));
    if (headStr.startsWith("#?RADIANCE") || headStr.startsWith("#?RGBE")) return "hdr";
    // Netpbm: P1..P6
    if (bytes[0] === 0x50 && bytes[1] >= 0x31 && bytes[1] <= 0x36 && /\s/.test(String.fromCharCode(bytes[2]))) {
      return "pnm";
    }
    // GZIP (kemungkinan SVGZ)
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) return "svgz";
    return "";
  };

  const decodeHtmlImage = (blob) =>
    new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const im = new Image();
      im.onload = () => {
        URL.revokeObjectURL(url);
        let w = im.naturalWidth || im.width || 1024;
        let h = im.naturalHeight || im.height || 1024;
        resolve({ source: im, width: w, height: h });
      };
      im.onerror = (err) => {
        URL.revokeObjectURL(url);
        reject(err);
      };
      im.src = url;
    });

  const decodeSvgBlob = async (blob, isSvgz = false) => {
    let svgText;
    if (isSvgz) {
      if (typeof DecompressionStream !== "undefined") {
        const ds = new DecompressionStream("gzip");
        const decompressed = await new Response(blob.stream().pipeThrough(ds)).arrayBuffer();
        svgText = new TextDecoder("utf-8").decode(decompressed);
      } else {
        await loadExternalScript(PAKO_URL);
        const buf = new Uint8Array(await blob.arrayBuffer());
        svgText = window.pako.ungzip(buf, { to: "string" });
      }
    } else {
      svgText = await blob.text();
    }

    // Pastikan SVG memiliki width/height eksplisit agar browser merender tajam di Canvas
    const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
    const svgEl = doc.documentElement;
    if (svgEl && svgEl.nodeName.toLowerCase() === "svg") {
      if (!svgEl.getAttribute("xmlns")) {
        svgEl.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      }
      const hasW = svgEl.getAttribute("width");
      const hasH = svgEl.getAttribute("height");
      const vb = (svgEl.getAttribute("viewBox") || "").trim().split(/[\s,]+/).map(Number);
      if ((!hasW || !hasH || hasW.includes("%") || hasH.includes("%")) && vb.length === 4 && vb[2] > 0 && vb[3] > 0) {
        const scale = Math.min(1, 2048 / Math.max(vb[2], vb[3])) >= 1 ? Math.min(2048 / Math.max(vb[2], vb[3]), 4) : 1;
        svgEl.setAttribute("width", String(Math.round(vb[2] * scale)));
        svgEl.setAttribute("height", String(Math.round(vb[3] * scale)));
      } else if (!hasW && !hasH) {
        svgEl.setAttribute("width", "1024");
        svgEl.setAttribute("height", "1024");
      }
      svgText = new XMLSerializer().serializeToString(svgEl);
    }

    const fixedBlob = new Blob([svgText], { type: "image/svg+xml;charset=utf-8" });
    return decodeHtmlImage(fixedBlob);
  };

  const decodeNative = async (blob) => {
    if (typeof createImageBitmap === "function" && blob.type !== "image/svg+xml") {
      try {
        const bmp = await createImageBitmap(blob);
        if (bmp.width > 0 && bmp.height > 0) {
          return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close?.() };
        }
      } catch (_) {
        // lanjut coba via elemen <img>
      }
    }
    return decodeHtmlImage(blob);
  };

  const imageDataToSource = (imgData) => {
    const c = document.createElement("canvas");
    c.width = imgData.width;
    c.height = imgData.height;
    c.getContext("2d").putImageData(imgData, 0, 0);
    return { source: c, width: c.width, height: c.height };
  };

  const decodeHeic = async (file) => {
    await loadExternalScript(HEIC_TO_URL);
    const heicTo = window.HeicTo;
    if (!heicTo) throw new Error("Dekoder HEIC tidak tersedia");
    const pngBlob = await heicTo({ blob: file, type: "image/png", quality: 1 });
    return decodeNative(pngBlob);
  };

  const decodeTiff = async (file) => {
    await loadExternalScript(UTIF_URL);
    const UTIF = window.UTIF;
    if (!UTIF) throw new Error("Dekoder TIFF tidak tersedia");
    const buf = await file.arrayBuffer();
    const ifds = UTIF.decode(buf);
    if (!ifds || !ifds.length) throw new Error("Berkas TIFF kosong atau rusak");
    // Pilih halaman/layer resolusi terbesar (berguna untuk DNG/TIFF multi-subfile)
    let target = ifds[0];
    for (const ifd of ifds) {
      if ((ifd.width || 0) * (ifd.height || 0) > (target.width || 0) * (target.height || 0)) {
        target = ifd;
      }
    }
    UTIF.decodeImage(buf, target);
    const rgba = UTIF.toRGBA8(target);
    const imgData = new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength), target.width, target.height);
    return imageDataToSource(imgData);
  };

  const decodePsd = async (file) => {
    await loadExternalScript(AG_PSD_URL);
    if (!window.agPsd?.readPsd) throw new Error("Dekoder PSD tidak tersedia");
    const buf = await file.arrayBuffer();
    const psd = window.agPsd.readPsd(buf, { skipLayerImageData: true, skipThumbnail: true });
    if (psd.canvas) {
      return { source: psd.canvas, width: psd.canvas.width, height: psd.canvas.height };
    }
    // Jika file PSD tidak menyimpan composite image, baca ulang lengkap dengan layer lalu gabungkan
    const psdFull = window.agPsd.readPsd(buf);
    if (psdFull.canvas) {
      return { source: psdFull.canvas, width: psdFull.canvas.width, height: psdFull.canvas.height };
    }
    const c = document.createElement("canvas");
    c.width = psdFull.width;
    c.height = psdFull.height;
    const ctx = c.getContext("2d");
    const drawLayers = (children) => {
      if (!children) return;
      for (const layer of children) {
        if (layer.hidden) continue;
        if (layer.children) drawLayers(layer.children);
        else if (layer.canvas) {
          ctx.globalAlpha = typeof layer.opacity === "number" ? layer.opacity : 1;
          ctx.drawImage(layer.canvas, layer.left || 0, layer.top || 0);
        }
      }
    };
    drawLayers(psdFull.children);
    ctx.globalAlpha = 1;
    return { source: c, width: c.width, height: c.height };
  };

  const decodeTga = async (file) => {
    await loadExternalScript(TGA_URL);
    const TgaLoader = window.TgaLoader;
    if (!TgaLoader) throw new Error("Dekoder TGA tidak tersedia");
    const buf = new Uint8Array(await file.arrayBuffer());
    const tga = new TgaLoader();
    tga.open(buf);
    const c = tga.getCanvas();
    return { source: c, width: c.width, height: c.height };
  };

  const decodeJxl = async (file) => {
    const mod = await import(JXL_ESM_URL);
    const decode = mod.default || mod.decode;
    const buf = await file.arrayBuffer();
    const imgData = await decode(buf);
    return imageDataToSource(imgData);
  };

  // Dekoder bawaan ringan untuk Netpbm (PBM/PGM/PPM/PNM ASCII & Binary P1-P6)
  const decodePnm = async (file) => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let pos = 0;
    const readToken = () => {
      while (pos < bytes.length) {
        const c = bytes[pos];
        if (c === 0x23) { // '#' komentar
          while (pos < bytes.length && bytes[pos] !== 0x0a && bytes[pos] !== 0x0d) pos++;
        } else if (c <= 0x20) {
          pos++;
        } else {
          break;
        }
      }
      const start = pos;
      while (pos < bytes.length && bytes[pos] > 0x20 && bytes[pos] !== 0x23) pos++;
      return new TextDecoder("ascii").decode(bytes.subarray(start, pos));
    };

    const magic = readToken();
    if (!/^P[1-6]$/.test(magic)) throw new Error("Format Netpbm tidak valid");
    const w = parseInt(readToken(), 10);
    const h = parseInt(readToken(), 10);
    const maxVal = magic === "P1" || magic === "P4" ? 1 : parseInt(readToken(), 10);
    if (!w || !h || !maxVal) throw new Error("Header Netpbm rusak");
    pos++; // lewati tepat 1 karakter whitespace sesudah header

    const out = new Uint8ClampedArray(w * h * 4);
    const scale = 255 / maxVal;

    if (magic === "P6") {
      const bps = maxVal > 255 ? 2 : 1;
      for (let i = 0, p = 0; i < w * h; i++, p += 4) {
        if (bps === 1) {
          out[p] = Math.round(bytes[pos++] * scale);
          out[p + 1] = Math.round(bytes[pos++] * scale);
          out[p + 2] = Math.round(bytes[pos++] * scale);
        } else {
          const r = (bytes[pos++] << 8) | bytes[pos++];
          const g = (bytes[pos++] << 8) | bytes[pos++];
          const b = (bytes[pos++] << 8) | bytes[pos++];
          out[p] = Math.round(r * scale);
          out[p + 1] = Math.round(g * scale);
          out[p + 2] = Math.round(b * scale);
        }
        out[p + 3] = 255;
      }
    } else if (magic === "P5") {
      const bps = maxVal > 255 ? 2 : 1;
      for (let i = 0, p = 0; i < w * h; i++, p += 4) {
        const v = bps === 1 ? bytes[pos++] : (bytes[pos++] << 8) | bytes[pos++];
        const g = Math.round(v * scale);
        out[p] = out[p + 1] = out[p + 2] = g;
        out[p + 3] = 255;
      }
    } else if (magic === "P4") {
      let p = 0;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const bit = (bytes[pos + (x >> 3)] >> (7 - (x & 7))) & 1;
          const v = bit ? 0 : 255;
          out[p] = out[p + 1] = out[p + 2] = v;
          out[p + 3] = 255;
          p += 4;
        }
        pos += Math.ceil(w / 8);
      }
    } else if (magic === "P3") {
      for (let i = 0, p = 0; i < w * h; i++, p += 4) {
        out[p] = Math.round(parseInt(readToken(), 10) * scale);
        out[p + 1] = Math.round(parseInt(readToken(), 10) * scale);
        out[p + 2] = Math.round(parseInt(readToken(), 10) * scale);
        out[p + 3] = 255;
      }
    } else if (magic === "P2") {
      for (let i = 0, p = 0; i < w * h; i++, p += 4) {
        const g = Math.round(parseInt(readToken(), 10) * scale);
        out[p] = out[p + 1] = out[p + 2] = g;
        out[p + 3] = 255;
      }
    } else if (magic === "P1") {
      for (let i = 0, p = 0; i < w * h; i++, p += 4) {
        const v = parseInt(readToken(), 10) ? 0 : 255;
        out[p] = out[p + 1] = out[p + 2] = v;
        out[p + 3] = 255;
      }
    }

    return imageDataToSource(new ImageData(out, w, h));
  };

  // Dekoder bawaan ringan untuk Radiance RGBE (.hdr / .pic) dengan Reinhard tone-mapping
  const decodeHdr = async (file) => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let pos = 0;
    const readLine = () => {
      const start = pos;
      while (pos < bytes.length && bytes[pos] !== 0x0a) pos++;
      const line = new TextDecoder("ascii").decode(bytes.subarray(start, pos)).replace(/\r$/, "");
      pos++;
      return line;
    };

    while (pos < bytes.length) {
      const line = readLine();
      if (line === "") break;
    }
    const resLine = readLine();
    const m = /-Y\s+(\d+)\s+\+X\s+(\d+)/i.exec(resLine) || /\+X\s+(\d+)\s+-Y\s+(\d+)/i.exec(resLine);
    if (!m) throw new Error("Header resolusi HDR tidak didukung");
    const h = parseInt(m[1], 10);
    const w = parseInt(m[2], 10);

    const rgbe = new Uint8Array(w * h * 4);
    const scanline = new Uint8Array(w * 4);

    for (let y = 0; y < h; y++) {
      if (w < 8 || w > 0x7fff || bytes[pos] !== 2 || bytes[pos + 1] !== 2 || (bytes[pos + 2] & 0x80)) {
        // Uncompressed RGBE fallback
        rgbe.set(bytes.subarray(pos, pos + (h - y) * w * 4), y * w * 4);
        break;
      }
      pos += 4;
      for (let ch = 0; ch < 4; ch++) {
        let x = 0;
        while (x < w) {
          const code = bytes[pos++];
          if (code > 128) {
            const count = code - 128;
            const val = bytes[pos++];
            for (let k = 0; k < count; k++) scanline[ch * w + x++] = val;
          } else {
            for (let k = 0; k < code; k++) scanline[ch * w + x++] = bytes[pos++];
          }
        }
      }
      for (let x = 0; x < w; x++) {
        const dst = (y * w + x) * 4;
        rgbe[dst] = scanline[x];
        rgbe[dst + 1] = scanline[w + x];
        rgbe[dst + 2] = scanline[2 * w + x];
        rgbe[dst + 3] = scanline[3 * w + x];
      }
    }

    const out = new Uint8ClampedArray(w * h * 4);
    const invGamma = 1 / 2.2;
    for (let i = 0; i < w * h * 4; i += 4) {
      const e = rgbe[i + 3];
      if (e === 0) {
        out[i + 3] = 255;
        continue;
      }
      const f = Math.pow(2, e - 128 - 8);
      const r = rgbe[i] * f;
      const g = rgbe[i + 1] * f;
      const b = rgbe[i + 2] * f;
      out[i] = Math.round(Math.pow(r / (1 + r), invGamma) * 255);
      out[i + 1] = Math.round(Math.pow(g / (1 + g), invGamma) * 255);
      out[i + 2] = Math.round(Math.pow(b / (1 + b), invGamma) * 255);
      out[i + 3] = 255;
    }
    return imageDataToSource(new ImageData(out, w, h));
  };

  // Dekoder bawaan X11 Bitmap (.xbm)
  const decodeXbm = async (file) => {
    const txt = await file.text();
    const wm = /#define\s+\S+_width\s+(\d+)/i.exec(txt);
    const hm = /#define\s+\S+_height\s+(\d+)/i.exec(txt);
    const dm = /\{([\s\S]+?)\}/.exec(txt);
    if (!wm || !hm || !dm) throw new Error("Format XBM tidak valid");
    const w = parseInt(wm[1], 10);
    const h = parseInt(hm[1], 10);
    const vals = (dm[1].match(/0x[0-9a-f]+|\d+/gi) || []).map((v) => Number(v));
    const out = new Uint8ClampedArray(w * h * 4);
    const rowBytes = Math.ceil(w / 8);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const byte = vals[y * rowBytes + (x >> 3)] || 0;
        const bit = (byte >> (x & 7)) & 1;
        const p = (y * w + x) * 4;
        const c = bit ? 0 : 255;
        out[p] = out[p + 1] = out[p + 2] = c;
        out[p + 3] = 255;
      }
    }
    return imageDataToSource(new ImageData(out, w, h));
  };

  const isPotentiallySupportedFile = (file) => {
    if (!file) return false;
    if (file.type && file.type.startsWith("image/")) return true;
    const ext = getFileExt(file.name);
    if (SUPPORTED_EXTS.has(ext)) return true;
    // Izinkan file tanpa ekstensi/MIME dari clipboard atau drag-drop untuk dicek magic bytes-nya
    return !file.type || file.type === "application/octet-stream";
  };

  const decodeAnyImage = async (file) => {
    const ext = getFileExt(file.name);
    const mime = (file.type || "").toLowerCase();
    const magic = await readMagic(file);
    const magicFmt = detectFormatByMagic(magic);

    // 1. SVG / SVGZ perlu penanganan khusus dimensi
    if (ext === "svgz" || magicFmt === "svgz") {
      return decodeSvgBlob(file, true);
    }
    if (ext === "svg" || mime === "image/svg+xml") {
      return decodeSvgBlob(file, false);
    }

    // 2. Format khusus yang browser umumnya tidak decode secara native
    if (magicFmt === "psd" || ext === "psd" || ext === "psb" || mime.includes("photoshop")) {
      setLoading(true, "Membaca berkas Photoshop (PSD)...");
      return decodePsd(file);
    }
    if (magicFmt === "pnm" || ["ppm", "pgm", "pbm", "pnm"].includes(ext)) {
      return decodePnm(file);
    }
    if (magicFmt === "hdr" || ext === "hdr" || ext === "pic") {
      return decodeHdr(file);
    }
    if (ext === "xbm" || mime === "image/x-xbitmap") {
      return decodeXbm(file);
    }
    if (["tga", "icb", "vda", "vst"].includes(ext) || mime.includes("tga")) {
      setLoading(true, "Membaca berkas TGA...");
      return decodeTga(file);
    }

    // 3. Coba decode native terlebih dahulu (PNG, JPG, WebP, AVIF, GIF, BMP, ICO, dan HEIC/TIFF/JXL di Safari)
    try {
      return await decodeNative(file);
    } catch (nativeErr) {
      // 4. Fallback dekoder WASM/JS bila browser tidak mendukung secara native
      if (magicFmt === "heic" || ["heic", "heif", "hif"].includes(ext) || mime.includes("hei")) {
        setLoading(true, "Mengonversi gambar HEIC/HEIF...");
        return decodeHeic(file);
      }
      if (magicFmt === "tiff" || ["tif", "tiff", "dng"].includes(ext) || mime === "image/tiff") {
        setLoading(true, "Membaca gambar TIFF...");
        return decodeTiff(file);
      }
      if (magicFmt === "jxl" || ext === "jxl" || mime === "image/jxl") {
        setLoading(true, "Mendekode gambar JPEG XL...");
        return decodeJxl(file);
      }
      throw nativeErr;
    }
  };

  /* ---------------------------------------------------------------------------
     Pemuatan Gambar ke Kanvas Kerja
  --------------------------------------------------------------------------- */
  const openFilePicker = () => {
    if (!els.fileInput) return;
    els.fileInput.value = "";
    els.fileInput.click();
  };

  const loadImageFile = async (file) => {
    if (!file) return;
    if (!isPotentiallySupportedFile(file)) {
      showToast("Format berkas tidak didukung. Pilih berkas gambar (PNG, JPG, WebP, HEIC, SVG, PSD, TIFF, dll).");
      return;
    }

    const hadImage = Boolean(state.originalData);
    if (!hadImage) {
      els.dropzone.hidden = true;
      els.viewer.hidden = false;
    }
    setLoading(true, "Membuka gambar...");

    let decoded = null;
    try {
      decoded = await decodeAnyImage(file);

      let w = decoded.width;
      let h = decoded.height;
      if (!w || !h) throw new Error("Dimensi gambar tidak valid");

      const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
      w = Math.max(1, Math.round(w * scale));
      h = Math.max(1, Math.round(h * scale));

      els.originalCanvas.width = w;
      els.originalCanvas.height = h;
      els.resultCanvas.width = w;
      els.resultCanvas.height = h;

      const octx = els.originalCanvas.getContext("2d", { willReadFrequently: true });
      octx.clearRect(0, 0, w, h);
      octx.drawImage(decoded.source, 0, 0, w, h);

      state.originalData = octx.getImageData(0, 0, w, h);
      state.width = w;
      state.height = h;
      state.sobelGrad = null;
      state.rawAiMask = null;
      state.smartBaseMask = null;
      state.smartSavedMask = null;
      state.solidBaseMask = null;
      state.baseMask = null;
      state.workingMask = null;
      state.finalMask = null;
      state.previewBuffer = null;
      state.undoStack = [];
      state.redoStack = [];
      state.edgeShift = 0;
      state.edgeSmooth = 0;
      if (els.edgeShiftRange) els.edgeShiftRange.value = "0";
      if (els.edgeShiftVal) els.edgeShiftVal.textContent = "0";
      if (els.edgeSmoothRange) els.edgeSmoothRange.value = "0";
      if (els.edgeSmoothVal) els.edgeSmoothVal.textContent = "0";
      syncHistoryUi();

      state.fileName = (file.name || "gambar").replace(/\.[^.]+$/, "") || "gambar";
      state.bgColor = detectBorderColor(state.originalData);
      syncColorUi();

      // Kembalikan ke mode Bandingkan saat foto baru dimuat agar animasi reveal terlihat bersih
      setViewMode("compare", false);

      // Tampilkan gambar asli dulu di kanvas hasil sambil menunggu proses
      els.resultCanvas.getContext("2d").putImageData(state.originalData, 0, 0);

      els.dropzone.hidden = true;
      els.viewer.hidden = false;
      els.actionBar.hidden = false;
      els.solidBar.hidden = state.mode !== "solid";
      syncCanvasCursorClasses();
      setSplit(0);

      await processCurrent(true);
    } catch (err) {
      console.error(err);
      if (!hadImage) {
        els.viewer.hidden = true;
        els.dropzone.hidden = false;
      }
      setLoading(false);
      showToast("Gagal membuka gambar. Pastikan berkas gambar tidak rusak atau koneksi tersedia untuk format khusus.");
    } finally {
      decoded?.close?.();
      if (els.fileInput) els.fileInput.value = "";
    }
  };

  /* ---------------------------------------------------------------------------
     PEMROSESAN TEPI PRESISI:
     1. Float32 Bilinear Upsampling + Min-Max Normalization
     2. Edge-Aware Joint-Bilateral + Local F/B Color-Unmixing Matte Refinement
     3. Perapian Tepi (Shrink/Expand Morfologi & Kehalusan Tepi Gaussian)
     4. Foreground Color Decontamination (Anti-Halo)
  --------------------------------------------------------------------------- */
  const extractAndUpsampleTensorMask = async (tensor, w, h, RawImage) => {
    const dims = tensor?.dims || [];
    const tData = tensor?.data;
    if (dims.length >= 2 && tData && tData.length > 0) {
      const mh = dims[dims.length - 2];
      const mw = dims[dims.length - 1];
      if (mh > 1 && mw > 1 && tData.length >= mh * mw) {
        const planeLen = mh * mw;
        let minV = Infinity;
        let maxV = -Infinity;
        for (let i = 0; i < planeLen; i++) {
          const v = tData[i];
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
        const span = maxV - minV;
        const norm = new Float32Array(planeLen);
        if (span > 1e-5) {
          const invSpan = 1 / span;
          for (let i = 0; i < planeLen; i++) {
            norm[i] = (tData[i] - minV) * invSpan;
          }
        } else {
          const fallbackVal = maxV > 0.5 ? 1 : 0;
          norm.fill(fallbackVal);
        }

        // Upsampling bilinear Float32 langsung ke resolusi penuh (w, h) tanpa kuantisasi 8-bit antara
        const out = new Uint8Array(w * h);
        const x0Arr = new Int32Array(w);
        const x1Arr = new Int32Array(w);
        const wxArr = new Float32Array(w);
        const scaleX = mw / w;
        const scaleY = mh / h;

        for (let x = 0; x < w; x++) {
          const gx = (x + 0.5) * scaleX - 0.5;
          const x0 = gx < 0 ? 0 : gx >= mw - 1 ? mw - 1 : gx | 0;
          const x1 = x0 < mw - 1 ? x0 + 1 : x0;
          x0Arr[x] = x0;
          x1Arr[x] = x1;
          wxArr[x] = gx < 0 ? 0 : gx >= mw - 1 ? 0 : gx - x0;
        }

        for (let y = 0; y < h; y++) {
          const gy = (y + 0.5) * scaleY - 0.5;
          const y0 = gy < 0 ? 0 : gy >= mh - 1 ? mh - 1 : gy | 0;
          const y1 = y0 < mh - 1 ? y0 + 1 : y0;
          const wy = gy < 0 ? 0 : gy >= mh - 1 ? 0 : gy - y0;
          const wy0 = 1 - wy;
          const row0 = y0 * mw;
          const row1 = y1 * mw;
          const dstRow = y * w;

          for (let x = 0; x < w; x++) {
            const c0 = x0Arr[x];
            const c1 = x1Arr[x];
            const wx = wxArr[x];
            const wx0 = 1 - wx;
            const v0 = norm[row0 + c0] * wx0 + norm[row0 + c1] * wx;
            const v1 = norm[row1 + c0] * wx0 + norm[row1 + c1] * wx;
            const val = (v0 * wy0 + v1 * wy) * 255;
            out[dstRow + x] = val <= 0 ? 0 : val >= 255 ? 255 : (val + 0.5) | 0;
          }
        }
        return out;
      }
    }

    const maskImg = await RawImage.fromTensor(tensor.mul(255).to("uint8")).resize(w, h);
    return new Uint8Array(maskImg.data);
  };

  const dilateBinaryMask = (src, w, h, radius) => {
    const total = w * h;
    const tmp = new Uint8Array(total);
    const dst = new Uint8Array(total);

    // Dilasi horizontal O(1) per piksel
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let count = 0;
      for (let x = 0; x <= Math.min(w - 1, radius); x++) {
        count += src[row + x];
      }
      for (let x = 0; x < w; x++) {
        tmp[row + x] = count > 0 ? 1 : 0;
        const addIdx = x + radius + 1;
        const remIdx = x - radius;
        if (addIdx < w) count += src[row + addIdx];
        if (remIdx >= 0) count -= src[row + remIdx];
      }
    }

    // Dilasi vertikal O(1) per piksel
    for (let x = 0; x < w; x++) {
      let count = 0;
      for (let y = 0; y <= Math.min(h - 1, radius); y++) {
        count += tmp[y * w + x];
      }
      for (let y = 0; y < h; y++) {
        dst[y * w + x] = count > 0 ? 1 : 0;
        const addY = y + radius + 1;
        const remY = y - radius;
        if (addY < h) count += tmp[addY * w + x];
        if (remY >= 0) count -= tmp[remY * w + x];
      }
    }
    return dst;
  };

  const refineAlphaEdgeAware = (rawAlpha, rgba, w, h) => {
    const total = w * h;
    const edgeSeed = new Uint8Array(total);

    // Tandai zona transisi (4 < alpha < 251 atau loncatan antar-tetangga > 20)
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const i = row + x;
        const a = rawAlpha[i];
        if (a > 4 && a < 251) {
          edgeSeed[i] = 1;
          continue;
        }
        if (x < w - 1) {
          const diffR = a - rawAlpha[i + 1];
          if (diffR > 20 || diffR < -20) {
            edgeSeed[i] = 1;
            edgeSeed[i + 1] = 1;
          }
        }
        if (y < h - 1) {
          const diffD = a - rawAlpha[i + w];
          if (diffD > 20 || diffD < -20) {
            edgeSeed[i] = 1;
            edgeSeed[i + w] = 1;
          }
        }
      }
    }

    // Perluas pita transisi 4px agar tepi hasil upsampling 1024px menempel tajam ke kontur RGB asli
    const band = dilateBinaryMask(edgeSeed, w, h, 4);
    let bandCount = 0;
    for (let i = 0; i < total; i++) bandCount += band[i];

    const srcAlpha = new Uint8Array(rawAlpha);
    if (bandCount === 0) {
      for (let i = 0, p = 3; i < total; i++, p += 4) {
        if (rgba[p] < srcAlpha[i]) srcAlpha[i] = rgba[p];
      }
      return srcAlpha;
    }

    const boundaryIdx = new Int32Array(bandCount);
    let ptr = 0;
    for (let i = 0; i < total; i++) {
      if (band[i]) boundaryIdx[ptr++] = i;
    }

    let cur = srcAlpha;
    let next = new Uint8Array(cur);

    // 2 Iterasi Joint-Bilateral + Estimasi Warna Foreground/Background Lokal
    for (let pass = 0; pass < 2; pass++) {
      if (pass > 0) next.set(cur);

      for (let b = 0; b < bandCount; b++) {
        const idx = boundaryIdx[b];
        const y = (idx / w) | 0;
        const x = idx - y * w;
        const p4 = idx << 2;
        const cr = rgba[p4];
        const cg = rgba[p4 + 1];
        const cb = rgba[p4 + 2];

        let sumA = 0;
        let sumW = 0;
        let fgR = 0, fgG = 0, fgB = 0, fgW = 0;
        let bgR = 0, bgG = 0, bgB = 0, bgW = 0;

        for (let k = 0; k < BILAT_N; k++) {
          const nx = x + BILAT_DX[k];
          const ny = y + BILAT_DY[k];
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;

          const nIdx = ny * w + nx;
          const np4 = nIdx << 2;
          const nr = rgba[np4];
          const ng = rgba[np4 + 1];
          const nb = rgba[np4 + 2];
          const dr = nr - cr;
          const dg = ng - cg;
          const db = nb - cb;
          const d2 = (2 * dr * dr + 4 * dg * dg + 3 * db * db) >> 2;

          const sw = BILAT_SW[k];
          const cw = BILAT_COLOR_LUT[d2];
          const wJoint = sw * (cw + 0.0005);
          const na = cur[nIdx];

          sumA += na * wJoint;
          sumW += wJoint;

          if (na >= 224) {
            const wf = sw * (0.35 + cw * 0.65);
            fgR += nr * wf;
            fgG += ng * wf;
            fgB += nb * wf;
            fgW += wf;
          } else if (na <= 30) {
            const wb = sw * (0.35 + cw * 0.65);
            bgR += nr * wb;
            bgG += ng * wb;
            bgB += nb * wb;
            bgW += wb;
          }
        }

        let refined = sumW > 0 ? sumA / sumW : cur[idx];

        // Model pencampuran warna lokal I = a*F + (1-a)*B untuk helai rambut & pinggiran tajam
        if (fgW > 0.32 && bgW > 0.32) {
          const invFg = 1 / fgW;
          const invBg = 1 / bgW;
          const fr = fgR * invFg;
          const fg = fgG * invFg;
          const fb = fgB * invFg;
          const br = bgR * invBg;
          const bgc = bgG * invBg;
          const bb = bgB * invBg;

          const vx = fr - br;
          const vy = fg - bgc;
          const vz = fb - bb;
          const fbLenSq = 2 * vx * vx + 4 * vy * vy + 3 * vz * vz;

          if (fbLenSq > 950) {
            let proj = (2 * (cr - br) * vx + 4 * (cg - bgc) * vy + 3 * (cb - bb) * vz) / fbLenSq;
            if (proj < 0) proj = 0;
            else if (proj > 1) proj = 1;

            const mr = br + vx * proj;
            const mg = bgc + vy * proj;
            const mb = bb + vz * proj;
            const er = cr - mr;
            const eg = cg - mg;
            const eb = cb - mb;
            const errSq = (er * er + eg * eg + eb * eb) * 0.3333;

            const sepConf = fbLenSq > 4800 ? 1 : (fbLenSq - 950) / 3850;
            const fitConf = 1 / (1 + errSq * 0.0036);
            const blend = 0.52 * sepConf * fitConf;
            refined = refined * (1 - blend) + proj * 255 * blend;

            // Penajaman lembut pada batas objek padat ber-kontras tinggi tanpa merusak rambut halus
            if (pass === 1 && fbLenSq > 3200 && errSq < 180) {
              if (refined > 246) refined = 255;
              else if (refined < 9) refined = 0;
            }
          }
        }

        next[idx] = refined <= 0 ? 0 : refined >= 255 ? 255 : (refined + 0.5) | 0;
      }

      const swap = cur;
      cur = next;
      next = swap;
    }

    // Hormati kanal alpha asli bila berkas sumber memang sudah transparan sebagian
    for (let i = 0, p = 3; i < total; i++, p += 4) {
      if (rgba[p] < cur[i]) cur[i] = rgba[p];
    }
    return cur;
  };

  // Morfologi grayscale terpisah 1D (erosi untuk shift < 0, dilasi untuk shift > 0) + penghalusan tepi
  const applyEdgeRefinement = (mask, w, h, shift, smooth) => {
    if (!mask) return null;
    const total = w * h;
    let cur = new Uint8Array(mask);

    if (shift !== 0) {
      const r = Math.abs(shift);
      const isDilate = shift > 0;
      const tmp = new Uint8Array(total);

      // Pass Horizontal
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const x0 = x - r < 0 ? 0 : x - r;
          const x1 = x + r >= w ? w - 1 : x + r;
          let best = cur[row + x0];
          if (isDilate) {
            for (let k = x0 + 1; k <= x1; k++) {
              const v = cur[row + k];
              if (v > best) best = v;
            }
          } else {
            for (let k = x0 + 1; k <= x1; k++) {
              const v = cur[row + k];
              if (v < best) best = v;
            }
          }
          tmp[row + x] = best;
        }
      }

      // Pass Vertikal
      for (let y = 0; y < h; y++) {
        const y0 = y - r < 0 ? 0 : y - r;
        const y1 = y + r >= h ? h - 1 : y + r;
        const dstRow = y * w;
        for (let x = 0; x < w; x++) {
          let best = tmp[y0 * w + x];
          if (isDilate) {
            for (let k = y0 + 1; k <= y1; k++) {
              const v = tmp[k * w + x];
              if (v > best) best = v;
            }
          } else {
            for (let k = y0 + 1; k <= y1; k++) {
              const v = tmp[k * w + x];
              if (v < best) best = v;
            }
          }
          cur[dstRow + x] = best;
        }
      }
    }

    if (smooth > 0) {
      const tmp = new Uint8Array(total);
      for (let s = 0; s < smooth; s++) {
        // Binomial [1, 2, 1] / 4 Horizontal
        for (let y = 0; y < h; y++) {
          const row = y * w;
          tmp[row] = (cur[row] * 3 + cur[row + (w > 1 ? 1 : 0)] + 2) >> 2;
          for (let x = 1; x < w - 1; x++) {
            const i = row + x;
            tmp[i] = (cur[i - 1] + (cur[i] << 1) + cur[i + 1] + 2) >> 2;
          }
          if (w > 1) {
            tmp[row + w - 1] = (cur[row + w - 1] * 3 + cur[row + w - 2] + 2) >> 2;
          }
        }
        // Binomial [1, 2, 1] / 4 Vertikal
        for (let x = 0; x < w; x++) {
          cur[x] = (tmp[x] * 3 + tmp[h > 1 ? w + x : x] + 2) >> 2;
        }
        for (let y = 1; y < h - 1; y++) {
          const row = y * w;
          for (let x = 0; x < w; x++) {
            const i = row + x;
            cur[i] = (tmp[i - w] + (tmp[i] << 1) + tmp[i + w] + 2) >> 2;
          }
        }
        if (h > 1) {
          const last = (h - 1) * w;
          for (let x = 0; x < w; x++) {
            cur[last + x] = (tmp[last + x] * 3 + tmp[last - w + x] + 2) >> 2;
          }
        }
      }
    }

    // Pastikan alpha sumber asli tidak dilampaui
    if (state.originalData) {
      const rgba = state.originalData.data;
      for (let i = 0, p = 3; i < total; i++, p += 4) {
        if (rgba[p] < cur[i]) cur[i] = rgba[p];
      }
    }
    return cur;
  };

  // Estimasi warna latar lokal & unmixing warna tepi semi-transparan (0 < alpha < 245) agar bebas halo
  const unmixPixelColor = (idx, x, y, a, src, mask, w, h, fallbackBg) => {
    const p = idx << 2;
    const r = src[p];
    const g = src[p + 1];
    const b = src[p + 2];
    if (a <= 0 || a >= 245) return [r, g, b];

    let sumBr = 0;
    let sumBg = 0;
    let sumBb = 0;
    let sumW = 0;

    for (let k = 0; k < RING_N; k++) {
      const nx = x + RING_DX[k];
      const ny = y + RING_DY[k];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nIdx = ny * w + nx;
      const na = mask[nIdx];
      if (na < 16) {
        const wt = (16 - na) * RING_W[k];
        const np = nIdx << 2;
        sumBr += src[np] * wt;
        sumBg += src[np + 1] * wt;
        sumBb += src[np + 2] * wt;
        sumW += wt;
      }
    }

    let br, bg, bb;
    if (sumW > 0) {
      const inv = 1 / sumW;
      br = sumBr * inv;
      bg = sumBg * inv;
      bb = sumBb * inv;
    } else if (fallbackBg) {
      br = fallbackBg[0];
      bg = fallbackBg[1];
      bb = fallbackBg[2];
    } else {
      return [r, g, b];
    }

    const aNorm = a / 255;
    const kEff = aNorm < 0.18 ? 0.18 : aNorm;
    const oneMinusK = 1 - kEff;
    const invK = 1 / kEff;
    const strength = (1 - aNorm) * 0.92;

    const shiftR = Math.max(-92, Math.min(92, ((r - br * oneMinusK) * invK - r) * strength));
    const shiftG = Math.max(-92, Math.min(92, ((g - bg * oneMinusK) * invK - g) * strength));
    const shiftB = Math.max(-92, Math.min(92, ((b - bb * oneMinusK) * invK - b) * strength));

    return [
      Math.max(0, Math.min(255, (r + shiftR + 0.5) | 0)),
      Math.max(0, Math.min(255, (g + shiftG + 0.5) | 0)),
      Math.max(0, Math.min(255, (b + shiftB + 0.5) | 0)),
    ];
  };

  /* ---------------------------------------------------------------------------
     PERENDER PRATINJAU KANVAS & EKSPOR PNG TRANSPARAN BERSIH
  --------------------------------------------------------------------------- */
  const renderPreviewRegion = (x0, y0, x1, y1, maskSource, drawContour = false) => {
    if (!state.originalData || !maskSource) return;
    const w = state.width;
    const h = state.height;
    if (!state.previewBuffer || state.previewBuffer.width !== w || state.previewBuffer.height !== h) {
      state.previewBuffer = new ImageData(w, h);
    }

    const bx0 = Math.max(0, x0 | 0);
    const by0 = Math.max(0, y0 | 0);
    const bx1 = Math.min(w - 1, x1 | 0);
    const by1 = Math.min(h - 1, y1 | 0);
    if (bx0 > bx1 || by0 > by1) return;

    const src = state.originalData.data;
    const dst = state.previewBuffer.data;
    const previewType = state.viewMode === "edit" ? state.maskPreview : "transparent";
    const doDecontam = state.decontaminate;
    const fallbackBg = state.mode === "solid" ? state.bgColor : null;

    for (let y = by0; y <= by1; y++) {
      const row = y * w;
      for (let x = bx0; x <= bx1; x++) {
        const i = row + x;
        const p = i << 2;
        const origA = src[p + 3];
        const a = origA < maskSource[i] ? origA : maskSource[i];

        let fr = src[p];
        let fg = src[p + 1];
        let fb = src[p + 2];

        if (doDecontam && a > 0 && a < 245) {
          const clean = unmixPixelColor(i, x, y, a, src, maskSource, w, h, fallbackBg);
          fr = clean[0];
          fg = clean[1];
          fb = clean[2];
        }

        if (previewType === "transparent") {
          dst[p] = fr;
          dst[p + 1] = fg;
          dst[p + 2] = fb;
          dst[p + 3] = a;
        } else if (previewType === "white") {
          const k = a / 255;
          const ik = 1 - k;
          dst[p] = (fr * k + 255 * ik + 0.5) | 0;
          dst[p + 1] = (fg * k + 255 * ik + 0.5) | 0;
          dst[p + 2] = (fb * k + 255 * ik + 0.5) | 0;
          dst[p + 3] = 255;
        } else if (previewType === "dark") {
          const k = a / 255;
          const ik = 1 - k;
          dst[p] = (fr * k + 11 * ik + 0.5) | 0;
          dst[p + 1] = (fg * k + 19 * ik + 0.5) | 0;
          dst[p + 2] = (fb * k + 26 * ik + 0.5) | 0;
          dst[p + 3] = 255;
        } else {
          // "ruby" — Overlay Merah: objek dipertahankan tampil kontras penuh, bagian terhapus tampak bayangan merah transparan
          const or = src[p];
          const og = src[p + 1];
          const ob = src[p + 2];
          const luma = or * 0.299 + og * 0.587 + ob * 0.114;
          const mixR = (or * 0.42 + luma * 0.58) * 0.44 + 226 * 0.56;
          const mixG = (og * 0.42 + luma * 0.58) * 0.32 + 32 * 0.42;
          const mixB = (ob * 0.42 + luma * 0.58) * 0.38 + 84 * 0.5;

          const k = a / 255;
          const ik = 1 - k;
          let outR = fr * k + mixR * ik;
          let outG = fg * k + mixG * ik;
          let outB = fb * k + mixB * ik;

          // Garis kontur tipis bercahaya pada batas subjek agar jelas walau foto berwarna merah
          if (drawContour && a >= 96) {
            const onBorder =
              (x > 0 && maskSource[i - 1] < 96) ||
              (x < w - 1 && maskSource[i + 1] < 96) ||
              (y > 0 && maskSource[i - w] < 96) ||
              (y < h - 1 && maskSource[i + w] < 96);
            if (onBorder) {
              outR = outR * 0.48 + 135 * 0.52;
              outG = outG * 0.48 + 248 * 0.52;
              outB = outB * 0.48 + 255 * 0.52;
            }
          }

          dst[p] = (outR + 0.5) | 0;
          dst[p + 1] = (outG + 0.5) | 0;
          dst[p + 2] = (outB + 0.5) | 0;
          dst[p + 3] = 255;
        }
      }
    }

    const ctx = els.resultCanvas.getContext("2d");
    ctx.putImageData(state.previewBuffer, 0, 0, bx0, by0, bx1 - bx0 + 1, by1 - by0 + 1);
  };

  const rebuildFinalAndRender = () => {
    if (!state.originalData || !state.workingMask) return;
    state.finalMask = applyEdgeRefinement(
      state.workingMask,
      state.width,
      state.height,
      state.edgeShift,
      state.edgeSmooth
    );
    renderPreviewRegion(0, 0, state.width - 1, state.height - 1, state.finalMask, true);
  };

  // Membangun kanvas PNG transparan murni 100% (bebas overlay merah/putih/gelap) untuk Unduh PNG
  const buildCleanExportCanvas = () => {
    const w = state.width;
    const h = state.height;
    const mask =
      state.finalMask ||
      applyEdgeRefinement(state.workingMask, w, h, state.edgeShift, state.edgeSmooth);
    const src = state.originalData.data;
    const outImg = new ImageData(w, h);
    const dst = outImg.data;
    const doDecontam = state.decontaminate;
    const fallbackBg = state.mode === "solid" ? state.bgColor : null;

    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const i = row + x;
        const p = i << 2;
        const origA = src[p + 3];
        const a = origA < mask[i] ? origA : mask[i];
        if (a === 0) {
          dst[p + 3] = 0;
          continue;
        }
        if (doDecontam && a < 245) {
          const clean = unmixPixelColor(i, x, y, a, src, mask, w, h, fallbackBg);
          dst[p] = clean[0];
          dst[p + 1] = clean[1];
          dst[p + 2] = clean[2];
        } else {
          dst[p] = src[p];
          dst[p + 1] = src[p + 1];
          dst[p + 2] = src[p + 2];
        }
        dst[p + 3] = a;
      }
    }

    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    c.getContext("2d").putImageData(outImg, 0, 0);
    return c;
  };

  /* ---------------------------------------------------------------------------
     MODE 1 — HAPUS CERDAS (AI RMBG-1.4 + Fallback MODNet via Transformers.js)
  --------------------------------------------------------------------------- */
  let aiPromise = null;

  const loadModelPair = async (tf, modelId, progress) => {
    const { AutoModel, AutoProcessor } = tf;
    const preferLowRam = root.dataset.ringan === "ya";
    const dtypes = preferLowRam ? ["q8", "fp16"] : ["fp16", "q8"];

    let model = null;
    let lastErr = null;
    for (const dtype of dtypes) {
      try {
        model = await AutoModel.from_pretrained(modelId, {
          config: { model_type: "custom" },
          dtype,
          device: "wasm",
          progress_callback: progress,
        });
        break;
      } catch (err) {
        lastErr = err;
        console.warn(`Gagal memuat ${modelId} (${dtype}), mencoba presisi alternatif...`, err);
      }
    }
    if (!model) throw lastErr || new Error("Gagal menyiapkan model AI");

    const processor = await AutoProcessor.from_pretrained(modelId, {
      config: {
        do_normalize: true,
        do_pad: false,
        do_rescale: true,
        do_resize: true,
        image_mean: [0.5, 0.5, 0.5],
        feature_extractor_type: "ImageFeatureExtractor",
        image_std: [1, 1, 1],
        resample: 2,
        rescale_factor: 0.00392156862745098,
        size: { width: 1024, height: 1024 },
      },
    });
    return { model, processor };
  };

  const loadAi = () => {
    if (aiPromise) return aiPromise;
    aiPromise = (async () => {
      if (window.location.protocol === "file:") {
        throw new Error("FILE_PROTOCOL");
      }

      const tf = await import(TRANSFORMERS_URL);
      const { RawImage, env } = tf;
      env.allowLocalModels = false;

      const progress = (p) => {
        if (p.status === "progress" && p.file?.endsWith(".onnx")) {
          els.loadingText.textContent = `Mengunduh model cerdas... ${Math.round(p.progress || 0)}% (sekali saja)`;
        }
      };

      try {
        const pair = await loadModelPair(tf, MODEL_ID, progress);
        return { ...pair, RawImage };
      } catch (primaryErr) {
        console.warn("Model utama gagal dimuat, beralih ke model cadangan:", primaryErr);
        els.loadingText.textContent = "Memuat model cerdas cadangan...";
        const pair = await loadModelPair(tf, FALLBACK_MODEL_ID, progress);
        return { ...pair, RawImage };
      }
    })().catch((err) => {
      aiPromise = null;
      throw err;
    });
    return aiPromise;
  };

  const runSmart = async (jobId) => {
    if (!state.smartBaseMask) {
      setLoading(true, "Menyiapkan model cerdas...");
      const { model, processor, RawImage } = await loadAi();
      if (jobId !== state.jobId) return false;

      setLoading(true, "Memisahkan subjek & merapikan kontur tepi...");
      await new Promise((r) => setTimeout(r, 30));

      const { width: w, height: h, data } = state.originalData;
      const image = new RawImage(new Uint8ClampedArray(data), w, h, 4).rgb();
      const { pixel_values } = await processor(image);
      const { output } = await model({ input: pixel_values });
      if (jobId !== state.jobId) return false;

      const rawMask = await extractAndUpsampleTensorMask(output[0], w, h, RawImage);
      if (jobId !== state.jobId) return false;

      state.rawAiMask = rawMask;
      state.smartBaseMask = refineAlphaEdgeAware(rawMask, data, w, h);
      state.smartSavedMask = new Uint8Array(state.smartBaseMask);
    }

    state.baseMask = state.smartBaseMask;
    state.workingMask = new Uint8Array(state.smartSavedMask || state.smartBaseMask);
    state.undoStack = [];
    state.redoStack = [];
    syncHistoryUi();
    rebuildFinalAndRender();
    return true;
  };

  /* ---------------------------------------------------------------------------
     MODE 2 — LATAR WARNA POLOS (Flood-Fill dari Tepi + Masker Terpadu)
  --------------------------------------------------------------------------- */
  const detectBorderColor = ({ data, width: w, height: h }) => {
    const buckets = new Map();
    const sample = (x, y) => {
      const i = (y * w + x) * 4;
      if (data[i + 3] < 128) return;
      const key = ((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3);
      const b = buckets.get(key) || { n: 0, r: 0, g: 0, b: 0 };
      b.n++;
      b.r += data[i];
      b.g += data[i + 1];
      b.b += data[i + 2];
      buckets.set(key, b);
    };
    const stepX = Math.max(1, Math.floor(w / 400));
    const stepY = Math.max(1, Math.floor(h / 400));
    for (let x = 0; x < w; x += stepX) {
      sample(x, 0);
      sample(x, h - 1);
    }
    for (let y = 0; y < h; y += stepY) {
      sample(0, y);
      sample(w - 1, y);
    }
    let best = null;
    buckets.forEach((b) => {
      if (!best || b.n > best.n) best = b;
    });
    if (!best) return [255, 255, 255];
    return [best.r / best.n, best.g / best.n, best.b / best.n].map(Math.round);
  };

  const runSolid = () => {
    const { data, width: w, height: h } = state.originalData;
    const [br, bg, bb] = state.bgColor;
    const total = w * h;

    const tol = state.tolerance * 2.6;
    const soft = Math.max(10, tol * 0.45);
    const limit = tol + soft;
    const limitSq = limit * limit;

    const dist = new Float32Array(total);
    for (let i = 0, p = 0; i < total; i++, p += 4) {
      const dr = data[p] - br;
      const dg = data[p + 1] - bg;
      const db = data[p + 2] - bb;
      const d2 = dr * dr + dg * dg + db * db;
      dist[i] = d2 > limitSq ? -1 : Math.sqrt(d2);
    }

    const visited = new Uint8Array(total);
    const stack = new Int32Array(total);
    let sp = 0;
    const push = (i) => {
      if (!visited[i] && dist[i] >= 0) {
        visited[i] = 1;
        stack[sp++] = i;
      }
    };
    for (let x = 0; x < w; x++) {
      push(x);
      push((h - 1) * w + x);
    }
    for (let y = 0; y < h; y++) {
      push(y * w);
      push(y * w + w - 1);
    }
    while (sp > 0) {
      const i = stack[--sp];
      const x = i % w;
      if (x > 0) push(i - 1);
      if (x < w - 1) push(i + 1);
      if (i >= w) push(i - w);
      if (i < total - w) push(i + w);
    }

    const mask = new Uint8Array(total);
    for (let i = 0, p = 3; i < total; i++, p += 4) {
      const origA = data[p];
      if (!visited[i]) {
        mask[i] = origA;
        continue;
      }
      const d = dist[i];
      const a = d <= tol ? 0 : Math.round(((d - tol) / soft) * 255);
      mask[i] = origA < a ? origA : a;
    }

    state.solidBaseMask = mask;
    state.baseMask = mask;
    state.workingMask = new Uint8Array(mask);
    state.undoStack = [];
    state.redoStack = [];
    syncHistoryUi();
    rebuildFinalAndRender();
    return true;
  };

  /* ---------------------------------------------------------------------------
     EDITOR MASKER & PILIH SUBJEK INTERAKTIF:
     a) Pilih Cepat / Tongkat Subjek (Edge-Aware Color & Sobel Region Grow + Island Snap)
     b) Kuas Masker Presisi (Interpolasi Kontinu + Tepi Cerdas RGB Edge-Snap)
     c) Riwayat Undo / Redo (15 Langkah) & Reset
  --------------------------------------------------------------------------- */
  const syncHistoryUi = () => {
    if (els.undoMaskBtn) els.undoMaskBtn.disabled = state.undoStack.length === 0;
    if (els.redoMaskBtn) els.redoMaskBtn.disabled = state.redoStack.length === 0;
    if (els.resetMaskLabel) {
      els.resetMaskLabel.textContent = state.mode === "smart" ? "Reset AI" : "Reset Awal";
    }
  };

  const commitWorkingMaskSnapshot = (prevSnapshot) => {
    if (!prevSnapshot || !state.workingMask) return;
    let changed = false;
    for (let i = 0; i < prevSnapshot.length; i++) {
      if (prevSnapshot[i] !== state.workingMask[i]) {
        changed = true;
        break;
      }
    }
    if (!changed) return;

    state.undoStack.push(prevSnapshot);
    if (state.undoStack.length > MAX_HISTORY) state.undoStack.shift();
    state.redoStack = [];
    if (state.mode === "smart") {
      state.smartSavedMask = new Uint8Array(state.workingMask);
    }
    syncHistoryUi();
  };

  const performUndo = () => {
    if (!state.undoStack.length || !state.workingMask || state.busy) return;
    state.redoStack.push(new Uint8Array(state.workingMask));
    state.workingMask = state.undoStack.pop();
    if (state.mode === "smart") state.smartSavedMask = new Uint8Array(state.workingMask);
    syncHistoryUi();
    rebuildFinalAndRender();
  };

  const performRedo = () => {
    if (!state.redoStack.length || !state.workingMask || state.busy) return;
    state.undoStack.push(new Uint8Array(state.workingMask));
    state.workingMask = state.redoStack.pop();
    if (state.mode === "smart") state.smartSavedMask = new Uint8Array(state.workingMask);
    syncHistoryUi();
    rebuildFinalAndRender();
  };

  const performResetMask = () => {
    if (!state.baseMask || !state.workingMask || state.busy) return;
    const prev = new Uint8Array(state.workingMask);
    state.workingMask = new Uint8Array(state.baseMask);
    state.edgeShift = 0;
    state.edgeSmooth = 0;
    if (els.edgeShiftRange) els.edgeShiftRange.value = "0";
    if (els.edgeShiftVal) els.edgeShiftVal.textContent = "0";
    if (els.edgeSmoothRange) els.edgeSmoothRange.value = "0";
    if (els.edgeSmoothVal) els.edgeSmoothVal.textContent = "0";
    commitWorkingMaskSnapshot(prev);
    if (state.mode === "smart") state.smartSavedMask = new Uint8Array(state.workingMask);
    rebuildFinalAndRender();
    showToast("Masker dikembalikan ke hasil deteksi awal");
  };

  const ensureSobelGradient = () => {
    if (state.sobelGrad && state.sobelGrad.length === state.width * state.height) {
      return state.sobelGrad;
    }
    const w = state.width;
    const h = state.height;
    const total = w * h;
    const src = state.originalData.data;
    const luma = new Float32Array(total);
    for (let i = 0, p = 0; i < total; i++, p += 4) {
      luma[i] = src[p] * 0.299 + src[p + 1] * 0.587 + src[p + 2] * 0.114;
    }

    const grad = new Uint8Array(total);
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const i = row + x;
        const tl = luma[i - w - 1], tc = luma[i - w], tr = luma[i - w + 1];
        const ml = luma[i - 1], mr = luma[i + 1];
        const bl = luma[i + w - 1], bc = luma[i + w], br = luma[i + w + 1];

        const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
        const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
        const mag = ((gx < 0 ? -gx : gx) + (gy < 0 ? -gy : gy)) * 0.27;
        grad[i] = mag >= 255 ? 255 : mag | 0;
      }
    }
    state.sobelGrad = grad;
    return grad;
  };

  const applySmartRegionSelect = (seedX, seedY, effectivePolarity) => {
    if (!state.originalData || !state.workingMask || state.busy) return;
    const w = state.width;
    const h = state.height;
    if (seedX < 0 || seedY < 0 || seedX >= w || seedY >= h) return;

    const total = w * h;
    const src = state.originalData.data;
    const grad = ensureSobelGradient();
    const seedIdx = seedY * w + seedX;
    const isKeep = effectivePolarity === "keep";

    // Ambil rata-rata warna benih 3x3 di sekitar titik klik agar tahan bintik noise
    let sr = 0, sg = 0, sb = 0, sc = 0;
    for (let dy = -1; dy <= 1; dy++) {
      const ny = seedY + dy;
      if (ny < 0 || ny >= h) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const nx = seedX + dx;
        if (nx < 0 || nx >= w) continue;
        const p = (ny * w + nx) << 2;
        sr += src[p];
        sg += src[p + 1];
        sb += src[p + 2];
        sc++;
      }
    }
    sr /= sc;
    sg /= sc;
    sb /= sc;
    const seedGrad = grad[seedIdx];

    const tol = state.selectTolerance; // 10 .. 70
    const prevSnapshot = new Uint8Array(state.workingMask);

    // Deteksi khusus saat mode Hapus (-): bila pengguna mengeklik pulau sisa latar yang terpisah kecil/menengah
    if (!isKeep && state.workingMask[seedIdx] >= 20) {
      const maxIslandArea = Math.min(260000, Math.round(total * (0.008 + Math.pow(tol / 70, 2) * 0.14)));
      let totalKeptSample = 0;
      const sampleStep = Math.max(1, (total / 12000) | 0);
      for (let i = 0; i < total; i += sampleStep) {
        if (state.workingMask[i] >= 80) totalKeptSample += sampleStep;
      }

      const islandVis = new Uint8Array(total);
      const islandQueue = new Int32Array(Math.min(total, maxIslandArea + 8));
      let qHead = 0;
      let qTail = 0;
      islandVis[seedIdx] = 1;
      islandQueue[qTail++] = seedIdx;
      let overflowed = false;

      while (qHead < qTail) {
        const cur = islandQueue[qHead++];
        const cy = (cur / w) | 0;
        const cx = cur - cy * w;
        const nbs = [
          cx > 0 ? cur - 1 : -1,
          cx < w - 1 ? cur + 1 : -1,
          cy > 0 ? cur - w : -1,
          cy < h - 1 ? cur + w : -1,
        ];
        for (let k = 0; k < 4; k++) {
          const nb = nbs[k];
          if (nb >= 0 && !islandVis[nb] && state.workingMask[nb] >= 14) {
            if (qTail >= maxIslandArea) {
              overflowed = true;
              break;
            }
            islandVis[nb] = 1;
            islandQueue[qTail++] = nb;
          }
        }
        if (overflowed) break;
      }

      // Jika pulau terisolasi dan ada subjek utama lain yang jauh lebih besar, bersihkan tuntas pulau tersebut
      if (!overflowed && qTail > 0 && totalKeptSample > qTail * 1.65) {
        for (let k = 0; k < qTail; k++) {
          const idx = islandQueue[k];
          const iy = (idx / w) | 0;
          const ix = idx - iy * w;
          for (let dy = -2; dy <= 2; dy++) {
            const ny = iy + dy;
            if (ny < 0 || ny >= h) continue;
            for (let dx = -2; dx <= 2; dx++) {
              const nx = ix + dx;
              if (nx < 0 || nx >= w) continue;
              const nIdx = ny * w + nx;
              if (islandVis[nIdx] || state.workingMask[nIdx] < 120) {
                state.workingMask[nIdx] = 0;
              }
            }
          }
        }
        commitWorkingMaskSnapshot(prevSnapshot);
        rebuildFinalAndRender();
        showToast("Objek terpisah berhasil dihapus");
        return;
      }
    }

    // Edge-Aware Color & Sobel-Gradient Bounded Region Grow
    const maxSeedDist = 14 + tol * 1.68;
    const maxStepDist = 7.5 + tol * 0.6;
    const edgeGate = Math.min(250, 28 + seedGrad * 0.45 + tol * 1.9);
    const diag = Math.hypot(w, h);
    const maxRadius = Math.max(24, Math.round(diag * (0.08 + (tol / 70) * 0.56)));
    const maxRadiusSq = maxRadius * maxRadius;
    const hasAiSalience = isKeep && state.rawAiMask && state.rawAiMask[seedIdx] >= 28;

    const visited = new Uint8Array(total);
    const selected = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    visited[seedIdx] = 1;
    selected[seedIdx] = 1;
    queue[tail++] = seedIdx;

    let minX = seedX, maxX = seedX, minY = seedY, maxY = seedY;

    while (head < tail) {
      const cur = queue[head++];
      const cy = (cur / w) | 0;
      const cx = cur - cy * w;

      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;

      const cp = cur << 2;
      const cr = src[cp];
      const cg = src[cp + 1];
      const cb = src[cp + 2];

      for (let dir = 0; dir < 4; dir++) {
        let nx = cx;
        let ny = cy;
        if (dir === 0) nx--;
        else if (dir === 1) nx++;
        else if (dir === 2) ny--;
        else ny++;

        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const nb = ny * w + nx;
        if (visited[nb]) continue;
        visited[nb] = 1;

        const dxSeed = nx - seedX;
        const dySeed = ny - seedY;
        const r2Seed = dxSeed * dxSeed + dySeed * dySeed;
        if (r2Seed > maxRadiusSq) continue;

        const np = nb << 2;
        const nr = src[np];
        const ng = src[np + 1];
        const nbb = src[np + 2];

        // Selalu sertakan inti 2px di sekitar titik klik agar klik tepat di tepi tetap responsif
        if (r2Seed <= 4) {
          selected[nb] = 1;
          queue[tail++] = nb;
          continue;
        }

        const gVal = grad[nb];
        if (gVal > edgeGate) continue;

        const drS = nr - sr, dgS = ng - sg, dbS = nbb - sb;
        let dSeed = Math.sqrt((2 * drS * drS + 4 * dgS * dgS + 3 * dbS * dbS) * 0.1111);

        const drL = nr - cr, dgL = ng - cg, dbL = nbb - cb;
        const dStep = Math.sqrt((2 * drL * drL + 4 * dgL * dgL + 3 * dbL * dbL) * 0.1111);
        if (dStep > maxStepDist) continue;

        // Bonus koherensi bila AI mendeteksi siluet objek sekunder di titik ini
        if (hasAiSalience && state.rawAiMask[nb] >= 28) {
          dSeed *= 0.65;
        }

        const edgePenalty = gVal > seedGrad * 0.5 ? (gVal - seedGrad * 0.5) * 0.42 : 0;
        if (dSeed + dStep * 0.45 + edgePenalty <= maxSeedDist) {
          selected[nb] = 1;
          queue[tail++] = nb;
        }
      }
    }

    // Pemrosesan kotak pembatas lokal: tutup lubang kecil di dalam objek + haluskan tepi 1.5px anti-alias
    const pad = 4;
    const bx0 = Math.max(0, minX - pad);
    const by0 = Math.max(0, minY - pad);
    const bx1 = Math.min(w - 1, maxX + pad);
    const by1 = Math.min(h - 1, maxY + pad);
    const bw = bx1 - bx0 + 1;
    const bh = by1 - by0 + 1;
    const bArea = bw * bh;

    const localMask = new Uint8Array(bArea);
    for (let ly = 0; ly < bh; ly++) {
      const gRow = (by0 + ly) * w + bx0;
      const lRow = ly * bw;
      for (let lx = 0; lx < bw; lx++) {
        localMask[lRow + lx] = selected[gRow + lx] ? 255 : 0;
      }
    }

    // Tutup lubang pinhole kecil yang terkurung penuh di dalam area terpilih (mis. pantulan cahaya kecil / mata)
    const extVis = new Uint8Array(bArea);
    const extQ = new Int32Array(bArea);
    let eH = 0;
    let eT = 0;
    const pushExt = (li) => {
      if (!extVis[li] && localMask[li] === 0) {
        extVis[li] = 1;
        extQ[eT++] = li;
      }
    };
    for (let lx = 0; lx < bw; lx++) {
      pushExt(lx);
      pushExt((bh - 1) * bw + lx);
    }
    for (let ly = 0; ly < bh; ly++) {
      pushExt(ly * bw);
      pushExt(ly * bw + bw - 1);
    }
    while (eH < eT) {
      const li = extQ[eH++];
      const ly = (li / bw) | 0;
      const lx = li - ly * bw;
      if (lx > 0) pushExt(li - 1);
      if (lx < bw - 1) pushExt(li + 1);
      if (ly > 0) pushExt(li - bw);
      if (ly < bh - 1) pushExt(li + bw);
    }

    // Isi rongga tertutup yang ukurannya kecil (< 2.5% dari area terpilih atau < 180 piksel)
    const maxHolePx = Math.max(180, Math.round(tail * 0.025));
    const holeComp = new Int32Array(Math.min(bArea, maxHolePx + 4));
    for (let li = 0; li < bArea; li++) {
      if (localMask[li] === 0 && !extVis[li]) {
        let cH = 0;
        let cT = 0;
        let tooBig = false;
        extVis[li] = 1;
        holeComp[cT++] = li;
        while (cH < cT) {
          const cur = holeComp[cH++];
          const cy = (cur / bw) | 0;
          const cx = cur - cy * bw;
          const nbs = [
            cx > 0 ? cur - 1 : -1,
            cx < bw - 1 ? cur + 1 : -1,
            cy > 0 ? cur - bw : -1,
            cy < bh - 1 ? cur + bw : -1,
          ];
          for (let k = 0; k < 4; k++) {
            const nb = nbs[k];
            if (nb >= 0 && !extVis[nb] && localMask[nb] === 0) {
              extVis[nb] = 1;
              if (cT < maxHolePx) holeComp[cT++] = nb;
              else tooBig = true;
            }
          }
        }
        if (!tooBig) {
          for (let k = 0; k < cT; k++) localMask[holeComp[k]] = 255;
        }
      }
    }

    // Anti-aliasing lembut 1.5px pada pinggiran patch seleksi sebelum digabung ke workingMask
    const smoothPatch = applyEdgeRefinement(localMask, bw, bh, 0, 1);
    // Kembalikan tanpa pemotongan rgba sumber yang salah koordinat karena localMask berkoordinat lokal:
    const tmpH = new Uint8Array(bArea);
    for (let ly = 0; ly < bh; ly++) {
      const rOff = ly * bw;
      tmpH[rOff] = localMask[rOff];
      for (let lx = 1; lx < bw - 1; lx++) {
        const i = rOff + lx;
        tmpH[i] = (localMask[i - 1] + (localMask[i] << 1) + localMask[i + 1] + 2) >> 2;
      }
      if (bw > 1) tmpH[rOff + bw - 1] = localMask[rOff + bw - 1];
    }
    for (let ly = 1; ly < bh - 1; ly++) {
      const rOff = ly * bw;
      for (let lx = 1; lx < bw - 1; lx++) {
        const i = rOff + lx;
        smoothPatch[i] = (tmpH[i - bw] + (tmpH[i] << 1) + tmpH[i + bw] + 2) >> 2;
      }
    }

    for (let ly = 0; ly < bh; ly++) {
      const gy = by0 + ly;
      const gRow = gy * w + bx0;
      const lRow = ly * bw;
      for (let lx = 0; lx < bw; lx++) {
        const patchVal = smoothPatch[lRow + lx];
        if (patchVal === 0) continue;
        const gIdx = gRow + lx;
        if (isKeep) {
          const origA = src[(gIdx << 2) + 3];
          const target = origA < patchVal ? origA : patchVal;
          if (target > state.workingMask[gIdx]) state.workingMask[gIdx] = target;
        } else {
          const rem = 255 - patchVal;
          if (rem < state.workingMask[gIdx]) state.workingMask[gIdx] = rem;
        }
      }
    }

    commitWorkingMaskSnapshot(prevSnapshot);
    rebuildFinalAndRender();
  };

  // Sapuan Kuas Masker Presisi (dengan opsi Tepi Cerdas RGB Edge-Snap & dirty-rect real-time)
  const paintBrushDab = (cx, cy, imgRadius, isKeep, useEdgeSnap, anchorColor) => {
    const w = state.width;
    const h = state.height;
    const src = state.originalData.data;
    const mask = state.workingMask;

    const rCeil = Math.ceil(imgRadius);
    const x0 = Math.max(0, Math.floor(cx - rCeil));
    const y0 = Math.max(0, Math.floor(cy - rCeil));
    const x1 = Math.min(w - 1, Math.ceil(cx + rCeil));
    const y1 = Math.min(h - 1, Math.ceil(cy + rCeil));

    // Ambil warna referensi di pusat kuas saat Tepi Cerdas aktif
    let refR = 0, refG = 0, refB = 0;
    if (useEdgeSnap) {
      if (anchorColor) {
        refR = anchorColor[0];
        refG = anchorColor[1];
        refB = anchorColor[2];
      } else {
        const sx = Math.max(0, Math.min(w - 1, Math.round(cx)));
        const sy = Math.max(0, Math.min(h - 1, Math.round(cy)));
        const sp = (sy * w + sx) << 2;
        refR = src[sp];
        refG = src[sp + 1];
        refB = src[sp + 2];
      }
    }

    const rSq = imgRadius * imgRadius;
    const innerR = imgRadius * 0.48;
    const falloffSpan = Math.max(0.5, imgRadius - innerR);

    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      const dy2 = dy * dy;
      const row = y * w;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const d2 = dx * dx + dy2;
        if (d2 > rSq) continue;

        const dist = Math.sqrt(d2);
        let strength = 1;
        if (dist > innerR) {
          const t = (dist - innerR) / falloffSpan;
          strength = 1 - t * t * (3 - 2 * t); // smoothstep
        }

        const idx = row + x;
        const p = idx << 2;

        if (useEdgeSnap) {
          const dr = src[p] - refR;
          const dg = src[p + 1] - refG;
          const db = src[p + 2] - refB;
          const cd2 = (2 * dr * dr + 4 * dg * dg + 3 * db * db) >> 2;
          strength *= SNAP_COLOR_LUT[cd2];
          if (strength < 0.015) continue;
        }

        const curA = mask[idx];
        if (isKeep) {
          const maxA = src[p + 3];
          const nextA = curA + (maxA - curA) * strength;
          const clamped = (nextA + 0.5) | 0;
          if (clamped > curA) mask[idx] = clamped > maxA ? maxA : clamped;
        } else {
          const nextA = curA * (1 - strength);
          const clamped = nextA | 0;
          if (clamped < curA) mask[idx] = clamped < 0 ? 0 : clamped;
        }
      }
    }

    return [x0, y0, x1, y1];
  };

  const paintBrushSegment = (x0, y0, x1, y1, imgRadius, isKeep, useEdgeSnap) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    const step = Math.max(0.8, imgRadius * 0.24);
    const steps = Math.max(1, Math.ceil(dist / step));

    // Sampel warna pusat di titik terbaru untuk Tepi Cerdas agar responsif mengikuti bagian objek yang diusap
    let anchor = null;
    if (useEdgeSnap) {
      const sx = Math.max(0, Math.min(state.width - 1, Math.round(x1)));
      const sy = Math.max(0, Math.min(state.height - 1, Math.round(y1)));
      const sp = (sy * state.width + sx) << 2;
      const d = state.originalData.data;
      anchor = [d[sp], d[sp + 1], d[sp + 2]];
    }

    let dirtyX0 = state.width, dirtyY0 = state.height, dirtyX1 = -1, dirtyY1 = -1;
    for (let s = 0; s <= steps; s++) {
      const t = steps === 0 ? 1 : s / steps;
      const cx = x0 + dx * t;
      const cy = y0 + dy * t;
      const [bx0, by0, bx1, by1] = paintBrushDab(cx, cy, imgRadius, isKeep, useEdgeSnap, anchor);
      if (bx0 < dirtyX0) dirtyX0 = bx0;
      if (by0 < dirtyY0) dirtyY0 = by0;
      if (bx1 > dirtyX1) dirtyX1 = bx1;
      if (by1 > dirtyY1) dirtyY1 = by1;
    }

    if (dirtyX1 >= dirtyX0 && dirtyY1 >= dirtyY0) {
      renderPreviewRegion(dirtyX0, dirtyY0, dirtyX1, dirtyY1, state.workingMask, false);
    }
  };

  /* ---------------------------------------------------------------------------
     Orkestrasi Proses & Sinkronisasi Mode Tampilan
  --------------------------------------------------------------------------- */
  const updateViewerCaption = () => {
    if (!state.originalData) return;
    if (state.viewMode === "edit") {
      const actLabel = state.polarity === "keep" ? "mempertahankan (+)" : "menghapus (−)";
      if (state.editTool === "wand") {
        els.viewerCaption.textContent = `Klik atau ketuk objek pada gambar untuk ${actLabel} bagian tersebut secara cerdas. Area merah adalah bagian yang saat ini dihapus.`;
      } else {
        els.viewerCaption.textContent = `Usap kuas pada gambar untuk ${actLabel} detail tepi. ${state.edgeSnap ? "Tepi Cerdas aktif mengikuti batas objek." : ""}`;
      }
      return;
    }

    els.viewerCaption.textContent =
      state.mode === "smart"
        ? "Selesai! Geser pemisah untuk membandingkan, atau klik Edit Masker & Pilih Subjek untuk memilih bagian yang tidak dihapus."
        : "Selesai! Klik area latar untuk ganti warna, atau buka Edit Masker & Pilih Subjek bila ada bagian objek yang ikut terhapus.";
  };

  const syncCanvasCursorClasses = () => {
    const isEdit = state.viewMode === "edit";
    els.compareBox.classList.toggle("pick-cursor", !isEdit && state.mode === "solid");
    els.compareBox.classList.toggle("is-wand-mode", isEdit && state.editTool === "wand");
    els.compareBox.classList.toggle("is-brush-mode", isEdit && state.editTool === "brush");
    if (!isEdit || state.editTool !== "brush") {
      if (els.brushCursor) els.brushCursor.hidden = true;
    }
  };

  const setViewMode = (viewMode, rerender = true) => {
    state.viewMode = viewMode;
    els.viewTabs.forEach((btn, idx) => {
      const active = btn.dataset.view === viewMode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", String(active));
      if (active && els.viewSwitch) {
        els.viewSwitch.style.setProperty("--indeks", String(idx));
      }
    });

    const isEdit = viewMode === "edit";
    if (els.maskToolbar) els.maskToolbar.hidden = !isEdit;
    if (els.splitLine) els.splitLine.hidden = isEdit;
    if (els.originalClip) els.originalClip.hidden = isEdit;
    if (isEdit) setSplit(0);

    syncCanvasCursorClasses();
    updateViewerCaption();
    if (rerender && state.workingMask) {
      rebuildFinalAndRender();
    }
  };

  const setEditTool = (tool) => {
    state.editTool = tool;
    els.toolBtns.forEach((btn) => {
      const active = btn.dataset.tool === tool;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
    if (els.wandParams) els.wandParams.hidden = tool !== "wand";
    if (els.brushParams) els.brushParams.hidden = tool !== "brush";
    syncCanvasCursorClasses();
    updateViewerCaption();
  };

  const setPolarity = (pol) => {
    state.polarity = pol;
    els.polBtns.forEach((btn) => {
      const active = btn.dataset.polarity === pol;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
    if (els.brushCursor) {
      els.brushCursor.classList.toggle("erase", pol === "erase");
    }
    updateViewerCaption();
  };

  const setMaskPreview = (preview) => {
    state.maskPreview = preview;
    els.bgChips.forEach((chip) => {
      chip.classList.toggle("active", chip.dataset.preview === preview);
    });
    if (state.viewMode === "edit" && state.finalMask) {
      renderPreviewRegion(0, 0, state.width - 1, state.height - 1, state.finalMask, true);
    }
  };

  const processCurrent = async (animate = false) => {
    if (!state.originalData) return;
    const jobId = ++state.jobId;
    state.busy = true;

    try {
      let done;
      if (state.mode === "smart") {
        done = await runSmart(jobId);
      } else {
        setLoading(false);
        done = runSolid();
      }
      if (!done || jobId !== state.jobId) return;

      updateViewerCaption();
      if (animate && state.viewMode === "compare") revealAnimation();
    } catch (err) {
      console.error(err);
      if (jobId === state.jobId) {
        if (err?.message === "FILE_PROTOCOL") {
          showToast("Mode AI butuh server lokal (buka lewat http://localhost/remove-bg). Dialihkan ke Latar Warna Polos.");
          setMode("solid");
          return;
        }
        showToast("Model cerdas gagal dimuat. Periksa koneksi internet atau gunakan mode Latar Warna Polos.");
        els.viewerCaption.textContent = "Gagal memproses AI. Coba lagi atau klik tab Latar Warna Polos.";
      }
    } finally {
      if (jobId === state.jobId) {
        state.busy = false;
        setLoading(false);
      }
    }
  };

  const setMode = (mode) => {
    if (state.mode === mode) return;
    state.mode = mode;
    els.tabs.forEach((t, i) => {
      const active = t.dataset.mode === mode;
      t.classList.toggle("active", active);
      t.setAttribute("aria-selected", String(active));
      if (active) els.modeSwitch.style.setProperty("--indeks", String(i));
    });
    els.modeDesc.textContent = MODE_DESC[mode];
    els.solidBar.hidden = mode !== "solid" || !state.originalData;
    syncHistoryUi();
    syncCanvasCursorClasses();
    processCurrent(false);
  };

  /* ---------------------------------------------------------------------------
     Event Listener Utama & Interaksi Kanvas (Mouse, Pen, & Sentuh Mobile)
  --------------------------------------------------------------------------- */
  els.tabs.forEach((tab) => tab.addEventListener("click", () => setMode(tab.dataset.mode)));
  els.viewTabs.forEach((tab) => tab.addEventListener("click", () => setViewMode(tab.dataset.view)));
  els.toolBtns.forEach((btn) => btn.addEventListener("click", () => setEditTool(btn.dataset.tool)));
  els.polBtns.forEach((btn) => btn.addEventListener("click", () => setPolarity(btn.dataset.polarity)));
  els.bgChips.forEach((chip) => chip.addEventListener("click", () => setMaskPreview(chip.dataset.preview)));

  els.undoMaskBtn?.addEventListener("click", performUndo);
  els.redoMaskBtn?.addEventListener("click", performRedo);
  els.resetMaskBtn?.addEventListener("click", performResetMask);

  // Perapian Tepi (Shrink/Expand & Kehalusan + Anti-Halo)
  let edgeRaf = 0;
  const scheduleEdgeUpdate = () => {
    if (edgeRaf) return;
    edgeRaf = requestAnimationFrame(() => {
      edgeRaf = 0;
      rebuildFinalAndRender();
    });
  };

  els.edgeShiftRange?.addEventListener("input", () => {
    state.edgeShift = Number(els.edgeShiftRange.value);
    const label = state.edgeShift > 0 ? `+${state.edgeShift}` : String(state.edgeShift);
    if (els.edgeShiftVal) els.edgeShiftVal.textContent = label;
    scheduleEdgeUpdate();
  });

  els.edgeSmoothRange?.addEventListener("input", () => {
    state.edgeSmooth = Number(els.edgeSmoothRange.value);
    if (els.edgeSmoothVal) els.edgeSmoothVal.textContent = String(state.edgeSmooth);
    scheduleEdgeUpdate();
  });

  els.decontamBtn?.addEventListener("click", () => {
    state.decontaminate = !state.decontaminate;
    els.decontamBtn.classList.toggle("active", state.decontaminate);
    els.decontamBtn.setAttribute("aria-pressed", String(state.decontaminate));
    rebuildFinalAndRender();
    showToast(state.decontaminate ? "Anti-Halo tepi diaktifkan" : "Anti-Halo tepi dinonaktifkan");
  });

  // Parameter Pilih Cepat & Kuas Masker
  els.wandTolRange?.addEventListener("input", () => {
    state.selectTolerance = Number(els.wandTolRange.value);
    if (els.wandTolVal) els.wandTolVal.textContent = String(state.selectTolerance);
  });

  const syncBrushSizeUi = (val) => {
    state.brushSize = Math.max(4, Math.min(140, Math.round(val)));
    if (els.brushSizeRange) els.brushSizeRange.value = String(state.brushSize);
    if (els.brushSizeVal) els.brushSizeVal.textContent = String(state.brushSize);
    if (els.brushCursor) {
      els.brushCursor.style.width = `${state.brushSize}px`;
      els.brushCursor.style.height = `${state.brushSize}px`;
    }
  };

  els.brushSizeRange?.addEventListener("input", () => {
    syncBrushSizeUi(Number(els.brushSizeRange.value));
  });

  els.edgeSnapBtn?.addEventListener("click", () => {
    state.edgeSnap = !state.edgeSnap;
    els.edgeSnapBtn.classList.toggle("active", state.edgeSnap);
    els.edgeSnapBtn.setAttribute("aria-pressed", String(state.edgeSnap));
    updateViewerCaption();
    showToast(state.edgeSnap ? "Kuas Tepi Cerdas aktif" : "Kuas bebas aktif");
  });

  // Pintasan Keyboard (Ctrl+Z Undo, Ctrl+Y / Ctrl+Shift+Z Redo, [ dan ] Ukuran Kuas)
  window.addEventListener("keydown", (e) => {
    if (!state.originalData || state.busy) return;
    const tag = document.activeElement?.tagName?.toLowerCase();
    if (tag === "input" && document.activeElement?.type === "text") return;

    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) {
        if (state.undoStack.length > 0) {
          e.preventDefault();
          performUndo();
        }
      } else if (k === "y" || (k === "z" && e.shiftKey)) {
        if (state.redoStack.length > 0) {
          e.preventDefault();
          performRedo();
        }
      }
      return;
    }

    if (state.viewMode === "edit" && state.editTool === "brush") {
      if (e.key === "[") {
        e.preventDefault();
        syncBrushSizeUi(state.brushSize - 6);
      } else if (e.key === "]") {
        e.preventDefault();
        syncBrushSizeUi(state.brushSize + 6);
      }
    }
  });

  els.dropzone?.addEventListener("click", openFilePicker);
  els.changeImgBtn?.addEventListener("click", openFilePicker);

  els.dropzone?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openFilePicker();
    }
  });

  els.fileInput?.addEventListener("change", () => {
    const file = els.fileInput.files?.[0];
    if (file) loadImageFile(file);
  });

  // Seret & lepas di seluruh halaman
  ["dragenter", "dragover"].forEach((ev) =>
    window.addEventListener(ev, (e) => {
      e.preventDefault();
      els.dropzone.classList.add("dragover");
    })
  );
  ["dragleave", "drop"].forEach((ev) =>
    window.addEventListener(ev, (e) => {
      e.preventDefault();
      if (ev === "dragleave" && e.relatedTarget) return;
      els.dropzone.classList.remove("dragover");
    })
  );
  window.addEventListener("drop", (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) loadImageFile(file);
  });

  // Tempel gambar dari clipboard (Ctrl+V)
  window.addEventListener("paste", (e) => {
    const items = [...(e.clipboardData?.items || [])];
    const item = items.find(
      (it) => it.kind === "file" && (it.type.startsWith("image/") || isPotentiallySupportedFile(it.getAsFile()))
    );
    if (item) {
      const f = item.getAsFile();
      if (f) loadImageFile(f);
    }
  });

  // Pengaturan mode polos
  els.colorInput.addEventListener("input", () => {
    state.bgColor = fromHex(els.colorInput.value);
    syncColorUi();
    scheduleSolid();
  });

  let solidTimer = 0;
  const scheduleSolid = () => {
    clearTimeout(solidTimer);
    solidTimer = setTimeout(() => processCurrent(false), 60);
  };

  els.toleranceRange.addEventListener("input", () => {
    state.tolerance = Number(els.toleranceRange.value);
    els.toleranceVal.textContent = String(state.tolerance);
    scheduleSolid();
  });

  // Konversi koordinat pointer layar ke piksel kanvas & pembaruan indikator lingkaran kuas
  const clientToImageCoords = (clientX, clientY) => {
    const r = els.resultCanvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const scaleX = state.width / r.width;
    const scaleY = state.height / r.height;
    return {
      x: (clientX - r.left) * scaleX,
      y: (clientY - r.top) * scaleY,
      scale: scaleX,
      rect: r,
    };
  };

  const updateBrushCursorPos = (clientX, clientY, visible = true, altInvert = false) => {
    if (!els.brushCursor) return;
    if (!visible || state.viewMode !== "edit" || state.editTool !== "brush" || state.busy) {
      els.brushCursor.hidden = true;
      return;
    }
    const boxRect = els.compareBox.getBoundingClientRect();
    const lx = clientX - boxRect.left;
    const ly = clientY - boxRect.top;
    if (lx < 0 || ly < 0 || lx > boxRect.width || ly > boxRect.height) {
      els.brushCursor.hidden = true;
      return;
    }
    const effErase = altInvert ? state.polarity === "keep" : state.polarity === "erase";
    els.brushCursor.classList.toggle("erase", effErase);
    els.brushCursor.style.width = `${state.brushSize}px`;
    els.brushCursor.style.height = `${state.brushSize}px`;
    els.brushCursor.style.left = `${lx.toFixed(1)}px`;
    els.brushCursor.style.top = `${ly.toFixed(1)}px`;
    els.brushCursor.hidden = false;
  };

  // Interaksi Pointer pada Kanvas:
  // - Mode Bandingkan + Latar Warna Polos: klik mengambil sampel warna latar
  // - Mode Edit + Pilih Cepat: ketuk/klik cerdas (tanpa menghalangi scroll halaman di HP!)
  // - Mode Edit + Kuas Masker: usap kontinu presisi dengan interpolasi & Tepi Cerdas
  let brushSession = null;
  let wandTap = null;

  els.resultCanvas.addEventListener("pointerenter", (e) => {
    if (e.pointerType !== "touch") {
      updateBrushCursorPos(e.clientX, e.clientY, true, e.altKey);
    }
  });

  els.resultCanvas.addEventListener("pointerleave", () => {
    if (!brushSession && els.brushCursor) {
      els.brushCursor.hidden = true;
    }
  });

  els.resultCanvas.addEventListener("pointerdown", (e) => {
    if (!state.originalData || !state.workingMask || state.busy) return;
    if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") return;

    if (state.viewMode === "edit") {
      const effPolarity = e.altKey ? (state.polarity === "keep" ? "erase" : "keep") : state.polarity;

      if (state.editTool === "brush") {
        const pt = clientToImageCoords(e.clientX, e.clientY);
        if (!pt) return;
        e.preventDefault();
        els.resultCanvas.setPointerCapture?.(e.pointerId);

        const imgRadius = Math.max(1, state.brushSize * 0.5 * pt.scale);
        brushSession = {
          pointerId: e.pointerId,
          lastX: pt.x,
          lastY: pt.y,
          imgRadius,
          isKeep: effPolarity === "keep",
          beforeSnapshot: new Uint8Array(state.workingMask),
        };

        updateBrushCursorPos(e.clientX, e.clientY, true, e.altKey);
        paintBrushSegment(pt.x, pt.y, pt.x, pt.y, imgRadius, brushSession.isKeep, state.edgeSnap);
      } else {
        // Pilih Cepat: catat posisi awal agar geser scroll di HP tidak memicu klik tak sengaja
        wandTap = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          polarity: effPolarity,
        };
      }
      return;
    }

    // Mode Bandingkan + Latar Warna Polos: catat tap ambil warna
    if (state.mode === "solid") {
      wandTap = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        pickColor: true,
      };
    }
  });

  els.resultCanvas.addEventListener("pointermove", (e) => {
    if (state.viewMode === "edit" && state.editTool === "brush") {
      if (e.pointerType !== "touch" || brushSession) {
        updateBrushCursorPos(e.clientX, e.clientY, true, e.altKey);
      }
    }

    if (!brushSession || e.pointerId !== brushSession.pointerId) return;
    e.preventDefault();
    const pt = clientToImageCoords(e.clientX, e.clientY);
    if (!pt) return;

    brushSession.imgRadius = Math.max(1, state.brushSize * 0.5 * pt.scale);
    paintBrushSegment(
      brushSession.lastX,
      brushSession.lastY,
      pt.x,
      pt.y,
      brushSession.imgRadius,
      brushSession.isKeep,
      state.edgeSnap
    );
    brushSession.lastX = pt.x;
    brushSession.lastY = pt.y;
  });

  const finishBrushOrTap = (e, cancelled = false) => {
    if (brushSession && e.pointerId === brushSession.pointerId) {
      const snap = brushSession.beforeSnapshot;
      brushSession = null;
      if (e.pointerType === "touch" && els.brushCursor) {
        els.brushCursor.hidden = true;
      }
      commitWorkingMaskSnapshot(snap);
      rebuildFinalAndRender();
      return;
    }

    if (wandTap && e.pointerId === wandTap.pointerId) {
      const tap = wandTap;
      wandTap = null;
      if (cancelled) return;
      const moved = Math.hypot(e.clientX - tap.startX, e.clientY - tap.startY);
      if (moved > 10) return; // Abaikan bila pengguna sedang menggeser layar (scroll)

      const pt = clientToImageCoords(e.clientX, e.clientY);
      if (!pt) return;
      const ix = Math.floor(pt.x);
      const iy = Math.floor(pt.y);
      if (ix < 0 || iy < 0 || ix >= state.width || iy >= state.height) return;

      if (tap.pickColor && state.mode === "solid" && state.viewMode === "compare") {
        const i = (iy * state.width + ix) * 4;
        const d = state.originalData.data;
        state.bgColor = [d[i], d[i + 1], d[i + 2]];
        syncColorUi();
        processCurrent(false);
        showToast(`Warna latar dipilih: ${toHex(state.bgColor)}`);
      } else if (state.viewMode === "edit" && state.editTool === "wand") {
        applySmartRegionSelect(ix, iy, tap.polarity);
      }
    }
  };

  els.resultCanvas.addEventListener("pointerup", (e) => finishBrushOrTap(e, false));
  els.resultCanvas.addEventListener("pointercancel", (e) => finishBrushOrTap(e, true));

  // Garis pembanding sebelum / sesudah
  let dragging = false;
  const moveSplit = (clientX) => {
    const r = els.compareBox.getBoundingClientRect();
    if (!r.width) return;
    setSplit(((clientX - r.left) / r.width) * 100);
  };
  els.splitLine.addEventListener("pointerdown", (e) => {
    if (state.viewMode !== "compare") return;
    dragging = true;
    els.splitLine.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  els.splitLine.addEventListener("pointermove", (e) => dragging && moveSplit(e.clientX));
  els.splitLine.addEventListener("pointerup", () => (dragging = false));
  els.splitLine.addEventListener("pointercancel", () => (dragging = false));
  els.splitLine.addEventListener("keydown", (e) => {
    const cur = parseFloat(els.compareBox.style.getPropertyValue("--split")) || 0;
    if (e.key === "ArrowLeft") setSplit(cur - 5);
    else if (e.key === "ArrowRight") setSplit(cur + 5);
  });

  // Unduh hasil PNG transparan murni (selalu 100% transparan bersih tanpa overlay pratinjau)
  els.downloadBtn.addEventListener("click", () => {
    if (!state.originalData || !state.workingMask || state.busy) return;
    const exportCanvas = buildCleanExportCanvas();
    exportCanvas.toBlob((blob) => {
      if (!blob) return showToast("Gagal menyiapkan berkas unduhan");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${state.fileName}-tanpa-latar.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      showToast("PNG transparan berhasil diunduh");
    }, "image/png");
  });
})();
