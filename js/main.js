(function () {
  "use strict";

  var fs, path, childProcess;
  var languageInput = document.getElementById("language");
  var modelInput = document.getElementById("model");
  var refreshButton = document.getElementById("refreshSelection");
  var generateButton = document.getElementById("generate");
  var selectedClipBox = document.getElementById("selectedClip");
  var statusBox = document.getElementById("status");
  var currentClip = null;
  var nodeReady = false;

  function setStatus(message, kind) {
    statusBox.className = "status" + (kind ? " " + kind : "");
    statusBox.textContent = message;
  }

  function initNode() {
    try {
      var nodeRequire = null;
      if (window.cep_node && typeof window.cep_node.require === "function") {
        nodeRequire = window.cep_node.require;
      } else if (typeof require === "function") {
        nodeRequire = require;
      }
      if (!nodeRequire) throw new Error("Node.js tidak aktif pada panel CEP. Periksa --enable-nodejs di manifest.xml.");
      fs = nodeRequire("fs");
      path = nodeRequire("path");
      childProcess = nodeRequire("child_process");
      nodeReady = true;
      return true;
    } catch (e) {
      setStatus("Inisialisasi Node.js gagal: " + e.message, "error");
      return false;
    }
  }

  function extensionRoot() {
    /* __dirname is supplied by CEP's Node module loader. */
    return path.resolve(__dirname, "..");
  }

  function evalHost(functionName, callback) {
    if (!window.__adobe_cep__ || typeof window.__adobe_cep__.evalScript !== "function") {
      callback(null, "CEP evalScript tidak tersedia. Panel harus dibuka dari Premiere Pro.");
      return;
    }
    try {
      window.__adobe_cep__.evalScript(functionName + "()", function (result) {
        if (!result || result === "EvalScript error." || result === "undefined") {
          callback(result, "Premiere gagal menjalankan " + functionName + ". Periksa ScriptPath host.jsx pada manifest.xml.");
        } else {
          callback(result, null);
        }
      });
    } catch (e) {
      callback(null, "Gagal memanggil ExtendScript: " + e.message);
    }
  }

  function parseClipResult(result) {
    if (typeof result !== "string") throw new Error("Premiere tidak mengembalikan teks. Hasil: " + String(result));
    return JSON.parse(result);
  }

  function refreshSelection() {
    refreshButton.disabled = true;
    selectedClipBox.textContent = "Membaca pilihan di timeline...";
    setStatus("Meminta data klip dari Premiere...", "");
    evalHost("autosubtitleGetSelectedClip", function (result, error) {
      refreshButton.disabled = false;
      if (error) {
        currentClip = null;
        selectedClipBox.textContent = "Klip belum terdeteksi";
        setStatus(error, "error");
        return;
      }
      try {
        var data = parseClipResult(result);
        if (!data.ok) {
          currentClip = null;
          selectedClipBox.textContent = "Belum ada klip yang valid dipilih.";
          setStatus(data.message || "Pilih satu klip di timeline.", "error");
          return;
        }
        currentClip = data;
        selectedClipBox.textContent = data.name;
        setStatus("Klip terdeteksi. Siap dibuat subtitle.", "success");
      } catch (e) {
        currentClip = null;
        selectedClipBox.textContent = "Respons Premiere tidak dikenali";
        setStatus("Gagal membaca respons Premiere: " + e.message + " | " + String(result), "error");
      }
    });
  }

  function makeOutputPath(sourcePath) {
    var folder = path.dirname(sourcePath);
    var base = path.basename(sourcePath, path.extname(sourcePath));
    return path.join(folder, base + "_AutoSubtitle.srt");
  }

  function createSubtitle() {
    if (!nodeReady && !initNode()) return;
    generateButton.disabled = true;
    refreshButton.disabled = true;
    setStatus("Memeriksa klip yang dipilih di timeline...", "");

    evalHost("autosubtitleGetSelectedClip", function (result, error) {
      refreshButton.disabled = false;
      if (error) {
        generateButton.disabled = false;
        setStatus(error, "error");
        return;
      }

      var clip;
      try { clip = parseClipResult(result); }
      catch (e) {
        generateButton.disabled = false;
        setStatus("Respons Premiere tidak valid: " + e.message, "error");
        return;
      }

      if (!clip.ok) {
        currentClip = null;
        selectedClipBox.textContent = "Belum ada klip yang valid dipilih.";
        generateButton.disabled = false;
        setStatus(clip.message || "Pilih satu klip di timeline.", "error");
        return;
      }

      currentClip = clip;
      selectedClipBox.textContent = clip.name;

      var root = extensionRoot();
      var backendRoot = path.join(root, "backend");
      var scriptPath = path.join(backendRoot, "transcribe.py");
      var venvPython = path.join(backendRoot, ".venv", "Scripts", "python.exe");
      if (!fs.existsSync(scriptPath)) {
        generateButton.disabled = false;
        setStatus("Backend tidak ditemukan: " + scriptPath, "error");
        return;
      }
      if (!fs.existsSync(venvPython)) {
        generateButton.disabled = false;
        setStatus("Python virtual environment tidak ditemukan: " + venvPython + "\nPastikan folder .venv berada di dalam backend plugin.", "error");
        return;
      }

      var outputPath = makeOutputPath(clip.path);
      var args = [scriptPath, clip.path,
        "--language", languageInput.value,
        "--model", modelInput.value,
        "--start", String(clip.sourceIn),
        "--end", String(clip.sourceOut),
        "--timeline-offset", String(clip.timelineStart),
        "--output", outputPath
      ];

      setStatus("Memproses klip: " + clip.name + "\nMenjalankan Whisper " + modelInput.value + "...", "");
      var output = "";
      var errors = "";
      var child;
      try {
        child = childProcess.spawn(venvPython, args, { cwd: backendRoot, windowsHide: true });
      } catch (spawnError) {
        generateButton.disabled = false;
        setStatus("Gagal memulai Python: " + spawnError.message, "error");
        return;
      }

      child.stdout.on("data", function (data) {
        output += data.toString();
        setStatus(output.slice(-1800) || "Whisper sedang bekerja...", "");
      });
      child.stderr.on("data", function (data) {
        errors += data.toString();
        setStatus((errors || "") .slice(-1800), "");
      });
      child.on("error", function (e) {
        generateButton.disabled = false;
        setStatus("Python tidak dapat dijalankan: " + e.message, "error");
      });
      child.on("close", function (code) {
        generateButton.disabled = false;
        if (code === 0 && fs.existsSync(outputPath)) {
          setStatus((output || "Transkripsi selesai.") + "\nSRT dibuat: " + outputPath + "\nImpor SRT ke Project panel Premiere, lalu tarik ke sequence.", "success");
        } else {
          setStatus((errors || output || "Proses transkripsi gagal.") + "\nExit code: " + code, "error");
        }
      });
    });
  }

  refreshButton.addEventListener("click", refreshSelection);
  generateButton.addEventListener("click", createSubtitle);
  if (!initNode()) {
    selectedClipBox.textContent = "Panel aktif, Node.js belum siap";
  } else {
    refreshSelection();
  }
})();
