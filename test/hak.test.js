// Kalan soru hakkı (sayfadaki "18/20" sayacı, Bora'nın isteği 2026-11-20): sayı sunucunun gerçek sayacından gelir.
// kalan = yalnız oturumun (sohbetin) kalan hakkı (Bora'nın kararı 2026-11-21: IP'nin kalanı aynı ağın yoğunluğunu ele
// veriyordu), toplam = oturum sınırı; sınır dolunca 0; davetli de aynı kuralla; sınavda yok; cevapta yalnız iki sayı.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sayacIslem, bellekDeposu } from "../worker/src/sayac.js";
import { istegiIsle } from "../worker/src/index.js";

test("sayaç: kalan hak yalnız oturumun kalanı, toplam oturum sınırı; ret 0 döner; davetli aynı kural; sınavda yok", async () => {
  const depo = bellekDeposu();
  const env = { OTURUM_SORU: "3", IP_GUNLUK: "5" };
  const izin = (ip, oturum, ek = {}) => sayacIslem(depo, env, { islem: "izin", ip, oturum, ...ek });
  const hak = (r) => ({ kalan: r.kalan, toplam: r.toplam });

  assert.deepEqual(hak(await izin("a", "o1")), { kalan: 2, toplam: 3 });
  assert.deepEqual(hak(await izin("a", "o1")), { kalan: 1, toplam: 3 });
  assert.deepEqual(hak(await izin("a", "o1")), { kalan: 0, toplam: 3 });
  const oturumDolu = await izin("a", "o1");
  assert.equal(oturumDolu.kod, "oturum");
  assert.deepEqual(hak(oturumDolu), { kalan: 0, toplam: 3 });
  // Yeni oturum aynı IP'den: IP'nin bugün 1 hakkı kaldı (5 - 4) ama sayfa oturumun kalanını görür (IP'den bağımsız).
  assert.deepEqual(hak(await izin("a", "o2")), { kalan: 2, toplam: 3 });
  assert.deepEqual(hak(await izin("a", "o2")), { kalan: 1, toplam: 3 }); // IP'nin hakkı bitti, sayfa bunu görmez
  // IP dolunca sınır reddi aynen gelir ("gunluk"), kalan o zaman 0.
  const gunlukDolu = await izin("a", "o3");
  assert.equal(gunlukDolu.kod, "gunluk");
  assert.deepEqual(hak(gunlukDolu), { kalan: 0, toplam: 3 });
  // Davetli ayrı havuzdan yer ama oturum ve IP sınırı ona da geçer: aynı kural.
  assert.deepEqual(hak(await izin("b", "o4", { davet: true })), { kalan: 2, toplam: 3 });
  // Sınav IP ve oturum sınırına takılmaz: kalan hak da yok.
  const sinav = await izin("c", null, { sinav: true });
  assert.equal(sinav.tamam, true);
  assert.equal("kalan" in sinav, false);
  assert.equal("toplam" in sinav, false);
});

test("sayaç: IP sınırı 1 olsa da kalan oturumdan gelir; ikinci soru 'gunluk' ile 0; oturumsuz istekte hak yok", async () => {
  const depo = bellekDeposu();
  const r = await sayacIslem(depo, { OTURUM_SORU: "2", IP_GUNLUK: "1" }, { islem: "izin", ip: "a", oturum: "o" });
  assert.deepEqual([r.kalan, r.toplam], [1, 2]);
  const ikinci = await sayacIslem(depo, { OTURUM_SORU: "2", IP_GUNLUK: "1" }, { islem: "izin", ip: "a", oturum: "o" });
  assert.deepEqual([ikinci.kod, ikinci.kalan], ["gunluk", 0]);
  // Oturumsuz istek (iç çağrı): IP kalanı yerine geçmez, hak hiç gitmez.
  const oturumsuz = await sayacIslem(depo, { IP_GUNLUK: "60" }, { islem: "izin", ip: "b" });
  assert.equal(oturumsuz.tamam, true);
  assert.equal("kalan" in oturumsuz, false);
});

// --- Kapı: /api/sohbet cevabında "hak" ------------------------------------------------------------------------
const istek = (govde, basliklar = {}) => new Request("http://x/api/sohbet", {
  method: "POST",
  headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.7", ...basliklar },
  body: JSON.stringify({ mesajlar: [{ rol: "user", icerik: "İngilizce seviyen?" }], ...govde }),
});
const ortam = (ek = {}) => ({ BILGI_METNI: "İngilizcem B2.", GEMINI_API_KEY: "m", IZINLI_KOKENLER: "https://bora-eem.github.io",
  ILETISIM_EPOSTA: "ornek@okul.edu.tr", __depo: bellekDeposu(), HIZ_SINIRI: { limit: async () => ({ success: true }) },
  TURNSTILE_SECRET: "t", IMZA_SIRRI: "s", TURNSTILE_ZORUNLU: "1", OTURUM_SORU: "2", IP_GUNLUK: "60", ...ek });
function sahteAg({ modelDussun = false } = {}) {
  const gercek = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes("turnstile")) return new Response(JSON.stringify({ success: true, hostname: "bora-eem.github.io" }));
    if (modelDussun) return new Response("{}", { status: 500 });
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"tur":"A","cevap":"İngilizcem B2."}' } }] }));
  };
  return () => { globalThis.fetch = gercek; };
}

test("kapı: her cevapta kalan hak gider, yalnız iki sayı; sınır dolunca 429 ile 0", async () => {
  const geri = sahteAg();
  try {
    const env = ortam();
    const ilk = await istegiIsle(istek({ dogrulama: "jeton" }), env);
    assert.equal(ilk.status, 200);
    const v1 = await ilk.json();
    assert.deepEqual(v1.hak, { kalan: 1, toplam: 2 });
    assert.deepEqual(Object.keys(v1.hak).sort(), ["kalan", "toplam"]); // IP, oturum ya da havuz bilgisi yok
    const v2 = await (await istegiIsle(istek({ oturum: v1.oturum }), env)).json();
    assert.deepEqual(v2.hak, { kalan: 0, toplam: 2 });
    const dolu = await istegiIsle(istek({ oturum: v1.oturum }), env);
    assert.equal(dolu.status, 429);
    const v3 = await dolu.json();
    assert.equal(v3.kod, "oturum");
    assert.deepEqual(v3.hak, { kalan: 0, toplam: 2 });
  } finally { geri(); }
});

test("kapı: IP'nin günlük hakkı oturumdan az olsa da sayfa oturumun kalanını görür; IP dolunca 'gunluk' ile 0", async () => {
  const geri = sahteAg();
  try {
    const env = ortam({ OTURUM_SORU: "20", IP_GUNLUK: "2" });
    const v1 = await (await istegiIsle(istek({ dogrulama: "jeton" }), env)).json();
    assert.deepEqual(v1.hak, { kalan: 19, toplam: 20 });
    // Yeni oturum (sayfa yenilendi) aynı IP'den: IP'nin 0 hakkı kaldı ama bu ele verilmez, oturum 19 görünür.
    const v2 = await (await istegiIsle(istek({ dogrulama: "jeton" }), env)).json();
    assert.deepEqual(v2.hak, { kalan: 19, toplam: 20 });
    const dolu = await istegiIsle(istek({ dogrulama: "jeton" }), env);
    assert.equal(dolu.status, 429);
    const v3 = await dolu.json();
    assert.equal(v3.kod, "gunluk");
    assert.equal(v3.hata, "Bugünlük soru sınırına geldiniz. Devamı için bana e-postayla yazabilirsiniz.");
    assert.deepEqual(v3.hak, { kalan: 0, toplam: 20 });
  } finally { geri(); }
});

test("kapı: davetli ziyaretçiye de doğru sayı gider (havuzu ayrı, kural aynı)", async () => {
  const geri = sahteAg();
  try {
    // Anonim havuz dolu: davetsiz 'genel' ile 0 görür, davetli kendi hakkını görür.
    const env = ortam({ DAVET_ANAHTARI: "davet-kodu-ornek", GUNLUK_SORU: "0", DAVET_GUNLUK: "10", OTURUM_SORU: "3" });
    const anonim = await (await istegiIsle(istek({ dogrulama: "jeton" }), env)).json();
    assert.equal(anonim.kod, "genel");
    assert.deepEqual(anonim.hak, { kalan: 0, toplam: 3 });
    const davetli = await (await istegiIsle(istek({ dogrulama: "jeton", davet: "davet-kodu-ornek" }), env)).json();
    assert.equal(davetli.cevap, "İngilizcem B2.");
    assert.deepEqual(davetli.hak, { kalan: 2, toplam: 3 });
  } finally { geri(); }
});

test("kapı: model düşünce hata gövdesi tek cümle, oturumun hakkı geri verilir (Bora 2026-11-23); IP'de sayılır; sınavda hak yok", async () => {
  const env = ortam({ OTURUM_SORU: "5" });
  let oturum;
  const geri = sahteAg({ modelDussun: true });
  try {
    const y = await istegiIsle(istek({ dogrulama: "jeton" }), env);
    assert.notEqual(y.status, 200);
    const v = await y.json();
    // Cevap gelmedi: oturumun hakkı iade edildi (5/5), jeton döner (tekrar deneme yeniden doğrulama istemez).
    assert.deepEqual(v.hak, { kalan: 5, toplam: 5 });
    assert.equal(typeof v.oturum, "string");
    oturum = v.oturum;
  } finally { geri(); }
  const geri2 = sahteAg();
  try {
    // Aynı oturumla ikinci soru cevap alır: oturumun 4 hakkı kalır. Düşen soru IP sayacında durur (2).
    const v = await (await istegiIsle(istek({ oturum }), env)).json();
    assert.deepEqual(v.hak, { kalan: 4, toplam: 5 });
    assert.equal(await env.__depo.get("ip:203.0.113.7"), 2);
    const sinavEnv = ortam({ SINAV_ANAHTARI: "sinav-anahtari-ornek" });
    const s = await (await istegiIsle(istek({}, { "X-Sinav-Anahtari": "sinav-anahtari-ornek" }), sinavEnv)).json();
    assert.equal(s.cevap, "İngilizcem B2.");
    assert.equal("hak" in s, false);
  } finally { geri2(); }
});
