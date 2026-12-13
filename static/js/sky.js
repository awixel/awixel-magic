(function () {
  "use strict";

  var root = document.getElementById("sky-map");
  if (!root) {
    return;
  }
  var canvas = document.getElementById("sky-canvas");
  if (!canvas) {
    return;
  }

  var ctx = canvas.getContext("2d");
  var labelEl = document.getElementById("sky-label");
  var hintEl = document.getElementById("sky-hint");
  var source = root.getAttribute("data-src");

  var DEG = Math.PI / 180;
  var DEFAULT_YAW = -0.42;
  var DEFAULT_PITCH = 0.55;
  var MIN_PITCH = -0.15;
  var MAX_PITCH = 1.38;
  var HOVER_RADIUS = 18;

  var stars = [];
  var drawOrder = [];
  var constellations = [];
  var ready = false;
  var failed = false;

  var width = 0;
  var height = 0;
  var dpr = 1;
  var cx = 0;
  var cy = 0;
  var radius = 0;
  var zoom = 1;
  var zoomTarget = 1;

  var yaw = DEFAULT_YAW;
  var pitch = DEFAULT_PITCH;

  var pointerX = -1;
  var pointerY = -1;
  var dragging = false;
  var activePointer = null;
  var lastPointerX = 0;
  var lastPointerY = 0;
  var velocityX = 0;
  var velocityY = 0;
  var lastInteractionAt = 0;

  var hovered = null;
  var hoveredLabel = "";
  var projX = [];
  var projY = [];
  var projZ = [];

  function resize() {
    var rect = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx = width / 2;
    cy = height / 2;
    radius = Math.min(width, height) * 0.46 * zoom;
  }

  if (window.ResizeObserver) {
    new ResizeObserver(function () {
      resize();
    }).observe(canvas);
  }
  window.addEventListener("resize", resize);

  function projectAll() {
    var l0 = yaw * DEG;
    var cp = Math.cos(pitch);
    var sp = Math.sin(pitch);
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      var l = s[0] * DEG + l0;
      var b = s[1] * DEG;
      var cb = Math.cos(b);
      var sb = Math.sin(b);
      var x = cb * Math.cos(l);
      var y = cb * Math.sin(l);
      projX[i] = cx + x * radius;
      projY[i] = cy + (y * cp - sb * sp) * radius;
      projZ[i] = y * sp + sb * cp;
    }
  }

  function distToSegment(px, py, x1, y1, x2, y2) {
    var dx = x2 - x1;
    var dy = y2 - y1;
    var len = dx * dx + dy * dy;
    var t = 0;
    if (len > 0) {
      t = ((px - x1) * dx + (py - y1) * dy) / len;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
    }
    var dxp = px - (x1 + t * dx);
    var dyp = py - (y1 + t * dy);
    return Math.sqrt(dxp * dxp + dyp * dyp);
  }

  function hitTest() {
    if (pointerX < 0 || pointerY < 0) {
      return null;
    }
    var best = null;
    var bestDist = HOVER_RADIUS;
    for (var c = 0; c < constellations.length; c++) {
      var con = constellations[c];
      for (var li = 0; li < con.lines.length; li++) {
        var line = con.lines[li];
        for (var k = 1; k < line.length; k++) {
          var a = line[k - 1];
          var b = line[k];
          if (projZ[a] <= 0.05 || projZ[b] <= 0.05) {
            continue;
          }
          var d = distToSegment(pointerX, pointerY, projX[a], projY[a], projX[b], projY[b]);
          if (d < bestDist) {
            bestDist = d;
            best = con;
          }
        }
      }
    }
    return best;
  }

  function starRadius(mag, member) {
    var r = 0.75 + (6.2 - mag) * 0.36;
    if (member) {
      r = r * 1.55 + 0.55;
    }
    return r < 0.6 ? 0.6 : r;
  }

  function drawBackground() {
    var grad = ctx.createRadialGradient(cx, cy * 0.9, radius * 0.1, cx, cy, Math.max(width, height) * 0.72);
    grad.addColorStop(0, "#101c31");
    grad.addColorStop(0.55, "#0a1120");
    grad.addColorStop(1, "#04060b");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  function drawStars() {
    var t = performance.now() * 0.001;
    for (var n = 0; n < drawOrder.length; n++) {
      var i = drawOrder[n];
      var depth = projZ[i];
      if (depth <= 0.02) {
        continue;
      }
      var s = stars[i];
      var mag = s[2];
      if (hovered && hovered.memberMap[i]) {
        continue;
      }
      var member = s[3] === 1;
      var alpha = depth > 0.35 ? 1 : depth / 0.35;
      alpha *= member ? 1 : 0.72;
      if (mag < 2.2) {
        alpha *= 0.94 + 0.06 * Math.sin(t * 1.6 + i);
      }
      var r = starRadius(mag, member);
      ctx.globalAlpha = alpha;
      if (mag < 1.6) {
        var glow = ctx.createRadialGradient(projX[i], projY[i], 0, projX[i], projY[i], r * 4.5);
        glow.addColorStop(0, "rgba(226,240,255,.55)");
        glow.addColorStop(1, "rgba(226,240,255,0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(projX[i], projY[i], r * 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = member ? "#f2f8ff" : "#c9dcf5";
      ctx.beginPath();
      ctx.arc(projX[i], projY[i], r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawHovered(con) {
    var ids = con.starIds;
    var sumX = 0;
    var sumY = 0;
    var visible = 0;
    var i;
    var px = [];
    var py = [];

    for (i = 0; i < ids.length; i++) {
      var id = ids[i];
      px[i] = projX[id];
      py[i] = projY[id];
      if (projZ[id] > 0.05) {
        sumX += projX[id];
        sumY += projY[id];
        visible++;
      }
    }

    if (!visible) {
      return null;
    }

    var gx = sumX / visible;
    var gy = sumY / visible;
    var scale = 1.16;

    for (i = 0; i < ids.length; i++) {
      px[i] = gx + (px[i] - gx) * scale;
      py[i] = gy + (py[i] - gy) * scale;
    }

    var indexOf = con.starIndex;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.shadowColor = "rgba(140, 190, 255, .85)";
    ctx.shadowBlur = 14;
    ctx.strokeStyle = "rgba(168, 208, 255, .95)";
    ctx.lineWidth = 1.6;
    for (var li = 0; li < con.lines.length; li++) {
      var line = con.lines[li];
      ctx.beginPath();
      var started = false;
      for (var k = 0; k < line.length; k++) {
        var pos = indexOf[line[k]];
        if (pos === undefined) {
          started = false;
          continue;
        }
        if (projZ[line[k]] <= 0.05) {
          started = false;
          continue;
        }
        if (!started) {
          ctx.moveTo(px[pos], py[pos]);
          started = true;
        } else {
          ctx.lineTo(px[pos], py[pos]);
        }
      }
      ctx.stroke();
    }
    ctx.restore();

    for (i = 0; i < ids.length; i++) {
      if (projZ[ids[i]] <= 0.02) {
        continue;
      }
      var mag = stars[ids[i]][2];
      var r = starRadius(mag, true) * 1.15;
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(px[i], py[i], r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = "#9fc8ff";
      ctx.beginPath();
      ctx.arc(px[i], py[i], r * 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    return { x: gx, y: gy };
  }

  function updateLabel(con, anchor) {
    if (!labelEl) {
      return;
    }
    if (!con || !anchor) {
      if (hoveredLabel) {
        hoveredLabel = "";
        labelEl.classList.remove("is-visible");
      }
      return;
    }
    var text = con.name;
    if (hoveredLabel !== text) {
      hoveredLabel = text;
      labelEl.textContent = text;
    }
    var half = labelEl.offsetWidth / 2;
    var x = Math.min(Math.max(anchor.x, half + 12), width - half - 12);
    var y = Math.min(Math.max(anchor.y - 18, 28), height - 18);
    labelEl.style.transform = "translate(-50%, -100%) translate(" + x + "px, " + y + "px)";
    labelEl.classList.add("is-visible");
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (!ready) {
      return;
    }

    zoom += (zoomTarget - zoom) * 0.12;
    radius = Math.min(width, height) * 0.46 * zoom;

    if (!dragging) {
      if (Math.abs(velocityX) > 0.00002 || Math.abs(velocityY) > 0.00002) {
        yaw += velocityX;
        pitch = Math.min(MAX_PITCH, Math.max(MIN_PITCH, pitch + velocityY));
        velocityX *= 0.95;
        velocityY *= 0.95;
      } else if (!hovered && now - lastInteractionAt > 3200) {
        yaw += 0.0008;
      }
    }

    drawBackground();
    projectAll();

    hovered = dragging ? hovered : hitTest();
    drawStars();

    var anchor = hovered ? drawHovered(hovered) : null;
    updateLabel(hovered, anchor);
  }

  function onPointerDown(event) {
    if (event.button !== undefined && event.button !== 0) {
      return;
    }
    dragging = true;
    activePointer = event.pointerId;
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
    velocityX = 0;
    velocityY = 0;
    lastInteractionAt = performance.now();
    canvas.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event) {
    var rect = canvas.getBoundingClientRect();
    pointerX = event.clientX - rect.left;
    pointerY = event.clientY - rect.top;

    if (!dragging) {
      return;
    }

    var dx = event.clientX - lastPointerX;
    var dy = event.clientY - lastPointerY;
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;

    yaw -= dx * 0.005;
    pitch = Math.min(MAX_PITCH, Math.max(MIN_PITCH, pitch + dy * 0.004));
    velocityX = -dx * 0.00035;
    velocityY = dy * 0.00028;
    lastInteractionAt = performance.now();
  }

  function onPointerUp(event) {
    if (!dragging) {
      return;
    }
    dragging = false;
    if (activePointer !== null && canvas.hasPointerCapture(activePointer)) {
      canvas.releasePointerCapture(activePointer);
    }
    activePointer = null;
    lastInteractionAt = performance.now();
  }

  function onPointerLeave() {
    pointerX = -1;
    pointerY = -1;
    hovered = null;
  }

  function setZoom(value) {
    zoomTarget = Math.min(2.6, Math.max(0.7, value));
    lastInteractionAt = performance.now();
  }

  function reset() {
    yaw = DEFAULT_YAW;
    pitch = DEFAULT_PITCH;
    zoomTarget = 1;
    velocityX = 0;
    velocityY = 0;
    lastInteractionAt = performance.now();
  }

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("dblclick", reset);

  canvas.addEventListener(
    "wheel",
    function (event) {
      event.preventDefault();
      setZoom(zoomTarget * (event.deltaY > 0 ? 0.9 : 1.1));
    },
    { passive: false }
  );

  var zoomIn = document.querySelector('[data-sky="zoom-in"]');
  var zoomOut = document.querySelector('[data-sky="zoom-out"]');
  var resetBtn = document.querySelector('[data-sky="reset"]');

  if (zoomIn) {
    zoomIn.addEventListener("click", function () {
      setZoom(zoomTarget * 1.25);
    });
  }
  if (zoomOut) {
    zoomOut.addEventListener("click", function () {
      setZoom(zoomTarget / 1.25);
    });
  }
  if (resetBtn) {
    resetBtn.addEventListener("click", reset);
  }

  function hideHint() {
    if (hintEl && !hintEl.classList.contains("is-hidden")) {
      hintEl.classList.add("is-hidden");
    }
  }

  canvas.addEventListener("pointerdown", hideHint);

  function prepare(raw) {
    stars = raw.stars;
    drawOrder = stars.map(function (_, i) {
      return i;
    });
    drawOrder.sort(function (a, b) {
      return stars[b][2] - stars[a][2];
    });

    projX = new Float64Array(stars.length);
    projY = new Float64Array(stars.length);
    projZ = new Float64Array(stars.length);

    constellations = raw.constellations.map(function (con) {
      var ids = [];
      var seen = {};
      con.lines.forEach(function (line) {
        line.forEach(function (id) {
          if (!seen[id]) {
            seen[id] = true;
            ids.push(id);
          }
        });
      });
      var indexOf = {};
      var memberMap = {};
      ids.forEach(function (id, pos) {
        indexOf[id] = pos;
        memberMap[id] = true;
      });
      return {
        id: con.id,
        name: con.name,
        nameEn: con.nameEn,
        lines: con.lines,
        starIds: ids,
        starIndex: indexOf,
        memberMap: memberMap
      };
    });

    ready = true;
  }

  resize();
  requestAnimationFrame(frame);

  fetch(source)
    .then(function (response) {
      if (!response.ok) {
        throw new Error("bad status " + response.status);
      }
      return response.json();
    })
    .then(prepare)
    .catch(function () {
      failed = true;
      if (hintEl) {
        hintEl.textContent = "Не удалось загрузить карту звёзд";
        hintEl.classList.add("is-visible");
      }
    });
})();
