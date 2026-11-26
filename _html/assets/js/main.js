/* ==========================================================================
   Cozomia — main.js
   Ayarlar tek yerde: iyzico linkleri ve form gönderim adresi.
   ========================================================================== */
const COZOMIA_CONFIG = {
  // iyzico ödeme linkleri — data-pay="..." olan tüm butonlar bu adreslere gider
  pay: {
    program: "https://iyzi.link/TAM-PROGRAM-LINKINIZ",   // Yapay Zekâ Destekli Solo Developer
    atolye:  "https://iyzi.link/ATOLYE-LINKINIZ"          // Yazılımcı Gibi Düşünmek atölyesi
  },
  // Bilgi Al formu POST adresi (ör. Formspree, WordPress REST uç noktası, kendi PHP betiğiniz).
  // Boş bırakılırsa form gönderimi yalnızca teşekkür ekranını gösterir (demo modu).
  formEndpoint: ""
};

(function () {
  "use strict";
  const doc = document.documentElement;
  doc.classList.add("js");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  /* ---------- Ödeme linkleri ---------- */
  document.querySelectorAll("[data-pay]").forEach((a) => {
    const url = COZOMIA_CONFIG.pay[a.dataset.pay];
    if (url) { a.href = url; a.target = "_blank"; a.rel = "noopener"; }
  });

  /* ---------- Açılış animasyonu ---------- */
  window.addEventListener("load", () => requestAnimationFrame(() => doc.classList.add("is-loaded")));
  setTimeout(() => doc.classList.add("is-loaded"), 1200); // yedek

  /* ---------- Header: kaydırma durumu + mobil menü ---------- */
  const header = document.querySelector(".site-header");
  const onScroll = () => header && header.classList.toggle("is-scrolled", window.scrollY > 8);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  const menuBtn = document.querySelector(".menu-btn");
  if (menuBtn) {
    const close = () => { document.body.classList.remove("menu-open"); menuBtn.setAttribute("aria-expanded", "false"); };
    menuBtn.addEventListener("click", () => {
      const open = document.body.classList.toggle("menu-open");
      menuBtn.setAttribute("aria-expanded", String(open));
    });
    document.querySelectorAll(".mobile-menu a").forEach((a) => a.addEventListener("click", close));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  }

  /* ---------- Kaydırınca beliren bölümler ---------- */
  const revealEls = document.querySelectorAll("[data-reveal]");
  if ("IntersectionObserver" in window && !reduceMotion) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) { en.target.classList.add("is-in"); io.unobserve(en.target); }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    revealEls.forEach((el) => io.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add("is-in"));
  }

  /* ---------- Sayaçlar ---------- */
  const counters = document.querySelectorAll("[data-count]");
  const runCount = (el) => {
    const target = parseFloat(el.dataset.count);
    const prefix = el.dataset.prefix || "";
    if (reduceMotion) { el.firstChild.nodeValue = prefix + target; return; }
    const dur = 1600, t0 = performance.now();
    const tick = (t) => {
      const p = Math.min(1, (t - t0) / dur);
      const eased = 1 - Math.pow(1 - p, 4);
      el.firstChild.nodeValue = prefix + Math.round(target * eased);
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  if ("IntersectionObserver" in window) {
    const cio = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) { runCount(en.target); cio.unobserve(en.target); } });
    }, { threshold: 0.6 });
    counters.forEach((c) => cio.observe(c));
  }

  /* ---------- Fare ile yumuşak paralaks (hero) ---------- */
  document.querySelectorAll("[data-parallax-scope]").forEach((scope) => {
    const layers = scope.querySelectorAll("[data-depth]");
    if (!layers.length || reduceMotion || !finePointer) return;
    let tx = 0, ty = 0, cx = 0, cy = 0, raf = null;
    const loop = () => {
      cx += (tx - cx) * 0.06; cy += (ty - cy) * 0.06;
      layers.forEach((l) => {
        const d = parseFloat(l.dataset.depth);
        l.style.transform = `translate3d(${cx * d}px, ${cy * d}px, 0)`;
      });
      raf = (Math.abs(tx - cx) > 0.05 || Math.abs(ty - cy) > 0.05) ? requestAnimationFrame(loop) : null;
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
    scope.addEventListener("pointermove", (e) => {
      const r = scope.getBoundingClientRect();
      tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
      kick();
    });
    scope.addEventListener("pointerleave", () => { tx = 0; ty = 0; kick(); });
  });

  /* ---------- Kartlarda fareyi izleyen ışık ---------- */
  if (finePointer && !reduceMotion) {
    document.querySelectorAll(".card").forEach((card) => {
      card.addEventListener("pointermove", (e) => {
        const r = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${e.clientX - r.left}px`);
        card.style.setProperty("--my", `${e.clientY - r.top}px`);
      });
    });
  }

  /* ---------- Manyetik butonlar ---------- */
  if (finePointer && !reduceMotion) {
    document.querySelectorAll(".btn--magnetic").forEach((btn) => {
      btn.addEventListener("pointermove", (e) => {
        const r = btn.getBoundingClientRect();
        const x = (e.clientX - r.left - r.width / 2) * 0.18;
        const y = (e.clientY - r.top - r.height / 2) * 0.28;
        btn.style.transform = `translate(${x}px, ${y}px)`;
      });
      btn.addEventListener("pointerleave", () => { btn.style.transform = ""; });
    });
  }

  /* ---------- İmleç takipçisi ---------- */
  if (finePointer && !reduceMotion) {
    const cur = document.createElement("div");
    cur.className = "cursor";
    cur.setAttribute("aria-hidden", "true");
    document.body.appendChild(cur);
    let x = -100, y = -100, px = -100, py = -100;
    const follow = () => {
      px += (x - px) * 0.18; py += (y - py) * 0.18;
      cur.style.transform = `translate3d(${px}px, ${py}px, 0)`;
      requestAnimationFrame(follow);
    };
    requestAnimationFrame(follow);
    window.addEventListener("pointermove", (e) => { x = e.clientX; y = e.clientY; cur.classList.add("is-on"); }, { passive: true });
    document.addEventListener("pointerleave", () => cur.classList.remove("is-on"));
    document.querySelectorAll("a, button, summary, input, select, textarea, label").forEach((el) => {
      el.addEventListener("pointerenter", () => cur.classList.add("is-hover"));
      el.addEventListener("pointerleave", () => cur.classList.remove("is-hover"));
    });
  }

  /* ---------- Mobil yapışkan CTA: hero geçildikten sonra göster ---------- */
  const sticky = document.querySelector(".sticky-cta");
  const hero = document.querySelector(".hero");
  if (sticky && hero && "IntersectionObserver" in window) {
    document.body.classList.add("has-sticky");
    new IntersectionObserver(([en]) => sticky.classList.toggle("is-visible", !en.isIntersecting), { threshold: 0 }).observe(hero);
  }

  /* ---------- Bilgi Al formu ---------- */
  document.querySelectorAll("form[data-lead-form]").forEach((form) => {
    const box = form.closest("[data-form-box]");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!form.checkValidity()) { form.reportValidity(); return; }
      const btn = form.querySelector("[type=submit]");
      btn.disabled = true;
      box.classList.remove("has-error");
      try {
        if (COZOMIA_CONFIG.formEndpoint) {
          const res = await fetch(COZOMIA_CONFIG.formEndpoint, {
            method: "POST",
            headers: { Accept: "application/json" },
            body: new FormData(form)
          });
          if (!res.ok) throw new Error("HTTP " + res.status);
        }
        box.classList.add("is-sent");
        form.reset();
        const ok = box.querySelector(".form-success");
        if (ok) { ok.setAttribute("tabindex", "-1"); ok.focus({ preventScroll: true }); }
      } catch (err) {
        box.classList.add("has-error");
      } finally {
        btn.disabled = false;
      }
    });
  });

  /* ---------- Yıl ---------- */
  document.querySelectorAll("[data-year]").forEach((el) => { el.textContent = new Date().getFullYear(); });
})();
