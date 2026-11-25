// Sayfanın (docs/) iki sözü (2026-11-21): ziyaretçiye karşısındakinin yapay zekâ olduğunu açıkça söyler; cevap
// ziyaretçiyi Bora'ya yönlendiriyorsa (B sınır, T teknik soru, C/K bilinmeyen) altında e-posta düğmesi çıkar.
// uygulama.js tarayıcı betiği (DOM ister): sınanan parçalar dosyadan kesilip boş bir bağlamda koşulur.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { hazirCevap } from "../worker/src/ikiz.js";

const KAYNAK = readFileSync(new URL("../docs/uygulama.js", import.meta.url), "utf8");
const HTML = readFileSync(new URL("../docs/index.html", import.meta.url), "utf8");
const kes = (bas, son) => {
  const i = KAYNAK.indexOf(bas), j = KAYNAK.indexOf(son, i);
  assert.ok(i >= 0 && j > i, `uygulama.js'te bulunamadı: ${bas}`);
  return KAYNAK.slice(i, j);
};
const bagla = (kod, adlar) => vm.runInNewContext(`${kod}\n;({ ${adlar.join(", ")} })`, {});

const { METIN } = bagla(kes("const METIN = {", "\nconst $ ="), ["METIN"]);
const { epostaDugmesiGerekir, adresGerekebilir } =
  bagla(kes("const YONLENDIREN_TURLER", "// Düğmenin yeri"), ["epostaDugmesiGerekir", "adresGerekebilir"]);

test("sayfa yapay zekâ olduğunu her iki dilde rozet, alt yazı ve başlıkta söyler", () => {
  for (const [dil, kelime] of [["tr", /yapay zekâ/i], ["en", /\bAI\b/]]) {
    for (const alan of ["rozet", "alt", "baslik"]) assert.match(METIN[dil][alan], kelime, `${dil}.${alan}`);
  }
  assert.match(HTML.match(/<title>(.*?)<\/title>/)[1], /yapay zekâ/i);
  assert.match(HTML, /<meta name="description" content="[^"]*yapay zekâ/i);
});

test("B ve T hazır cevaplarında, adres cevaptaysa e-posta düğmesi çıkar; D'de çıkmaz", () => {
  const e = "ornek@okul.edu.tr";
  for (const dil of ["tr", "en"]) {
    // Yayındaki sunucu türü göndermez: ölçü yalnız cevap metni ve iletildi.
    for (const tur of ["B", "T"]) {
      const veri = { cevap: hazirCevap(tur, dil, e), iletildi: false };
      assert.ok(adresGerekebilir(veri), `${tur}/${dil} adres istemeli`);
      assert.ok(epostaDugmesiGerekir(veri, e), `${tur}/${dil} düğme çıkmalı`);
    }
    const d = { cevap: hazirCevap("D", dil, e), iletildi: false };
    assert.equal(adresGerekebilir(d), false);
    assert.equal(epostaDugmesiGerekir(d, e), false);
  }
  // Yerel sunucu ve sınav türü gönderir; büyük harfli adres de tanınır; başka adres (ör. şirket adresi) düğme açmaz.
  assert.ok(epostaDugmesiGerekir({ cevap: "Görüşmede konuşalım.", tur: "T", iletildi: false }, e));
  assert.ok(epostaDugmesiGerekir({ cevap: "Bana ORNEK@okul.edu.tr adresinden yazın.", iletildi: false }, e));
  assert.equal(epostaDugmesiGerekir({ cevap: "Şirket işi için info@ornek.com adresine yazın.", tur: "A", iletildi: false }, e), false);
  // C/K (iletildi) ve cevapsız kalan soru eskisi gibi düğmeli; adres hiç gelmediyse metinden düğme açılmaz.
  assert.ok(epostaDugmesiGerekir({ cevap: hazirCevap("C", "tr", e), iletildi: true }, e));
  assert.ok(epostaDugmesiGerekir(null, e));
  assert.equal(epostaDugmesiGerekir({ cevap: "Bana x@y.z adresinden yazın.", iletildi: false }, ""), false);
});

test("sayfa metni textContent ile yazar: docs'ta innerHTML yok", () => {
  for (const dosya of ["uygulama.js", "index.html"]) {
    const metin = readFileSync(new URL(`../docs/${dosya}`, import.meta.url), "utf8");
    assert.doesNotMatch(metin, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/, dosya);
  }
});

test("sayfa AbortSignal.timeout çağırmaz: eski Safari'de (iOS 15) yok, açılışta betiği durduruyordu", () => {
  // Yorum satırları sayılmaz; zaman aşımı AbortController ile elle kurulur.
  const kod = KAYNAK.split("\n").filter((s) => !s.trim().startsWith("//")).join("\n");
  assert.doesNotMatch(kod, /AbortSignal\.timeout\s*\(/);
  assert.match(kes("function adresiAl", "\nadresiAl();"), /new AbortController\(\)/);
});

// --- Bekleme ve hata anları (Bora'nın kararı 2026-11-23) --------------------------------------------------------
// Bütün uygulama.js küçük bir sahte DOM'da koşar: sahte saat (8 sn yazısı), elle cevaplanan sunucu (sıra), 503 ve
// "Tekrar dene". Yerel adres (localhost): bot doğrulaması yok, API "/api/sohbet".
class El {
  constructor(tag, ozellik = {}) {
    Object.assign(this, { tagName: tag.toUpperCase(), children: [], parent: null, dataset: {}, attrs: {}, hidden: false,
      className: "", value: "", _metin: "", dinleyici: {} }, ozellik);
  }
  get textContent() { return this._metin + this.children.map((c) => c.textContent).join(""); }
  set textContent(v) { this.children.forEach((c) => (c.parent = null)); this.children = []; this._metin = String(v); }
  get classList() {
    const s = () => this.className.split(/\s+/).filter(Boolean);
    return {
      contains: (c) => s().includes(c),
      add: (c) => { if (!s().includes(c)) this.className = [...s(), c].join(" "); },
      toggle: (c, var_) => { const v = var_ ?? !s().includes(c); this.className = [...s().filter((x) => x !== c), ...(v ? [c] : [])].join(" "); },
    };
  }
  append(...n) { for (const c of n) { c.remove?.(); c.parent = this; this.children.push(c); } }
  replaceChildren(...n) { this.textContent = ""; this.append(...n); }
  after(n) { n.remove(); const k = this.parent.children; k.splice(k.indexOf(this) + 1, 0, n); n.parent = this.parent; }
  remove() { if (this.parent) { const k = this.parent.children; k.splice(k.indexOf(this), 1); this.parent = null; } }
  get nextElementSibling() { const k = this.parent?.children || []; return k[k.indexOf(this) + 1] || null; }
  get lastElementChild() { return this.children.at(-1) || null; }
  closest(sec) { let e = this; while (e && !(sec.startsWith(".") && e.classList.contains(sec.slice(1)))) e = e.parent; return e; }
  setAttribute(a, v) { this.attrs[a] = String(v); }
  getAttribute(a) { return this.attrs[a] ?? null; }
  addEventListener(ad, f) { this.dinleyici[ad] = f; }
  scrollIntoView() {}
  focus() {}
  *agac() { yield this; for (const c of this.children) yield* c.agac(); }
}

function sayfaKur() {
  const govde = new El("body");
  const ids = {};
  const yap = (tag, id, ozellik = {}, ust = govde) => { const e = new El(tag, ozellik); ids[id] = e; ust.append(e); return e; };
  const sohbet = yap("main", "sohbet");
  yap("div", "oneriler", { className: "oneriler" }, sohbet);
  const not = yap("div", "not", { className: "not" });
  for (const [id, m] of [["hak", null], ["bilgiDugme", "bilgiDugme"], ["eposta", "eposta"], ["bilgiKutu", "bilgi"]]) {
    yap("span", id, m ? { dataset: { m } } : {}, not);
  }
  ids.hak.hidden = true;
  for (const id of ["form", "soru", "gonder", "linkedin", "dogrulama"]) yap("div", id);
  for (const d of ["tr", "en"]) govde.append(new El("button", { dataset: { dil: d } }));
  yap("span", "rozet", { dataset: { m: "rozet" } });

  // Sahte saat: yalnız ilerlet() ile akar.
  let simdi = 0; const zamanlar = [];
  const setTimeout = (f, ms = 0) => { const z = { f, t: simdi + ms, id: zamanlar.length + 1 }; zamanlar.push(z); return z.id; };
  const clearTimeout = (id) => { const z = zamanlar.find((x) => x.id === id); if (z) z.f = null; };
  const ilerlet = async (ms) => {
    simdi += ms;
    for (const z of zamanlar.filter((x) => x.f && x.t <= simdi).sort((a, b) => a.t - b.t)) { const f = z.f; z.f = null; f(); }
    await bosalt();
  };
  // Sunucu: her /api/sohbet isteği elle cevaplanır.
  const istekler = [];
  const fetch = (url, secenek = {}) => {
    if (String(url).endsWith("/api/iletisim")) return Promise.resolve({ ok: true, status: 200, json: async () => ({ eposta: "ornek@okul.edu.tr" }) });
    return new Promise((coz) => istekler.push({
      govde: JSON.parse(secenek.body),
      cevapla: (status, veri) => coz({ status, json: async () => veri }),
    }));
  };
  const document = {
    documentElement: {}, title: "", visibilityState: "visible", addEventListener() {},
    getElementById: (id) => ids[id] || null,
    createElement: (t) => new El(t),
    querySelectorAll: (sec) => [...govde.agac()].filter((e) => (sec === "[data-m]" ? e.dataset.m : sec === "[data-dil]" ? e.dataset.dil : false)),
  };
  const ctx = { document, fetch, setTimeout, clearTimeout, console, URL, URLSearchParams, AbortController, crypto: globalThis.crypto,
    location: { hostname: "localhost", search: "", href: "http://localhost:8791/" }, history: { replaceState() {} },
    sessionStorage: { getItem: () => null, setItem() {} }, navigator: { language: "tr-TR", sendBeacon: () => true }, encodeURIComponent };
  ctx.window = ctx;
  vm.runInNewContext(KAYNAK, ctx);
  const sor = async (metin) => { ids.soru.value = metin; ids.form.dinleyici.submit({ preventDefault() {} }); await bosalt(); };
  const balonlar = () => sohbet.children.map((e) => `${e.className}|${e.textContent}`);
  const dil = (d) => [...govde.agac()].find((e) => e.dataset.dil === d).onclick();
  return { ids, sohbet, istekler, ilerlet, sor, balonlar, dil };
}
const bosalt = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
const sonSoru = (istek) => istek.govde.mesajlar.filter((m) => m.rol === "user").at(-1).icerik;
const cevap = (metin, kalan) => ({ cevap: metin, iletildi: false, hak: { kalan, toplam: 20 } });

test("bekleme: cevap beklerken yazılan sorular hemen balon olur, sıraya girer, hiçbiri kaybolmaz", async () => {
  const s = sayfaKur();
  await s.sor("Birinci?");
  await s.sor("Ikinci?");
  await s.sor("Ucuncu?"); // eskiden ikincinin yerine geçiyordu
  assert.equal(s.istekler.length, 1, "aynı anda tek istek");
  assert.deepEqual(s.balonlar().filter((b) => b.startsWith("mesaj ziyaretci")),
    ["mesaj ziyaretci|Birinci?", "mesaj ziyaretci|Ikinci?", "mesaj ziyaretci|Ucuncu?"]);
  assert.equal(s.ids.soru.value, "", "yazı kutusu her soruda boşalır");
  s.istekler[0].cevapla(200, cevap("Bir.", 19));
  await s.ilerlet(0);
  assert.equal(s.istekler.length, 2);
  assert.equal(sonSoru(s.istekler[1]), "Ikinci?");
  s.istekler[1].cevapla(200, cevap("Iki.", 18));
  await s.ilerlet(0);
  assert.equal(sonSoru(s.istekler[2]), "Ucuncu?");
  // Geçmiş sırayla gider: üçüncü soru önceki iki soru-cevabı taşır.
  assert.deepEqual(s.istekler[2].govde.mesajlar.map((m) => m.icerik), ["Birinci?", "Bir.", "Ikinci?", "Iki.", "Ucuncu?"]);
  s.istekler[2].cevapla(200, cevap("Uc.", 17));
  await s.ilerlet(0);
  assert.deepEqual(s.balonlar(), ["mesaj ziyaretci|Birinci?", "mesaj ikiz|Bir.", "mesaj ziyaretci|Ikinci?", "mesaj ikiz|Iki.",
    "mesaj ziyaretci|Ucuncu?", "mesaj ikiz|Uc."]);
  assert.equal(s.ids.hak.textContent, "Soru hakkı 17/20");
  assert.equal(s.ids.hak.hidden, false);
});

test("bekleme: 8 saniyeyi geçen cevapta 'hala deniyorum' yazısı çıkar, dil değişince çevrilir, cevapla kalkar", async () => {
  const s = sayfaKur();
  await s.sor("Uzun soru?");
  const bekleme = () => s.sohbet.children.at(-1);
  await s.ilerlet(7999);
  assert.equal(bekleme().textContent, "");
  await s.ilerlet(1);
  assert.equal(bekleme().textContent, "Biraz uzun sürdü, hala deniyorum");
  assert.doesNotMatch(METIN.tr.uzun + METIN.en.uzun + METIN.tr.tekrar + METIN.en.tekrar, /[âîûÂÎÛ]/, "şapkalı harf yok");
  s.dil("en");
  assert.equal(bekleme().textContent, "Taking a little longer, still trying");
  s.istekler[0].cevapla(200, cevap("Cevap.", 19));
  await s.ilerlet(0);
  assert.equal(bekleme().textContent, "Cevap.");
  assert.equal(bekleme().children.length, 0);
});

test("hata: 503 balonunun altında 'Tekrar dene' aynı soruyu yeniden gönderir; iade edilen hak görünür kalır", async () => {
  const s = sayfaKur();
  await s.sor("Hata sorusu?");
  s.istekler[0].cevapla(503, { hata: "Şu an cevap veremiyorum, birazdan tekrar deneyin.", hak: { kalan: 20, toplam: 20 }, oturum: "jeton-ornek" });
  await s.ilerlet(0);
  const [soruB, hataB, tekrarB, iletB] = s.sohbet.children;
  assert.equal(soruB.textContent, "Hata sorusu?");
  assert.ok(hataB.classList.contains("hata"));
  assert.equal(hataB.textContent, METIN.tr.hata);
  assert.ok(tekrarB.classList.contains("tekrar"));
  assert.equal(tekrarB.textContent, "Tekrar dene");
  assert.equal(iletB.textContent, "Bora'ya e-postayla sor", "e-posta düğmesi yerinde, tekrar düğmesinin altında");
  assert.equal(iletB.hidden, false);
  // Sunucu iade sonrası sayıyı gönderdi: sayaç gizlenmez.
  assert.equal(s.ids.hak.textContent, "Soru hakkı 20/20");
  assert.equal(s.ids.hak.hidden, false);
  s.dil("en");
  assert.equal(tekrarB.textContent, "Try again");
  s.dil("tr");
  tekrarB.onclick();
  await s.ilerlet(0);
  assert.equal(s.istekler.length, 2);
  // Aynı soru, aynı oturumla; cevapsız soru geçmişte iki kez durmaz.
  assert.deepEqual(s.istekler[1].govde.mesajlar, [{ rol: "user", icerik: "Hata sorusu?" }]);
  assert.equal(s.istekler[1].govde.oturum, "jeton-ornek");
  assert.deepEqual(s.balonlar(), ["mesaj ziyaretci|Hata sorusu?", "mesaj ikiz|"], "hata balonu ve düğmeleri kalktı");
  s.istekler[1].cevapla(200, cevap("Simdi oldu.", 19));
  await s.ilerlet(0);
  assert.deepEqual(s.balonlar(), ["mesaj ziyaretci|Hata sorusu?", "mesaj ikiz|Simdi oldu."]);
  assert.equal(s.ids.hak.textContent, "Soru hakkı 19/20");
});

test("hata: sayı gelmeyen 503'te sayaç gizlenir; sınır dolunca 'Tekrar dene' çıkmaz", async () => {
  const s = sayfaKur();
  await s.sor("Bir?");
  s.istekler[0].cevapla(200, cevap("Tamam.", 19));
  await s.ilerlet(0);
  await s.sor("Iki?");
  s.istekler[1].cevapla(503, { hata: "Şu an cevap veremiyorum, birazdan tekrar deneyin." }); // eski sunucu: hak yok
  await s.ilerlet(0);
  assert.equal(s.ids.hak.hidden, true);
  assert.ok(s.sohbet.children.some((e) => e.classList.contains("tekrar")));
  await s.sor("Uc?");
  s.istekler[2].cevapla(429, { hata: "...", kod: "oturum", hak: { kalan: 0, toplam: 20 } });
  await s.ilerlet(0);
  const son = s.sohbet.children.filter((e) => e.classList.contains("mesaj")).at(-1);
  assert.equal(son.textContent, METIN.tr.oturum);
  assert.equal(son.nextElementSibling.textContent, "Bora'ya e-postayla sor"); // sınırda e-posta yolu açık kalır
  assert.equal(s.sohbet.children.filter((e) => e.classList.contains("tekrar")).length, 1, "sınır cevabında tekrar düğmesi yok");
  assert.equal(s.ids.hak.textContent, "Soru hakkı 0/20");
});

test("tekrar: arada başka soru sorulduysa soru balonu sona taşınır; ekrandaki sıra giden geçmişle aynı", async () => {
  const s = sayfaKur();
  await s.sor("Birinci?");
  s.istekler[0].cevapla(503, { hata: "x", hak: { kalan: 20, toplam: 20 } });
  await s.ilerlet(0);
  await s.sor("Ikinci?");
  s.istekler[1].cevapla(200, cevap("Iki.", 19));
  await s.ilerlet(0);
  await s.sor("Ucuncu?"); // cevap beklerken tekrar dene
  s.sohbet.children.find((e) => e.classList.contains("tekrar")).onclick();
  await s.ilerlet(0);
  const mesajlar = () => s.sohbet.children.filter((e) => e.classList.contains("mesaj")).map((e) => e.textContent);
  assert.deepEqual(mesajlar(), ["Ikinci?", "Iki.", "Ucuncu?", "", "Birinci?", ""], "bekleme noktaları hemen çıkar");
  s.istekler[2].cevapla(200, cevap("Uc.", 18));
  await s.ilerlet(0);
  assert.deepEqual(s.istekler[3].govde.mesajlar.map((m) => m.icerik), ["Ikinci?", "Iki.", "Ucuncu?", "Uc.", "Birinci?"]);
  s.istekler[3].cevapla(200, cevap("Bir.", 17));
  await s.ilerlet(0);
  assert.deepEqual(mesajlar(), ["Ikinci?", "Iki.", "Ucuncu?", "Uc.", "Birinci?", "Bir."]);
});
