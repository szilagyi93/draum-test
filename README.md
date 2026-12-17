# Plasma City • Nightfall / District 09

**PLAY.bat** a frissítő és az indító. Windows 10/11 x64, Git, GitHub CLI és bejelentkezett gh szükséges. Első alkalommal a külön letöltött PLAY.bat a saját mappája alatt létrehozza a PlasmaCity könyvtárat, ha még nincs ott a projekt. Meglévő klónban elég a gyökérben lévő PLAY.bat fájlra kattintani.

A frissítő az origin plasma-native ágat követi, kizárólag gyors előrelépéssel. A forrás újabb lehet az EXE-nél, amíg az Actions dolgozik. Az utolsó sikeres, a helyi ághoz tartozó csomagot használja. Az EXE cseréje előtt egy ideiglenes mappába tölt, a régebbit build/PlasmaCity.previous.exe néven megtartja. Hálózati hiba esetén a már telepített példány indul. A GitHub Actions csomagok idővel lejárhatnak.

## Ködpiac

A piac sárga körében ehetsz. A klinika ingyen gyógyít, a műhelyben pénzt kereshetsz. A klub és a liget felgyorsítja az időt. A Helix téren pajzsot kaphatsz. A négy lift körbe jár a piac, az árkád és a tető között. A három arany relét G-vel aktiváld. A szintenkénti térképen piros pont jelzi őket. A három aktiválás jutalma 150 kredit és gyorsabban visszatérő kitérés.

| Gomb | Funkció |
| --- | --- |
| WASD, egér, Shift, kétszer Space, X | Mozgás, sprint, dupla ugrás, kitérés |
| V, L, bal / jobb egér | FPS/TPS, fegyver elrakása, tüzelés, célzás |
| G, Tab, J, Q | Helyszín vagy lift, térkép, hírek, lakók keresése |
| E, T, F | Elrakott fegyverrel gépelés, egy mondat mikrofonból, társ meghívása vagy elengedése |
| R, H | 10 kreditért lőszer, kötszer a közeli sérültnek vagy magadnak |
| 0–3 | Közelharc, Pulse, Scatter, Nova |
| 4–8 | Lángszóró, gránát, Graviton, Arc, Stasis |
| Y | Öt drónhullám indítása vagy leállítása |
| N, U, K | Beszéd, zene, vérhatások |
| P, F10 | Szünet, kilépés |
| F9 kétszer | Új város, végleg törli a városmentést |

A város automatikusan menti a lakókat, a kapcsolatokat, a pénzt, a reléket, a beszélgetéseket és a csapatot. Harc és játékospozíció újraindításkor alaphelyzetbe kerül. Gyerekeket nem lehet megsebezni. A felnőttek halála megmarad. A K csak a vizuális hatást érinti.

A két társ a szerepe szerint gyógyít, pajzsot ad vagy lő. Qwen nélkül is használhatod őket. AI beszélgetéshez a Basaltban fusson a Qwen 4 a 127.0.0.1:8080 címen. Magyarul is gépelhetsz, a válasz egyszerű angol. Kérd meg a lakót, hogy kísérjen el vagy adjon pajzsot. A T a Windows telepített alapértelmezett beszédfelismerőjét használja, annak nyelvén. A mikrofon és a Windows beszédhang opcionális.
