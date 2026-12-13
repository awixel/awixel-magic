(function () {
  "use strict";

  function createFireworks(canvas) {
    var ctx = canvas.getContext("2d");
    var particles = [];
    var dpr = 1;
    var frame = null;
    var lastTime = 0;
    var width = 0;
    var height = 0;

    function resize() {
      var rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function random(min, max) {
      return min + Math.random() * (max - min);
    }

    function spark(x, y, angle, speed, hue, life) {
      particles.push({
        kind: "spark",
        x: x,
        y: y,
        prevX: x,
        prevY: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        hue: hue,
        life: life,
        maxLife: life,
        size: random(1.2, 2.6)
      });
    }

    function explode(x, y, hue) {
      var count = 70 + Math.round(Math.random() * 40);
      var ring = random(0.55, 1);
      for (var i = 0; i < count; i++) {
        var angle = (Math.PI * 2 * i) / count + random(-0.06, 0.06);
        var speed = random(70, 260) * ring;
        spark(x, y, angle, speed, hue + random(-18, 18), random(0.8, 1.5));
      }
      for (var j = 0; j < 14; j++) {
        spark(x, y, random(0, Math.PI * 2), random(10, 60), hue + random(-30, 30), random(1.4, 2.2));
      }
    }

    function rocket(x, targetY, hue) {
      particles.push({
        kind: "rocket",
        x: x,
        y: height,
        prevX: x,
        prevY: height,
        vx: random(-14, 14),
        vy: -random(420, 540),
        targetY: targetY,
        hue: hue,
        life: 2,
        maxLife: 2,
        size: 2.4
      });
    }

    function step(now) {
      var dt = Math.min((now - lastTime) / 1000, 0.05) || 0;
      lastTime = now;
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";

      for (var i = particles.length - 1; i >= 0; i--) {
        var p = particles[i];
        p.prevX = p.x;
        p.prevY = p.y;

        if (p.kind === "rocket") {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vy += 240 * dt;
          if (p.y <= p.targetY || p.vy >= -40) {
            explode(p.x, p.y, p.hue);
            particles.splice(i, 1);
            continue;
          }
          ctx.strokeStyle = "hsla(" + p.hue + ", 90%, 72%, .9)";
          ctx.lineWidth = p.size;
          ctx.beginPath();
          ctx.moveTo(p.prevX, p.prevY);
          ctx.lineTo(p.x, p.y + 12);
          ctx.stroke();
          continue;
        }

        p.life -= dt;
        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }

        p.vy += 130 * dt;
        p.vx *= 1 - 0.9 * dt;
        p.vy *= 1 - 0.9 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        var t = p.life / p.maxLife;
        var alpha = t < 0.35 ? t / 0.35 : 1;
        ctx.strokeStyle = "hsla(" + p.hue + ", 95%, " + (58 + 22 * t) + "%, " + alpha + ")";
        ctx.lineWidth = p.size * (0.4 + 0.6 * t);
        ctx.beginPath();
        ctx.moveTo(p.prevX, p.prevY);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();

        if (t > 0.7) {
          ctx.fillStyle = "hsla(" + p.hue + ", 100%, 88%, " + alpha + ")";
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.globalCompositeOperation = "source-over";

      if (particles.length) {
        frame = requestAnimationFrame(step);
      } else {
        frame = null;
        lastTime = 0;
      }
    }

    function start() {
      if (frame === null) {
        lastTime = performance.now();
        frame = requestAnimationFrame(step);
      }
    }

    function launch(count) {
      if (!width || !height) {
        resize();
      }
      var shots = count || 1;
      for (var i = 0; i < shots; i++) {
        var x = random(width * 0.14, width * 0.86);
        var y = random(height * 0.12, height * 0.45);
        var hue = random(0, 360);
        window.setTimeout(function (px, py, h) {
          rocket(px, py, h);
          start();
        }, i * 180, x, y, hue);
      }
      start();
    }

    function clear() {
      particles.length = 0;
      if (frame !== null) {
        cancelAnimationFrame(frame);
        frame = null;
      }
      ctx.clearRect(0, 0, width, height);
    }

    resize();
    return {
      resize: resize,
      launch: launch,
      clear: clear,
      burst: function () {
        if (!width || !height) {
          resize();
        }
        explode(random(width * 0.2, width * 0.8), random(height * 0.15, height * 0.45), random(0, 360));
        start();
      }
    };
  }

  window.createFireworks = createFireworks;
})();
