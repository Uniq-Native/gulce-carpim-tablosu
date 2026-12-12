/* Captain Nova Konuşma Atölyesi ses işçileri (AudioWorklet).
   - "mikrofon": bağlamın hızındaki sesi 16 kHz'e indirir, 100 ms'lik 16-bit PCM parçalar yollar (+ ses düzeyi).
   - "oynatici": 24 kHz model sesini sıraya alır, bağlamın hızına çevirerek takılmadan çalar.
     "temizle" mesajı (araya girme) sıradaki her şeyi atar. Çalma başlayınca/bitince haber verir. */

class Mikrofon extends AudioWorkletProcessor {
  constructor() {
    super();
    this.adim = sampleRate / 16000;
    this.konum = 0;
    this.parca = new Int16Array(1600);
    this.n = 0;
    this.guc = 0;
    this.say = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    /* Basit aşağı örnekleme: her çıkış örneği, kapsadığı giriş örneklerinin ortalaması */
    let i = this.konum;
    while (i < ch.length) {
      const bas = Math.floor(i), son = Math.min(ch.length, Math.floor(i + this.adim));
      let t = 0, k = 0;
      for (let j = bas; j < son; j++) { t += ch[j]; k++; }
      const v = k ? t / k : ch[bas];
      const s = Math.max(-1, Math.min(1, v));
      this.parca[this.n++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      this.guc += s * s; this.say++;
      if (this.n === this.parca.length) {
        const buf = this.parca.buffer;
        this.port.postMessage({ pcm: buf, duzey: Math.sqrt(this.guc / this.say) }, [buf]);
        this.parca = new Int16Array(1600); this.n = 0; this.guc = 0; this.say = 0;
      }
      i += this.adim;
    }
    this.konum = i - ch.length;
    return true;
  }
}

class Oynatici extends AudioWorkletProcessor {
  constructor() {
    super();
    this.adim = 24000 / sampleRate;
    this.sira = [];      /* Float32Array parçaları (24 kHz) */
    this.konum = 0;      /* ilk parçadaki kesirli konum */
    this.bekleyen = 0;   /* sıradaki örnek sayısı */
    this.caliyor = false;
    this.tamponla = true; /* tur başında kısa tampon: ağ dalgalanmasında takılmasın */
    this.akisBitti = false;
    this.port.onmessage = (e) => {
      const m = e.data;
      if (m.ses) { this.sira.push(m.ses); this.bekleyen += m.ses.length; this.akisBitti = false; }
      else if (m.temizle) { this.sira = []; this.konum = 0; this.bekleyen = 0; this.tamponla = true; this.durum(false); }
      else if (m.son) { this.akisBitti = true; }
    };
  }
  durum(c) { if (c !== this.caliyor) { this.caliyor = c; this.port.postMessage({ caliyor: c }); } }
  ornek(ofs) {
    /* sıradaki ofs. örnek (ilk parçadan başlayarak) */
    let p = 0;
    while (p < this.sira.length && ofs >= this.sira[p].length) { ofs -= this.sira[p].length; p++; }
    return p < this.sira.length ? this.sira[p][ofs] : 0;
  }
  process(inputs, outputs) {
    const out = outputs[0][0];
    if (this.tamponla) {
      if (this.bekleyen >= 2400 || (this.akisBitti && this.bekleyen > 0)) this.tamponla = false;
      else { out.fill(0); return true; }
    }
    for (let i = 0; i < out.length; i++) {
      if (!this.sira.length) { out.fill(0, i); break; }
      const k = Math.floor(this.konum), f = this.konum - k;
      const a = this.sira[0][k], b = k + 1 < this.sira[0].length ? this.sira[0][k + 1] : this.ornek(k + 1);
      out[i] = a + (b - a) * f;
      this.konum += this.adim;
      while (this.sira.length && this.konum >= this.sira[0].length) {
        this.konum -= this.sira[0].length; this.bekleyen -= this.sira[0].length; this.sira.shift();
      }
    }
    if (this.sira.length) this.durum(true);
    else { this.bekleyen = 0; this.tamponla = true; this.durum(false); }
    for (let c = 1; c < outputs[0].length; c++) outputs[0][c].set(out);
    return true;
  }
}

registerProcessor("mikrofon", Mikrofon);
registerProcessor("oynatici", Oynatici);
