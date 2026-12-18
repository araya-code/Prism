# Testing Prism on Another Windows PC

This guide explains how to install and test **Prism** from a USB stick on a **Windows 10 or Windows 11 (64-bit)** PC that has never had Prism or developer tools installed.

---

## 1. Before You Start

- **Operating System:** Windows 10 or Windows 11 (64-bit / x64).
- **Which installer?** Prism 0.2.0 comes in two forms. Both install the same app:
  - **Full offline (USB stick / disc):** a folder named `Prism-Setup` (~17.1 GB) with `Prism-Setup.exe`, `payload\` (`app\prism.exe`, `app\prism-engines\`, `app\Examples\`, `webview2\`) and `READ-ME.txt`. Needs about **19 GB** free on `C:` (Setup picks another drive if `C:` is nearly full). **No internet needed, ever.**
  - **Lite (small):** `Prism-Setup-Lite.zip` (~0.4 GB, from the GitHub Release `app-v0.2.0`, or on the USB stick). Extract the whole zip, then run `Prism-Setup-Lite.exe` from the extracted folder (it needs the `payload\` folder beside it). Needs about 1 GB free, plus room for what you choose to download. Internet is needed **once**, only if you want study libraries or an AI model; all 51 tools, Learn to code, the editor, planner and timer work without any download.

> **Tip:** Run the installer from the USB stick or copy the **entire** folder to your Desktop first. Never copy `Prism-Setup.exe` / `Prism-Setup-Lite.exe` by itself without the `payload\` folder.

---

## 2. Step-by-Step Installation

1. Open the `Prism-Setup` (full) or extracted `Prism-Setup-Lite` (Lite) folder.
2. Double-click **`Prism-Setup.exe`** (or **`Prism-Setup-Lite.exe`**).
3. If **Windows SmartScreen** appears (*"Windows protected your PC"*), see **Section 3** below.
4. When Windows asks *"Do you want to allow this app to make changes to your device?"*:
   - Click **Yes** to install for all users (`C:\Program Files\Prism`).
   - If you do not have an administrator password and click **No**, Setup will offer to **install just for you** (`%LOCALAPPDATA%\Programs\Prism`), which needs no admin rights.
5. Wait while Setup:
   - Installs **Microsoft Edge WebView2** silently (only if your PC does not already have it).
   - Copies Prism and its engines (Full also copies the AI models and offline libraries, a few minutes; Lite takes under a minute).
   - Verifies every copied file and runs a quick startup check on all 5 engines.
6. When Setup says **"Prism is ready"**, click **Open Prism**.
7. **Lite only:** on first start, Prism opens **Capabilities**. Choose your study field(s) and an AI size (Small 0.46 GB / Balanced 1.04 GB / High 1.96 GB), then press **Set up Prism for my needs**. You can pause, resume or cancel; interrupted downloads continue where they stopped and every file is checked with SHA-256. Or press **Skip for now** and add things later in Settings > Content & models.

*(If Setup is interrupted, simply run it again — it skips files that were already copied and resumes where it stopped.)*

*Silent install (for IT/testing, all of it optional):* `Prism-Setup.exe /user /silent /nolaunch /dir=C:\Temp\Prism /log=C:\Temp\setup.log`, and `Uninstall.exe /uninstall /silent` inside the install folder to remove it.

---

## 3. If Windows SmartScreen or Defender Warns

Because `Prism-Setup.exe` and `prism.exe` are college-project builds without a paid commercial code-signing certificate, Windows may show a warning on a new PC:

- **SmartScreen ("Windows protected your PC"):**
  1. Click **More info** (under the warning text).
  2. Click **Run anyway**.
- **Windows Defender / Antivirus block:**
  - If Defender quarantines a file during or after installation, open **Windows Security → Virus & threat protection → Protection history**, check the blocked item, and choose **Allow on device** only if you trust the USB copy from the project owner.
  - Check `%TEMP%\Prism-Setup.log` for any copy or engine startup errors.

---

## 4. First Checks After Opening Prism

Turn **Wi-Fi / Ethernet OFF** before testing so you can verify everything works completely offline.

1. Open **Settings** (bottom of the left sidebar) and click **Check engines**.
   - Verify all 5 items show as available: **PDF (qpdf)**, **Media (FFmpeg)**, **OCR (Tesseract)**, **Offline libraries (Kiwix)**, and **Local AI**. (On a **Lite** install, *Local AI* shows as unavailable until an AI model has been downloaded in Capabilities — that is expected.)
2. Try **Dark** and **Light** theme switches in the top bar / Settings.
3. If testing on a 4-core / 8 GB RAM laptop, toggle **Eco mode** in Settings (turns off translucent blur for smoother scrolling).
4. Press **`Ctrl + +`** and **`Ctrl + -`** to test whole-app zoom (note: `Ctrl + 0` is intentionally not bound).

---

## 5. Feature-by-Feature Test Checklist

Example files for testing are installed in the `Examples\` folder inside Prism's install directory (e.g. `C:\Program Files\Prism\Examples` or `%LOCALAPPDATA%\Programs\Prism\Examples`).

### Tools Hub & Command Bar
- [ ] **Command Bar:** Type `Resize images to 800px and convert to WebP`, click **Plan**, review the proposed steps, and run it on a sample image.
- [ ] **PDF Tool:** Run **Merge PDF** or **Protect PDF** (enter a password) and save the output using the **native Windows Save dialog**.
- [ ] **Sign PDF:** Draw or type a signature, place it on a page preview, and save.
- [ ] **Image Tool:** Open **Crop Image** (drag the crop box) or **Photo to Text** (OCR) on a sample screenshot.
- [ ] **Media Tool:** Open **Trim Media** or **Merge Videos** (2+ clips), check the in-app video preview player, and save.
- [ ] **File & Data Tool:** Try **Markdown to HTML** (check live preview), **CGPA Calculator**, or **Compare Text**.

### Learn to Code
- [ ] Open **Learn to code** and verify all **10 courses** appear (HTML, CSS, JavaScript, Python, Java, C, C++, React, SQL & MySQL, Excel).
- [ ] Open **CSS** → Basic → any topic → step through **Learn → Example → Flow → Question**.
- [ ] On a CSS or HTML **Example** step, click **Try it** and confirm the live preview renders styled HTML (not raw text).
- [ ] Click **Ask AI** on a lesson or question and confirm the local AI responds offline.
- [ ] Open **Today's interview** from the Learn home screen and answer a question.

### Study Tutor
- [ ] Add a sample PDF from `Examples\` and confirm page text loads.
- [ ] Ask a question about the PDF and verify the reply ends with a **`References:`** line citing the file and page number.
- [ ] Expand the **Offline library** lookup panel, search a computer science term (e.g. `binary search`), and add a result as a source.

### Capabilities, Content Downloads & Updates (Lite installer, needs internet once)
- [ ] Open **Capabilities**, choose *Computer Science* and the *Small* AI, press **Set up Prism for my needs**, pause and resume once, and wait for "Finished". Then turn Wi-Fi off and use **Study tutor** with the downloaded library and model.
- [ ] In **Settings > Content & models** press **Check for updates** (online: lists changes; offline: a friendly "could not reach the download server" message).
- [ ] In **Settings > About & updates** check the version shows **0.2.0** and press **Check for app updates**.

### AI Writing, Document Editor, Planner & Focus Timer
- [ ] **AI writing:** Paste a short paragraph, run **Fix grammar**, then click **Undo rewrite**.
- [ ] **Document editor:** Type a heading and paragraph, change font/size, and export to both **DOCX** and **PDF**.
- [ ] **Daily planner:** Add a task and click **Test reminder** (or set a due time 1 minute ahead) to verify the in-app banner and Windows notification.
- [ ] **Focus timer:** Start the timer, switch to another tab (e.g. Tools hub), and switch back to confirm the countdown kept running.

---

## 6. How to Update Prism

- **Automatic check:** Prism looks for a newer version about once a day when the PC is online (Settings > **About & updates** > *Check for updates automatically*, on by default; silent when offline). It never installs by itself.
- **Manual:** open **Settings > About & updates** and press **Check for app updates**. If a newer version exists, read what is new and press **Update to X**, then **Restart to finish update**. Your files, settings and downloads are kept.
- Updates are signed and verified; if the new version does not start, Prism puts the old version back and says so. An update takes about 10 seconds.
- If Prism was installed for all users in `Program Files` and your account cannot write there, it says so and offers **Open download page** — download and run the new installer instead (your data is kept).
- Without internet, nothing changes: Prism keeps working as it is.

---

## 7. How to Uninstall

1. Open **Windows Settings → Apps → Installed apps**.
2. Search for **Prism**, click the **`...`** menu, and choose **Uninstall**.
   *(Alternatively, run `Uninstall.exe` inside the Prism installation folder.)*

---

## 8. How to Report a Bug

If something fails or behaves unexpectedly, please send the project owner:

1. **Your PC specs:** Windows version (10 or 11), CPU, and RAM (e.g., *Windows 11, i5 10th gen, 8 GB*).
2. **Exact steps:** Which screen/tool you were using and what you clicked.
3. **Exact error message or screenshot:** Copy the red alert text shown in Prism (do not paraphrase).
4. **Installer log (if installation failed):** Attach `%TEMP%\Prism-Setup.log`.

---

## 8. Where saved files go, and what if Prism is already installed (0.2.1)

- **Save folder:** every file a tool makes is saved to **Downloads\Prism** automatically, and Prism shows the full path with a **Show in folder** button. To change it: **Settings > Save files to > Change folder**. Choose **Ask every time** to see the Windows Save window instead. A file is never replaced: a second "report.pdf" becomes "report (2).pdf". If the chosen folder is missing or locked, Prism uses Downloads\Prism and says so. Check: run any tool, press the result button, then **Show in folder**; nothing should appear in C:\Windows\System32 or the Prism folder.
- **One entry in Apps:** if an older Prism is on the PC, Setup asks **Replace the old version** (recommended) or **Keep both**. Your settings and downloaded content are kept. Silent: `Prism-Setup.exe /user /silent` replaces automatically; add `/keepold` to keep the old one. If an old all-users copy cannot be removed without administrator rights, Setup tells you to remove it in **Settings > Apps > Installed apps > Prism**.
