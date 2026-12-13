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
  var infoEl = document.getElementById("sky-info");
  var infoNameEl = document.getElementById("sky-info-name");
  var infoEnEl = document.getElementById("sky-info-en");
  var infoTextEl = document.getElementById("sky-info-text");
  var source = root.getAttribute("data-src");
  var infoSource = root.getAttribute("data-info");
  var constellationInfo = {};

  var DEG = Math.PI / 180;
  var DEFAULT_FOV = 90;
  var MIN_FOV = 35;
  var MAX_FOV = 140;
  var MAX_ALT = 80 * DEG;
  var HOVER_RADIUS = 16;

  var stars = [];
  var starsVec = null;
  var drawOrder = [];
  var starKey = null;
  var brightIds = [];
  var TAU = Math.PI * 2;
  var constellationsAll = [];
  var constellations = [];
  var hemi = "north";
  var hemiBit = 1;
  var hemiKey = null;
  var hemiOrder = null;
  var hemiDefaults = {
    north: { yaw: 0, pitch: 0 },
    south: { yaw: 0, pitch: 0 }
  };
  var grid = [];

  var ready = false;
  var width = 0;
  var height = 0;
  var dpr = 1;
  var cx = 0;
  var cy = 0;
  var focal = 1;

  var yaw = 0;
  var pitch = 0;
  var camX = 1;
  var camY = 0;
  var camZ = 0;
  var fov = DEFAULT_FOV;
  var fovTarget = DEFAULT_FOV;

  var rightX = 0;
  var rightY = 1;
  var rightZ = 0;
  var upX = 0;
  var upY = 0;
  var upZ = 1;

  var projX = null;
  var projY = null;
  var projZ = null;

  var pointerX = -1;
  var pointerY = -1;
  var dragging = false;
  var dragPointer = null;
  var lastX = 0;
  var lastY = 0;
  var speedX = 0;
  var speedY = 0;
  var hovered = null;
  var hoveredLabel = "";
  var infoShown = "";

  function clamp(value, min, max) {
    return value < min ? min : value > max ? max : value;
  }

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
    updateFocal();
  }

  function updateFocal() {
    focal = cy / Math.tan((fov * DEG) / 2);
  }

  function updateBasis() {
    var cp = Math.cos(pitch);
    camX = cp * Math.cos(yaw);
    camY = cp * Math.sin(yaw);
    camZ = Math.sin(pitch);

    var len = Math.sqrt(camX * camX + camY * camY);
    if (len < 1e-6) {
      rightX = 1;
      rightY = 0;
      rightZ = 0;
    } else {
      rightX = -camY / len;
      rightY = camX / len;
      rightZ = 0;
    }

    upX = camY * rightZ - camZ * rightY;
    upY = camZ * rightX - camX * rightZ;
    upZ = camX * rightY - camY * rightX;
  }

  function spinHorizontal(angle) {
    yaw += angle;
    if (yaw > Math.PI) {
      yaw -= Math.PI * 2;
    } else if (yaw < -Math.PI) {
      yaw += Math.PI * 2;
    }
  }

  function spinVertical(angle) {
    pitch = clamp(pitch + angle, -MAX_ALT, MAX_ALT);
  }

  function projectAll() {
    updateBasis();
    var invZ;
    for (var i = 0; i < stars.length; i++) {
      var vx = starsVec[i * 3];
      var vy = starsVec[i * 3 + 1];
      var vz = starsVec[i * 3 + 2];
      var z = vx * camX + vy * camY + vz * camZ;
      if (z <= 0.02) {
        projZ[i] = 0;
        continue;
      }
      invZ = focal / z;
      projX[i] = cx + (vx * rightX + vy * rightY + vz * rightZ) * invZ;
      projY[i] = cy - (vx * upX + vy * upY + vz * upZ) * invZ;
      projZ[i] = z;
    }
  }

  function projectPoint(lonDeg, latDeg) {
    var lon = lonDeg * DEG;
    var lat = latDeg * DEG;
    var vx = Math.cos(lat) * Math.cos(lon);
    var vy = Math.cos(lat) * Math.sin(lon);
    var vz = Math.sin(lat);
    var z = vx * camX + vy * camY + vz * camZ;
    if (z <= 0.02) {
      return null;
    }
    return {
      x: cx + (vx * rightX + vy * rightY + vz * rightZ) * (focal / z),
      y: cy - (vx * upX + vy * upY + vz * upZ) * (focal / z)
    };
  }

  function distToSegment(px, py, x1, y1, x2, y2) {
    var dx = x2 - x1;
    var dy = y2 - y1;
    var len = dx * dx + dy * dy;
    var t = 0;
    if (len > 0) {
      t = clamp(((px - x1) * dx + (py - y1) * dy) / len, 0, 1);
    }
    var ex = px - (x1 + t * dx);
    var ey = py - (y1 + t * dy);
    return Math.sqrt(ex * ex + ey * ey);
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
          if (projZ[a] <= 0.15 || projZ[b] <= 0.15) {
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

  function drawBackground() {
    var grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(width, height) * 0.85);
    grad.addColorStop(0, "#0a1424");
    grad.addColorStop(0.6, "#060b14");
    grad.addColorStop(1, "#020408");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  function polyline(points, alpha, color) {
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    var started = false;
    for (var i = 0; i < points.length; i++) {
      var p = points[i];
      if (!p) {
        started = false;
        continue;
      }
      if (p.x < -2000 || p.y < -2000 || p.x > width + 2000 || p.y > height + 2000) {
        started = false;
        continue;
      }
      if (!started) {
        ctx.moveTo(p.x, p.y);
        started = true;
      } else {
        ctx.lineTo(p.x, p.y);
      }
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function drawGrid() {
    ctx.lineWidth = 1;
    for (var g = 0; g < grid.length; g++) {
      var points = [];
      var line = grid[g];
      for (var i = 0; i < line.length; i++) {
        points.push(projectPoint(line[i][0], line[i][1]));
      }
      polyline(points, g === 0 ? 0.16 : 0.07, "#7fa6d8");
    }
  }

  function starRadius(mag, member) {
    var r = 0.7 + (6.2 - mag) * 0.34;
    if (member) {
      r = r * 1.5 + 0.6;
    }
    return r < 0.55 ? 0.55 : r;
  }

  function bucketOf(radius) {
    var b = Math.round(radius * 2);
    return b < 1 ? 1 : b > 9 ? 9 : b;
  }

  function drawStars() {
    var currentKey = -1;
    var member;
    var bucket;
    var radius;
    var n;
    var i;

    for (n = 0; n < drawOrder.length; n++) {
      i = drawOrder[n];
      if (projZ[i] <= 0.02) {
        continue;
      }
      if (hovered && hovered.memberMap[i]) {
        continue;
      }
      var key = starKey[i];
      if (key !== currentKey) {
        if (currentKey >= 0) {
          ctx.fill();
        }
        currentKey = key;
        member = key >= 100;
        bucket = key % 100;
        radius = bucket / 2;
        ctx.fillStyle = member ? "#f4f9ff" : "#8fa8c6";
        ctx.globalAlpha = member ? 1 : 0.32;
        ctx.beginPath();
      }
      radius = (key % 100) / 2;
      ctx.moveTo(projX[i] + radius, projY[i]);
      ctx.arc(projX[i], projY[i], radius, 0, TAU);
    }
    if (currentKey >= 0) {
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (!brightIds.length) {
      return;
    }
    var t = performance.now() * 0.001;
    for (n = 0; n < brightIds.length; n++) {
      i = brightIds[n];
      if (projZ[i] <= 0.02) {
        continue;
      }
      if (hovered && hovered.memberMap[i]) {
        continue;
      }
      var mag = stars[i][2];
      var member = (stars[i][3] & hemiBit) !== 0;
      var r = starRadius(mag, member);
      var alpha = member ? 0.9 + 0.1 * Math.sin(t * 1.5 + i) : 0.4;
      if (member) {
        var glow = ctx.createRadialGradient(projX[i], projY[i], 0, projX[i], projY[i], r * 5);
        glow.addColorStop(0, "rgba(224,238,255,.55)");
        glow.addColorStop(1, "rgba(224,238,255,0)");
        ctx.globalAlpha = alpha;
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(projX[i], projY[i], r * 5, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = alpha;
      ctx.fillStyle = member ? "#fdfeff" : "#c9d8ea";
      ctx.beginPath();
      ctx.arc(projX[i], projY[i], r * (member ? 1 : 0.85), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawHovered(con) {
    var ids = con.starIds;
    var visible = 0;
    var sumX = 0;
    var sumY = 0;
    var i;
    var px = [];
    var py = [];

    for (i = 0; i < ids.length; i++) {
      var id = ids[i];
      if (projZ[id] <= 0.15) {
        px[i] = null;
        py[i] = null;
        continue;
      }
      px[i] = projX[id];
      py[i] = projY[id];
      sumX += projX[id];
      sumY += projY[id];
      visible++;
    }

    if (!visible) {
      return null;
    }

    var gx = sumX / visible;
    var gy = sumY / visible;
    var scale = 1.1;

    for (i = 0; i < ids.length; i++) {
      if (px[i] === null) {
        continue;
      }
      px[i] = gx + (px[i] - gx) * scale;
      py[i] = gy + (py[i] - gy) * scale;
    }

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.shadowColor = "rgba(140, 190, 255, .85)";
    ctx.shadowBlur = 12;
    ctx.strokeStyle = "rgba(176, 214, 255, .95)";
    ctx.lineWidth = 1.5;
    for (var li = 0; li < con.lines.length; li++) {
      var line = con.lines[li];
      ctx.beginPath();
      var started = false;
      for (var k = 0; k < line.length; k++) {
        var pos = con.starIndex[line[k]];
        if (pos === undefined || px[pos] === null) {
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
      if (px[i] === null) {
        continue;
      }
      var mag = stars[ids[i]][2];
      var r = starRadius(mag, true) * 1.1;
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(px[i], py[i], r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = "#9fc8ff";
      ctx.beginPath();
      ctx.arc(px[i], py[i], r * 2.2, 0, Math.PI * 2);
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
    if (hoveredLabel !== con.name) {
      hoveredLabel = con.name;
      labelEl.textContent = con.name;
    }
    var half = labelEl.offsetWidth / 2;
    var x = clamp(anchor.x, half + 14, width - half - 14);
    var y = clamp(anchor.y - 22, 40, height - 20);
    labelEl.style.transform = "translate(-50%, -100%) translate(" + x + "px, " + y + "px)";
    labelEl.classList.add("is-visible");
  }

  function updateInfo(con) {
    if (!infoEl) {
      return;
    }
    var id = con ? con.id : "";
    if (id === infoShown) {
      return;
    }
    infoShown = id;
    var text = id ? constellationInfo[id] : "";
    if (!text) {
      infoEl.classList.remove("is-visible");
      return;
    }
    if (infoNameEl) {
      infoNameEl.textContent = con.name;
    }
    if (infoEnEl) {
      infoEnEl.textContent = con.nameEn || "";
    }
    if (infoTextEl) {
      infoTextEl.textContent = text;
    }
    infoEl.classList.add("is-visible");
    hideHint();
  }

  function frame() {
    requestAnimationFrame(frame);
    if (!ready) {
      return;
    }

    if (!dragging) {
      if (Math.abs(speedX) > 0.00002 || Math.abs(speedY) > 0.00002) {
        spinHorizontal(speedX);
        spinVertical(speedY);
        speedX *= 0.94;
        speedY *= 0.94;
      }
    }

    if (Math.abs(fov - fovTarget) > 0.05) {
      fov += (fovTarget - fov) * 0.15;
      updateFocal();
    }

    drawBackground();
    projectAll();
    drawGrid();
    hovered = dragging ? null : hitTest();
    drawStars();
    var anchor = hovered ? drawHovered(hovered) : null;
    updateLabel(hovered, anchor);
    updateInfo(hovered);
  }

  function pointerMove(event) {
    var rect = canvas.getBoundingClientRect();
    pointerX = event.clientX - rect.left;
    pointerY = event.clientY - rect.top;
  }

  canvas.addEventListener("pointerdown", function (event) {
    if (event.button !== undefined && event.button !== 0) {
      return;
    }
    dragging = true;
    dragPointer = event.pointerId;
    lastX = event.clientX;
    lastY = event.clientY;
    speedX = 0;
    speedY = 0;
    pointerMove(event);
    canvas.setPointerCapture(event.pointerId);
    hideHint();
  });

  canvas.addEventListener("pointermove", function (event) {
    pointerMove(event);
    if (!dragging) {
      return;
    }
    var dx = event.clientX - lastX;
    var dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;

    speedX = -dx * 0.00035;
    speedY = dy * 0.0003;
    spinHorizontal(-dx * 0.004);
    spinVertical(dy * 0.003);
  });

  function endDrag() {
    if (!dragging) {
      return;
    }
    dragging = false;
    if (dragPointer !== null && canvas.hasPointerCapture(dragPointer)) {
      canvas.releasePointerCapture(dragPointer);
    }
    dragPointer = null;
  }

  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("pointerleave", function () {
    pointerX = -1;
    pointerY = -1;
    hovered = null;
  });

  canvas.addEventListener(
    "wheel",
    function (event) {
      event.preventDefault();
      fovTarget = clamp(fovTarget * (event.deltaY > 0 ? 1.1 : 0.9), MIN_FOV, MAX_FOV);
      hideHint();
    },
    { passive: false }
  );

  function resetView() {
    yaw = hemiDefaults[hemi].yaw;
    pitch = hemiDefaults[hemi].pitch;
    fovTarget = DEFAULT_FOV;
    speedX = 0;
    speedY = 0;
  }

  canvas.addEventListener("dblclick", resetView);

  var zoomIn = document.querySelector('[data-sky="zoom-in"]');
  var zoomOut = document.querySelector('[data-sky="zoom-out"]');
  var resetBtn = document.querySelector('[data-sky="reset"]');
  var hemiButtons = document.querySelectorAll("[data-hemi]");

  function updateHemiButtons() {
    for (var b = 0; b < hemiButtons.length; b++) {
      var btn = hemiButtons[b];
      var active = btn.getAttribute("data-hemi") === hemi;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    }
  }

  for (var hb = 0; hb < hemiButtons.length; hb++) {
    (function (btn) {
      btn.addEventListener("click", function () {
        setHemisphere(btn.getAttribute("data-hemi"));
      });
    })(hemiButtons[hb]);
  }

  if (zoomIn) {
    zoomIn.addEventListener("click", function () {
      fovTarget = clamp(fovTarget * 0.85, MIN_FOV, MAX_FOV);
    });
  }
  if (zoomOut) {
    zoomOut.addEventListener("click", function () {
      fovTarget = clamp(fovTarget / 0.85, MIN_FOV, MAX_FOV);
    });
  }
  if (resetBtn) {
    resetBtn.addEventListener("click", resetView);
  }

  function hideHint() {
    if (hintEl && !hintEl.classList.contains("is-hidden")) {
      hintEl.classList.add("is-hidden");
    }
  }

  function buildGrid() {
    grid = [];
    var ra;
    var dec;
    for (ra = 0; ra < 360; ra += 30) {
      var meridian = [];
      for (dec = -80; dec <= 80; dec += 5) {
        meridian.push([ra, dec]);
      }
      grid.push(meridian);
    }
    for (dec = -60; dec <= 60; dec += 30) {
      var parallel = [];
      for (ra = 0; ra <= 360; ra += 5) {
        parallel.push([ra, dec]);
      }
      grid.push(parallel);
    }
    var equator = [];
    for (ra = 0; ra <= 360; ra += 2) {
      equator.push([ra, 0]);
    }
    grid.unshift(equator);
  }

  function prepare(raw) {
    stars = raw.stars;
    starsVec = new Float64Array(stars.length * 3);
    brightIds = [];
    for (var i = 0; i < stars.length; i++) {
      var lon = stars[i][0] * DEG;
      var lat = stars[i][1] * DEG;
      starsVec[i * 3] = Math.cos(lat) * Math.cos(lon);
      starsVec[i * 3 + 1] = Math.cos(lat) * Math.sin(lon);
      starsVec[i * 3 + 2] = Math.sin(lat);
      if (stars[i][2] < 1.7) {
        brightIds.push(i);
      }
    }

    projX = new Float64Array(stars.length);
    projY = new Float64Array(stars.length);
    projZ = new Float64Array(stars.length);

    constellationsAll = raw.constellations.map(function (con) {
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
        hem: con.hem,
        lon: con.lon,
        lat: con.lat,
        lines: con.lines,
        starIds: ids,
        starIndex: indexOf,
        memberMap: memberMap
      };
    });

    buildHemiViews();
    setHemiDefaults();
    buildGrid();
    setHemisphere(hemi);
    ready = true;
  }

  function buildHemiViews() {
    hemiKey = {
      north: new Int16Array(stars.length),
      south: new Int16Array(stars.length)
    };
    hemiOrder = { north: [], south: [] };
    ["north", "south"].forEach(function (name) {
      var bit = name === "north" ? 1 : 2;
      var keys = hemiKey[name];
      var order = hemiOrder[name];
      for (var i = 0; i < stars.length; i++) {
        var member = (stars[i][3] & bit) !== 0;
        keys[i] = (member ? 100 : 0) + bucketOf(starRadius(stars[i][2], member));
        order.push(i);
      }
      order.sort(function (a, b) {
        return keys[a] - keys[b] || a - b;
      });
    });
  }

  function setHemiDefaults() {
    var preferred = { north: "UMa", south: "Cru" };
    ["north", "south"].forEach(function (name) {
      var anchor = constellationsAll.filter(function (c) {
        return c.id === preferred[name];
      })[0];
      if (!anchor) {
        anchor = constellationsAll.filter(function (c) {
          return c.hem === name;
        })[0];
      }
      if (anchor) {
        hemiDefaults[name].yaw = anchor.lon * DEG;
        hemiDefaults[name].pitch = clamp(anchor.lat * DEG, -MAX_ALT, MAX_ALT);
      }
    });
  }

  function setHemisphere(name) {
    if (name !== "north" && name !== "south") {
      return;
    }
    hemi = name;
    hemiBit = name === "north" ? 1 : 2;
    if (!hemiKey) {
      updateHemiButtons();
      return;
    }
    starKey = hemiKey[name];
    drawOrder = hemiOrder[name];
    constellations = constellationsAll.filter(function (c) {
      return c.hem === name;
    });
    hovered = null;
    pointerX = -1;
    pointerY = -1;
    speedX = 0;
    speedY = 0;
    yaw = hemiDefaults[name].yaw;
    pitch = hemiDefaults[name].pitch;
    fovTarget = DEFAULT_FOV;
    updateBasis();
    if (labelEl) {
      labelEl.classList.remove("is-visible");
    }
    if (infoEl) {
      infoEl.classList.remove("is-visible");
    }
    infoShown = "";
    updateHemiButtons();
  }


  resize();
  updateBasis();
  requestAnimationFrame(frame);

  if (infoSource) {
    fetch(infoSource)
      .then(function (response) {
        return response.ok ? response.json() : {};
      })
      .then(function (map) {
        constellationInfo = map || {};
        infoShown = "";
      })
      .catch(function () {});
  }

  fetch(source)
    .then(function (response) {
      if (!response.ok) {
        throw new Error("bad status " + response.status);
      }
      return response.json();
    })
    .then(function (raw) {
      prepare(raw);
      document.body.classList.add("sky-fullscreen");
    })
    .catch(function () {
      if (hintEl) {
        hintEl.textContent = "Не удалось загрузить карту звёзд";
      }
    });
})();
