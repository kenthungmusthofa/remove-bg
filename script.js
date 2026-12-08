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
    compareBox: $("compareBox"),
    resultCanvas: $("resultCanvas"),
    originalCanvas: $("originalCanvas"),
    splitLine: $("splitLine"),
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
    smart: "Memisahkan objek utama (orang, produk, hewan) dari latar belakang kompleks secara otomatis dengan AI di browser Anda.",
    solid: "Menghapus latar belakang berwarna polos. Warna terdeteksi otomatis — klik bagian latar pada gambar untuk memilih warna lain.",
  };

  const state = {
    mode: "smart",
    fileName: "gambar",
    width: 0,
    height: 0,
    originalData: null, // ImageData gambar asli
    smartMask: null, // Uint8ClampedArray alpha hasil AI (cache per gambar)
    bgColor: [255, 255, 255],
    tolerance: 28,
    busy: false,
    jobId: 0,
  };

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
      state.smartMask = null;
      state.fileName = (file.name || "gambar").replace(/\.[^.]+$/, "") || "gambar";
      state.bgColor = detectBorderColor(state.originalData);
      syncColorUi();

      // Tampilkan gambar asli dulu di kanvas hasil sambil menunggu proses
      els.resultCanvas.getContext("2d").putImageData(state.originalData, 0, 0);

      els.dropzone.hidden = true;
      els.viewer.hidden = false;
      els.actionBar.hidden = false;
      els.solidBar.hidden = state.mode !== "solid";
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
     MODE 1 — HAPUS CERDAS (AI RMBG-1.4 + Fallback MODNet via Transformers.js)
  --------------------------------------------------------------------------- */
  let aiPromise = null;

  const loadModelPair = async (tf, modelId, progress) => {
    const { AutoModel, AutoProcessor } = tf;
    const model = await AutoModel.from_pretrained(modelId, {
      config: { model_type: "custom" },
      dtype: "q8",
      device: "wasm",
      progress_callback: progress,
    });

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
      aiPromise = null; // izinkan percobaan ulang
      throw err;
    });
    return aiPromise;
  };

  const runSmart = async (jobId) => {
    if (!state.smartMask) {
      setLoading(true, "Menyiapkan model cerdas...");
      const { model, processor, RawImage } = await loadAi();
      if (jobId !== state.jobId) return false;

      setLoading(true, "Memisahkan objek dari latar...");
      // beri kesempatan UI menggambar overlay sebelum inferensi berat
      await new Promise((r) => setTimeout(r, 30));

      const { width: w, height: h, data } = state.originalData;
      const image = new RawImage(new Uint8ClampedArray(data), w, h, 4).rgb();
      const { pixel_values } = await processor(image);
      const { output } = await model({ input: pixel_values });
      const maskImg = await RawImage.fromTensor(output[0].mul(255).to("uint8")).resize(w, h);
      if (jobId !== state.jobId) return false;

      state.smartMask = maskImg.data; // satu kanal (grayscale)
    }

    const src = state.originalData.data;
    const out = new ImageData(new Uint8ClampedArray(src), state.width, state.height);
    const mask = state.smartMask;
    for (let i = 0, p = 3; i < mask.length; i++, p += 4) {
      out.data[p] = Math.min(src[p], mask[i]);
    }
    els.resultCanvas.getContext("2d").putImageData(out, 0, 0);
    return true;
  };

  /* ---------------------------------------------------------------------------
     MODE 2 — LATAR WARNA POLOS (flood fill dari tepi + tepi halus)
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

    const out = new ImageData(new Uint8ClampedArray(data), w, h);
    const od = out.data;
    for (let i = 0, p = 3; i < total; i++, p += 4) {
      if (!visited[i]) continue;
      const d = dist[i];
      let a;
      if (d <= tol) a = 0;
      else a = Math.round(((d - tol) / soft) * 255);
      od[p] = Math.min(od[p], a);

      if (a > 0 && a < 255) {
        const k = a / 255;
        const q = p - 3;
        od[q] = Math.max(0, Math.min(255, (data[q] - br * (1 - k)) / k));
        od[q + 1] = Math.max(0, Math.min(255, (data[q + 1] - bg * (1 - k)) / k));
        od[q + 2] = Math.max(0, Math.min(255, (data[q + 2] - bb * (1 - k)) / k));
      }
    }
    els.resultCanvas.getContext("2d").putImageData(out, 0, 0);
    return true;
  };

  /* ---------------------------------------------------------------------------
     Orkestrasi Proses
  --------------------------------------------------------------------------- */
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

      els.viewerCaption.textContent =
        state.mode === "smart"
          ? "Selesai! Geser garis pemisah untuk membandingkan dengan foto asli."
          : "Selesai! Klik area latar untuk ganti warna, atau atur toleransi bila tepi kurang rapi.";
      if (animate) revealAnimation();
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
    els.compareBox.classList.toggle("pick-cursor", mode === "solid");
    processCurrent(false);
  };

  /* ---------------------------------------------------------------------------
     Event Listener
  --------------------------------------------------------------------------- */
  els.tabs.forEach((tab) => tab.addEventListener("click", () => setMode(tab.dataset.mode)));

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
    const item = items.find((it) => it.kind === "file" && (it.type.startsWith("image/") || isPotentiallySupportedFile(it.getAsFile())));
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

  // Klik gambar untuk mengambil warna latar (mode polos)
  els.resultCanvas.addEventListener("click", (e) => {
    if (state.mode !== "solid" || !state.originalData) return;
    const r = els.resultCanvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * state.width);
    const y = Math.floor(((e.clientY - r.top) / r.height) * state.height);
    if (x < 0 || y < 0 || x >= state.width || y >= state.height) return;
    const i = (y * state.width + x) * 4;
    const d = state.originalData.data;
    state.bgColor = [d[i], d[i + 1], d[i + 2]];
    syncColorUi();
    processCurrent(false);
    showToast(`Warna latar dipilih: ${toHex(state.bgColor)}`);
  });

  // Garis pembanding sebelum / sesudah
  let dragging = false;
  const moveSplit = (clientX) => {
    const r = els.compareBox.getBoundingClientRect();
    setSplit(((clientX - r.left) / r.width) * 100);
  };
  els.splitLine.addEventListener("pointerdown", (e) => {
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

  // Unduh hasil PNG transparan
  els.downloadBtn.addEventListener("click", () => {
    if (!state.originalData || state.busy) return;
    els.resultCanvas.toBlob((blob) => {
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
