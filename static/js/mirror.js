(function () {
  "use strict";

  var root = document.getElementById("mirror");
  if (!root) {
    return;
  }

  var video = document.getElementById("mirror-video");
  if (!video) {
    return;
  }

  var canvas = document.getElementById("mirror-fireworks");
  var stage = document.getElementById("mirror-stage");
  var overlay = document.getElementById("mirror-overlay");
  var startBtn = document.getElementById("mirror-start");
  var stopBtn = document.getElementById("mirror-stop");
  var manualBtn = document.getElementById("mirror-manual");
  var statusEl = document.getElementById("mirror-status");
  var badge = document.getElementById("mirror-face");
  var reward = document.getElementById("mirror-reward");

  var bundleUrl = root.getAttribute("data-bundle");
  var wasmPath = root.getAttribute("data-wasm");
  var modelUrl = root.getAttribute("data-model");

  var fireworks = window.createFireworks(canvas);
  var stream = null;
  var landmarker = null;
  var loading = null;
  var loopId = null;
  var lastVideoTime = -1;
  var smileSince = 0;
  var smileValue = 0;
  var nextAllowed = 0;
  var lastFaceAt = 0;
  var revealed = false;
  var faceVisible = false;

  function setStatus(text) {
    if (statusEl && statusEl.textContent !== text) {
      statusEl.textContent = text;
    }
  }

  function showFace(visible) {
    if (!badge) {
      return;
    }
    if (faceVisible !== visible) {
      faceVisible = visible;
      badge.hidden = !visible;
    }
  }

  function resizeCanvas() {
    fireworks.resize();
  }

  if (window.ResizeObserver) {
    new ResizeObserver(resizeCanvas).observe(stage);
  }
  window.addEventListener("resize", resizeCanvas);
  window.addEventListener("orientationchange", resizeCanvas);

  function reveal(options) {
    if (!reward) {
      return;
    }
    var first = !revealed;
    revealed = true;
    reward.hidden = false;
    if (first && (!options || options.scroll !== false)) {
      window.setTimeout(function () {
        reward.classList.add("is-shown");
        reward.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 500);
    } else {
      reward.classList.add("is-shown");
    }
  }

  function celebrate() {
    fireworks.launch(3);
    stage.classList.remove("is-burst");
    void stage.offsetWidth;
    stage.classList.add("is-burst");
    reveal();
  }

  function categoryScore(categories, names) {
    var best = 0;
    for (var i = 0; i < categories.length; i++) {
      if (names.indexOf(categories[i].categoryName) !== -1) {
        best = Math.max(best, categories[i].score || 0);
      }
    }
    return best;
  }

  function handleResult(result, now) {
    var face = result && result.faceBlendshapes && result.faceBlendshapes[0];
    if (!face || !face.categories || !face.categories.length) {
      if (faceVisible && now - lastFaceAt > 1200) {
        showFace(false);
        setStatus("Не вижу лица — встаньте напротив камеры и включите свет");
      }
      return;
    }

    lastFaceAt = now;
    showFace(true);

    var smile = Math.min(
      categoryScore(face.categories, ["mouthSmileLeft"]),
      categoryScore(face.categories, ["mouthSmileRight"])
    );
    smileValue = smileValue * 0.55 + smile * 0.45;

    if (smileValue > 0.32) {
      if (!smileSince) {
        smileSince = now;
      }
      if (now - smileSince > 200 && now > nextAllowed) {
        nextAllowed = now + 1100;
        celebrate();
      }
      setStatus("Вижу улыбку ✦");
    } else {
      smileSince = 0;
      setStatus("Улыбнитесь — и взлетит фейерверк");
    }
  }

  function tick() {
    loopId = window.requestAnimationFrame(tick);
    if (!landmarker || !video.videoWidth) {
      return;
    }
    if (video.currentTime === lastVideoTime) {
      return;
    }
    lastVideoTime = video.currentTime;
    var now = performance.now();
    var result;
    try {
      result = landmarker.detectForVideo(video, now);
    } catch (error) {
      return;
    }
    handleResult(result, now);
  }

  function startLoop() {
    if (loopId === null) {
      loopId = window.requestAnimationFrame(tick);
    }
  }

  function stopLoop() {
    if (loopId !== null) {
      window.cancelAnimationFrame(loopId);
      loopId = null;
    }
    lastVideoTime = -1;
    smileSince = 0;
    smileValue = 0;
    showFace(false);
  }

  async function loadModel() {
    if (landmarker) {
      return landmarker;
    }
    if (loading) {
      return loading;
    }
    loading = (async function () {
      var module = await import(bundleUrl);
      var fileset = await module.FilesetResolver.forVisionTasks(wasmPath);
      var options = {
        baseOptions: { modelAssetPath: modelUrl, delegate: "GPU" },
        runningMode: "VIDEO",
        numFaces: 1,
        outputFaceBlendshapes: true
      };
      try {
        landmarker = await module.FaceLandmarker.createFromOptions(fileset, options);
      } catch (error) {
        options.baseOptions.delegate = "CPU";
        landmarker = await module.FaceLandmarker.createFromOptions(fileset, options);
      }
      return landmarker;
    })();

    try {
      return await loading;
    } finally {
      loading = null;
    }
  }

  function stopCamera() {
    stopLoop();
    if (stream) {
      stream.getTracks().forEach(function (track) {
        track.stop();
      });
      stream = null;
    }
    video.srcObject = null;
    stage.classList.remove("is-live");
    stopBtn.hidden = true;
    overlay.hidden = false;
    startBtn.disabled = false;
    startBtn.textContent = "Включить камеру заново";
    setStatus("Камера выключена");
  }

  async function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStatus("Браузер не пускает к камере. Нажмите «Показать фейерверк».");
      return;
    }

    startBtn.disabled = true;
    setStatus("Запрашиваем доступ к камере…");

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      });
    } catch (error) {
      startBtn.disabled = false;
      if (error && error.name === "NotAllowedError") {
        setStatus("Доступ к камере запрещён — можно нажать «Показать фейерверк»");
      } else if (error && error.name === "NotFoundError") {
        setStatus("Камера не найдена — нажмите «Показать фейерверк»");
      } else {
        setStatus("Не удалось включить камеру — нажмите «Показать фейерверк»");
      }
      return;
    }

    video.srcObject = stream;
    try {
      await video.play();
    } catch (error) {
      setStatus("Камера включена, но видео не запустилось");
    }

    overlay.hidden = true;
    stopBtn.hidden = false;
    stage.classList.add("is-live");
    setStatus("Загружаем распознавание лица…");

    try {
      await loadModel();
    } catch (error) {
      stopBtn.hidden = true;
      overlay.hidden = false;
      startBtn.disabled = false;
      setStatus("Не удалось загрузить модель распознавания — попробуйте обновить страницу");
      return;
    }

    setStatus("Улыбнитесь — и взлетит фейерверк");
    startLoop();
  }

  startBtn.addEventListener("click", startCamera);
  stopBtn.addEventListener("click", stopCamera);
  manualBtn.addEventListener("click", function () {
    celebrate();
    setStatus("Фейерверк вручную. Камеру можно включить кнопкой выше.");
  });

  window.addEventListener("pagehide", function () {
    stopLoop();
    if (stream) {
      stream.getTracks().forEach(function (track) {
        track.stop();
      });
    }
  });

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      stopLoop();
    } else if (stream) {
      startLoop();
    }
  });

  if (new URLSearchParams(window.location.search).has("seed")) {
    reveal({ scroll: false });
  }
})();
