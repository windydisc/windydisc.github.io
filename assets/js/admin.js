// İlan yönetim paneli. Kurda 31 kez sağ tıklayınca (dokunmatikte uzun basınca) açılır.
//
// Depo herkese açık olduğu için kullanıcı adı ve şifre burada yoktur; yalnızca özetleri vardır.
// Giriş paneli açar, yayınlama yetkisi ise GitHub anahtarındadır. Anahtar her cihazda bir kez
// girilir, şifreyle şifrelenip yalnızca o tarayıcıda saklanır.
(function () {
    "use strict";

    var TAPS = 31;
    var API = "https://api.github.com/repos/windydisc/windydisc.github.io/contents/ilanlar.json";
    var BRANCH = "main";
    var AUTHOR = { name: "windydisc", email: "372805323+windydisc@users.noreply.github.com" };
    var STORE = "wd-admin-anahtar";
    var ITERATIONS = 600000;
    var LOGIN_SALT = "495103b05529165cf8f08ba12b959e2f";
    var LOGIN_HASH = "a456dad6905b6bd2561c0ccfa19095b528308692c87a97a091a626ac22df1a2b";

    var mascot = document.getElementById("mascot");
    var dialog = document.getElementById("admin");
    if (!mascot || !dialog || !dialog.showModal) return;

    var $ = function (id) { return document.getElementById(id); };
    var vault = null;   // Girişten sonra anahtarı açan AES anahtarı
    var token = "";     // GitHub anahtarı, yalnızca panel açıkken bellekte
    var editing = null; // Düzenlenen ilanın kimliği

    // ---------- Gizli açma ----------
    var count = 0;
    var timer = null;
    var pressed = false; // Uzun basış zaten sayıldıysa ardından gelen sağ tık olayını sayma
    var startX = 0;
    var startY = 0;

    function tap() {
        count += 1;
        if (count < TAPS) return;
        count = 0;
        showView("login");
        dialog.showModal();
        $("admin-user").focus();
    }

    mascot.addEventListener("contextmenu", function (event) {
        event.preventDefault();
        clearTimeout(timer);
        if (!pressed) tap();
    });
    mascot.addEventListener("pointerdown", function (event) {
        if (event.pointerType === "mouse") pressed = false;
    });
    mascot.addEventListener("touchstart", function (event) {
        pressed = false;
        startX = event.touches[0].clientX;
        startY = event.touches[0].clientY;
        clearTimeout(timer);
        timer = setTimeout(function () { tap(); pressed = true; }, 700);
    }, { passive: true });
    mascot.addEventListener("touchmove", function (event) {
        var touch = event.touches[0];
        if (Math.abs(touch.clientX - startX) > 12 || Math.abs(touch.clientY - startY) > 12) clearTimeout(timer);
    }, { passive: true });
    ["touchend", "touchcancel"].forEach(function (name) {
        mascot.addEventListener(name, function () { clearTimeout(timer); }, { passive: true });
    });

    // ---------- Yardımcılar ----------
    function fromHex(hex) {
        return new Uint8Array(hex.match(/../g).map(function (pair) { return parseInt(pair, 16); }));
    }
    function toHex(bytes) {
        return Array.from(bytes, function (b) { return b.toString(16).padStart(2, "0"); }).join("");
    }
    function toBase64(bytes) {
        var text = "";
        bytes.forEach(function (b) { text += String.fromCharCode(b); });
        return btoa(text);
    }
    function fromBase64(text) {
        return Uint8Array.from(atob(text.replace(/\s/g, "")), function (c) { return c.charCodeAt(0); });
    }
    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text) node.textContent = text;
        return node;
    }
    function status(message, isError) {
        var box = $("admin-status");
        box.textContent = message || "";
        box.classList.toggle("is-error", Boolean(isError));
    }
    function showView(name) {
        ["login", "key", "panel"].forEach(function (view) { $("admin-" + view).hidden = view !== name; });
        status("");
    }
    function busy(form, state) {
        Array.prototype.forEach.call(form.querySelectorAll("button"), function (b) { b.disabled = state; });
    }

    // ---------- Giriş ----------
    async function unlock(user, pass) {
        var material = await crypto.subtle.importKey(
            "raw", new TextEncoder().encode(user + "\n" + pass), "PBKDF2", false, ["deriveBits"]);
        var bits = new Uint8Array(await crypto.subtle.deriveBits(
            { name: "PBKDF2", hash: "SHA-256", salt: fromHex(LOGIN_SALT), iterations: ITERATIONS }, material, 512));
        if (toHex(bits.slice(0, 32)) !== LOGIN_HASH) return null;
        return crypto.subtle.importKey("raw", bits.slice(32), "AES-GCM", false, ["encrypt", "decrypt"]);
    }

    async function storedToken() {
        try {
            var saved = JSON.parse(localStorage.getItem(STORE));
            if (!saved) return "";
            var plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(saved.iv) }, vault, fromBase64(saved.data));
            return new TextDecoder().decode(plain);
        } catch (error) {
            return "";
        }
    }

    async function saveToken(value) {
        var iv = crypto.getRandomValues(new Uint8Array(12));
        var data = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, vault, new TextEncoder().encode(value));
        localStorage.setItem(STORE, JSON.stringify({ iv: toBase64(iv), data: toBase64(new Uint8Array(data)) }));
    }

    // ---------- GitHub ----------
    async function github(options) {
        var response;
        try {
            response = await fetch(API + (options ? "" : "?ref=" + BRANCH), Object.assign({ cache: "no-store" }, options, {
                headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + token }
            }));
        } catch (error) {
            throw new Error("GitHub'a ulaşılamadı. Bağlantını kontrol et.");
        }
        if (response.ok) return response.json();
        if (response.status === 401) throw new Error("Anahtar geçersiz ya da süresi dolmuş.");
        if (response.status === 403 || response.status === 404) throw new Error("Anahtarın bu depoya yazma izni yok (Contents: Read and write).");
        if (response.status === 409) throw new Error("İlanlar bu sırada değişti. Tekrar dene.");
        throw new Error("GitHub hata verdi (" + response.status + ").");
    }

    async function readJobs() {
        var file = await github();
        return { sha: file.sha, jobs: JSON.parse(new TextDecoder().decode(fromBase64(file.content))) };
    }

    // Her yazmadan önce dosyanın güncel hali okunur; böylece başka cihazdaki değişiklik ezilmez.
    async function writeJobs(change, message) {
        var current = await readJobs();
        var jobs = change(current.jobs);
        await github({
            method: "PUT",
            body: JSON.stringify({
                message: message,
                content: toBase64(new TextEncoder().encode(JSON.stringify(jobs, null, 2) + "\n")),
                sha: current.sha,
                branch: BRANCH,
                author: AUTHOR,
                committer: AUTHOR
            })
        });
        return jobs;
    }

    // ---------- Panel ----------
    function resetEditor() {
        editing = null;
        $("admin-panel").querySelector("form").reset();
        $("admin-editor-title").textContent = "Yeni ilan";
        $("admin-publish").textContent = "Yayınla";
        $("admin-cancel").hidden = true;
    }

    function edit(job) {
        var form = $("admin-panel").querySelector("form");
        editing = job.id;
        form.elements.baslik.value = job.baslik || "";
        form.elements.alan.value = job.alan || "";
        form.elements.tur.value = job.tur || "";
        form.elements.aciklama.value = job.aciklama || "";
        $("admin-editor-title").textContent = "İlanı düzenle";
        $("admin-publish").textContent = "Kaydet";
        $("admin-cancel").hidden = false;
        form.elements.baslik.focus();
    }

    function list(jobs) {
        var box = $("admin-jobs");
        if (!jobs.length) {
            box.replaceChildren(el("p", "admin-note", "Yayında ilan yok."));
            return;
        }
        box.replaceChildren();
        jobs.forEach(function (job) {
            var row = el("div", "admin-job");
            row.appendChild(el("strong", "", job.baslik));
            var actions = el("div", "admin-actions");
            var change = el("button", "btn btn-small", "Düzenle");
            var remove = el("button", "btn btn-small btn-danger", "Sil");
            change.type = remove.type = "button";
            change.addEventListener("click", function () { edit(job); });
            remove.addEventListener("click", function () {
                // İlk tıklama onay ister, ikincisi siler.
                if (remove.dataset.sure !== "1") {
                    remove.dataset.sure = "1";
                    remove.textContent = "Emin misin? Sil";
                    return;
                }
                remove.disabled = true;
                status("Siliniyor...");
                writeJobs(function (all) { return all.filter(function (item) { return item.id !== job.id; }); }, "Ilan silindi")
                    .then(function (all) {
                        if (editing === job.id) resetEditor();
                        list(all);
                        status("İlan silindi. Sitede 1-2 dakika içinde kalkar.");
                    })
                    .catch(function (error) {
                        remove.disabled = false;
                        status(error.message, true);
                    });
            });
            actions.append(change, remove);
            row.appendChild(actions);
            box.appendChild(row);
        });
    }

    async function openPanel() {
        status("İlanlar alınıyor...");
        var current = await readJobs();
        showView("panel");
        resetEditor();
        list(current.jobs);
    }

    // ---------- Formlar ----------
    $("admin-login").addEventListener("submit", async function (event) {
        event.preventDefault();
        var form = event.target;
        busy(form, true);
        status("Kontrol ediliyor...");
        try {
            vault = await unlock(form.elements.kullanici.value.trim(), form.elements.sifre.value);
            if (!vault) {
                status("Kullanıcı adı ya da şifre yanlış.", true);
                return;
            }
            form.reset();
            token = await storedToken();
            if (!token) {
                showView("key");
                return;
            }
            await openPanel();
        } catch (error) {
            showView("key");
            status(error.message, true);
        } finally {
            busy(form, false);
        }
    });

    $("admin-key").addEventListener("submit", async function (event) {
        event.preventDefault();
        var form = event.target;
        busy(form, true);
        token = form.elements.anahtar.value.trim();
        try {
            await openPanel();
            await saveToken(token);
            form.reset();
        } catch (error) {
            token = "";
            status(error.message, true);
        } finally {
            busy(form, false);
        }
    });

    $("admin-panel").querySelector("form").addEventListener("submit", async function (event) {
        event.preventDefault();
        var form = event.target;
        var id = editing;
        var fields = {
            baslik: form.elements.baslik.value.trim(),
            alan: form.elements.alan.value,
            tur: form.elements.tur.value,
            aciklama: form.elements.aciklama.value.trim()
        };
        if (!fields.baslik || !fields.aciklama) {
            status("Başlık ve açıklama boş olamaz.", true);
            return;
        }
        busy(form, true);
        status("Yayınlanıyor...");
        try {
            var jobs = await writeJobs(function (all) {
                if (id) {
                    if (!all.some(function (job) { return job.id === id; })) throw new Error("Bu ilan artık yok.");
                    return all.map(function (job) { return job.id === id ? Object.assign({}, job, fields) : job; });
                }
                var job = Object.assign({ id: "ilan-" + Date.now().toString(36), tarih: new Date().toLocaleDateString("tr-TR") }, fields);
                return [job].concat(all);
            }, id ? "Ilan guncellendi" : "Yeni ilan");
            resetEditor();
            list(jobs);
            status("Tamam. Sitede 1-2 dakika içinde görünür.");
        } catch (error) {
            status(error.message, true);
        } finally {
            busy(form, false);
        }
    });

    $("admin-cancel").addEventListener("click", resetEditor);
    $("admin-forget").addEventListener("click", function () {
        localStorage.removeItem(STORE);
        token = "";
        showView("key");
        status("Anahtar bu cihazdan silindi.");
    });
    $("admin-close").addEventListener("click", function () { dialog.close(); });

    // Panel kapanınca oturum da kapanır.
    dialog.addEventListener("close", function () {
        vault = null;
        token = "";
        Array.prototype.forEach.call(dialog.querySelectorAll("form"), function (form) { form.reset(); });
        $("admin-jobs").replaceChildren();
    });
})();
