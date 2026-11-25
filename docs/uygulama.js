// Ara sunucunun adresi: yerelde aynı köken, yayında Cloudflare Workers.
const YEREL = ["localhost", "127.0.0.1"].includes(location.hostname);
const API = YEREL ? "/api/sohbet" : "https://dijital-ikiz.koruyucubora.workers.dev/api/sohbet";
// İletişim adresi açık depoda durmaz: sunucunun gizli ayarından gelir (Bora'nın kararı 2026-10-19). Gelene kadar
// e-posta bağlantısı gizli kalır; gelmezse de gizli kalır, yanlış adres gösterilmez.
const ILETISIM = API.replace(/sohbet$/, "iletisim");
// Özgeçmişteki bağlantının davet kodu (?d=…): bu sekmede hatırlanır, her soruyla gider; ayrı günlük kota sağlar.
const DAVET = (() => {
  const d = new URLSearchParams(location.search).get("d");
  try {
    if (d) {
      sessionStorage.setItem("davet", d);
      // Kod adres çubuğunda kalmasın: ekran görüntüsüyle ya da paylaşılan bağlantıyla yayılmasın.
      const temiz = new URL(location.href);
      temiz.searchParams.delete("d");
      history.replaceState(null, "", temiz);
    }
    return d || sessionStorage.getItem("davet") || "";
  } catch { return d || ""; }
})().slice(0, 64);
// Açılış kaydı (Bora'nın kararı 2026-10-26): bu açılışa rastgele bir kimlik, yalnız bu sayfanın belleğinde (çerez ve
// tarayıcı deposu yok; iki ziyaret birbirine bağlanamaz). Ziyaretçi tarayıcısında "izlenmek istemiyorum" dediyse (GPC,
// DNT) kimlik hiç üretilmez: açılış yalnız sayılır.
const IZLEME_YOK = navigator.globalPrivacyControl === true || navigator.doNotTrack === "1" || window.doNotTrack === "1";
const ACILIS = IZLEME_YOK || !window.crypto?.getRandomValues ? ""
  : [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, "0")).join("");
const OLAY = API.replace(/sohbet$/, "olay");
// Kalma süresi yalnız sayfanın görünür olduğu süre (arka planda bekleyen sekme sayılmaz).
let gorunurSure = 0, gorunurBas = document.visibilityState === "visible" ? Date.now() : null;
// Sayfada yaşanan sorunu (bot doğrulaması yüklenmedi, sunucuya ulaşılamadı) ve kalma süresini açılışa yazar. Cevap
// beklenmez; düşerse ziyaretçi hiçbir şey görmez.
function olay(ad, ek = {}) {
  if (!ACILIS) return;
  const govde = JSON.stringify({ acilis: ACILIS, olay: ad, ...(DAVET ? { davet: DAVET } : {}), ...ek });
  try { if (navigator.sendBeacon && navigator.sendBeacon(OLAY, govde)) return; } catch {}
  fetch(OLAY, { method: "POST", body: govde, keepalive: true }).catch(() => {});
}
const dogrulamaHatasi = (ayrinti) => Object.assign(new Error("dogrulama"), { ayrinti });
let EPOSTA = "";
const LINKEDIN = "https://www.linkedin.com/in/bora-koruyucu-558a09260/";
// Görünmez bot doğrulaması (Cloudflare Turnstile); site anahtarı herkese açıktır. Yerelde sunucu doğrulama istemez.
const TURNSTILE_SITE = YEREL ? "" : "0x4AAAAAAFVCNnDn_94RaIB7";
const OTURUM_SINIRI = 20;
const ZAMAN_ASIMI_MS = 35000;

const METIN = {
  // Ziyaretçi karşısındakinin yapay zekâ olduğunu ilk bakışta okur (2026-11-21): rozet, alt yazı ve sekme başlığı
  // açıkça söyler; "dijital ikiz" tek başına bunu anlatmıyordu.
  tr: {
    baslik: "Bora Koruyucu — yapay zekâ ikizi",
    rozet: "Yapay zekâ ikizi",
    alt: "Burada cevap veren ben değilim, yapay zekâ ikizim: benim yerime, yalnız benim onayladığım bilgilerle cevaplar. Ne sormak isterseniz sorun.",
    yer: "Bir soru yazın…",
    oneriler: ["Kendini kısaca tanıtır mısın?", "Staj durumun ne, gönüllü staja açık mısın?", "Seninle bir proje için nasıl çalışabilirim?"],
    bilgiDugme: "Neler kaydedilir ⓘ",
    bilgi: "Dijital ikizi geliştirmek için sohbetler ve isimsiz ziyaret bilgileri kaydedilir.",
    eposta: "E-posta",
    ilet: "Bora'ya e-postayla sor",
    iletKonu: "Dijital ikizinden bir soru",
    kopyala: "Adresi kopyala",
    kopyalandi: "Kopyalandı",
    kopyalanamadi: "Kopyalanamadı; adres seçili, Ctrl+C ile kopyalayın",
    gmail: "Gmail'de yaz",
    hata: "Şu an cevap veremiyorum, birazdan tekrar deneyin.",
    hiz: "Çok hızlı soruyorsunuz; bir dakika sonra tekrar deneyin.",
    oturum: "Bu oturumdaki soru sınırına geldiniz. Devamı için bana e-postayla yazabilirsiniz.",
    gunluk: "Bugünlük soru sınırına geldiniz. Devamı için bana e-postayla yazabilirsiniz.",
    genel: "İkiz bugün çok soru aldı. Devamı için bana e-postayla yazabilirsiniz.",
    dogrulama: "Tarayıcı doğrulaması tamamlanamadı. Sayfayı yenileyip tekrar deneyin.",
    hak: (k, t) => `Soru hakkı ${k}/${t}`,
    hakUzun: (k, t) => `Kalan soru hakkı: ${t} sorudan ${k}`,
    uzun: "Biraz uzun sürdü, hala deniyorum",
    tekrar: "Tekrar dene",
  },
  en: {
    baslik: "Bora Koruyucu — AI twin",
    rozet: "AI twin",
    alt: "You're talking to an AI, not to me: my twin answers on my behalf, using only information I have approved. Ask me anything.",
    yer: "Type a question…",
    oneriler: ["Could you briefly introduce yourself?", "What is your internship status? Are you open to a voluntary one?", "How can I work with you on a project?"],
    bilgiDugme: "What gets saved ⓘ",
    bilgi: "Conversations and anonymous visit details are saved to improve the digital twin.",
    eposta: "Email",
    ilet: "Ask Bora by email",
    iletKonu: "A question from your digital twin",
    kopyala: "Copy address",
    kopyalandi: "Copied",
    kopyalanamadi: "Couldn't copy; the address is selected, press Ctrl+C",
    gmail: "Write in Gmail",
    hata: "I can't answer right now, please try again in a moment.",
    hiz: "You're asking a bit fast; please try again in a minute.",
    oturum: "You've reached this session's question limit. Feel free to email me to continue.",
    gunluk: "You've reached today's question limit. Feel free to email me to continue.",
    genel: "The twin has had a lot of questions today. Feel free to email me to continue.",
    dogrulama: "The browser check couldn't be completed. Please reload the page and try again.",
    hak: (k, t) => `Questions left ${k}/${t}`,
    hakUzun: (k, t) => `Questions left: ${k} of ${t}`,
    uzun: "Taking a little longer, still trying",
    tekrar: "Try again",
  },
};

const $ = (id) => document.getElementById(id);
let gecmis = []; // { rol, icerik, imza? } — ikizin cevapları sunucunun imzasıyla saklanır, aynen geri gider
let oturum = null; // sunucunun verdiği iki saatlik oturum jetonu (yalnız bellekte)
let dil = (navigator.language || "tr").toLowerCase().startsWith("tr") ? "tr" : "en";
let bekliyor = false;
// Cevap beklenirken yazılan sorular (Bora'nın kararı 2026-11-23): her biri hemen balon olur ve sıraya girer, sırayla
// gider; hiçbiri sessizce kaybolmaz (eskiden tek yer vardı, üçüncü soru ikincinin yerine geçiyordu).
const kuyruk = []; // { soru, balon } — balon ziyaretçinin soru balonu; cevap hemen altına gelir
const UZUN_MS = 8000; // cevap bundan uzun sürerse bekleme balonunda "hala deniyorum" yazar
// Kalan soru hakkı (Bora'nın isteği 2026-11-20): yalnız sunucunun sayacından gelir, sayfa saymaz ve uydurmaz. İlk
// cevaba kadar gizli: sohbet açılmadan "20/20" demek, IP'nin bugünkü hakkı azalmışsa yanlış olurdu.
let hak = null; // { kalan, toplam, belirsiz? }

function hakiGoster() {
  const el = $("hak");
  if (!hak || hak.belirsiz) { el.hidden = true; return; }
  el.textContent = METIN[dil].hak(hak.kalan, hak.toplam);
  el.title = METIN[dil].hakUzun(hak.kalan, hak.toplam);
  el.classList.toggle("bitti", hak.kalan === 0);
  el.hidden = false;
}

// Sunucunun gönderdiği hak ancak tutarlıysa alınır; eski sunucu göndermez, sayaç gizli kalır. Sınır dolduysa (429
// oturum/gunluk/genel) ve sunucu hakkı vermediyse, bilinen toplamla 0 gösterilir: sunucu "doldu" dedi.
// Sayı alındıysa true döner (cevapsız soruda sunucu iade sonrası sayıyı gönderir; o zaman sayaç gizlenmez).
function hakiAl(veri, durum) {
  const h = veri?.hak;
  const tamsayi = (n) => Number.isInteger(n) && n >= 0 && n <= 10000;
  if (h && tamsayi(h.kalan) && tamsayi(h.toplam) && h.toplam > 0 && h.kalan <= h.toplam) {
    hak = { kalan: h.kalan, toplam: h.toplam };
  } else if (durum === 429 && hak && ["oturum", "gunluk", "genel"].includes(veri?.kod)) {
    hak = { kalan: 0, toplam: hak.toplam };
  } else return false;
  hakiGoster();
  return true;
}

function diliUygula() {
  const m = METIN[dil];
  document.documentElement.lang = dil;
  document.title = m.baslik;
  document.querySelectorAll("[data-m]").forEach((el) => (el.textContent = m[el.dataset.m]));
  document.querySelectorAll("[data-dil]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.dil === dil)));
  $("soru").placeholder = m.yer;
  hakiGoster();
  const kutu = $("oneriler");
  if (kutu) {
    kutu.replaceChildren(...m.oneriler.map((s) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "oneri"; b.textContent = s;
      b.onclick = () => gonder(s);
      return b;
    }));
  }
}

// sonra verilirse balon onun hemen arkasına girer (sıradaki sorunun cevabı kendi sorusunun altına), yoksa sona.
function balon(sinif, metin, sonra = null) {
  const d = document.createElement("div");
  d.className = "mesaj " + sinif;
  d.textContent = metin;
  if (sonra) sonra.after(d); else $("sohbet").append(d);
  d.scrollIntoView({ behavior: "smooth", block: "end" });
  return d;
}

// Yalnız mailto bağlantısı, bilgisayarında e-posta programı kurulu olmayanlarda (Gmail'i tarayıcıda kullananlar)
// basınca hiçbir şey yapmıyordu (Bora, 2026-10-21). Artık düğme bir kutu açar: adres, kopyala ve Gmail'de yaz;
// mailto seçeneği de Bora'da çalışmadığı için kaldırıldı.
function epostaKutusu(soru) {
  const kutu = document.createElement("div");
  kutu.className = "eposta-kutu";
  const adres = document.createElement("span");
  adres.className = "adres";
  adres.textContent = EPOSTA;
  const kopya = document.createElement("button");
  kopya.type = "button";
  kopya.dataset.m = "kopyala";
  kopya.textContent = METIN[dil].kopyala;
  let zaman = null;
  kopya.onclick = async () => {
    let oldu = false;
    try { await navigator.clipboard.writeText(EPOSTA); oldu = true; }
    catch {
      // Pano izni yoksa adres seçilir ve eski yolla kopyalanır; o da olmazsa seçili kalır, ziyaretçiye söylenir.
      const secim = getSelection(); const aralik = document.createRange();
      aralik.selectNodeContents(adres); secim.removeAllRanges(); secim.addRange(aralik);
      try { oldu = document.execCommand("copy"); } catch { oldu = false; }
    }
    kopya.textContent = METIN[dil][oldu ? "kopyalandi" : "kopyalanamadi"];
    clearTimeout(zaman);
    zaman = setTimeout(() => (kopya.textContent = METIN[dil].kopyala), oldu ? 1500 : 4000);
  };
  const konu = encodeURIComponent(METIN[dil].iletKonu);
  const govde = encodeURIComponent(soru ? soru + "\n\n" : "");
  const alici = encodeURIComponent(EPOSTA).replace("%40", "@");
  const gmail = document.createElement("a");
  gmail.href = `https://mail.google.com/mail/?view=cm&fs=1&to=${alici}&su=${konu}&body=${govde}`;
  gmail.target = "_blank"; gmail.rel = "noopener";
  gmail.dataset.m = "gmail";
  gmail.textContent = METIN[dil].gmail;
  kutu.append(adres, kopya, gmail);
  return kutu;
}

// Basınca kutuyu açar, yeniden basınca kapatır. Kutu `yer`in hemen arkasına girer; durum düğmenin kendisine yazılır.
function kutuyuAcKapa(dugme, soru, yer = dugme) {
  const acik = yer.nextElementSibling;
  if (acik && acik.classList.contains("eposta-kutu")) { acik.remove(); dugme.setAttribute("aria-expanded", "false"); return; }
  yer.after(epostaKutusu(soru));
  dugme.setAttribute("aria-expanded", "true");
}

// Cevap ziyaretçiyi Bora'ya yönlendiriyorsa altında e-posta düğmesi çıkar (2026-11-21). Sunucunun "iletildi"si yalnız
// bilinmeyen soruda (C, K) gelir; sınır (B) ve teknik soru (T) cevapları da "bana şu adresten yazın" der ama düğmesiz
// kalıyordu. Yayındaki sunucu cevabın türünü göndermez (yalnız yerel ve sınav gönderir): ölçü, cevapta iletişim
// adresinin geçmesi. Adres açık depoda yok, sunucudan gelir; gelmediyse düğme de yok.
const YONLENDIREN_TURLER = ["B", "C", "K", "T"];
function epostaDugmesiGerekir(veri, eposta) {
  if (!veri) return true; // cevap hiç gelmedi: soru Bora'ya iletilebilsin
  if (veri.iletildi || YONLENDIREN_TURLER.includes(veri.tur)) return true;
  return Boolean(eposta) && typeof veri.cevap === "string" && veri.cevap.toLocaleLowerCase("tr").includes(eposta.toLocaleLowerCase("tr"));
}
// Adres henüz gelmediyse yalnız bunun için istenmez: cevapta "@" yoksa adresi aramaya gerek yok.
const adresGerekebilir = (veri) => !veri || veri.iletildi || YONLENDIREN_TURLER.includes(veri.tur) || /@/.test(veri.cevap || "");

// Düğmenin yeri hemen ayrılır (cevabın hemen altı): adres sonradan gelirse sıradaki sorunun altına düşmesin.
async function iletBaglantisi(soru, cevapBalonu, veri = null) {
  if (!adresGerekebilir(veri)) return;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "ilet";
  b.hidden = true;
  cevapBalonu.after(b);
  if (!EPOSTA) await adresiAl(true); // ilk istek düştüyse bir kez daha (sayılmaz)
  if (!EPOSTA || !epostaDugmesiGerekir(veri, EPOSTA)) { b.remove(); return; }
  b.dataset.m = "ilet";
  b.textContent = METIN[dil].ilet;
  b.setAttribute("aria-expanded", "false");
  b.onclick = () => kutuyuAcKapa(b, soru);
  b.hidden = false;
}

// --- Bot doğrulaması: ilk soruda (ve oturum düşünce) görünmez Turnstile jetonu alınır ------------------------
let widget = null;
let bekleyen = null;

function turnstileHazir(sinirMs = 10000) {
  return new Promise((coz, ret) => {
    const bas = Date.now();
    (function bak() {
      if (window.turnstile) return coz(window.turnstile);
      if (Date.now() - bas > sinirMs) return ret(dogrulamaHatasi("yuklenmedi"));
      setTimeout(bak, 100);
    })();
  });
}

// Doğrulama ne olursa olsun 30 sn'de sonuçlanır: sayfa "yazıyor"da asılı kalmasın.
function dogrulamaAl() {
  if (!TURNSTILE_SITE) return Promise.resolve(null);
  return Promise.race([dogrulamaBaslat(), new Promise((_, ret) => setTimeout(() => ret(dogrulamaHatasi("zaman")), 30000))]);
}

async function dogrulamaBaslat() {
  const ts = await turnstileHazir();
  return new Promise((coz, ret) => {
    bekleyen = { coz, ret };
    if (widget === null) {
      // Turnstile hata kodunu verir (ör. 110200 alan adı, 300xxx tarayıcı); sorun kaydına kod olarak gider.
      const basarisiz = (neden) => (kod) => { bekleyen?.ret(dogrulamaHatasi(kod ? `${neden}-${kod}` : neden)); bekleyen = null; };
      widget = ts.render("#dogrulama", {
        sitekey: TURNSTILE_SITE,
        execution: "execute",
        appearance: "interaction-only",
        language: dil,
        callback: (jeton) => { bekleyen?.coz(jeton); bekleyen = null; },
        "error-callback": basarisiz("hata"),
        "timeout-callback": basarisiz("zaman"),
        "expired-callback": basarisiz("sure"),
        "unsupported-callback": basarisiz("desteklenmiyor"),
      });
    } else {
      ts.reset(widget);
    }
    ts.execute(widget);
  });
}

async function sunucuyaSor(govde) {
  // AbortSignal.timeout eski Safari'de (iOS 15) yok: elle zamanlayıcı.
  const kesici = new AbortController();
  const zamanlayici = setTimeout(() => kesici.abort(), ZAMAN_ASIMI_MS);
  try {
    const yanit = await fetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(govde),
      signal: kesici.signal,
    });
    return { durum: yanit.status, veri: await yanit.json().catch(() => ({})) };
  } finally {
    clearTimeout(zamanlayici);
  }
}

// Soru hemen balon olur ve sıraya girer; cevap beklenirken yazılan da (Bora'nın kararı 2026-11-23). Gönder düğmesi
// beklerken kapanmaz: kapalı düğmede Enter formu göndermiyordu, beklerken yazılan soru hiç gidemiyordu.
function gonder(soru) {
  soru = soru.trim();
  if (!soru) return;
  $("oneriler")?.remove();
  $("soru").value = "";
  kuyruk.push({ soru, balon: balon("ziyaretci", soru) });
  sirayiIsle();
}

async function sirayiIsle() {
  if (bekliyor) return; // sıradaki, eldeki cevap bitince gider
  bekliyor = true;
  try {
    while (kuyruk.length) {
      const is = kuyruk.shift();
      // Sayfanın kendi hatası sıradakileri durdurmasın; sessiz de kalmasın: bekleme balonu hataya döner, kayda düşer.
      try { await sor(is); } catch {
        olay("sunucu", { ayrinti: "istemci" });
        if (is.bekleme) { is.bekleme.textContent = METIN[dil].hata; is.bekleme.classList.add("hata"); }
      }
    }
  } finally {
    bekliyor = false;
  }
}

// Hata balonunun altındaki "Tekrar dene" (Bora'nın kararı 2026-11-23): aynı soru, aynı soru balonuyla sıraya girer;
// hata balonu ve ona bağlı düğmeler (e-posta düğmesi, açık kutu) kalkar, yeni cevap sorunun altına gelir. Arada başka
// soru sorulduysa soru balonu sona taşınır: ekrandaki sıra ile sunucuya giden geçmiş hep aynı kalır (inceleme
// 2026-11-25; yoksa takip sorusu yanlış konuya bağlanıyordu). Bekleme noktaları hemen çıkar, sıra beklense de. Sınır
// dolduysa (oturum, günlük, genel) düğme çıkmaz: yeniden denemek aynı cevabı getirir.
const TEKRARSIZ = ["oturum", "gunluk", "genel"];
function tekrarDugmesi(is, hataBalonu) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "ilet tekrar";
  b.dataset.m = "tekrar";
  b.textContent = METIN[dil].tekrar;
  b.onclick = () => {
    let el = hataBalonu.nextElementSibling;
    while (el && !el.classList.contains("mesaj")) { const s = el.nextElementSibling; el.remove(); el = s; }
    hataBalonu.remove();
    if (is.balon.nextElementSibling) $("sohbet").append(is.balon);
    is.bekleme = beklemeBalonu(is);
    kuyruk.push(is);
    sirayiIsle();
  };
  hataBalonu.after(b);
}

function beklemeBalonu(is) {
  const yaziyor = balon("ikiz", "", is.balon);
  const nokta = document.createElement("span");
  nokta.className = "yaziyor";
  nokta.append(...[0, 1, 2].map(() => document.createElement("i")));
  yaziyor.replaceChildren(nokta);
  return yaziyor;
}

async function sor(is) {
  const { soru } = is;
  if (gecmis.filter((m) => m.rol === "user").length >= OTURUM_SINIRI) {
    if (is.bekleme) is.bekleme.textContent = METIN[dil].oturum; // "Tekrar dene"den gelen sorunun bekleme balonu
    else balon("ikiz", METIN[dil].oturum, is.balon);
    return;
  }
  gecmis.push({ rol: "user", icerik: soru });

  const yaziyor = is.bekleme = is.bekleme || beklemeBalonu(is);
  // Cevap 8 sn'yi geçince ziyaretçi sayfanın asılmadığını bilsin; dil değişirse data-m ile o da çevrilir.
  const uzun = setTimeout(() => {
    const s = document.createElement("span");
    s.className = "uzun";
    s.dataset.m = "uzun";
    s.textContent = METIN[dil].uzun;
    yaziyor.append(s);
  }, UZUN_MS);

  try {
    const govde = () => ({ mesajlar: gecmis.slice(-8), dil, ...(oturum ? { oturum } : {}), ...(DAVET ? { davet: DAVET } : {}),
      ...(ACILIS ? { acilis: ACILIS } : {}) });
    let y;
    if (!oturum && TURNSTILE_SITE) y = await sunucuyaSor({ ...govde(), dogrulama: await dogrulamaAl() });
    else y = await sunucuyaSor(govde());
    // Oturum süresi dolduysa bir kez yeniden doğrula; eski geçmişin imzaları eski oturuma bağlı, onu baştan bırak.
    if (y.durum === 401 && y.veri.kod === "dogrulama" && TURNSTILE_SITE) {
      oturum = null;
      gecmis = [{ rol: "user", icerik: soru }];
      y = await sunucuyaSor({ ...govde(), dogrulama: await dogrulamaAl() });
    }
    // Geçmiş doğrulanamadıysa geçmişsiz bir kez daha sor (sunucu yeni oturum açtıysa jetonu 409'da da verir).
    if (y.durum === 409) {
      if (y.veri.oturum) oturum = y.veri.oturum;
      gecmis = [{ rol: "user", icerik: soru }];
      y = await sunucuyaSor(govde());
    }
    if (y.veri.oturum) oturum = y.veri.oturum;
    const hakGeldi = hakiAl(y.veri, y.durum);
    if (y.durum === 429) throw new Error(y.veri.kod || "hiz");
    if (y.durum === 401) throw new Error("dogrulama");
    if (y.durum !== 200 || !y.veri.cevap) throw Object.assign(new Error("hata"), { durum: y.durum, hakGeldi });
    yaziyor.textContent = y.veri.cevap;
    gecmis.push({ rol: "assistant", icerik: y.veri.cevap, ...(y.veri.imza ? { imza: y.veri.imza } : {}) });
    iletBaglantisi(soru, yaziyor, y.veri);
  } catch (e) {
    // Sorun açılışa yazılır: ziyaretçi neden cevap alamadı (sınır sunucuda zaten sayılıyor, yine de sırası görünsün).
    // Sunucunun reddettiği doğrulamayı sunucu kendisi yazar; burada yalnız tarayıcıda kalan doğrulama sorunu.
    if (e.message === "dogrulama") { if (e.ayrinti) olay("dogrulama", { ayrinti: e.ayrinti }); }
    else if (e.message === "hata") olay("sunucu", { ayrinti: String(e.durum || "") });
    else if (METIN.tr[e.message]) olay("sinir", { ayrinti: e.message });
    else if (e.name === "AbortError") olay("ag", { ayrinti: "zaman" });
    else if (e instanceof TypeError && /fetch|network|load/i.test(e.message)) olay("ag", { ayrinti: "baglanti" });
    else olay("sunucu", { ayrinti: "istemci" }); // sayfanın kendi hatası, ağ değil
    yaziyor.textContent = METIN[dil][e.message] || METIN[dil].hata;
    yaziyor.classList.add("hata");
    // Cevapsız soruda sunucu oturumun hakkını geri verip doğru sayıyı gönderir (Bora'nın kararı 2026-11-23). Sayı
    // gelmediyse (ağ koptu, eski sunucu) soru sayılmış olabilir, olmayabilir: sayaç gizlenir, sıradaki cevap doğrusunu
    // getirir. Hız ve doğrulama reddi sayaca varmadan döner, sınır cevabı sayıyı kendi getirir.
    if (hak && !e.hakGeldi && !["hiz", "dogrulama", ...TEKRARSIZ].includes(e.message)) { hak = { ...hak, belirsiz: true }; hakiGoster(); }
    gecmis.pop(); // cevapsız soru geçmişte kalmasın
    iletBaglantisi(soru, yaziyor); // ikiz cevap veremese de işveren soruyu Bora'ya iletebilsin
    if (!TEKRARSIZ.includes(e.message)) tekrarDugmesi(is, yaziyor); // e-posta düğmesinin üstünde, balonun hemen altında
  } finally {
    clearTimeout(uzun);
    $("soru").focus();
    // Sırada soru varken en alttaki soruya değil yeni cevaba kaydır.
    (kuyruk.length ? yaziyor : $("sohbet").lastElementChild)?.scrollIntoView({ behavior: "smooth", block: "end" });
  }
}

$("form").addEventListener("submit", (e) => { e.preventDefault(); gonder($("soru").value); });
document.querySelectorAll("[data-dil]").forEach((b) => (b.onclick = () => { dil = b.dataset.dil; diliUygula(); }));
$("bilgiDugme").onclick = () => {
  const acik = $("bilgiKutu").hidden;
  $("bilgiKutu").hidden = !acik;
  $("bilgiDugme").setAttribute("aria-expanded", String(acik));
};
function adresiAl(tekrar = false) {
  // Davet kodu başlıkta gider (adreste değil): özgeçmişten gelen açılış ayrı sayılır.
  const basliklar = { ...(DAVET ? { "X-Davet": DAVET } : {}), ...(tekrar ? { "X-Tekrar": "1" } : {}),
    ...(ACILIS ? { "X-Acilis": ACILIS } : {}) };
  // AbortSignal.timeout eski Safari'de (iOS 15) yok: burada çağrılınca betik açılışta duruyor, sayfanın yazıları ve
  // önerileri hiç gelmiyordu (2026-11-22). sunucuyaSor'daki gibi elle zamanlayıcı.
  const kesici = new AbortController();
  const zamanlayici = setTimeout(() => kesici.abort(), 5000);
  return fetch(ILETISIM, { signal: kesici.signal, headers: basliklar }).then((y) => {
    if (!y.ok && !tekrar) olay("iletisim", { ayrinti: String(y.status) });
    return y.ok ? y.json() : null;
  }).then((v) => {
    if (!v || typeof v.eposta !== "string" || !v.eposta.includes("@")) return;
    EPOSTA = v.eposta;
    $("eposta").href = "#";
    $("eposta").hidden = false;
    $("eposta").setAttribute("role", "button");
    $("eposta").setAttribute("aria-expanded", "false");
    $("eposta").onclick = (e) => { e.preventDefault(); kutuyuAcKapa($("eposta"), "", $("eposta").closest(".not")); };
  }).catch((e) => { if (!tekrar) olay("iletisim", { ayrinti: e.name === "AbortError" || e.name === "TimeoutError" ? "zaman" : "baglanti" }); })
    .finally(() => clearTimeout(zamanlayici));
}
adresiAl();
// Kalma süresi: sekme her gizlendiğinde (kapanınca, başka sekmeye geçince) o ana kadarki görünür süre, saniye.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") { gorunurBas = Date.now(); return; }
  if (gorunurBas !== null) { gorunurSure += Date.now() - gorunurBas; gorunurBas = null; }
  olay("ayrildi", { sure: Math.round(gorunurSure / 1000) });
});
if (LINKEDIN) $("linkedin").href = LINKEDIN; else $("linkedin").remove();
diliUygula();
