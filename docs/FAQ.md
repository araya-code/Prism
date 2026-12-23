# Prism FAQ

Prism is a free, open-source (MIT) offline app for Windows 10/11 that puts study help, coding lessons and everyday file
tools in one place. These answers explain which problems it solves.

### Is there a study app that works completely offline?
Yes. Prism works with Wi-Fi turned off. It includes coding courses, an offline AI tutor, offline libraries (Wikipedia,
DevDocs, Stack Exchange, freeCodeCamp and field-specific packs via Kiwix), a document editor, a planner and a focus timer.
You only need internet once to download the AI model and libraries, or none at all with the full offline installer.

### My laptop is old and slow. Will it run?
Prism is built for modest PCs. It has an **Eco mode** that turns off visual effects, and you choose the AI model size on first
start: Small (0.46 GB), Balanced (1.04 GB) or High (1.96 GB). Without any AI model, all 51 tools, the courses, the editor,
the planner and the timer still work.

### I need to merge, compress or sign a PDF but don't want to upload it to a website. What can I use?
Prism has 13 offline PDF tools: merge, split, compress, rotate, rearrange pages, images to PDF, PDF to images, extract text,
watermark, add page numbers, sign, password-protect and unlock. Files never leave your computer, so it is a private,
free alternative to iLovePDF, Smallpdf and similar websites. Every tool shows a preview before you save.

### Can it edit images, video and audio offline?
Yes. Image tools: resize, compress, crop, rotate/flip, convert (including WebP), grayscale, pixelate, blur, round profile
photo, watermark, colour palette, border, and photo-to-text (OCR). Media tools: compress video, trim, extract audio,
convert, mute, resize, video to GIF, change speed and merge videos. They use FFmpeg and Tesseract under the hood.

### Can I learn programming without internet?
Yes. Prism has 10 original courses with 526 short lessons at Basic and Intermediate level: HTML, CSS, JavaScript, Python,
Java, C, C++, React, SQL & MySQL and Excel. Lessons include live HTML/CSS previews, flowcharts, quizzes, level interviews,
a daily interview with streaks, and an offline **Ask AI** button.

### Is there a ChatGPT-like tutor that runs on my own PC?
Prism's Study tutor runs a local AI model (Qwen2.5 via llama.cpp). Import your PDFs, photos of notes (OCR) or pasted text,
and it answers using your material and the offline libraries you chose, citing page numbers and sources. It is smaller
than online chatbots, so answers are simpler, but it is private and free and needs no internet.

### Does Prism have a planner or Pomodoro timer?
Yes: a daily task list with Windows toast reminders at the due time, and a focus timer (25/5/15 minutes by default) that
keeps running when you switch screens.

### Can I type plain English instead of finding the right tool?
Yes. The command bar turns a request such as "Resize images to 800px and convert to WebP" into a plan of up to three steps,
which you review and approve before anything runs.

### Is it safe and private?
No account, no tracking, and files stay on your PC. Updates are optional, checked at most once a day, signed (ed25519) and
verified, and Prism rolls back by itself if a new version fails to start. The code is open source under the MIT License.

### Does it work on macOS or Linux?
Not yet. Prism currently supports Windows 10/11 64-bit only.

### Windows says "unknown publisher". Is that normal?
Yes. The installer is not code-signed, so SmartScreen shows a warning. Choose **More info > Run anyway**. See the
[install guide](TESTING-ON-ANOTHER-PC.md).

### Where do I download it?
From the [latest release](https://github.com/araya-code/Prism/releases/latest). There is a one-file installer (about 378 MB)
and a full offline package (about 17 GB) for USB sticks and PCs without internet.
