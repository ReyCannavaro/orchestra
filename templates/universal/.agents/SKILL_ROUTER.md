# 🗺️ SKILL ROUTER: Matriks Pemetaan Kebutuhan ke Skill

Gunakan tabel matriks di bawah ini untuk menentukan skill mana yang **wajib di-load (`view_file` atau dibaca)** sebelum mulai mengeksekusi kode:

---

## 1. Matriks Routing Otomatis

| Kategori Tugas | Indikator Kata Kunci | Skill yang Wajib Diaktifkan | Lokasi Skill |
| :--- | :--- | :--- | :--- |
| **Anti-Slop Core Filter** | Semua tugas UI, desain, copy, atau audit kualitas | `antislop` | `~/.agents/skills/antislop/SKILL.md` |
| **Frontend UI / Visual** | Buat halaman, layout, hero, card, komponen visual | `antislop-ui`<br>`design-taste-frontend`<br>`high-end-visual-design` | `~/.agents/skills/antislop-ui/SKILL.md`<br>`~/.agents/skills/design-taste-frontend/SKILL.md`<br>`~/.agents/skills/high-end-visual-design/SKILL.md` |
| **Aksesibilitas & Kontras** | WCAG AA, kontras warna, keyboard, focus, ARIA, form | `antislop-human` | `~/.agents/skills/antislop-human/SKILL.md` |
| **Mobile & Responsif** | Breakpoint mobile, reflow, overflow, tap target, drawer | `antislop-layoutmobile`<br>`responsive-craft` | `~/.agents/skills/antislop-layoutmobile/SKILL.md`<br>`~/.agents/skills/responsive-craft/SKILL.md` |
| **Copywriting & Teks Produk** | Headline, CTA, microcopy, README, landing text | `antislop-copywriting` | `~/.agents/skills/antislop-copywriting/SKILL.md` |
| **Code Comment Hygiene** | Komentar kode, JSDoc, cleanup comment | `antislop-code` | `~/.agents/skills/antislop-code/SKILL.md` |
| **Pixel 1:1 / Design Spec** | Reproduksi 1:1 screenshot/live link/recording atau `design.md` | `antislop-pixel` | `~/.agents/skills/antislop-pixel/SKILL.md` |
| **Gaya Desain Khusus** | Brutalist, minimalis, editorial, monochrome | `minimalist-ui`<br>atau `industrial-brutalist-ui` | `~/.agents/skills/minimalist-ui/SKILL.md`<br>`~/.agents/skills/industrial-brutalist-ui/SKILL.md` |
| **Generasi Kode Lengkap** | Penulisan endpoint, query DB, state handler, utilitas kompleks | `full-output-enforcement` | `~/.agents/skills/full-output-enforcement/SKILL.md` |
| **Dokumentasi Library Modern** | Next.js 15/16, React 19, Tailwind v4, Drizzle, Elysia, Flutter | `context7-mcp` | `~/.agents/skills/context7-mcp/SKILL.md` |
| **Scraping & Browser Test** | E2E test, screenshot, navigasi web, web scraping | `browser-use` | `~/.agents/skills/browser-use/SKILL.md` |
| **Aset Branding & Logo** | Buat logo, palette warna, brand-identity board | `brandkit`<br>`imagegen-frontend-web` | `~/.agents/skills/brandkit/SKILL.md`<br>`~/.agents/skills/imagegen-frontend-web/SKILL.md` |
| **Image-to-Code** | Menerjemahkan screenshot/mockup desain ke kode | `image-to-code` | `~/.agents/skills/image-to-code/SKILL.md` |
| **Riset & Verifikasi Data** | Pencarian data faktual, verifikasi API atau sumber akademik | `valyu-best-practices` | `~/.agents/skills/valyu-best-practices/SKILL.md` |

---

## 2. Aturan Kombinasi Skill (*Chaining Rules*)

1. **Frontend Development:** Selalu kombinasikan `antislop` + `antislop-ui` + `antislop-human` + `antislop-layoutmobile` bersama `design-taste-frontend`.
2. **Copywriting & Dokumentasi UI:** Gabungkan `antislop` + `antislop-copywriting` untuk mencegah buzzword dan klaim palsu.
3. **File Kode Signifikan:** Wajib sertakan `full-output-enforcement` + `antislop-code` agar kode utuh tanpa komentar sampah.
4. **Pustaka Baru:** Gunakan `context7-mcp` untuk memastikan dokumentasi framework tidak out-of-date.
