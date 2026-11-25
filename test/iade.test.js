// Cevap gelmeyen soruda soru hakkının iadesi (Bora'nın kararı 2026-11-23): sunucu bütün yuvaları denedi ama cevap
// üretemediyse yalnız oturumun (sohbetin) hakkı geri verilir. IP (/64) günlük sayacı, ortak havuz, davet kodu sayacı
// ve harcama sayılmış kalır: cevapsız istekle sonsuz deneme yapılamaz, IP sınırında durur. İade bir kez ve yalnız
// sayılmış istekte; sayaç eksiye inmez; sınav isteği etkilenmez.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sayacIslem, bellekDeposu } from "../worker/src/sayac.js";
import { istegiIsle } from "../worker/src/index.js";

const gun = () => new Date().toISOString().slice(0, 10);

test("sayaç: iade yalnız oturumu bir kez geri verir; IP, havuz, kod ve harcama aynen kalır", async () => {
  const depo = bellekDeposu();
  const env = { OTURUM_SORU: "5", DAVET_ANAHTARI: "x" };
  const izin = await sayacIslem(depo, env, { islem: "izin", ip: "a", oturum: "o1", davet: true, davetKodu: "k7m2a" });
  assert.equal(izin.tamam, true);
  assert.equal(izin.kalan, 4);
  assert.equal(typeof izin.fis, "string");
  await depo.put("usd", 0.25);
  const iade = await sayacIslem(depo, env, { islem: "iade", fis: izin.fis, oturum: "o1" });
  assert.deepEqual([iade.tamam, iade.kalan, iade.toplam], [true, 5, 5]);
  assert.equal(await depo.get("o:o1"), 0);
  assert.equal(await depo.get("ip:a"), 1);
  assert.equal(await depo.get("davet"), 1);
  assert.equal(await depo.get("dk:k7m2a"), 1);
  assert.equal(await depo.get("usd"), 0.25);
  assert.equal((await depo.get(`ist:${gun()}`)).soruDavet, 1); // istatistikte soru olarak kalır
  // Çift iade yok: aynı fiş ikinci kez geçmez, sayaç yerinde kalır.
  const ikinci = await sayacIslem(depo, env, { islem: "iade", fis: izin.fis, oturum: "o1" });
  assert.deepEqual([ikinci.tamam, ikinci.neden], [false, "fis yok"]);
  assert.equal(await depo.get("o:o1"), 0);
});

test("sayaç: başka oturumun fişi, uydurma fiş ve reddedilen istek iade açmaz; sayaç eksiye inmez", async () => {
  const depo = bellekDeposu();
  const env = { OTURUM_SORU: "3", IP_GUNLUK: "60" };
  const izin = (oturum) => sayacIslem(depo, env, { islem: "izin", ip: "a", oturum });
  const iade = (fis, oturum) => sayacIslem(depo, env, { islem: "iade", fis, oturum });
  const r1 = await izin("o1");
  await izin("o2");
  // Fiş başka oturuma yazılamaz: o2'nin sayacı düşmez, o1'in fişi de yanmaz.
  assert.equal((await iade(r1.fis, "o2")).tamam, false);
  assert.equal(await depo.get("o:o2"), 1);
  assert.equal((await iade("00000000-0000-0000-0000-000000000000", "o1")).tamam, false);
  assert.equal((await iade("", "o1")).tamam, false);
  assert.equal(await depo.get("o:o1"), 1);
  // Sayaç bir yoldan sıfırlandıysa (gün değişimi gibi) iade eksiye düşürmez, kalan toplamı aşmaz.
  await depo.put("o:o1", 0);
  const sifir = await iade(r1.fis, "o1");
  assert.deepEqual([sifir.tamam, sifir.kalan, sifir.toplam], [true, 3, 3]);
  assert.equal(await depo.get("o:o1"), 0);
  // Oturum dolu reddi sayılmadı: fiş yok, iade edilecek bir şey yok.
  await izin("o3"); await izin("o3"); await izin("o3");
  const red = await izin("o3");
  assert.deepEqual([red.tamam, red.kod, "fis" in red], [false, "oturum", false]);
  // Sınav: oturum ve fiş yok.
  const sinav = await sayacIslem(depo, env, { islem: "izin", ip: "s", oturum: null, sinav: true });
  assert.equal("fis" in sinav, false);
});

test("sayaç: oturum başına iade tavanı; tavandan sonra hak düşer, kalan sayı yine doğru gelir, başka oturum etkilenmez", async () => {
  const depo = bellekDeposu();
  const env = { OTURUM_SORU: "20", IP_GUNLUK: "60" };
  const dene = async (oturum, ip) => {
    const r = await sayacIslem(depo, env, { islem: "izin", ip, oturum });
    return sayacIslem(depo, env, { islem: "iade", fis: r.fis, oturum });
  };
  for (let i = 0; i < 5; i++) assert.equal((await dene("o1", `ip${i}`)).kalan, 20);
  const alti = await dene("o1", "ip9"); // başka ağdan gelse de tavan oturumun
  assert.deepEqual([alti.tamam, alti.neden, alti.kalan, alti.toplam], [false, "iade tavanı", 19, 20]);
  assert.equal(await depo.get("o:o1"), 1);
  assert.equal((await dene("o2", "ip9")).tamam, true);
  assert.equal((await depo.list({ prefix: "f:" })).size, 0);
});

// --- Kapı: /api/sohbet ----------------------------------------------------------------------------------------
const istek = (govde, basliklar = {}) => new Request("http://x/api/sohbet", {
  method: "POST",
  headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.9", ...basliklar },
  body: JSON.stringify({ mesajlar: [{ rol: "user", icerik: "İngilizce seviyen?" }], ...govde }),
});
const ortam = (ek = {}) => ({ BILGI_METNI: "İngilizcem B2.", GEMINI_API_KEY: "m", IZINLI_KOKENLER: "https://bora-eem.github.io",
  ILETISIM_EPOSTA: "ornek@okul.edu.tr", __depo: bellekDeposu(), HIZ_SINIRI: { limit: async () => ({ success: true }) },
  TURNSTILE_SECRET: "t", IMZA_SIRRI: "s", TURNSTILE_ZORUNLU: "1", OTURUM_SORU: "20", IP_GUNLUK: "60", ...ek });
function sahteAg({ modelDussun = false } = {}) {
  const gercek = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes("turnstile")) return new Response(JSON.stringify({ success: true, hostname: "bora-eem.github.io" }));
    if (modelDussun) return new Response("{}", { status: 500 });
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"tur":"A","cevap":"İngilizcem B2."}' } }] }));
  };
  return () => { globalThis.fetch = gercek; };
}
const oturumSayaclari = async (depo) => [...(await depo.list({ prefix: "o:" })).values()];

test("kapı: cevapsız soruda oturumun hakkı döner, IP ve havuz sayılır; aynı oturumla sonsuz deneme IP sınırında durur", async () => {
  const geri = sahteAg({ modelDussun: true });
  try {
    const env = ortam({ IP_GUNLUK: "3" });
    const y1 = await istegiIsle(istek({ dogrulama: "jeton" }), env);
    assert.equal(y1.status, 503);
    const v1 = await y1.json();
    assert.equal(v1.hata, "Şu an cevap veremiyorum, birazdan tekrar deneyin.");
    assert.deepEqual(v1.hak, { kalan: 20, toplam: 20 });
    assert.deepEqual(Object.keys(v1).sort(), ["hak", "hata", "oturum"]); // fiş ziyaretçiye gitmez
    assert.deepEqual(await oturumSayaclari(env.__depo), [0]);
    assert.equal(await env.__depo.get("ip:203.0.113.9"), 1);
    assert.equal(await env.__depo.get("soru"), 1);
    // Aynı oturumla tekrar: her deneme IP'de ve havuzda sayılır, oturum sayacı 0'da kalır (eksiye inmez).
    const v2 = await (await istegiIsle(istek({ oturum: v1.oturum }), env)).json();
    assert.deepEqual(v2.hak, { kalan: 20, toplam: 20 });
    await istegiIsle(istek({ oturum: v1.oturum }), env);
    assert.equal(await env.__depo.get("ip:203.0.113.9"), 3);
    assert.equal(await env.__depo.get("soru"), 3);
    assert.deepEqual(await oturumSayaclari(env.__depo), [0]);
    const dolu = await istegiIsle(istek({ oturum: v1.oturum }), env);
    assert.equal(dolu.status, 429);
    assert.equal((await dolu.json()).kod, "gunluk");
    // Gün içindeki kullanılmamış fiş kalmaz: her iade kendi fişini yaktı.
    assert.equal((await env.__depo.list({ prefix: "f:" })).size, 0);
  } finally { geri(); }
});

test("kapı: cevaplanan soru iade edilmez; araya giren cevapsız soru yalnız kendi hakkını geri alır", async () => {
  const env = ortam({ OTURUM_SORU: "5" });
  let geri = sahteAg();
  let oturum;
  try {
    const v = await (await istegiIsle(istek({ dogrulama: "jeton" }), env)).json();
    assert.deepEqual(v.hak, { kalan: 4, toplam: 5 });
    oturum = v.oturum;
  } finally { geri(); }
  geri = sahteAg({ modelDussun: true });
  try {
    const v = await (await istegiIsle(istek({ oturum }), env)).json();
    assert.deepEqual(v.hak, { kalan: 4, toplam: 5 }); // ilk cevaplanan sayılı kalır
  } finally { geri(); }
  assert.deepEqual(await oturumSayaclari(env.__depo), [1]);
  assert.equal(await env.__depo.get("ip:203.0.113.9"), 2);
});

test("kapı: iade tavanı dolunca cevapsız soru haktan düşer, sayfaya doğru kalan gider", async () => {
  const geri = sahteAg({ modelDussun: true });
  try {
    const env = ortam({ OTURUM_IADE: "1" });
    const v1 = await (await istegiIsle(istek({ dogrulama: "jeton" }), env)).json();
    assert.deepEqual(v1.hak, { kalan: 20, toplam: 20 });
    const v2 = await (await istegiIsle(istek({ oturum: v1.oturum }), env)).json();
    assert.deepEqual(v2.hak, { kalan: 19, toplam: 20 });
  } finally { geri(); }
});

test("kapı: davetli cevapsız soruda kod sayacı ve davet havuzu sayılı kalır", async () => {
  const geri = sahteAg({ modelDussun: true });
  try {
    const env = ortam({ DAVET_ANAHTARI: "davet-kodu-ornek" });
    const v = await (await istegiIsle(istek({ dogrulama: "jeton", davet: "davet-kodu-ornek" }), env)).json();
    assert.deepEqual(v.hak, { kalan: 20, toplam: 20 });
    assert.equal(await env.__depo.get("davet"), 1);
    assert.equal(await env.__depo.get("dk:_eski"), 1);
    assert.equal(await env.__depo.get("ip:203.0.113.9"), 1);
  } finally { geri(); }
});

test("kapı: sınav isteği cevapsız kalsa da iade yok, hak yok, oturum ve fiş açılmaz", async () => {
  const geri = sahteAg({ modelDussun: true });
  try {
    const env = ortam({ SINAV_ANAHTARI: "sinav-anahtari-ornek" });
    const y = await istegiIsle(istek({}, { "X-Sinav-Anahtari": "sinav-anahtari-ornek" }), env);
    assert.equal(y.status, 503);
    const v = await y.json();
    assert.equal("hak" in v, false);
    assert.equal("oturum" in v, false);
    assert.equal((await env.__depo.list({ prefix: "f:" })).size, 0);
    assert.equal((await env.__depo.list({ prefix: "o:" })).size, 0);
  } finally { geri(); }
});
