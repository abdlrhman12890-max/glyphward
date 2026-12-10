# Glyphward

A 2D cipher-themed action platformer. Django backend, plain-JavaScript canvas frontend, no build step.

Play it online: https://glyphward.pythonanywhere.com

## Run it locally: one file

- **Windows:** double-click `START-HERE.bat`
- **macOS / Linux:** run `./start.sh`

That is the whole setup. The file creates a private Python environment inside the folder, installs the one dependency (Django), prepares the game database, starts the server on a free port and opens your browser. Leave the window open while you play; closing it stops the game. The first run takes about a minute, later runs start in a few seconds.

The only thing to install first is **Python 3.10 or newer** (python.org, and tick "Add python.exe to PATH" on Windows). The first run needs internet to fetch Django; after that it runs offline.

If something goes wrong, open `last-run.log` in the same folder: it holds the reason.

## Story
Zayd, a robed swordsman, crosses zones themed on classical ciphers (Caesar, multiplicative, affine, Playfair) and faces a boss in each, ending with the Cipher Sovereign. Each zone has a gate that needs a cipher solved.

## Features
- Sword combat with four-way strikes, bosses with telegraphed attacks
- Cipher puzzles and a cellar with guards
- English and Arabic, one language at a time
- Touch controls for phones
- Steady, bass-heavy minor-key music

## Controls
| Key | Action |
|---|---|
| A / D or left / right arrow | Move |
| Space / W | Jump (hold for higher) |
| J or left mouse button | Sword attack |
| Esc | Pause menu |

## Layout
- `START-HERE.bat`, `start.sh`, `launcher.py`: the one-file start
- `game/`: the Django project that runs the game: views, cipher puzzles, JSON API, template and the assets it serves
- `index.html`, `api_config.json`, `static/game/`: the exact files the live site serves, kept here as a mirror for browsing
- `assets/`, `media/`, `docs/`: art sources, animation and music masters, design notes
- `DEVLOG.md`: development log

## Troubleshooting
| Problem | Fix |
|---|---|
| "Python is not installed" | Install Python 3.10+ from python.org with "Add python.exe to PATH" ticked, then run the start file again |
| "Could not install Django" | The first run needs internet. Connect and run the start file again |
| Browser does not open by itself | Open the address printed in the window (http://127.0.0.1:8000/ by default) |
| Black screen or "Could not load game configuration" | The server window was closed, or the page was opened as a file. Run the start file again |
| Start over from the first zone | Press New Game in the menu, or delete `game/db.sqlite3` and start again |

---

### بالعربي

**طريقة التشغيل:** على ويندوز دوس دبل كليك على `START-HERE.bat`، وعلى ماك أو لينكس شغّل `./start.sh`. الملف لوحده بيعمل كل حاجة: يجهّز بايثون في فولدر جوه المشروع، ينزّل Django، يجهّز قاعدة البيانات، يشغّل السيرفر، ويفتح المتصفح. سيب الشاشة مفتوحة وانت بتلعب.

المطلوب منك حاجة واحدة بس: تكون منزّل **بايثون 3.10 أو أحدث** من python.org (وعلّم على "Add python.exe to PATH" وانت بتنزله). أول تشغيل محتاج نت عشان ينزّل Django، وبعدها بيشتغل من غير نت.
