// ---------- ระบบสแกนเอกสาร (perspective correction ทำในเบราว์เซอร์ล้วนๆ ไม่ต้องพึ่ง server) ----------
const DocScanner = (() => {
  const MAX_EDIT_DIM = 1000; // ขนาดสูงสุดตอนแสดงผล/ประมวลผล กันเครื่องช้า
  const MAX_OUTPUT_DIM = 1800;

  function solve8x8(A, b) {
    const n = 8;
    const M = A.map((row, i) => [...row, b[i]]);
    for (let col = 0; col < n; col++) {
      let pivot = col;
      for (let r = col + 1; r < n; r++) {
        if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
      }
      [M[col], M[pivot]] = [M[pivot], M[col]];
      const pv = M[col][col];
      for (let c = col; c <= n; c++) M[col][c] /= pv;
      for (let r = 0; r < n; r++) {
        if (r === col) continue;
        const factor = M[r][col];
        for (let c = col; c <= n; c++) M[r][c] -= factor * M[col][c];
      }
    }
    return M.map((row) => row[n]);
  }

  // แมป unit square (0,0)(1,0)(1,1)(0,1) -> quad ที่ผู้ใช้เลือก (TL,TR,BR,BL)
  function computeUnitSquareToQuad(quad) {
    const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const A = [];
    const b = [];
    for (let i = 0; i < 4; i++) {
      const [u, v] = uv[i];
      const [x, y] = quad[i];
      A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
      b.push(x);
      A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
      b.push(y);
    }
    const [a, bb, c, d, e, f, g, h] = solve8x8(A, b);
    return (u, v) => {
      const denom = g * u + h * v + 1;
      return [(a * u + bb * v + c) / denom, (d * u + e * v + f) / denom];
    };
  }

  function dist(p1, p2) {
    return Math.hypot(p1[0] - p2[0], p1[1] - p2[1]);
  }

  function warpToRect(srcCanvas, quad) {
    const srcCtx = srcCanvas.getContext('2d');
    const srcData = srcCtx.getImageData(0, 0, srcCanvas.width, srcCanvas.height);
    const sw = srcCanvas.width, sh = srcCanvas.height;

    const widthTop = dist(quad[0], quad[1]);
    const widthBottom = dist(quad[3], quad[2]);
    const heightLeft = dist(quad[0], quad[3]);
    const heightRight = dist(quad[1], quad[2]);
    let destW = Math.round(Math.max(widthTop, widthBottom));
    let destH = Math.round(Math.max(heightLeft, heightRight));
    const scale = Math.min(1, MAX_OUTPUT_DIM / Math.max(destW, destH));
    destW = Math.max(1, Math.round(destW * scale));
    destH = Math.max(1, Math.round(destH * scale));

    const mapUV = computeUnitSquareToQuad(quad);
    const outCanvas = document.createElement('canvas');
    outCanvas.width = destW;
    outCanvas.height = destH;
    const outCtx = outCanvas.getContext('2d');
    const outData = outCtx.createImageData(destW, destH);

    const src = srcData.data;
    const out = outData.data;

    for (let y = 0; y < destH; y++) {
      const v = y / destH;
      for (let x = 0; x < destW; x++) {
        const u = x / destW;
        const [sx, sy] = mapUV(u, v);
        const outIdx = (y * destW + x) * 4;
        if (sx < 0 || sy < 0 || sx >= sw - 1 || sy >= sh - 1) {
          out[outIdx] = 255; out[outIdx + 1] = 255; out[outIdx + 2] = 255; out[outIdx + 3] = 255;
          continue;
        }
        const x0 = Math.floor(sx), y0 = Math.floor(sy);
        const fx = sx - x0, fy = sy - y0;
        const i00 = (y0 * sw + x0) * 4;
        const i10 = (y0 * sw + x0 + 1) * 4;
        const i01 = ((y0 + 1) * sw + x0) * 4;
        const i11 = ((y0 + 1) * sw + x0 + 1) * 4;
        for (let ch = 0; ch < 4; ch++) {
          const top = src[i00 + ch] * (1 - fx) + src[i10 + ch] * fx;
          const bot = src[i01 + ch] * (1 - fx) + src[i11 + ch] * fx;
          out[outIdx + ch] = top * (1 - fy) + bot * fy;
        }
      }
    }
    outCtx.putImageData(outData, 0, 0);
    return outCanvas;
  }

  function applyEnhance(canvas, mode, rawImageData) {
    const ctx = canvas.getContext('2d');
    const imgData = ctx.createImageData(rawImageData.width, rawImageData.height);
    imgData.data.set(rawImageData.data);
    const d = imgData.data;
    if (mode === 'bw') {
      for (let i = 0; i < d.length; i += 4) {
        const gray = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
        const contrasted = (gray - 128) * 1.6 + 128 + 25;
        const v = Math.max(0, Math.min(255, contrasted));
        d[i] = d[i + 1] = d[i + 2] = v;
      }
    } else {
      for (let i = 0; i < d.length; i += 4) {
        for (let ch = 0; ch < 3; ch++) {
          const v = (d[i + ch] - 128) * 1.25 + 128 + 12;
          d[i + ch] = Math.max(0, Math.min(255, v));
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    });
  }

  function open(file) {
    return new Promise(async (resolve) => {
      const img = await loadImage(file);

      const overlay = document.createElement('div');
      overlay.className = 'scanner-overlay';
      overlay.innerHTML = `
        <div class="scanner-box">
          <h3>🧾 ลากมุมให้ตรงกับขอบกระดาษ</h3>
          <div class="scanner-stage">
            <img class="scanner-img" src="${img.src}">
            <svg class="scanner-svg"><polygon class="scanner-poly" points=""></polygon></svg>
            <div class="corner-handle" data-i="0"></div>
            <div class="corner-handle" data-i="1"></div>
            <div class="corner-handle" data-i="2"></div>
            <div class="corner-handle" data-i="3"></div>
          </div>
          <div class="scanner-actions">
            <button type="button" class="ghost-btn" data-act="cancel">ยกเลิก</button>
            <button type="button" class="primary-btn" data-act="confirm">✅ ยืนยันขอบเขต</button>
          </div>
        </div>
      `;
      document.body.appendChild(overlay);

      const stage = overlay.querySelector('.scanner-stage');
      const imgEl = overlay.querySelector('.scanner-img');
      const svg = overlay.querySelector('.scanner-svg');
      const poly = overlay.querySelector('.scanner-poly');
      const handles = [...overlay.querySelectorAll('.corner-handle')];

      function placeDefaultHandles() {
        const r = imgEl.getBoundingClientRect();
        const stageR = stage.getBoundingClientRect();
        const left = r.left - stageR.left, top = r.top - stageR.top;
        const insets = [[0.1, 0.08], [0.9, 0.08], [0.9, 0.92], [0.1, 0.92]];
        handles.forEach((h, i) => {
          h.style.left = `${left + insets[i][0] * r.width}px`;
          h.style.top = `${top + insets[i][1] * r.height}px`;
        });
        updatePoly();
      }

      function updatePoly() {
        const stageR = stage.getBoundingClientRect();
        const pts = handles.map((h) => {
          const hr = h.getBoundingClientRect();
          return `${hr.left - stageR.left + hr.width / 2},${hr.top - stageR.top + hr.height / 2}`;
        });
        poly.setAttribute('points', pts.join(' '));
      }

      if (imgEl.complete) placeDefaultHandles();
      else imgEl.onload = placeDefaultHandles;

      let dragging = null;
      handles.forEach((h) => {
        h.addEventListener('pointerdown', (e) => {
          dragging = h;
          h.setPointerCapture(e.pointerId);
        });
      });
      stage.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const stageR = stage.getBoundingClientRect();
        const imgR = imgEl.getBoundingClientRect();
        const minX = imgR.left - stageR.left, maxX = imgR.right - stageR.left;
        const minY = imgR.top - stageR.top, maxY = imgR.bottom - stageR.top;
        let x = e.clientX - stageR.left;
        let y = e.clientY - stageR.top;
        x = Math.max(minX, Math.min(maxX, x));
        y = Math.max(minY, Math.min(maxY, y));
        dragging.style.left = `${x}px`;
        dragging.style.top = `${y}px`;
        updatePoly();
      });
      stage.addEventListener('pointerup', () => { dragging = null; });
      stage.addEventListener('pointercancel', () => { dragging = null; });

      function cleanup() {
        overlay.remove();
      }

      overlay.querySelector('[data-act="cancel"]').addEventListener('click', () => {
        cleanup();
        resolve(null);
      });

      overlay.querySelector('[data-act="confirm"]').addEventListener('click', () => {
        const imgR = imgEl.getBoundingClientRect();
        const quadDisplay = handles.map((h) => {
          const hr = h.getBoundingClientRect();
          return [hr.left + hr.width / 2 - imgR.left, hr.top + hr.height / 2 - imgR.top];
        });
        const scaleX = img.naturalWidth / imgR.width;
        const scaleY = img.naturalHeight / imgR.height;
        const quadNatural = quadDisplay.map(([x, y]) => [x * scaleX, y * scaleY]);

        // วาดรูปต้นฉบับลง canvas เพื่ออ่านพิกเซล (ลดขนาดถ้ารูปใหญ่เกินไปเพื่อความเร็ว)
        const scaleDown = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
        const srcCanvas = document.createElement('canvas');
        srcCanvas.width = Math.round(img.naturalWidth * scaleDown);
        srcCanvas.height = Math.round(img.naturalHeight * scaleDown);
        srcCanvas.getContext('2d').drawImage(img, 0, 0, srcCanvas.width, srcCanvas.height);
        const quadScaled = quadNatural.map(([x, y]) => [x * scaleDown, y * scaleDown]);

        const warped = warpToRect(srcCanvas, quadScaled);
        const rawData = warped.getContext('2d').getImageData(0, 0, warped.width, warped.height);

        cleanup();
        showPreview(warped, rawData, resolve);
      });
    });
  }

  function showPreview(canvas, rawData, resolve) {
    let mode = 'bw';
    applyEnhance(canvas, mode, rawData);

    const overlay = document.createElement('div');
    overlay.className = 'scanner-overlay';
    overlay.innerHTML = `
      <div class="scanner-box">
        <h3>ตรวจสอบผลลัพธ์</h3>
        <div class="scanner-preview"></div>
        <div class="scanner-actions">
          <button type="button" class="ghost-btn" data-mode="color">🎨 สี</button>
          <button type="button" class="ghost-btn" data-mode="bw">⚫⚪ ขาวดำ</button>
        </div>
        <div class="scanner-actions">
          <button type="button" class="ghost-btn" data-act="cancel">ยกเลิก</button>
          <button type="button" class="primary-btn" data-act="save">💾 บันทึก</button>
        </div>
      </div>
    `;
    canvas.className = 'scanner-canvas';
    overlay.querySelector('.scanner-preview').appendChild(canvas);
    document.body.appendChild(overlay);

    overlay.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        mode = btn.dataset.mode;
        applyEnhance(canvas, mode, rawData);
      });
    });

    overlay.querySelector('[data-act="cancel"]').addEventListener('click', () => {
      overlay.remove();
      resolve(null);
    });

    overlay.querySelector('[data-act="save"]').addEventListener('click', () => {
      canvas.toBlob((blob) => {
        overlay.remove();
        resolve(blob);
      }, 'image/jpeg', 0.92);
    });
  }

  return { open };
})();
