class WjnbsSong {
  constructor(data = {}) {
    this.title = data.title || "";
    this.author = data.author || "";
    this.description = data.description || "";
    this.original_author = data.original_author || "";
    this.imported_name = data.imported_name || "";
    this.tempo = data.tempo || 0;
    this.length = data.length || 0;
    this.songHeight = data.songHeight || 0;
    this.layers = data.layers || {};
  }
}

class WjnbsLayer {
  constructor() {
    this.notes = {};
    this.volume = 100;
    this.name = "";
    this.locked = false;
    this.stereo = 0;
  }

  setNote(tick, note) {
    this.notes[tick] = note;
  }
}

class WjnbsNote {
  constructor(instrument, key) {
    this.instrument = instrument;
    this.key = key;
    this.pitch = Wjnbs.keyToPitch[this.key - 33] || 0;
  }

  get packet() {
    return {
      soundId: Wjnbs.instrumentIds[this.instrument] || 76,
      soundCategory: 0,
      x: 0,
      y: 0,
      z: 0,
      volume: 1,
      pitch: this.pitch,
    };
  }
}

const Wjnbs = {
  Song: WjnbsSong,
  Layer: WjnbsLayer,
  Note: WjnbsNote,
  keyToPitch: {
    0: 0.5,
    1: 0.53,
    2: 0.56,
    3: 0.6,
    4: 0.63,
    5: 0.67,
    6: 0.7,
    7: 0.76,
    8: 0.8,
    9: 0.84,
    10: 0.9,
    11: 0.94,
    12: 1.0,
    13: 1.06,
    14: 1.12,
    15: 1.18,
    16: 1.26,
    17: 1.34,
    18: 1.42,
    19: 1.5,
    20: 1.6,
    21: 1.68,
    22: 1.78,
    23: 1.88,
    24: 2.0,
  },
  instrumentIds: {
    0: 76,
    1: 70,
    2: 71,
    3: 79,
    4: 78,
    5: 75,
    6: 74,
    7: 72,
    8: 73,
    9: 80,
    10: 80,
    11: null,
    12: null,
    13: null,
    14: null,
    15: null,
  },

  parse(data) {
    const buffer = data instanceof ArrayBuffer ? new Uint8Array(data) : data;
    const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
    let offset = 0;

    const readByte = () => view.getUint8(offset++);
    const readShort = () => {
      const value = view.getUint16(offset, true);
      offset += 2;
      return value;
    };
    const readInt = () => {
      const value = view.getUint32(offset, true);
      offset += 4;
      return value;
    };
    const readIString = () => {
      const length = readShort();
      let result = "";
      for (let i = 0; i < length; i++) {
        result += String.fromCharCode(readByte());
      }
      return result;
    };

    readShort(); // ignore header length / magic
    const version = readByte();
    const vanillaInstruments = readByte();
    const length = readShort();
    const songHeight = readShort();

    const title = readIString();
    const author = readIString();
    const original_author = readIString();
    const description = readIString();

    const tempo = readShort() / 100;
    readByte(); // auto save
    readByte(); // auto save duration
    readByte(); // time signature

    readInt();
    readInt();
    readInt();
    readInt();
    readInt();

    const imported_name = readIString();
    readByte(); // loop
    readByte(); // max loop
    readShort(); // loop start

    const layers = {};

    const setNote = (layerIndex, ticks, instrument, key) => {
      let layer = layers[layerIndex];
      if (!layer) {
        layer = new WjnbsLayer();
        layers[layerIndex] = layer;
      }
      layer.setNote(ticks, new WjnbsNote(instrument, key));
    };

    let tick = -1;
    while (true) {
      const jumpTicks = readShort();
      if (jumpTicks === 0) break;
      tick += jumpTicks;
      let layer = -1;
      while (true) {
        const jumpLayers = readShort();
        if (jumpLayers === 0) break;
        layer += jumpLayers;
        const instrument = readByte();
        const key = readByte();
        const velocity = readByte();
        const panning = readByte();
        const pitch = readShort();
        setNote(layer, tick, instrument, key);
      }
    }

    for (let i = 0; i < songHeight; i++) {
      const layer = layers[i];
      if (layer) {
        layer.name = readIString();
        layer.locked = !!readByte();
        layer.volume = readByte();
        layer.stereo = readByte();
      } else {
        readIString();
        readByte();
        readByte();
        readByte();
      }
    }

    return new WjnbsSong({
      title,
      author,
      description,
      original_author,
      imported_name,
      tempo,
      length,
      songHeight,
      layers,
    });
  },

  async loadFile(file) {
    const lowerName = file.name.toLowerCase();
    const buffer = await file.arrayBuffer();
    if (lowerName.endsWith(".mid") || lowerName.endsWith(".midi")) {
      return Wjnbs.fromMidi(new Uint8Array(buffer));
    }
    return Wjnbs.parse(new Uint8Array(buffer));
  },

  fromMidi(buffer) {
    const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
    let offset = 0;

    const readUint8 = () => view.getUint8(offset++);
    const readUint16 = () => {
      const value = view.getUint16(offset, false);
      offset += 2;
      return value;
    };
    const readUint32 = () => {
      const value = view.getUint32(offset, false);
      offset += 4;
      return value;
    };
    const readVarInt = () => {
      let value = 0;
      while (true) {
        const byte = readUint8();
        value = (value << 7) | (byte & 0x7f);
        if (!(byte & 0x80)) break;
      }
      return value;
    };

    const expect = (text) => {
      for (let i = 0; i < text.length; i++) {
        if (String.fromCharCode(readUint8()) !== text[i]) {
          throw new Error(`Invalid MIDI header, expected ${text}`);
        }
      }
    };

    expect("MThd");
    const headerLength = readUint32();
    const format = readUint16();
    const trackCount = readUint16();
    const division = readUint16();
    if (headerLength < 6) throw new Error("Invalid MIDI header length");

    const noteEvents = [];
    const channelProgram = new Array(16).fill(0);
    let tempoMicroseconds = 500000;

    for (let trackIndex = 0; trackIndex < trackCount; trackIndex++) {
      expect("MTrk");
      const trackLength = readUint32();
      const trackEnd = offset + trackLength;
      let tick = 0;
      let runningStatus = null;

      while (offset < trackEnd) {
        tick += readVarInt();
        let status = readUint8();
        if (status < 0x80) {
          if (runningStatus === null) {
            throw new Error("Invalid MIDI running status");
          }
          offset--;
          status = runningStatus;
        } else {
          runningStatus = status;
        }

        if (status === 0xff) {
          const metaType = readUint8();
          const length = readVarInt();
          if (metaType === 0x51 && length === 3) {
            tempoMicroseconds = (readUint8() << 16) | (readUint8() << 8) | readUint8();
          } else {
            offset += length;
          }
          continue;
        }

        if (status === 0xf0 || status === 0xf7) {
          const length = readVarInt();
          offset += length;
          continue;
        }

        const eventType = status & 0xf0;
        const channel = status & 0x0f;
        if (eventType === 0xc0 || eventType === 0xd0) {
          const dataByte = readUint8();
          if (eventType === 0xc0) channelProgram[channel] = dataByte;
          continue;
        }

        const param1 = readUint8();
        const param2 = eventType === 0xc0 || eventType === 0xd0 ? null : readUint8();

        if (eventType === 0x90 && param2 !== 0) {
          noteEvents.push({
            tick,
            channel,
            key: param1,
            velocity: param2,
            program: channelProgram[channel],
            trackIndex,
          });
        }
      }
    }

    const song = new WjnbsSong({
      title: "Imported MIDI",
      author: "",
      description: "Converted from MIDI.",
      original_author: "",
      imported_name: "",
      tempo: (division * 1_000_000) / tempoMicroseconds,
      length: 0,
      songHeight: 0,
      layers: {},
    });

    const layerMap = {};
    const maxLayer = Math.min(15, trackCount - 1);
    noteEvents.forEach((event) => {
      const layerIndex = Math.min(event.trackIndex, maxLayer);
      const instrument = Wjnbs.midiProgramToNbs(event.program, event.channel);
      const key = Math.max(0, Math.min(87, event.key - 33));
      if (key < 0 || key > 87) return;
      if (!song.layers[layerIndex]) {
        song.layers[layerIndex] = new WjnbsLayer();
      }
      song.layers[layerIndex].setNote(event.tick, new WjnbsNote(instrument, key));
      song.layers[layerIndex].name = `Track ${layerIndex + 1}`;
      song.length = Math.max(song.length, event.tick + 1);
      layerMap[layerIndex] = true;
    });

    song.songHeight = Math.max(1, Object.keys(layerMap).length);
    if (song.songHeight === 0) {
      song.layers[0] = new WjnbsLayer();
      song.songHeight = 1;
    }

    return song;
  },

  midiProgramToNbs(program, channel) {
    if (channel === 9) return 3;
    if (program < 8) return 0;
    if (program < 16) return 1;
    if (program < 24) return 2;
    if (program < 32) return 4;
    if (program < 40) return 5;
    if (program < 48) return 6;
    if (program < 56) return 7;
    if (program < 64) return 8;
    if (program < 72) return 9;
    return 0;
  },

  toNbs(song) {
    const bytes = [];
    const writeByte = (value) => bytes.push(value & 0xff);
    const writeShort = (value) => {
      bytes.push((value >> 0) & 0xff, (value >> 8) & 0xff);
    };
    const writeInt = (value) => {
      bytes.push((value >> 0) & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, (value >> 24) & 0xff);
    };
    const writeString = (value) => {
      const encoded = Array.from(value || "", (char) => char.charCodeAt(0) & 0xff);
      writeShort(encoded.length);
      encoded.forEach((code) => bytes.push(code));
    };

    writeShort(0); // placeholder for total length
    writeByte(0);
    writeByte(1);
    writeShort(song.length || 0);
    writeShort(song.songHeight || 0);
    writeString(song.title);
    writeString(song.author);
    writeString(song.original_author);
    writeString(song.description);
    writeShort(Math.round((song.tempo || 0) * 100));
    writeByte(0);
    writeByte(0);
    writeByte(4);
    writeInt(0);
    writeInt(0);
    writeInt(0);
    writeInt(0);
    writeInt(0);
    writeString(song.imported_name);
    writeByte(0);
    writeByte(0);
    writeShort(0);

    const layerIndices = Object.keys(song.layers).map(Number).sort((a, b) => a - b);
    const tickMap = new Map();
    layerIndices.forEach((layerIndex) => {
      const layer = song.layers[layerIndex];
      Object.entries(layer.notes).forEach(([tickStr, noteObj]) => {
        const tick = Number(tickStr);
        if (!tickMap.has(tick)) tickMap.set(tick, []);
        tickMap.get(tick).push({ layerIndex, note: noteObj });
      });
    });

    const sortedTicks = Array.from(tickMap.keys()).sort((a, b) => a - b);
    let previousTick = 0;
    sortedTicks.forEach((tick) => {
      const jumpTicks = tick - previousTick;
      writeShort(jumpTicks);
      previousTick = tick;
      let previousLayer = -1;
      const notes = tickMap.get(tick).sort((a, b) => a.layerIndex - b.layerIndex);
      notes.forEach(({ layerIndex, note }) => {
        const jumpLayers = layerIndex - previousLayer;
        writeShort(jumpLayers);
        previousLayer = layerIndex;
        writeByte(note.instrument || 0);
        writeByte(note.key || 0);
        writeByte(100);
        writeByte(0);
        writeShort(0);
      });
      writeShort(0);
    });
    writeShort(0);

    const totalLayers = Math.max(song.songHeight, layerIndices.length, Math.max(0, ...layerIndices) + 1);
    for (let i = 0; i < totalLayers; i++) {
      const layer = song.layers[i];
      if (layer) {
        writeString(layer.name);
        writeByte(layer.locked ? 1 : 0);
        writeByte(layer.volume);
        writeByte(layer.stereo);
      } else {
        writeString("");
        writeByte(0);
        writeByte(100);
        writeByte(0);
      }
    }

    const totalLength = bytes.length - 2;
    bytes[0] = totalLength & 0xff;
    bytes[1] = (totalLength >> 8) & 0xff;
    return new Uint8Array(bytes);
  },
};

window.Wjnbs = Wjnbs;
