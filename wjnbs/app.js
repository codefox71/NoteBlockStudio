const fileInput = document.getElementById("fileInput");
const playButton = document.getElementById("playButton");
const exportButton = document.getElementById("exportButton");
const metadataPanel = document.getElementById("metadata");
const layersPanel = document.getElementById("layers");
const noteGridPanel = document.getElementById("noteGrid");
const logPanel = document.getElementById("log");
const metaTitle = document.getElementById("metaTitle");
const metaAuthor = document.getElementById("metaAuthor");
const metaDescription = document.getElementById("metaDescription");
const metaTempo = document.getElementById("metaTempo");
const metaLength = document.getElementById("metaLength");
const metaLayers = document.getElementById("metaLayers");
const metaNotes = document.getElementById("metaNotes");
const layerList = document.getElementById("layerList");
const previewGrid = document.getElementById("previewGrid");
const logOutput = document.getElementById("logOutput");

let currentSong = null;
let audioContext = null;
let scheduled = [];

const noteFrequency = (key) => {
  const a4 = 440;
  return a4 * Math.pow(2, (key - 45) / 12);
};

const setHidden = (element, hidden) => {
  element.classList.toggle("hidden", hidden);
};

const countNotes = (song) => {
  return Object.values(song.layers).reduce((sum, layer) => sum + Object.keys(layer.notes).length, 0);
};

const formatDescription = (text) => {
  if (!text) return "(none)";
  return text.replace(/\r/g, "").trim() || "(none)";
};

const clearOutput = () => {
  layerList.innerHTML = "";
  previewGrid.innerHTML = "";
  logOutput.textContent = "";
};

const renderSong = (song) => {
  currentSong = song;
  metaTitle.textContent = song.title || "Untitled";
  metaAuthor.textContent = song.author || "Unknown";
  metaDescription.textContent = formatDescription(song.description);
  metaTempo.textContent = `${song.tempo.toFixed(2)} ticks/s`;
  metaLength.textContent = `${song.length} ticks`;
  metaLayers.textContent = `${song.songHeight} reported, ${Object.keys(song.layers).length} loaded`;
  metaNotes.textContent = countNotes(song);

  setHidden(metadataPanel, false);
  setHidden(layersPanel, false);
  setHidden(noteGridPanel, false);
  setHidden(logPanel, false);
  playButton.disabled = false;
  exportButton.disabled = false;

  layerList.innerHTML = "";
  const sortedLayerIndex = Object.keys(song.layers)
    .map((value) => Number(value))
    .sort((a, b) => a - b);
  sortedLayerIndex.forEach((layerIndex) => {
    const layer = song.layers[layerIndex];
    const noteCount = Object.keys(layer.notes).length;
    const card = document.createElement("div");
    card.className = "layer-card";
    card.innerHTML = `
      <h3>Layer ${layerIndex + 1}: ${layer.name || "Untitled"}</h3>
      <p><strong>Notes:</strong> ${noteCount}</p>
      <p><strong>Volume:</strong> ${layer.volume}</p>
      <p><strong>Locked:</strong> ${layer.locked ? "Yes" : "No"}</p>
    `;
    layerList.appendChild(card);
  });

  const ticksToRender = Math.min(song.length, 16);
  const layerIndices = sortedLayerIndex.slice(0, 8);
  const table = document.createElement("table");
  table.className = "preview-table";
  const headerRow = document.createElement("tr");
  headerRow.innerHTML = `<th>Layer</th>${Array.from({ length: ticksToRender }, (_, index) => `<th>${index}</th>`).join("")}`;
  table.appendChild(headerRow);

  layerIndices.forEach((layerIndex) => {
    const layer = song.layers[layerIndex];
    const row = document.createElement("tr");
    row.innerHTML = `<td>${layerIndex + 1}</td>` +
      Array.from({ length: ticksToRender }, (_, tick) => {
        const note = layer.notes[tick];
        return `<td class="note-cell ${note ? "has-note" : ""}">${note ? `${note.instrument}/${note.key}` : ""}</td>`;
      }).join("");
    table.appendChild(row);
  });

  previewGrid.innerHTML = "";
  previewGrid.appendChild(table);
  logOutput.textContent = "Loaded Wjnbs song successfully.";
};

const stopPlayback = () => {
  scheduled.forEach((stop) => stop());
  scheduled = [];
};

const playSong = () => {
  if (!currentSong) return;
  stopPlayback();
  if (!audioContext) {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
  }
  const startTime = audioContext.currentTime + 0.1;
  const tickDuration = 1 / Math.max(currentSong.tempo, 0.01);

  Object.values(currentSong.layers).forEach((layer) => {
    Object.entries(layer.notes).forEach(([tickString, note]) => {
      const tick = Number(tickString);
      const when = startTime + tick * tickDuration;
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const frequency = noteFrequency(note.key);
      oscillator.frequency.value = frequency;
      oscillator.type = "sine";
      gain.gain.value = 0.12;
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(when);
      oscillator.stop(when + tickDuration * 0.9);
      scheduled.push(() => {
        oscillator.disconnect();
        gain.disconnect();
      });
    });
  });
  logOutput.textContent = `Playing ${metaTitle.textContent} at ${currentSong.tempo.toFixed(2)} ticks/s.`;
};

fileInput.addEventListener("change", async (event) => {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  clearOutput();
  playButton.disabled = true;
  exportButton.disabled = true;
  try {
    const song = await Wjnbs.loadFile(file);
    renderSong(song);
    logOutput.textContent = `Loaded ${file.name}.`;
  } catch (error) {
    logOutput.textContent = `Unable to parse file: ${error.message}`;
    setHidden(metadataPanel, false);
    setHidden(layersPanel, true);
    setHidden(noteGridPanel, true);
    setHidden(logPanel, false);
  }
});

exportButton.addEventListener("click", () => {
  if (!currentSong) return;
  try {
    const data = Wjnbs.toNbs(currentSong);
    const blob = new Blob([data], { type: "application/octet-stream" });
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(blob);
    const fileName = `${currentSong.title ? currentSong.title.replace(/[^a-z0-9_-]/gi, "_") : "wjnbs_song"}.nbs`;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(anchor.href);
    logOutput.textContent = `Exported ${fileName}.`;
  } catch (error) {
    logOutput.textContent = `Unable to export NBS: ${error.message}`;
  }
});

playButton.addEventListener("click", () => {
  if (playButton.textContent === "Stop") {
    stopPlayback();
    playButton.textContent = "Play song";
    logOutput.textContent = "Playback stopped.";
    return;
  }
  playSong();
  playButton.textContent = "Stop";
  setTimeout(() => {
    playButton.textContent = "Play song";
  }, currentSong.length * (1000 / Math.max(currentSong.tempo, 0.01)) + 1000);
});
