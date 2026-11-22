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
